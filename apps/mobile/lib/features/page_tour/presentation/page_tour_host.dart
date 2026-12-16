import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/page_tour/data/sample_terms.dart';
import 'package:mobile/features/page_tour/data/welcome_progress.dart';
import 'package:mobile/features/page_tour/presentation/workspace_tour.dart';
import 'package:mobile/features/page_tour/presentation/workspace_welcome.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/screens/setup_wizard_screen.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';

/// Opens the page tour, and remembers for this user that it was seen.
Future<void> showPageTour(BuildContext context, WidgetRef ref) async {
  final access = ref.read(accessProvider).value;
  final userId = ref.read(currentWorkspaceProvider)?.userId;
  if (access == null || userId == null) return;
  final store = ref.read(welcomeProgressStoreProvider);
  await showWorkspaceTour(
    context,
    steps: tourSteps(access),
    onClose: () => store.tourSeen(userId),
  );
}

/// Opens the welcome that follows a finished setup, and the tour for a new
/// account, over the shell (RON-370; the web's `PageTourLauncher`). Neither
/// is decided before the workspace, the access and the page are known.
class PageTourHost extends ConsumerStatefulWidget {
  const PageTourHost({super.key, required this.location, required this.child});

  final String location;
  final Widget child;

  @override
  ConsumerState<PageTourHost> createState() => _PageTourHostState();
}

class _PageTourHostState extends ConsumerState<PageTourHost> {
  late final WelcomeProgressStore _store;

  /// The user and company whose visit was already decided: moving between
  /// pages must not open the tour.
  String? _decided;
  bool _open = false;

  @override
  void initState() {
    super.initState();
    _store = ref.read(welcomeProgressStoreProvider)..addListener(_onProgress);
  }

  @override
  void dispose() {
    _store.removeListener(_onProgress);
    super.dispose();
  }

  void _onProgress() {
    if (mounted) setState(() {});
  }

  Future<void> _welcome(
    String userId,
    String companyId,
    WelcomeStage stage,
  ) async {
    final agreed = await showWorkspaceWelcome(
      context,
      stage: stage,
      onContinue: () => _store.showTerms(userId),
    );
    if (agreed != true || !mounted) return;
    _store.agree(userId, version: termsVersion, companyId: companyId);
    final access = ref.read(accessProvider).value;
    if (access != null) context.go(firstVisibleTab(access));
    if (_store.read(userId).tourSeen) return;
    // The page under the tour is in place first.
    await WidgetsBinding.instance.endOfFrame;
    if (mounted) await showPageTour(context, ref);
  }

  /// What to do now, or `null`. Watches only what the answer needs.
  Future<void> Function()? _next(BuildContext context) {
    final workspace = ref.watch(currentWorkspaceProvider);
    final access = ref.watch(accessProvider).value;
    // `/` only passes the user on to their first tab.
    if (workspace == null || access == null || widget.location == '/') {
      return null;
    }
    // Something else is open over the shell: wait for it.
    if (!(ModalRoute.isCurrentOf(context) ?? true)) return null;
    final userId = workspace.userId;
    final visit = setupKey(workspace);
    final progress = _store.read(userId);
    if (progress.stageFor(workspace.companyId) case final stage?) {
      return () {
        _decided = visit;
        return _welcome(userId, workspace.companyId, stage);
      };
    }
    if (_decided == visit) return null;
    // Only the session already in memory, as on More.
    final user = ref.exists(authStateProvider)
        ? ref.watch(currentUserProvider)
        : null;
    if (user == null) return null;
    final starts =
        ref.watch(pageTourAutoStartProvider) &&
        user.id == userId &&
        shouldStartTour(
          progress: progress,
          location: widget.location,
          accountCreatedAt: user.createdAt,
        );
    if (starts && mayRunSetupWizard(access)) {
      // Setup comes first: the wizard takes an unfinished company away from
      // here, and no answer opens nothing.
      final readiness = ref.watch(setupReadinessProvider).value;
      if (readiness == null || !readiness.onboardingFinished) return null;
    }
    return () async {
      _decided = visit;
      if (starts) await showPageTour(this.context, ref);
    };
  }

  @override
  Widget build(BuildContext context) {
    final next = _open ? null : _next(context);
    if (next != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        if (!mounted || _open) return;
        _open = true;
        try {
          await next();
        } finally {
          _open = false;
        }
      });
    }
    return widget.child;
  }
}
