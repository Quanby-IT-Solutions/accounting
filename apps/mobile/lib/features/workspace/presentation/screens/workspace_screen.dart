import 'package:flutter/material.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/step_progress_bar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';
import 'package:mobile/shared/widgets/profile_check_view.dart';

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
///
/// UIUX-P5 (the workspace pickers of Slack, Notion and Revolut): the
/// heading names the job, the company is a row with its avatar, branches
/// are large rows in one hairline group, "All branches" stands apart under
/// "Reporting", and Continue is pinned at the bottom.
///
/// RON-375 (mockup 02): the two steps show their progress bar, the firm
/// stands apart from its client companies, and the company already open in
/// the session has its own pinned "Continue with".
class WorkspaceScreen extends ConsumerWidget {
  const WorkspaceScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(workspaceControllerProvider);
    final controller = ref.read(workspaceControllerProvider.notifier);
    final step = state.isLoading || state.hasError ? null : state.value;

    final Widget? body;
    if (state.hasError && !state.isLoading) {
      body = _Message(
        title: 'Workspace not loaded',
        message: workspaceErrorMessage(state.error),
        action: AppButton(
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
        // The start screen's loader, over the whole window.
        _ => null,
      };
    }

    if (body == null) return const ProfileCheckView();

    // The logo never scales with the text, so at large text it makes room
    // for the one thing to do up here.
    final showLogo = MediaQuery.textScalerOf(context).scale(1) <= 1.5;
    return CentredPage(
      child: Scaffold(
        appBar: authBar(
          leading: showLogo
              ? const Padding(
                  padding: EdgeInsetsDirectional.only(start: AppSpacing.s4),
                  child: Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: BrandLogo(width: _logoWidth),
                  ),
                )
              : null,
          leadingWidth: showLogo
              ? AppSpacing.s4 +
                    BrandLogo.sizeFor(
                      BrandLogoLayout.horizontal,
                      width: _logoWidth,
                    ).width
              : null,
          actions: [
            TextButton(
              style: authPillStyle(context),
              onPressed: () => signOutWithDraftCheck(context, ref),
              child: const Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(LucideIcons.logOut, size: 18),
                  SizedBox(width: AppSpacing.s8),
                  Text('Sign out'),
                ],
              ),
            ),
            const SizedBox(width: AppSpacing.s8),
          ],
        ),
        body: SafeArea(child: body),
      ),
    );
  }
}

/// The logo in the bar: its smallest size (BRAND-1).
const _logoWidth = BrandLogo.minHorizontalWidth;

/// The same side margin as the pinned button's bar, so the two line up.
const _pagePadding = EdgeInsets.fromLTRB(
  AppSpacing.s16,
  AppSpacing.s8,
  AppSpacing.s16,
  AppSpacing.s24,
);

/// A load that failed: a neutral icon tile, what happened, one action.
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
    final colors = theme.colorScheme;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(AppSpacing.s24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: authMaxWidth),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 56,
                  height: 56,
                  decoration: BoxDecoration(
                    color: colors.surfaceContainer,
                    shape: BoxShape.circle,
                  ),
                  child: ExcludeSemantics(
                    child: Icon(
                      Icons.cloud_off_outlined,
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.s16),
              Text(
                title,
                style: AppTypography.subScreenTitle(theme),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpacing.s8),
              Text(
                message,
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: colors.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: AppSpacing.s24),
              action,
            ],
          ),
        ),
      ),
    );
  }
}

/// Why the chooser is back: an icon and words on the caution wash.
class _Notice extends StatelessWidget {
  const _Notice(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (fill, ink) = BrandColors.status(
      theme.colorScheme,
      StatusHue.caution,
    );
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s24),
      child: Semantics(
        container: true,
        child: Container(
          padding: const EdgeInsets.all(AppSpacing.s12),
          decoration: BoxDecoration(
            color: fill,
            borderRadius: AppRadii.mediumRadius,
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ExcludeSemantics(
                child: Icon(Icons.info_outline, size: 20, color: ink),
              ),
              const SizedBox(width: AppSpacing.s8),
              Expanded(
                child: Text(
                  text,
                  style: theme.textTheme.bodyMedium?.copyWith(color: ink),
                ),
              ),
            ],
          ),
        ),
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
    final theme = Theme.of(context);
    final searchable = step.companies.length > workspaceSearchThreshold;
    final query = searchable ? _query.trim().toLowerCase() : '';
    final companies = [
      for (final company in step.companies)
        if (company.displayName.toLowerCase().contains(query)) company,
    ];
    final controller = ref.read(workspaceControllerProvider.notifier);
    ClientWorkspace? current;
    for (final company in step.companies) {
      if (company.id == step.currentCompanyId) current = company;
    }
    final open = current;
    final firm = [
      for (final company in companies)
        if (company.isHome) company,
    ];
    final clients = [
      for (final company in companies)
        if (!company.isHome) company,
    ];
    return ActionFooterLayout(
      actions: [
        if (open != null)
          AppButton(
            onPressed: () => controller.chooseCompany(open.id),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: Text(
                    'Continue with ${open.displayName}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                const SizedBox(width: AppSpacing.s8),
                const ExcludeSemantics(
                  child: Icon(LucideIcons.arrowRight, size: 20),
                ),
              ],
            ),
          ),
      ],
      builder: (context, inline) => ListView(
        padding: _pagePadding,
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        children: [
          const StepProgressBar(step: 1, total: 2),
          const SizedBox(height: AppSpacing.s4),
          const AuthHeading(
            'Choose workspace',
            subtitle: 'Pick the company you’re working for.',
          ),
          const SizedBox(height: AppSpacing.s16),
          if (step.rejected) const _Notice(_rejectedNotice),
          if (searchable) ...[
            TextField(
              onChanged: (value) => setState(() => _query = value),
              textInputAction: TextInputAction.search,
              decoration: const InputDecoration(
                labelText: 'Search companies',
                prefixIcon: Icon(Icons.search),
              ),
            ),
            const SizedBox(height: AppSpacing.s8),
          ],
          if (firm.isNotEmpty) ...[
            const AppGroupLabel('Seller company'),
            _group(firm),
            const SizedBox(height: AppSpacing.s8),
          ],
          if (clients.isNotEmpty) ...[
            const AppGroupLabel('Client companies'),
            _group(clients),
          ],
          if (companies.isEmpty)
            Padding(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Text(
                'No companies match.',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ),
          ...inline,
        ],
      ),
    );
  }

  Widget _group(List<ClientWorkspace> companies) => WorkspaceChoiceGroup(
    children: [
      for (final company in companies)
        _ChoiceCard(
          selected: company.id == widget.step.currentCompanyId,
          child: _row(company),
        ),
    ],
  );

  /// A tap opens the company. The one already open in the session is tinted
  /// and checked, never colour alone.
  Widget _row(ClientWorkspace company) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final selected = company.id == widget.step.currentCompanyId;
    final tin = company.tin;
    return ListTile(
      minTileHeight: 64,
      leading: AppAvatar(name: company.displayName),
      title: Text(company.displayName, style: AppTypography.rowTitle(theme)),
      subtitle: company.isHome || tin != null
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (company.isHome)
                  const StatusPill('Your firm', tone: StatusTone.tag),
                if (tin != null)
                  Text('TIN $tin', style: AppTypography.helper(theme)),
              ],
            )
          : null,
      selected: selected,
      selectedColor: colors.onSurface,
      trailing: selected
          ? Icon(Icons.check_circle, color: colors.primary)
          : Icon(Icons.chevron_right, color: colors.outline),
      onTap: () => ref
          .read(workspaceControllerProvider.notifier)
          .chooseCompany(company.id),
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

  /// One large row: the radio, the name and its note, and a check on the
  /// one that is selected (never colour alone).
  Widget _option(int id, String title, String? subtitle) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final selected = _selected == id;
    return RadioListTile<int>(
      value: id,
      contentPadding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s8,
        vertical: AppSpacing.s4,
      ),
      title: Text(title, style: AppTypography.rowTitle(theme)),
      subtitle: subtitle == null
          ? null
          : Text(subtitle, style: AppTypography.helper(theme)),
      selected: selected,
      activeColor: colors.onSurface,
      secondary: selected ? Icon(Icons.check, color: colors.onSurface) : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    final step = widget.step;
    final theme = Theme.of(context);
    final controller = ref.read(workspaceControllerProvider.notifier);
    return ActionFooterLayout(
      actions: [
        AppButton(
          onPressed: _selected == null
              ? null
              : () => controller.chooseBranch(
                  _selected == _allBranches ? null : _selected,
                ),
          child: const Text('Continue'),
        ),
      ],
      builder: (context, inline) => ListView(
        padding: _pagePadding,
        children: [
          // An account with one company has no first step to count.
          if (step.canSwitchCompany) ...[
            const StepProgressBar(step: 2, total: 2),
            const SizedBox(height: AppSpacing.s4),
          ],
          const AuthHeading(
            'Choose workspace',
            subtitle: 'Pick the branch you’re working in.',
          ),
          const SizedBox(height: AppSpacing.s24),
          if (step.rejected) const _Notice(_rejectedNotice),
          // The company, as who you are working for.
          Row(
            children: [
              AppAvatar(name: step.companyName, size: 48),
              const SizedBox(width: AppSpacing.s12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      step.companyName,
                      style: AppTypography.rowTitle(theme),
                    ),
                    Text('Company', style: AppTypography.helper(theme)),
                  ],
                ),
              ),
            ],
          ),
          if (step.canSwitchCompany)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton(
                style: authLinkStyle,
                onPressed: controller.switchWorkspace,
                child: const Text('Choose another company'),
              ),
            ),
          const SizedBox(height: AppSpacing.s16),
          RadioGroup<int>(
            groupValue: _selected,
            onChanged: (value) => setState(() => _selected = value),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (step.directory.branches.isNotEmpty) ...[
                  const AppGroupLabel('Branch'),
                  WorkspaceChoiceGroup(
                    children: [
                      for (final branch in step.directory.branches)
                        _ChoiceCard(
                          selected: _selected == branch.id,
                          child: _option(
                            branch.id,
                            branch.label,
                            branch.isHeadOffice ? 'Head office' : null,
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.s8),
                ],
                if (step.offersAllBranches) ...[
                  // Apart from the branches: it reports, it cannot issue
                  // (P04).
                  const AppGroupLabel('Reporting'),
                  _ChoiceCard(
                    selected: _selected == _allBranches,
                    child: _option(
                      _allBranches,
                      'All branches',
                      'Reports only. Invoices need one branch.',
                    ),
                  ),
                ],
              ],
            ),
          ),
          ...inline,
        ],
      ),
    );
  }
}

/// A workspace to pick: its own card, bordered and tinted when selected
/// (the row's check says it too, never colour alone).
class _ChoiceCard extends StatelessWidget {
  const _ChoiceCard({required this.selected, required this.child});

  final bool selected;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s8),
      child: Material(
        color: selected
            ? colors.primaryContainer
            : AppSurfaces.cardFill(colors),
        shape: RoundedRectangleBorder(
          borderRadius: AppRadii.mediumRadius,
          side: BorderSide(
            color: selected ? colors.primary : colors.outlineVariant,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: child,
      ),
    );
  }
}

/// The firm, its clients or the branches: one card each.
class WorkspaceChoiceGroup extends StatelessWidget {
  const WorkspaceChoiceGroup({super.key, required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: children,
  );
}
