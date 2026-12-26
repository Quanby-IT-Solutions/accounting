import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/navigation/legal_links.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_card.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The Invoices tab with [filters], as the web's plain or `?status=draft`
/// link: a register already open takes them at once, a new one reads the
/// link.
void openInvoiceList(
  BuildContext context,
  WidgetRef ref, [
  RegisterFilters filters = const RegisterFilters(),
]) {
  if (ref.exists(invoiceRegisterFiltersProvider)) {
    ref.read(invoiceRegisterFiltersProvider.notifier).set(filters);
    context.go('/invoices');
  } else {
    final status = filters.status?.wire;
    context.go(status == null ? '/invoices' : '/invoices?status=$status');
  }
}

const _statusWords = {
  ReportStatus.draft: 'Draft',
  ReportStatus.posted: 'Posted',
  ReportStatus.paid: 'Posted',
  ReportStatus.partiallyPaid: 'Posted',
  ReportStatus.voided: 'Voided',
  ReportStatus.refunded: 'Refunded',
  ReportStatus.cancelled: 'Cancelled',
};

const _noCustomer = 'Customer not recorded';

String _customer(ReportRow row) {
  final name = row.customerName;
  return name == null || name.isEmpty ? _noCustomer : name;
}

/// The month and day of a saved calendar day, without its year.
String _day(ReportRow row) => row.issueDate.label.split(',').first;

/// "Drafts to post" and "Recent invoices" (RON-458), as on the web dashboard:
/// up to three of each from the last 12 months.
class DashboardLists extends ConsumerWidget {
  const DashboardLists({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null || !access.can(Capability.dashboardReportView)) {
      return const SizedBox.shrink();
    }
    final answer = ref.watch(dashboardGlanceProvider);
    // A failed or reloading read never shows earlier rows (P11, P03).
    final data = answer.hasError || answer.isReloading ? null : answer.value;
    final waiting = !answer.hasError || answer.isLoading
        ? 'Loading…'
        : viewStateForError(answer.error) == ViewState.offline
        ? 'Connect to the internet to see this.'
        : 'This could not be loaded. Pull down to try again.';
    final canOpen = access.can(Capability.invoiceRegisterView);
    final rows = data?.rows ?? const <ReportRow>[];
    final drafts = data?.totals.draftCount ?? 0;
    final draftRows = rows
        .where((r) => r.status == ReportStatus.draft)
        .take(3)
        .toList();
    final recent = rows
        .where((r) => r.status != ReportStatus.draft)
        .take(3)
        .toList();
    const draftFilter = RegisterFilters(status: ReportStatus.draft);

    final toPost = _ListSection(
      icon: LucideIcons.file,
      title: 'Drafts to post',
      count: drafts == 0 ? null : formatCount(drafts),
      viewAllLabel: 'View all drafts',
      onViewAll: canOpen
          ? () => openInvoiceList(context, ref, draftFilter)
          : null,
      empty: data == null
          ? waiting
          : drafts > 0
          ? 'Your drafts are older. View all to see them.'
          : 'No drafts to post.',
      rows: [
        for (final row in draftRows)
          EntityRowTile(
            leading: _DateTile(_day(row)),
            title: _customer(row),
            subtitle: 'No invoice number until posted',
            subtitleLines: 2,
            amount: row.originalAmount,
            showChevron: canOpen,
            onTap: canOpen
                ? () => openInvoiceList(context, ref, draftFilter)
                : null,
            semanticsLabel:
                'Draft for ${_customer(row)}, ${_day(row)}, '
                '${formatMoney(row.originalAmount)}',
          ),
      ],
    );
    final latest = _ListSection(
      icon: LucideIcons.receiptText,
      title: 'Recent invoices',
      viewAllLabel: 'View all invoices',
      onViewAll: canOpen ? () => openInvoiceList(context, ref) : null,
      empty: data == null
          ? waiting
          : 'No posted invoices in the last 12 months yet.',
      rows: [
        for (final row in recent)
          if (row.includedInTotals ? row.netAmount : row.originalAmount
              case final amount)
            EntityRowTile(
              icon: LucideIcons.file,
              title: _customer(row),
              subtitle: '${_day(row)} · ${row.invoiceNo}',
              subtitleLines: 2,
              amount: amount,
              status: _statusWords[row.status],
              showChevron: canOpen,
              onTap: canOpen ? () => context.go('/invoices/${row.id}') : null,
              semanticsLabel:
                  '${_customer(row)}, ${_day(row)}, ${row.invoiceNo}, '
                  '${_statusWords[row.status]}, ${formatMoney(amount)}',
            ),
      ],
    );

    if (AppWidthClass.of(context) != AppWidthClass.expanded) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacing.s16,
        children: [toPost, latest],
      );
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: AppSpacing.s12,
      children: [
        Expanded(child: toPost),
        Expanded(child: latest),
      ],
    );
  }
}

class _ListSection extends StatelessWidget {
  const _ListSection({
    required this.icon,
    required this.title,
    required this.viewAllLabel,
    required this.onViewAll,
    required this.empty,
    required this.rows,
    this.count,
  });

  final IconData icon;
  final String title;
  final String? count;
  final String viewAllLabel;
  final VoidCallback? onViewAll;

  /// Shown when there is no row.
  final String empty;
  final List<Widget> rows;

  @override
  Widget build(BuildContext context) => DashboardCard(
    icon: icon,
    title: title,
    count: count,
    trailing: onViewAll == null
        ? null
        : TextButton(
            onPressed: onViewAll,
            child: Text('View all', semanticsLabel: viewAllLabel),
          ),
    children: rows.isNotEmpty
        ? rows
        : [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Text(
                empty,
                style: AppTypography.helper(Theme.of(context)),
              ),
            ),
          ],
  );
}

/// A draft's day, as the web's date tile: the month over the day number.
class _DateTile extends StatelessWidget {
  const _DateTile(this.day);

  /// `Dec 17`.
  final String day;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final [month, number] = day.split(' ');
    return Container(
      width: AppSizes.avatar,
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.s4),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainer,
        borderRadius: AppRadii.tileRadius,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            month,
            textScaler: TextScaler.noScaling,
            style: AppTypography.helper(theme).copyWith(fontSize: 11),
          ),
          Text(
            number,
            textScaler: TextScaler.noScaling,
            style: AppTypography.rowTitle(theme),
          ),
        ],
      ),
    );
  }
}

/// "Need help?" (RON-458): the web's words and its support email.
class DashboardHelp extends ConsumerWidget {
  const DashboardHelp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    Future<void> write() async {
      final messenger = ScaffoldMessenger.of(context);
      final opened = await ref
          .read(linkOpenerProvider)
          .open(Uri(scheme: 'mailto', path: SupportCopy.supportEmail));
      if (!opened) {
        messenger.showSnackBar(
          const SnackBar(content: Text(linkOpenFailedMessage)),
        );
      }
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        DashboardCard(
          icon: LucideIcons.circleQuestionMark,
          title: 'Need help?',
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                spacing: AppSpacing.s8,
                children: [
                  const Text(
                    'Questions about an invoice, your numbering or your '
                    'account? Send us an email.',
                  ),
                  FilledButton(
                    onPressed: write,
                    child: const Text('Contact support'),
                  ),
                  Text(
                    SupportCopy.supportEmail,
                    textAlign: TextAlign.center,
                    style: AppTypography.helper(theme),
                  ),
                ],
              ),
            ),
          ],
        ),
      ],
    );
  }
}
