import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';

/// Title of the discard prompt (Release 2 UI/UX U2).
const discardChangesTitle = 'Discard changes?';

/// Asks before unsaved input is thrown away. `true` means discard.
///
/// Tapping outside or pressing Back inside the dialog keeps editing.
Future<bool> confirmDiscardChanges(
  BuildContext context, {
  String? formName,
}) async {
  final body = formName == null
      ? 'You have unsaved changes on this page. If you leave now, they will '
            'be lost.'
      : 'You have unsaved changes to this $formName. If you leave now, they '
            'will be lost.';
  final theme = Theme.of(context);
  final discard = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: const Text(discardChangesTitle),
      content: Text(body),
      actions: [
        TextButton(
          style: TextButton.styleFrom(
            foregroundColor: theme.colorScheme.error,
            minimumSize: const Size(64, 48),
          ),
          onPressed: () => Navigator.of(context).pop(true),
          child: const Text('Discard'),
        ),
        FilledButton(
          autofocus: true,
          style: FilledButton.styleFrom(minimumSize: const Size(64, 48)),
          onPressed: () => Navigator.of(context).pop(false),
          child: const Text('Keep editing'),
        ),
      ],
    ),
  );
  return discard ?? false;
}

/// Guards a form's route against leaving with unsaved input (U2).
///
/// While [dirty] the form is registered with [UnsavedChanges], so a bottom
/// tab tap or a workspace switch asks first, and the route's ← and system
/// Back show the discard prompt. A form the workspace switch already
/// discarded leaves without asking again.
class UnsavedChangesGuard extends ConsumerStatefulWidget {
  const UnsavedChangesGuard({
    super.key,
    required this.dirty,
    required this.child,
    this.formName,
  });

  final bool dirty;
  final Widget child;
  final String? formName;

  @override
  ConsumerState<UnsavedChangesGuard> createState() =>
      _UnsavedChangesGuardState();
}

class _UnsavedChangesGuardState extends ConsumerState<UnsavedChangesGuard> {
  late final UnsavedChanges _unsaved;
  bool _asking = false;
  bool _marked = false;

  @override
  void initState() {
    super.initState();
    _unsaved = ref.read(unsavedChangesProvider.notifier);
    _sync();
  }

  @override
  void didUpdateWidget(UnsavedChangesGuard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.dirty != widget.dirty) _sync();
  }

  void _sync() {
    final dirty = widget.dirty;
    // Provider state can't change while the tree builds.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (dirty && widget.dirty) {
        _unsaved.mark(this);
        _marked = true;
      } else if (!widget.dirty) {
        _unsaved.clear(this);
        _marked = false;
      }
    });
  }

  @override
  void dispose() {
    final unsaved = _unsaved;
    final form = this;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      try {
        unsaved.clear(form);
      } catch (_) {
        // The whole provider scope went away with the form: nothing to clear.
      }
    });
    super.dispose();
  }

  Future<void> _onPop(bool didPop, Object? result) async {
    if (didPop || _asking) return;
    final navigator = Navigator.of(context);
    // Already discarded by a workspace switch: leave quietly.
    if (_marked && !ref.read(unsavedChangesProvider).contains(this)) {
      navigator.pop();
      return;
    }
    _asking = true;
    final discard = await confirmDiscardChanges(
      context,
      formName: widget.formName,
    );
    _asking = false;
    if (!discard || !mounted) return;
    _unsaved.clear(this);
    navigator.pop();
  }

  @override
  Widget build(BuildContext context) => PopScope<Object?>(
    canPop: !widget.dirty,
    onPopInvokedWithResult: _onPop,
    child: widget.child,
  );
}
