import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Shows [builder] only to an account [allowed] by the server's session
/// facts; anyone else sees denied, also on a typed or remembered route.
class AdminGate extends ConsumerWidget {
  const AdminGate({
    super.key,
    required this.allowed,
    required this.builder,
    this.denied = const StateView(ViewState.denied),
  });

  /// What any other account sees.
  final Widget denied;

  final bool Function(AccessFacts facts) allowed;
  final WidgetBuilder builder;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // With no workspace there is no access read; a platform administrator
    // with no company is gated on the session facts that step resolved.
    final noCompany = ref.watch(currentWorkspaceProvider) == null
        ? ref.watch(noCompanyProvider)
        : null;
    if (noCompany != null) {
      return allowed(noCompany.facts) ? builder(context) : denied;
    }
    final access = ref.watch(accessProvider);
    final facts = access.value?.facts;
    if (facts != null) {
      return allowed(facts) ? builder(context) : denied;
    }
    return access.hasError
        ? StateView(
            viewStateForError(access.error),
            onRetry: () => ref.invalidate(accessProvider),
          )
        : const StateView(ViewState.loading);
  }
}

/// Why writes are paused after the app came back (WSP-4), or null.
String? adminPausedReason(WidgetRef ref) =>
    switch (ref.watch(resumeRevalidationProvider).phase) {
      RevalidationPhase.idle => null,
      RevalidationPhase.checking => checkingAccessReason,
      RevalidationPhase.unconfirmed => unconfirmedAccessReason,
    };

/// The last write's sentence above a screen's content.
class AdminNotice extends StatelessWidget {
  const AdminNotice(this.message, {super.key, this.failed = false});

  final String message;
  final bool failed;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpacing.s16),
    child: OfflineNote(
      message,
      icon: failed ? Icons.error_outline : Icons.check_circle_outline,
      tone: failed ? OfflineTone.danger : OfflineTone.ready,
      live: true,
    ),
  );
}

/// A full-width or wrapped secondary action, 48 dp tall.
class AdminAction extends StatelessWidget {
  const AdminAction({
    super.key,
    required this.label,
    required this.icon,
    required this.onPressed,
  });

  final String label;
  final IconData icon;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => OutlinedButton.icon(
    style: OutlinedButton.styleFrom(
      minimumSize: const Size(48, AppSizes.controlSmall),
    ),
    onPressed: onPressed,
    icon: Icon(icon),
    label: Text(label),
  );
}

/// Asks before a change that is hard to undo; true when confirmed.
Future<bool> confirmAdminAction(
  BuildContext context, {
  required String title,
  required String message,
  required String action,
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(action),
          ),
        ],
      ),
    ) ??
    false;

/// A dialog that collects fields and sends one write. It stays open, with the
/// reason, until the write succeeds or the user cancels; its button is off
/// while sending, so one tap sends one request.
class AdminFormDialog extends StatefulWidget {
  const AdminFormDialog({
    super.key,
    required this.title,
    required this.action,
    required this.fields,
    required this.canSubmit,
    required this.submit,
    this.intro,
    this.destructive = false,
  });

  final String title;
  final String action;
  final String? intro;
  final bool destructive;

  /// The fields, rebuilt after every change; `enabled` is false while sending.
  final List<Widget> Function(bool enabled, VoidCallback changed) fields;
  final bool Function() canSubmit;

  /// Null when it succeeded, otherwise the sentence to show.
  final Future<String?> Function() submit;

  @override
  State<AdminFormDialog> createState() => _AdminFormDialogState();
}

class _AdminFormDialogState extends State<AdminFormDialog> {
  bool _busy = false;
  String? _problem;

  Future<void> _submit() async {
    if (_busy || !widget.canSubmit()) return;
    setState(() {
      _busy = true;
      _problem = null;
    });
    final problem = await widget.submit();
    if (!mounted) return;
    if (problem == null) {
      Navigator.pop(context, true);
      return;
    }
    setState(() {
      _busy = false;
      _problem = problem;
    });
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final intro = widget.intro;
    final problem = _problem;
    return PopScope(
      canPop: !_busy,
      child: AlertDialog(
        scrollable: true,
        title: Text(widget.title),
        content: SizedBox(
          width: double.maxFinite,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (intro != null) ...[
                Text(intro),
                const SizedBox(height: AppSpacing.s16),
              ],
              ...widget.fields(!_busy, () => setState(() {})),
              if (problem != null) ...[
                const SizedBox(height: AppSpacing.s12),
                Semantics(
                  liveRegion: true,
                  child: Text(problem, style: TextStyle(color: scheme.error)),
                ),
              ],
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: _busy ? null : () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: widget.destructive
                ? FilledButton.styleFrom(
                    backgroundColor: scheme.error,
                    foregroundColor: scheme.onError,
                  )
                : null,
            onPressed: _busy || !widget.canSubmit() ? null : _submit,
            child: Text(_busy ? 'Saving…' : widget.action),
          ),
        ],
      ),
    );
  }
}
