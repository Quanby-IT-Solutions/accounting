import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/collections/presentation/providers/collection_history_provider.dart';
import 'package:mobile/features/collections/presentation/providers/collection_provider.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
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
            Semantics(
              header: true,
              child: Text(
                'Payments and receipts',
                style: theme.textTheme.headlineSmall,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'In the order received, each with the balance left after it. '
              'From the server.',
              style: theme.textTheme.bodyMedium,
            ),
            const SizedBox(height: 16),
            if (entries.isEmpty)
              const Text('No payments recorded on this invoice yet.')
            else
              for (final (index, entry) in entries.indexed)
                Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: Semantics(
                    container: true,
                    button: true,
                    label:
                        'Payment ${index + 1}, ${_date(entry.receivedAt)}, '
                        '${entry.tenderLabel}, applied '
                        '${formatMoney(entry.amountApplied)}, balance after '
                        '${formatMoney(entry.balanceDueAfter)}'
                        '${entry.status == 'refund' ? ', reversed' : ''}',
                    excludeSemantics: true,
                    onTap: () => context.push(
                      '/invoices/$invoiceId/receipts/${entry.id}',
                    ),
                    child: InkWell(
                      onTap: () => context.push(
                        '/invoices/$invoiceId/receipts/${entry.id}',
                      ),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 48),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          // UIUX-P4 (P3): the row opens its receipt, and
                          // says so with a chevron.
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment:
                                      CrossAxisAlignment.stretch,
                                  children: [
                                    Text(
                                      '${_date(entry.receivedAt)} · '
                                      '${entry.tenderLabel}'
                                      '${entry.receiptNo.isEmpty ? '' : ' · ${entry.receiptNo}'}',
                                      style: theme.textTheme.titleSmall,
                                    ),
                                    Text(
                                      'Applied ${formatMoney(entry.amountApplied)}'
                                      '${entry.status == 'refund' ? ' (reversed)' : ''}',
                                    ),
                                    Text(
                                      'Balance after '
                                      '${formatMoney(entry.balanceDueAfter)}',
                                      style: theme.textTheme.bodyMedium
                                          ?.copyWith(
                                            fontWeight: FontWeight.w600,
                                            fontFeatures: const [
                                              FontFeature.tabularFigures(),
                                            ],
                                          ),
                                    ),
                                  ],
                                ),
                              ),
                              ExcludeSemantics(
                                child: Icon(
                                  Icons.chevron_right,
                                  color: theme.colorScheme.onSurfaceVariant,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
          ],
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
    final theme = Theme.of(context);
    return entry.when(
      loading: () => const StateView(ViewState.loading),
      error: (error, _) => _refused(error)
          ? const StateView(ViewState.denied, message: _deniedMessage)
          : StateView(
              viewStateForError(error),
              onRetry: () => ref.invalidate(collectionEntryProvider(paymentId)),
            ),
      data: (value) => ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Semantics(
            header: true,
            child: Text(
              value.receiptNo.isEmpty
                  ? value.receiptLabel
                  : '${value.receiptLabel} ${value.receiptNo}',
              style: theme.textTheme.headlineSmall,
            ),
          ),
          const SizedBox(height: 16),
          Card(
            margin: EdgeInsets.zero,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _Fact('Received on', _date(value.receivedAt)),
                  _Fact('Tender', value.tenderLabel),
                  if (value.referenceNo != null)
                    _Fact('Reference', value.referenceNo!),
                  _Fact('Received', formatMoney(value.amountTendered)),
                  _Fact('Applied', formatMoney(value.amountApplied)),
                  _Fact('Withholding', formatMoney(value.withholdingApplied)),
                  _Fact('Change', formatMoney(value.changeAmount)),
                  _Fact(
                    'Balance after',
                    formatMoney(value.balanceDueAfter),
                    strong: true,
                  ),
                  if (value.status == 'refund')
                    const _Fact('Status', 'Reversed'),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Semantics(
            header: true,
            child: Text(
              'Saved receipt PDF',
              style: theme.textTheme.titleMedium,
            ),
          ),
          const SizedBox(height: 8),
          _ReceiptPdfs(invoiceId: invoiceId, paymentId: paymentId),
        ],
      ),
    );
  }
}

class _ReceiptPdfs extends ConsumerWidget {
  const _ReceiptPdfs({required this.invoiceId, required this.paymentId});

  final int invoiceId;
  final int paymentId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final documents = ref.watch(receiptDocumentsProvider(paymentId));
    return switch (documents) {
      AsyncValue(:final value?) when value.isEmpty => const Text(
        'No receipt PDF is saved yet. It is prepared by the server; the '
        'payment itself is recorded.',
      ),
      AsyncValue(:final value?) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final document in value)
            Semantics(
              container: true,
              label:
                  'Receipt PDF ${document.documentNumber}, '
                  '${document.status.label}',
              excludeSemantics: document.status != DocumentStatus.ready,
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(
                  document.documentNumber.isEmpty
                      ? 'Receipt PDF'
                      : document.documentNumber,
                ),
                // A pending or failed PDF is only a document status: the
                // payment is recorded and nothing here pays again (P13).
                subtitle: Text(
                  document.status == DocumentStatus.ready
                      ? document.status.label
                      : '${document.status.label}. The payment is recorded; '
                            'nothing needs to be paid again.',
                ),
                trailing: document.status == DocumentStatus.ready
                    ? TextButton(
                        style: TextButton.styleFrom(
                          minimumSize: const Size(48, 48),
                        ),
                        onPressed: () => context.push(
                          '/invoices/$invoiceId/documents/${document.id}',
                        ),
                        child: const Text('Open'),
                      )
                    : null,
              ),
            ),
        ],
      ),
      AsyncValue(:final error?) when _refused(error) => const Text(
        'This receipt PDF is not available to your account here.',
      ),
      AsyncValue(hasError: true) => Row(
        children: [
          const Expanded(
            child: Text('The saved receipt PDF could not be loaded.'),
          ),
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () =>
                ref.invalidate(receiptDocumentsProvider(paymentId)),
            child: const Text('Retry'),
          ),
        ],
      ),
      _ => const Text('Loading the saved receipt PDF…'),
    };
  }
}

class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value, {this.strong = false});

  final String label;
  final String value;
  final bool strong;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      container: true,
      label: '$label $value',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Wrap(
          alignment: WrapAlignment.spaceBetween,
          spacing: 8,
          children: [
            Text(label),
            Text(
              value,
              style: strong
                  ? theme.textTheme.titleMedium
                  : theme.textTheme.titleSmall,
            ),
          ],
        ),
      ),
    );
  }
}
