import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/delivery/data/public_buyer_invoice.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'public_buyer_invoice_screen.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The bound invoice for [token] (`publicInvoice`). Disposed with the screen
/// and never cached, so the token lives only while the buyer view is open.
@Riverpod(retry: _noRetry)
Future<PublicBuyerInvoice> publicBuyerInvoice(Ref ref, String token) {
  if (!buyerTokenPattern.hasMatch(token)) {
    return Future.error(const BuyerLinkExpired());
  }
  return ref.read(publicBuyerRepositoryProvider).invoice(token);
}

/// Its PDF (`publicInvoicePdf`), read only after the invoice answered.
@Riverpod(retry: _noRetry)
Future<PublicBuyerPdf> publicBuyerPdf(Ref ref, String token) async {
  await ref.watch(publicBuyerInvoiceProvider(token).future);
  return ref.read(publicBuyerRepositoryProvider).pdf(token);
}

const expiredBuyerLinkMessage =
    'This invoice link has expired or is not valid. Ask the seller for a new '
    'link.';

/// The public buyer view (DLV-4, M28): the invoice a buyer link is bound to,
/// with its expiry, PDF, share and print. Open in any session state, outside
/// the staff shell: no workspace, no staff actions, no account needed. The
/// token is the only authority; an expired or foreign one shows only the
/// expired state (AC2).
class PublicBuyerInvoiceScreen extends ConsumerWidget {
  const PublicBuyerInvoiceScreen({super.key, required this.token});

  final String token;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final invoice = ref.watch(publicBuyerInvoiceProvider(token));
    final pdf = invoice.hasValue
        ? ref.watch(publicBuyerPdfProvider(token))
        : null;
    final ready = pdf?.value;
    final expired =
        invoice.error is BuyerLinkExpired || pdf?.error is BuyerLinkExpired;

    void close() => context.canPop() ? context.pop() : context.go('/');

    return Scaffold(
      appBar: AppCompactHeader.sub(
        leading: CloseButton(onPressed: close),
        title: 'Invoice',
      ),
      body: SafeArea(
        child: expired
            ? const StateView(ViewState.empty, message: expiredBuyerLinkMessage)
            : invoice.when(
                loading: () => const StateView(ViewState.loading),
                error: (error, _) => StateView(
                  viewStateForError(error),
                  onRetry: () =>
                      ref.invalidate(publicBuyerInvoiceProvider(token)),
                ),
                data: (bound) => CappedHeader(
                  header: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                    child: _Summary(
                      invoice: bound,
                      onShare: ready == null
                          ? null
                          : () => ref
                                .read(pdfPlatformProvider)
                                .share(ready.bytes, ready.fileName),
                      onPrint: ready == null
                          ? null
                          : () => ref
                                .read(pdfPlatformProvider)
                                .print(ready.bytes, ready.fileName),
                    ),
                  ),
                  body: pdf!.when(
                    loading: () => const StateView(ViewState.loading),
                    error: (error, _) => StateView(
                      viewStateForError(error),
                      onRetry: () =>
                          ref.invalidate(publicBuyerPdfProvider(token)),
                    ),
                    data: (file) => PdfPages(bytes: file.bytes),
                  ),
                ),
              ),
      ),
    );
  }
}

/// The invoice number, the one information line about the link, and Share
/// and Print once the PDF is here. Nothing for staff.
class _Summary extends StatelessWidget {
  const _Summary({
    required this.invoice,
    required this.onShare,
    required this.onPrint,
  });

  final PublicBuyerInvoice invoice;
  final VoidCallback? onShare;
  final VoidCallback? onPrint;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    Widget action(
      String label,
      IconData icon,
      VoidCallback onPressed, {
      required bool filled,
    }) => Tooltip(
      message: label,
      excludeFromSemantics: true,
      child: (filled ? FilledButton.icon : OutlinedButton.icon)(
        onPressed: onPressed,
        icon: Icon(icon),
        label: Text(label),
      ),
    );
    return Material(
      color: theme.colorScheme.surfaceContainer,
      borderRadius: AppRadii.cardRadius,
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              header: true,
              child: Text(
                'Invoice ${invoice.invoiceNo}',
                style: AppTypography.rowTitle(theme),
              ),
            ),
            const SizedBox(height: AppSpacing.s4),
            Semantics(
              liveRegion: true,
              child: Text(
                'This link expires '
                '${formatManilaInstant(invoice.expiresAt)}, '
                'Philippine time. It shows only this invoice.',
                style: AppTypography.helper(theme),
              ),
            ),
            if (onShare != null && onPrint != null) ...[
              const SizedBox(height: AppSpacing.s12),
              Wrap(
                spacing: AppSpacing.s8,
                runSpacing: AppSpacing.s8,
                children: [
                  action(
                    'Share or save',
                    Icons.ios_share,
                    onShare!,
                    filled: true,
                  ),
                  action(
                    'Print',
                    Icons.print_outlined,
                    onPrint!,
                    filled: false,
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
