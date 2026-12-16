import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/screens/setup_wizard_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/connection_monitor.dart';

/// Keeps a company administrator in setup until onboarding is finished
/// (RON-333), as the web's layout does. It follows setup readiness for the
/// company on screen, tells the router through [setupRequiredProvider], and
/// opens the wizard the first time the answer is "unfinished". Mounted once
/// above the router. No answer holds nobody (P11).
class SetupWizardGate extends ConsumerStatefulWidget {
  const SetupWizardGate({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<SetupWizardGate> createState() => _SetupWizardGateState();
}

class _SetupWizardGateState extends ConsumerState<SetupWizardGate> {
  /// The [setupKey] being followed.
  String? _key;

  /// The [setupKey] already taken to the wizard.
  String? _sent;

  ProviderSubscription<Object?>? _access;
  ProviderSubscription<Object?>? _readiness;

  @override
  void initState() {
    super.initState();
    connectionMonitor.addListener(_onConnection);
    ref.listenManual(currentWorkspaceProvider, (_, next) {
      // Outside the current build: the listener can fire during one.
      Future.microtask(() => _follow(next));
    }, fireImmediately: true);
  }

  @override
  void dispose() {
    connectionMonitor.removeListener(_onConnection);
    super.dispose();
  }

  /// A failed or kept answer is read again once the server answers.
  void _onConnection() {
    if (connectionMonitor.value != true) return;
    Future.microtask(() {
      if (mounted && _readiness != null) {
        ref.invalidate(setupReadinessProvider);
      }
    });
  }

  void _follow(Workspace? workspace) {
    if (!mounted) return;
    final key = workspace == null ? null : setupKey(workspace);
    if (key == _key) return;
    _access?.close();
    _access = null;
    _readiness?.close();
    _readiness = null;
    _key = key;
    if (key == null) {
      // Signed out or between workspaces: ask again for the next one.
      _sent = null;
      _hold(null);
      return;
    }
    _access = ref.listenManual(
      accessProvider,
      (_, _) => Future.microtask(() => _onAccess(key)),
      fireImmediately: true,
    );
  }

  void _onAccess(String key) {
    if (!mounted || _key != key) return;
    final access = ref.read(accessProvider);
    if (access.isLoading) return;
    final facts = access.hasError ? null : access.value;
    if (facts == null || !mayRunSetupWizard(facts)) {
      _readiness?.close();
      _readiness = null;
      _hold(null);
      return;
    }
    _readiness ??= ref.listenManual(
      setupReadinessProvider,
      (_, _) => Future.microtask(() => _onReadiness(key)),
      fireImmediately: true,
    );
  }

  void _onReadiness(String key) {
    if (!mounted || _key != key || _readiness == null) return;
    final readiness = ref.read(setupReadinessProvider);
    if (readiness.isLoading) return;
    final value = readiness.hasError ? null : readiness.value;
    if (value == null || value.onboardingFinished) {
      _hold(null);
      return;
    }
    _hold(key);
    if (_sent == key) return;
    _sent = key;
    final router = ref.read(appRouterProvider);
    final location = router.routerDelegate.currentConfiguration.uri.path;
    if (!allowedWhileSetupUnfinished(location)) router.go(setupWizardRoute);
  }

  void _hold(String? key) => ref.read(setupRequiredProvider.notifier).set(key);

  @override
  Widget build(BuildContext context) => widget.child;
}
