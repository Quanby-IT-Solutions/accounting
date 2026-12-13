import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/collections/presentation/providers/collection_history_provider.dart';
import 'package:mobile/features/collections/presentation/providers/collection_provider.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/collections/data/collection.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/identifier_text.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';

const _deniedMessage =
    'Your account can’t see this invoice’s payments in this workspace.';

String _date(DateTime at) => BusinessDate.todayInManila(at).label;

/// Whether [error] is a refusal: the key is missing here, or the server
/// said 403 / 404.
bool _refused(Object? error) =>
    error is CollectionNotGranted || isRefusal(error);

/// A charge invoice's payments and receipts (COL-2, M12): each collection in
/// the order it was received, with its own date, amount and the balance left
/// after it, read fresh from `payments.list`. Read-only: nothing here pays.
class CollectionHistoryScreen extends ConsumerWidget {
  const CollectionHistoryScreen({super.key, required this.invoiceId});

  final int invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (actionAvailability(access, Capability.collectionPaymentRecord) ==
        ActionAvailability.hidden) {
      return const StateView(ViewState.denied, message: _deniedMessage);
    }
    final history = ref.watch(collectionHistoryProvider(invoiceId));
    final theme = Theme.of(context);
    return history.when(
      loading: () => const StateView(ViewState.loading),
      error: (error, _) => _refused(error)
          ? StateView(
              ViewState.denied,
              message:
                  disabledReason(
                    actionAvailability(
                      access,
                      Capability.collectionPaymentRecord,
                    ),
                  ) ??
                  _deniedMessage,
            )
          : StateView(
              viewStateForError(error),
              onRetry: () =>
                  ref.invalidate(collectionHistoryProvider(invoiceId)),
            ),
      // UIUX-P5: where the balance stands after the latest payment, then
      // the payments as flat rows, oldest first, each opening its receipt.
      data: (entries) => RefreshIndicator(
        color: BrandColors.accentInk(Theme.of(context).colorScheme),
        onRefresh: () =>
            ref.refresh(collectionHistoryProvider(invoiceId).future),
        child: ListView(
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(16, 16, 16, 32),
          ),
          children: [
            // Inside the shell the bar already names the screen.
            ShellHeading(
              child: Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.s12),
                child: Semantics(
                  header: true,
                  child: Text(
                    'Payments and receipts',
                    style: AppTypography.subScreenTitle(theme),
                  ),
                ),
              ),
            ),
            if (entries.isEmpty)
              const AppEmptyState(
                kind: EmptyKind.noData,
                icon: Icons.receipt_long_outlined,
                message: 'No payments recorded on this invoice yet.',
              )
            else ...[
              SummaryHeader(
                label: 'Balance after the latest payment',
                amount: entries.last.balanceDueAfter,
                semanticsLabel:
                    'Balance after the latest payment, '
                    '${formatMoney(entries.last.balanceDueAfter)}',
                caption:
                    '${countNoun(entries.length, 'payment')}, in the order '
                    'received. From the server.',
              ),
              const SizedBox(height: AppSpacing.s16),
              const AppGroupLabel('Payments'),
              GroupedListCard(
                dividerIndent: 68,
                children: [
                  for (final (index, entry) in entries.indexed)
                    _PaymentRow(
                      entry: entry,
                      position: index + 1,
                      onTap: () => context.push(
                        '/invoices/$invoiceId/receipts/${entry.id}',
                      ),
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

IconData _tenderIcon(String tender) => switch (tender) {
  'cash' => Icons.payments_outlined,
  'card' => Icons.credit_card_outlined,
  'bank_transfer' => Icons.account_balance_outlined,
  'ewallet' => Icons.account_balance_wallet_outlined,
  'check' => Icons.edit_note_outlined,
  _ => Icons.receipt_long_outlined,
};

/// One payment (UIUX-P5): the tender and its receipt number, the date, and
/// at the right what was applied with the server's balance after it.
class _PaymentRow extends StatelessWidget {
  const _PaymentRow({
    required this.entry,
    required this.position,
    required this.onTap,
  });

  final CollectionEntry entry;
  final int position;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final reversed = entry.status == 'refund';
    // Large text: one column, no avatar, so nothing is squeezed.
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    // UIUX-P5: the tender is the title; the receipt number has a line of
    // its own, whole (scaled down, never broken or cut).
    final helper = AppTypography.helper(theme);
    final title = Text(
      entry.tenderLabel,
      maxLines: stacked ? 3 : 1,
      overflow: TextOverflow.ellipsis,
      style: AppTypography.rowTitle(theme),
    );
    final receipt = entry.receiptNo.isEmpty
        ? null
        : IdentifierText(entry.receiptNo, style: helper);
    final date = Text(_date(entry.receivedAt), style: helper);
    final amount = AmountText(
      entry.amountApplied,
      alignment: stacked
          ? AlignmentDirectional.centerStart
          : AlignmentDirectional.centerEnd,
    );
    final after = Text(
      'Balance after ${formatMoney(entry.balanceDueAfter)}',
      style: helper.copyWith(
        fontFeatures: const [FontFeature.tabularFigures()],
      ),
    );
    const reversedPill = StatusPill('Reversed', tone: StatusTone.danger);
    final chevron = ExcludeSemantics(
      child: Icon(Icons.chevron_right, size: 20, color: colors.outline),
    );
    return Semantics(
      container: true,
      button: true,
      label:
          'Payment $position, ${_date(entry.receivedAt)}, '
          '${entry.tenderLabel}, applied '
          '${formatMoney(entry.amountApplied)}, balance after '
          '${formatMoney(entry.balanceDueAfter)}'
          '${reversed ? ', reversed' : ''}',
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 72),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s16,
              AppSpacing.s12,
              AppSpacing.s12,
              AppSpacing.s12,
            ),
            child: stacked
                ? Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            title,
                            ?receipt,
                            date,
                            const SizedBox(height: AppSpacing.s8),
                            amount,
                            after,
                            if (reversed) ...[
                              const SizedBox(height: AppSpacing.s4),
                              reversedPill,
                            ],
                          ],
                        ),
                      ),
                      chevron,
                    ],
                  )
                : Row(
                    children: [
                      AppAvatar(icon: _tenderIcon(entry.tender)),
                      const SizedBox(width: AppSpacing.s12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            // The tender and what was applied, on one
                            // baseline.
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.baseline,
                              textBaseline: TextBaseline.alphabetic,
                              children: [
                                Expanded(child: title),
                                const SizedBox(width: AppSpacing.s12),
                                ConstrainedBox(
                                  constraints: const BoxConstraints(
                                    maxWidth: 150,
                                  ),
                                  child: amount,
                                ),
                              ],
                            ),
                            if (receipt != null) ...[
                              const SizedBox(height: AppSpacing.s4),
                              receipt,
                            ],
                            const SizedBox(height: AppSpacing.s4),
                            // The date at the left, the server's balance
                            // at the right; the balance drops under the
                            // date when both can't share the line.
                            Wrap(
                              alignment: WrapAlignment.spaceBetween,
                              spacing: AppSpacing.s12,
                              children: [date, after],
                            ),
                            if (reversed) ...[
                              const SizedBox(height: AppSpacing.s4),
                              const Align(
                                alignment: AlignmentDirectional.centerEnd,
                                child: reversedPill,
                              ),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(width: AppSpacing.s4),
                      chevron,
                    ],
                  ),
          ),
        ),
      ),
    );
  }
}

/// One payment's receipt (COL-2, AC3): the server's facts from
/// `payments.get` and its archived receipt PDFs, each with its document
/// status. A pending PDF is a document status (P13), never a reason to pay
/// again: this screen offers no payment action.
class CollectionReceiptScreen extends ConsumerWidget {
  const CollectionReceiptScreen({
    super.key,
    required this.invoiceId,
    required this.paymentId,
  });

  final int invoiceId;
  final int paymentId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (actionAvailability(access, Capability.collectionPaymentRecord) ==
        ActionAvailability.hidden) {
      return const StateView(ViewState.denied, message: _deniedMessage);
    }
    final entry = ref.watch(collectionEntryProvider(paymentId));
    return entry.when(
      loading: () => const StateView(ViewState.loading),
      error: (error, _) => _refused(error)
          ? const StateView(ViewState.denied, message: _deniedMessage)
          : StateView(
              viewStateForError(error),
              onRetry: () => ref.invalidate(collectionEntryProvider(paymentId)),
            ),
      // UIUX-P5: the receipt's figure centred, its facts in two groups, then
      // the saved PDF with its document status. Nothing here pays (P13).
      data: (value) {
        final reversed = value.status == 'refund';
        return ListView(
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(16, 16, 16, 32),
          ),
          children: [
            Semantics(
              header: true,
              child: SummaryHeader(
                centered: true,
                label: value.receiptNo.isEmpty
                    ? value.receiptLabel
                    : '${value.receiptLabel} ${value.receiptNo}',
                amount: value.amountApplied,
                status: reversed ? 'Reversed' : null,
                statusTone: reversed ? StatusTone.danger : null,
                caption:
                    'Applied to the invoice · ${_date(value.receivedAt)} · '
                    '${value.tenderLabel}',
              ),
            ),
            const SizedBox(height: AppSpacing.s16),
            const AppGroupLabel('Payment'),
            FactGroup([
              Fact('Received on', _date(value.receivedAt)),
              Fact('Tender', value.tenderLabel),
              if (value.referenceNo != null)
                Fact('Reference', value.referenceNo!),
              if (reversed) const Fact('Status', 'Reversed'),
            ], plain: true),
            const SizedBox(height: AppSpacing.s16),
            const AppGroupLabel('Amounts'),
            FactGroup([
              Fact('Received', formatMoney(value.amountTendered)),
              Fact('Applied', formatMoney(value.amountApplied)),
              Fact('Withholding', formatMoney(value.withholdingApplied)),
              Fact('Change', formatMoney(value.changeAmount)),
              Fact(
                'Balance after',
                formatMoney(value.balanceDueAfter),
                strong: true,
              ),
            ], plain: true),
            const SizedBox(height: AppSpacing.s16),
            const AppGroupLabel('Saved receipt PDF'),
            _ReceiptPdfs(invoiceId: invoiceId, paymentId: paymentId),
          ],
        );
      },
    );
  }
}

class _ReceiptPdfs extends ConsumerWidget {
  const _ReceiptPdfs({required this.invoiceId, required this.paymentId});

  final int invoiceId;
  final int paymentId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final documents = ref.watch(receiptDocumentsProvider(paymentId));
    Widget note(String text) => Container(
      padding: const EdgeInsets.all(AppSpacing.s16),
      decoration: AppSurfaces.card(theme.colorScheme),
      child: Text(text, style: AppTypography.helper(theme)),
    );
    return switch (documents) {
      AsyncValue(:final value?) when value.isEmpty => note(
        'No receipt PDF is saved yet. It is prepared by the server; the '
        'payment itself is recorded.',
      ),
      AsyncValue(:final value?) => GroupedListCard(
        dividerIndent: 68,
        children: [
          for (final document in value)
            Semantics(
              container: true,
              label:
                  'Receipt PDF ${document.documentNumber}, '
                  '${document.status.label}',
              excludeSemantics: document.status != DocumentStatus.ready,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.s16,
                  AppSpacing.s12,
                  AppSpacing.s8,
                  AppSpacing.s12,
                ),
                child: Row(
                  children: [
                    if (MediaQuery.textScalerOf(context).scale(1) <= 1.5) ...[
                      AppAvatar(
                        icon: document.status == DocumentStatus.ready
                            ? Icons.picture_as_pdf_outlined
                            : document.status == DocumentStatus.pending
                            ? Icons.hourglass_empty
                            : Icons.error_outline,
                      ),
                      const SizedBox(width: AppSpacing.s12),
                    ],
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            document.documentNumber.isEmpty
                                ? 'Receipt PDF'
                                : document.documentNumber,
                            style: AppTypography.rowTitle(theme),
                          ),
                          // A pending or failed PDF is only a document
                          // status: the payment is recorded and nothing
                          // here pays again (P13).
                          Text(
                            document.status == DocumentStatus.ready
                                ? document.status.label
                                : '${document.status.label}. The payment is '
                                      'recorded; nothing needs to be paid '
                                      'again.',
                            style: AppTypography.helper(theme),
                          ),
                        ],
                      ),
                    ),
                    if (document.status == DocumentStatus.ready)
                      TextButton(
                        style: TextButton.styleFrom(
                          minimumSize: const Size(48, 48),
                        ),
                        onPressed: () => context.push(
                          '/invoices/$invoiceId/documents/${document.id}',
                        ),
                        child: const Text('Open'),
                      ),
                  ],
                ),
              ),
            ),
        ],
      ),
      AsyncValue(:final error?) when _refused(error) => note(
        'This receipt PDF is not available to your account here.',
      ),
      AsyncValue(hasError: true) => ErrorLine(
        'The saved receipt PDF could not be loaded.',
        action: TextButton(
          style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed: () => ref.invalidate(receiptDocumentsProvider(paymentId)),
          child: const Text('Retry'),
        ),
      ),
      _ => note('Loading the saved receipt PDF…'),
    };
  }
}
