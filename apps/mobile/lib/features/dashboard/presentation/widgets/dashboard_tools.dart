import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_lists.dart';
import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

/// "Setup status" and "Quick actions" (RON-369), as on the web dashboard:
/// the same steps, words and actions. Under each other, or side by side on
/// a wide window.
///
/// Only an administrator can finish the setup, so only they see its status.
class DashboardTools extends ConsumerWidget {
  const DashboardTools({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Widget tools;
    if (ref.watch(accessProvider).value?.facts.administrator == false) {
      tools = const _QuickActions();
    } else if (AppWidthClass.of(context) != AppWidthClass.expanded) {
      tools = const Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacing.s16,
        children: [_SetupStatus(), _QuickActions()],
      );
    } else {
      tools = const Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: AppSpacing.s12,
        children: [
          Expanded(child: _SetupStatus()),
          Expanded(child: _QuickActions()),
        ],
      );
    }
    // The web's order (RON-458): the lists, these tools, then help.
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      spacing: AppSpacing.s16,
      children: [const DashboardLists(), tools, const DashboardHelp()],
    );
  }
}

/// "Create invoice" on the dashboard, by the rule of the Invoices tab's
/// button.
ActionAvailability dashboardCreateAvailability(WidgetRef ref, Access access) =>
    withOfflineCapture(
      ref,
      newInvoiceRoute,
      actionAvailability(
        access,
        Capability.invoiceDraftWrite,
        revalidation: ref.watch(resumeRevalidationProvider),
        readiness: watchIssueReadiness(ref, access),
      ),
    );

/// The three setup steps from `GET /setup/state`. A failed read says "Not
/// loaded" and never repeats an earlier answer (P11); neither does an answer
/// for another company (P03).
class _SetupStatus extends ConsumerWidget {
  const _SetupStatus();

  /// The web's labels for the steps.
  static const _labels = {
    OnboardingStep.company: 'Company profile',
    OnboardingStep.tax: 'Tax settings',
    OnboardingStep.template: 'Invoice template',
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final answer = ref.watch(setupReadinessProvider);
    final companyId = ref.watch(currentWorkspaceProvider)?.companyId;
    // A refresh keeps the answer on screen; a new workspace or a retry after
    // a failure starts again from "Checking".
    final checking =
        answer.isLoading && (answer.hasError || answer.isReloading) ||
        !answer.hasError && !answer.hasValue;
    final value = answer.hasError ? null : answer.value;
    final readiness = value?.companyId == companyId ? value : null;
    final failed = !checking && readiness == null;

    (String, StatusTone) status(OnboardingStep step) {
      if (checking) return ('Checking', StatusTone.neutral);
      if (readiness == null) return ('Not loaded', StatusTone.neutral);
      return readiness.steps[step] == StepStatus.saved
          ? ('Ready', StatusTone.strong)
          : ('Needs setup', StatusTone.outlined);
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        AppGroupLabel(
          'Setup status',
          trailing: failed
              ? TextButton(
                  onPressed: () => ref.invalidate(setupReadinessProvider),
                  child: const Text(
                    'Retry',
                    semanticsLabel: 'Retry setup status',
                  ),
                )
              : null,
        ),
        GroupedListCard(
          children: [
            for (final MapEntry(key: step, value: label) in _labels.entries)
              if (status(step) case (final word, final tone))
                EntityRowTile(
                  title: label,
                  status: word,
                  statusTone: tone,
                  semanticsLabel: '$label: $word',
                ),
          ],
        ),
      ],
    );
  }
}

enum _Audience { everyone, administrator, staff }

/// One of the web's quick actions, on the app's own screen for it.
class _QuickAction {
  const _QuickAction(
    this.destinationId,
    this.title,
    this.text, [
    this.audience = _Audience.everyone,
  ]);

  /// The destination that opens, and whose rule says who sees the action.
  final String destinationId;
  final String title;
  final String text;

  /// Whose work it fits. The destination's own rule still applies.
  final _Audience audience;

  Destination get destination =>
      shellDestinations.firstWhere((d) => d.id == destinationId);
}

const _actions = [
  _QuickAction(
    'credit-memos',
    'Credit memo',
    'Correct or return an issued invoice.',
  ),
  _QuickAction(
    'customers',
    'Customers',
    'Add or update a customer’s details.',
    _Audience.staff,
  ),
  _QuickAction(
    'products-services',
    'Products and services',
    'Add or update what you sell.',
    _Audience.staff,
  ),
  _QuickAction(
    'invoice-setup',
    'Invoice template',
    'Review how your invoice looks.',
    _Audience.administrator,
  ),
  _QuickAction(
    'branch-numbering',
    'Branches and numbering',
    'Check your branches and number ranges.',
    _Audience.administrator,
  ),
  _QuickAction(
    'downtime-records',
    'Paper invoices',
    'View invoices issued on paper.',
  ),
];

/// The web's quick actions, each shown only to someone who may open it. The
/// server still checks every one. "Create invoice" follows the Invoices tab's
/// button: off in "All branches" (P04), in a read-only workspace and until
/// setup is confirmed, each with its reason.
class _QuickActions extends ConsumerWidget {
  const _QuickActions();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final create = dashboardCreateAvailability(ref, access);
    final audience = access.facts.administrator
        ? _Audience.administrator
        : _Audience.staff;
    final rows = [
      if (create != ActionAvailability.hidden)
        _ActionRow(
          icon: shellDestinations.firstWhere((d) => d.id == 'invoices').icon,
          title: 'Create invoice',
          text: 'Start a new invoice for a customer.',
          reason: disabledReason(create),
          onTap: () => context.push(newInvoiceRoute),
        ),
      for (final action in _actions.where(
        (a) => a.audience == _Audience.everyone || a.audience == audience,
      ))
        if (action.destination case final destination
            when destination.visible(access))
          _ActionRow(
            icon: destination.icon,
            title: action.title,
            text: action.text,
            onTap: () => context.go(destination.path),
          ),
    ];
    if (rows.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppGroupLabel('Quick actions'),
        GroupedListCard(dividerIndent: 72, children: rows),
      ],
    );
  }
}

class _ActionRow extends StatelessWidget {
  const _ActionRow({
    required this.icon,
    required this.title,
    required this.text,
    required this.onTap,
    this.reason,
  });

  final IconData icon;
  final String title;
  final String text;
  final VoidCallback onTap;

  /// Why the action is off; it is on when null.
  final String? reason;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final why = reason;
    final row = EntityRowTile(
      icon: icon,
      title: title,
      subtitle: text,
      subtitleLines: 2,
      foreground: why == null ? null : theme.colorScheme.onSurfaceVariant,
      showChevron: why == null,
      onTap: why == null ? onTap : null,
      semanticsLabel: why == null ? '$title. $text' : null,
      footer: [
        if (why != null) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(why, style: AppTypography.helper(theme)),
        ],
      ],
    );
    if (why == null) return row;
    return Semantics(
      container: true,
      button: true,
      enabled: false,
      label: '$title. $why',
      excludeSemantics: true,
      child: row,
    );
  }
}
