import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/format/trim_number.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/platform_admin.dart';
import 'package:mobile/features/admin/data/system_admin.dart';
import 'package:mobile/features/admin/presentation/system_admin_widgets.dart';
import 'package:mobile/features/admin/presentation/system_directory.dart';
import 'package:mobile/features/invoices/data/invoice_number.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The server's statuses, in the web's order.
const systemInvoiceStatuses = [
  'draft',
  'posted',
  'partially_paid',
  'paid',
  'refunded',
  'voided',
  'cancelled',
];

/// RON-418: the number of [invoice], or "No number yet" for the server's
/// "Draft" label.
String systemInvoiceNumber(Json invoice) => invoice['status'] == 'draft'
    ? noNumberYet
    : usableInvoiceNumber(invoice['number']) ?? systemText(invoice, 'number');

/// Names one invoice: its number, or its record while it has none.
String _reference(Json invoice) {
  final id = invoice['id'];
  final number = systemInvoiceNumber(invoice);
  return id is int ? invoiceReference(id: id, number: number) : number;
}

String _listNumber(Json invoice) {
  final id = invoice['id'];
  final number = systemInvoiceNumber(invoice);
  return id is int ? invoiceNumberLine(id: id, number: number) : number;
}

/// RON-368: the invoices of every company, view only. Nothing here issues,
/// credits, sends or downloads an invoice.
class SystemInvoicesScreen extends StatelessWidget {
  const SystemInvoicesScreen({super.key, this.companyId});

  final String? companyId;

  @override
  Widget build(BuildContext context) => SystemDirectory(
    list: 'invoices',
    companyId: companyId,
    statuses: systemInvoiceStatuses,
    description: 'Invoices from every company, newest first.',
    searchLabel: 'Search invoices',
    searchHint: 'Number, company or customer',
    emptyMessage: 'No invoices here yet.',
    recordTitle: 'Invoice',
    row: (item) => (
      title: _listNumber(item),
      subtitle: systemText(item, 'companyName'),
      thirdLine: null,
      status: '${item['status']}',
      amount: item['netAmount']! as String,
    ),
    details: (_, item) => [
      SystemRecordHeading(
        'Invoice ${_reference(item)}',
        description: systemText(item, 'companyName'),
      ),
      SummaryHeader(
        label: 'Invoice total',
        amount: item['netAmount']! as String,
        status: systemLabel(item['status']),
        statusTone: systemStatusTone('${item['status']}'),
        caption: 'Balance due ${formatMoney(item['balanceDue']! as String)}',
      ),
      const SizedBox(height: AppSpacing.s16),
      _InvoiceDetails(item),
    ],
  );
}

/// The facts from the list, then the items and totals the server adds.
class _InvoiceDetails extends ConsumerWidget {
  const _InvoiceDetails(this.item);

  final Json item;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final id = item['id']! as int;
    final invoice = ref.watch(systemInvoiceProvider(id));
    final detail = invoice.hasError ? null : invoice.value;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SystemFacts([
          ('Invoice date', systemDate(item['issueDate'])),
          ('Customer', systemText(item, 'customerName')),
          (
            'Customer TIN',
            detail == null ? systemNoValue : systemText(detail, 'customerTin'),
          ),
          ('Branch', systemText(item, 'branchName')),
          ('Type', '${systemLabel(item['salesType'])} sale'),
        ]),
        const SizedBox(height: AppSpacing.s24),
        ...invoice.when(
          skipLoadingOnRefresh: false,
          loading: () => const [StateView(ViewState.loading)],
          error: (error, _) {
            final state = viewStateForError(error);
            return [
              AppErrorState(
                state,
                title: state == ViewState.failed
                    ? 'We couldn’t load the items on this invoice.'
                    : null,
                onRetry: () => ref.invalidate(systemInvoiceProvider(id)),
              ),
            ];
          },
          data: (data) => [
            _Items(asJsonList(data['lines'])),
            const SizedBox(height: AppSpacing.s24),
            _Totals(data),
          ],
        ),
      ],
    );
  }
}

class _Items extends StatelessWidget {
  const _Items(this.lines);

  final List<Json> lines;

  @override
  Widget build(BuildContext context) => GroupedListCard(
    title: 'Items',
    children: [
      if (lines.isEmpty)
        Padding(
          padding: const EdgeInsets.all(AppSpacing.s24),
          child: Text(
            'No items on this invoice.',
            textAlign: TextAlign.center,
            style: AppTypography.helper(Theme.of(context)),
          ),
        ),
      for (final line in lines)
        EntityRowTile(
          title: systemText(line, 'description'),
          subtitle:
              '${formatTrimmed('${line['quantity']}')} ${line['unit']} × '
              '${formatMoney(line['unitPrice']! as String)}',
          subtitleLines: 2,
          amount: line['netAmount']! as String,
        ),
    ],
  );
}

class _Totals extends StatelessWidget {
  const _Totals(this.invoice);

  final Json invoice;

  @override
  Widget build(BuildContext context) => GroupedListCard(
    title: 'Totals',
    children: [
      for (final (label, key) in const [
        ('VATable sales', 'vatableAmount'),
        ('VAT-exempt sales', 'vatExemptAmount'),
        ('Zero-rated sales', 'zeroRatedAmount'),
        ('VAT', 'outputVatAmount'),
        ('Discount', 'discountAmount'),
        ('Withholding tax', 'withholdingTax'),
        ('Invoice total', 'netAmount'),
        ('Paid', 'amountPaid'),
        ('Balance due', 'balanceDue'),
      ])
        Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.s16,
            vertical: AppSpacing.s12,
          ),
          child: FactRow(
            label,
            formatMoney(invoice[key]! as String),
            strong: key == 'netAmount',
          ),
        ),
    ],
  );
}
