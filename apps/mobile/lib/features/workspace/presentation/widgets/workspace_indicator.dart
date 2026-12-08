import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';

/// App-bar indicator of the current company and branch (MOB-2). Tapping it
/// offers a switch to users who have a choice; staff only see it.
class WorkspaceIndicator extends ConsumerWidget {
  const WorkspaceIndicator({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final workspace = ref.watch(currentWorkspaceProvider);
    if (workspace == null) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final label = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          workspace.companyName,
          style: theme.textTheme.titleMedium,
          overflow: TextOverflow.ellipsis,
        ),
        Text(
          workspace.branchName,
          style: theme.textTheme.bodySmall,
          overflow: TextOverflow.ellipsis,
        ),
      ],
    );
    if (!workspace.canSwitch) {
      return Semantics(
        label: 'Workspace: ${workspace.companyName}, ${workspace.branchName}',
        excludeSemantics: true,
        child: label,
      );
    }
    return InkWell(
      onTap: () => confirmWorkspaceSwitch(context, ref),
      child: Semantics(
        button: true,
        label:
            'Workspace: ${workspace.companyName}, ${workspace.branchName}. '
            'Switch workspace',
        excludeSemantics: true,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Flexible(child: label),
            const Icon(Icons.arrow_drop_down),
          ],
        ),
      ),
    );
  }
}

/// Asks before leaving the workspace, then switches (P03).
Future<void> confirmWorkspaceSwitch(BuildContext context, WidgetRef ref) async {
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: const Text('Switch workspace?'),
      content: const Text(
        'Anything still loading stops, and this workspace\'s data is cleared '
        'from the app.',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(true),
          child: const Text('Switch'),
        ),
      ],
    ),
  );
  if (confirmed == true) {
    ref.read(workspaceControllerProvider.notifier).switchWorkspace();
  }
}
