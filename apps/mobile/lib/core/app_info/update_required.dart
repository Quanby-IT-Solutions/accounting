import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/core/app_info/app_version.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:url_launcher/url_launcher.dart';

/// Opens a store page outside the app; false when nothing could open it.
typedef OpenStore = Future<bool> Function(Uri uri);

Future<bool> _launchStore(Uri uri) =>
    launchUrl(uri, mode: LaunchMode.externalApplication);

/// Shows [child] unless the server no longer accepts this build (REL-8):
/// then only [UpdateRequiredScreen]. The server is asked again each time
/// the app returns to the foreground, so a raised minimum is seen without
/// a restart and a lowered one lets the app back in.
class UpdateRequiredGate extends StatefulWidget {
  const UpdateRequiredGate({
    super.key,
    required this.child,
    this.gate,
    this.openStore,
  });

  final Widget child;

  /// Defaults to the app's [appUpdateGate].
  final AppUpdateGate? gate;

  /// Defaults to the platform's launcher.
  final OpenStore? openStore;

  @override
  State<UpdateRequiredGate> createState() => _UpdateRequiredGateState();
}

class _UpdateRequiredGateState extends State<UpdateRequiredGate> {
  late final AppLifecycleListener _lifecycle;

  AppUpdateGate get _gate => widget.gate ?? appUpdateGate;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onResume: () => _gate.recheck());
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: _gate,
    builder: (context, _) {
      final minimum = _gate.requiredVersion;
      final installed = _gate.installed;
      if (minimum == null || installed == null) return widget.child;
      return UpdateRequiredScreen(
        installed: installed,
        minimumVersion: minimum,
        openStore: widget.openStore ?? _launchStore,
      );
    },
  );
}

/// The only screen of a build below the server's minimum: what is
/// installed, what is required, and the way to the store.
class UpdateRequiredScreen extends StatefulWidget {
  const UpdateRequiredScreen({
    super.key,
    required this.installed,
    required this.minimumVersion,
    this.openStore = _launchStore,
  });

  final InstalledApp installed;
  final String minimumVersion;
  final OpenStore openStore;

  @override
  State<UpdateRequiredScreen> createState() => _UpdateRequiredScreenState();
}

class _UpdateRequiredScreenState extends State<UpdateRequiredScreen> {
  bool _opening = false;
  bool _failed = false;

  Future<void> _update() async {
    if (_opening) return;
    setState(() {
      _opening = true;
      _failed = false;
    });
    var opened = false;
    try {
      opened = await widget.openStore(
        StoreLinks.forPlatform(widget.installed.platform),
      );
    } on Object {
      opened = false;
    }
    if (!mounted) return;
    setState(() {
      _opening = false;
      _failed = !opened;
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final store = StoreLinks.nameFor(widget.installed.platform);
    final fact = theme.textTheme.bodyLarge?.copyWith(
      fontFeatures: const [FontFeature.tabularFigures()],
    );
    return AuthShell(
      children: [
        const Align(
          alignment: AlignmentDirectional.centerStart,
          child: AppAvatar(icon: LucideIcons.download, size: 56),
        ),
        const SizedBox(height: AppSpacing.s24),
        AuthHeading(
          'Update required',
          subtitle:
              'This version of ${BrandLogo.name} is no longer supported. '
              'Update it from $store to keep working.',
        ),
        const SizedBox(height: AppSpacing.s24),
        Material(
          color: AppSurfaces.cardFill(theme.colorScheme),
          shape: AppSurfaces.cardShape(theme.colorScheme),
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.s16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text('Installed: ${widget.installed.label}', style: fact),
                const SizedBox(height: AppSpacing.s8),
                Text(
                  'Required: ${widget.minimumVersion} or later',
                  style: fact?.copyWith(fontWeight: FontWeight.w600),
                ),
              ],
            ),
          ),
        ),
        if (_failed) ...[
          const SizedBox(height: AppSpacing.s16),
          AuthError(
            'Could not open $store. Open it yourself and '
            'update ${BrandLogo.name}.',
          ),
        ],
        const SizedBox(height: AppSpacing.s24),
        FilledButton.icon(
          onPressed: _opening ? null : _update,
          style: FilledButton.styleFrom(
            minimumSize: const Size(48, AppSizes.control),
            shape: const StadiumBorder(),
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s24,
              vertical: AppSpacing.s12,
            ),
          ),
          icon: const Icon(LucideIcons.arrowUpRight, size: 20),
          label: const Text('Update'),
        ),
      ],
    );
  }
}
