import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';

/// Fixed text for a failed workspace load. Never a server message (P14).
String workspaceErrorMessage(Object? error) => switch (error) {
  WorkspaceUnavailable() =>
    'Your account has no workspace you can open here. Ask your administrator '
        'to check your company and branch.',
  WorkspaceUnverified() => 'Your workspace could not be verified. Try again.',
  _ => 'Could not load your workspace. Check your connection and try again.',
};

const _rejectedNotice =
    'Your previous workspace is no longer available. Choose a workspace to '
    'continue.';

/// Company and branch selection (MOB-2). Shown after sign-in until a
/// workspace is resolved, after a switch, and after the server refuses the
/// workspace.
class WorkspaceScreen extends ConsumerWidget {
  const WorkspaceScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(workspaceControllerProvider);
    final controller = ref.read(workspaceControllerProvider.notifier);
    final step = state.isLoading || state.hasError ? null : state.value;

    final Widget body;
    if (state.hasError && !state.isLoading) {
      body = _Message(
        title: 'Workspace not loaded',
        message: workspaceErrorMessage(state.error),
        action: FilledButton(
          onPressed: controller.retry,
          child: const Text('Retry'),
        ),
      );
    } else {
      body = switch (step) {
        ChooseCompany() => _CompanyList(step: step),
        ChooseBranch() => _BranchList(
          // A new list for each company, so no earlier pick carries over.
          key: ValueKey(step.directory.companyId),
          step: step,
        ),
        _ => const Center(
          child: CircularProgressIndicator(semanticsLabel: 'Loading workspace'),
        ),
      };
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Choose workspace'),
        actions: [
          TextButton(
            onPressed: () => ref.read(authStateProvider.notifier).signOut(),
            child: const Text('Sign out'),
          ),
        ],
      ),
      body: SafeArea(child: body),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({
    required this.title,
    required this.message,
    required this.action,
  });

  final String title;
  final String message;
  final Widget action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              title,
              style: theme.textTheme.titleMedium,
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(message, textAlign: TextAlign.center),
            const SizedBox(height: 24),
            action,
          ],
        ),
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  const _Notice(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Card(
      color: colors.errorContainer,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Text(text, style: TextStyle(color: colors.onErrorContainer)),
      ),
    );
  }
}

class _CompanyList extends ConsumerWidget {
  const _CompanyList({required this.step});

  final ChooseCompany step;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (step.rejected) const _Notice(_rejectedNotice),
        Text('Seller company', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        for (final company in step.companies)
          ListTile(
            title: Text(company.displayName),
            subtitle: company.isHome ? const Text('Your firm') : null,
            trailing: company.id == step.currentCompanyId
                ? const Icon(Icons.check)
                : const Icon(Icons.chevron_right),
            onTap: () => ref
                .read(workspaceControllerProvider.notifier)
                .chooseCompany(company.id),
          ),
      ],
    );
  }
}

class _BranchList extends ConsumerStatefulWidget {
  const _BranchList({super.key, required this.step});

  final ChooseBranch step;

  @override
  ConsumerState<_BranchList> createState() => _BranchListState();
}

/// Sentinel for the "All branches" option.
const _allBranches = -1;

class _BranchListState extends ConsumerState<_BranchList> {
  late int? _selected = widget.step.preselected;

  @override
  Widget build(BuildContext context) {
    final step = widget.step;
    final theme = Theme.of(context);
    final controller = ref.read(workspaceControllerProvider.notifier);
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (step.rejected) const _Notice(_rejectedNotice),
        Text(step.companyName, style: theme.textTheme.titleMedium),
        if (step.canSwitchCompany)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              onPressed: controller.switchWorkspace,
              child: const Text('Choose another company'),
            ),
          ),
        const SizedBox(height: 8),
        Text('Branch', style: theme.textTheme.labelLarge),
        RadioGroup<int>(
          groupValue: _selected,
          onChanged: (value) => setState(() => _selected = value),
          child: Column(
            children: [
              for (final branch in step.directory.branches)
                RadioListTile<int>(
                  value: branch.id,
                  title: Text(branch.label),
                  subtitle: branch.isHeadOffice
                      ? const Text('Head office')
                      : null,
                ),
              if (step.offersAllBranches)
                const RadioListTile<int>(
                  value: _allBranches,
                  title: Text('All branches'),
                  subtitle: Text('Reports only. Invoices need one branch.'),
                ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _selected == null
              ? null
              : () => controller.chooseBranch(
                  _selected == _allBranches ? null : _selected,
                ),
          child: const Text('Continue'),
        ),
      ],
    );
  }
}
