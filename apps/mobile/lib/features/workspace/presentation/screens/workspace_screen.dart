import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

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
      appBar: AppCompactHeader.sub(
        title: 'Choose workspace',
        actions: [
          TextButton(
            onPressed: () => signOutWithDraftCheck(context, ref),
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
      child: SingleChildScrollView(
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
      margin: const EdgeInsets.only(bottom: AppSpacing.s16),
      color: colors.errorContainer,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Text(text, style: TextStyle(color: colors.onErrorContainer)),
      ),
    );
  }
}

/// Above this many companies the list gets a search field.
const workspaceSearchThreshold = 8;

class _CompanyList extends ConsumerStatefulWidget {
  const _CompanyList({required this.step});

  final ChooseCompany step;

  @override
  ConsumerState<_CompanyList> createState() => _CompanyListState();
}

class _CompanyListState extends ConsumerState<_CompanyList> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final step = widget.step;
    final colors = Theme.of(context).colorScheme;
    final searchable = step.companies.length > workspaceSearchThreshold;
    final query = searchable ? _query.trim().toLowerCase() : '';
    final companies = [
      for (final company in step.companies)
        if (company.displayName.toLowerCase().contains(query)) company,
    ];
    return ListView(
      padding: const EdgeInsets.all(16),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      children: [
        if (step.rejected) const _Notice(_rejectedNotice),
        if (searchable) ...[
          TextField(
            onChanged: (value) => setState(() => _query = value),
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              labelText: 'Search companies',
              prefixIcon: const Icon(Icons.search),
              filled: true,
              fillColor: colors.surfaceContainer,
              enabledBorder: OutlineInputBorder(
                borderRadius: AppRadii.fieldRadius,
                borderSide: BorderSide(color: colors.outlineVariant),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.s16),
        ],
        if (companies.isEmpty)
          const Padding(
            padding: EdgeInsets.all(16),
            child: Text('No companies match.', textAlign: TextAlign.center),
          )
        else
          GroupedListCard(
            title: 'Seller company',
            children: [
              for (final company in companies)
                ListTile(
                  title: Text(company.displayName),
                  subtitle: company.isHome ? const Text('Your firm') : null,
                  selected: company.id == step.currentCompanyId,
                  selectedColor: colors.onSecondaryContainer,
                  selectedTileColor: colors.secondaryContainer,
                  trailing: company.id == step.currentCompanyId
                      ? const Icon(Icons.check)
                      : const Icon(Icons.chevron_right),
                  onTap: () => ref
                      .read(workspaceControllerProvider.notifier)
                      .chooseCompany(company.id),
                ),
            ],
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

  Widget _option(int id, String title, String? subtitle) {
    final colors = Theme.of(context).colorScheme;
    final selected = _selected == id;
    return RadioListTile<int>(
      value: id,
      title: Text(title),
      subtitle: subtitle == null ? null : Text(subtitle),
      selected: selected,
      selectedTileColor: colors.secondaryContainer,
      activeColor: colors.onSecondaryContainer,
      secondary: selected
          ? Icon(Icons.check, color: colors.onSecondaryContainer)
          : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    final step = widget.step;
    final theme = Theme.of(context);
    final controller = ref.read(workspaceControllerProvider.notifier);
    return ActionFooterLayout(
      actions: [
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          onPressed: _selected == null
              ? null
              : () => controller.chooseBranch(
                  _selected == _allBranches ? null : _selected,
                ),
          child: const Text('Continue'),
        ),
      ],
      builder: (context, inline) => ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (step.rejected) const _Notice(_rejectedNotice),
          Text(step.companyName, style: theme.textTheme.titleMedium),
          if (step.canSwitchCompany)
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton(
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: controller.switchWorkspace,
                child: const Text('Choose another company'),
              ),
            ),
          const SizedBox(height: 8),
          RadioGroup<int>(
            groupValue: _selected,
            onChanged: (value) => setState(() => _selected = value),
            child: GroupedListCard(
              title: 'Branch',
              children: [
                for (final branch in step.directory.branches)
                  _option(
                    branch.id,
                    branch.label,
                    branch.isHeadOffice ? 'Head office' : null,
                  ),
                if (step.offersAllBranches)
                  _option(
                    _allBranches,
                    'All branches',
                    'Reports only. Invoices need one branch.',
                  ),
              ],
            ),
          ),
          ...inline,
        ],
      ),
    );
  }
}
