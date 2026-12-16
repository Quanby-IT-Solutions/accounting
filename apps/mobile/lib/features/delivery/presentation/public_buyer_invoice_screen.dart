import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/delivery/data/buyer_link.dart';
import 'package:mobile/features/delivery/data/public_buyer_invoice.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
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
/// with its expiry, PDF, share and print (UIUX-P5: the number on a wash, a
/// facts group, the pages, and the actions pinned at the bottom). Open in any session state, outside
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

    final share = ready == null
        ? null
        : () =>
              ref.read(pdfPlatformProvider).share(ready.bytes, ready.fileName);
    final print = ready == null
        ? null
        : () =>
              ref.read(pdfPlatformProvider).print(ready.bytes, ready.fileName);

    return Scaffold(
      appBar: AppCompactHeader.sub(
        leading: CloseButton(onPressed: close),
        title: 'Invoice',
      ),
      body: SafeArea(
        child: expired
            // One neutral state: the link, not the buyer, is at fault.
            ? const StateView(
                ViewState.empty,
                title: 'This link can’t be opened',
                message: expiredBuyerLinkMessage,
              )
            : invoice.when(
                loading: () => const StateView(ViewState.loading),
                error: (error, _) => StateView(
                  viewStateForError(error),
                  onRetry: () =>
                      ref.invalidate(publicBuyerInvoiceProvider(token)),
                ),
                data: (bound) => Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(
                      child: CappedHeader(
                        header: Padding(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                          child: _Summary(invoice: bound),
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
                    if (share != null && print != null)
                      StickyActionBar(
                        child: _Actions(onShare: share, onPrint: print),
                      ),
                  ],
                ),
              ),
      ),
    );
  }
}

/// What the buyer is looking at: the invoice number on a soft wash, then
/// its facts in one hairline group. Nothing for staff.
class _Summary extends StatelessWidget {
  const _Summary({required this.invoice});

  final PublicBuyerInvoice invoice;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final (wash, _) = BrandColors.status(colors, StatusHue.neutral);
    Widget fact(String label, String value) => Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: FactRow(label, value, labelStyle: AppTypography.helper(theme)),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          padding: const EdgeInsets.all(AppSpacing.s20),
          decoration: BoxDecoration(
            color: wash.withValues(alpha: 0.55),
            borderRadius: AppRadii.heroRadius,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Semantics(
                header: true,
                child: Text(
                  'Invoice ${invoice.invoiceNo}',
                  style: AppTypography.subScreenTitle(theme).copyWith(
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.s4),
              Text(
                'This link shows only this invoice.',
                style: AppTypography.helper(theme),
              ),
            ],
          ),
        ),
        const SizedBox(height: AppSpacing.s12),
        GroupedListCard(
          children: [
            fact('Invoice number', invoice.invoiceNo),
            Semantics(
              liveRegion: true,
              child: fact(
                'Link expires',
                buyerLinkExpires(invoice.expiresAt)
                    ? '${formatManilaInstant(invoice.expiresAt)}, '
                          'Philippine time'
                    : 'Never',
              ),
            ),
          ],
        ),
      ],
    );
  }
}

/// Share (the 56 dp primary) and Print, pinned under the pages once the
/// PDF is here; stacked at large text.
class _Actions extends StatelessWidget {
  const _Actions({required this.onShare, required this.onPrint});

  final VoidCallback onShare;
  final VoidCallback onPrint;

  @override
  Widget build(BuildContext context) {
    const size = Size(48, AppSizes.control);
    final share = Tooltip(
      message: 'Share or save',
      excludeFromSemantics: true,
      child: FilledButton.icon(
        style: FilledButton.styleFrom(minimumSize: size),
        onPressed: onShare,
        icon: const Icon(Icons.ios_share),
        label: const Text('Share or save'),
      ),
    );
    final print = Tooltip(
      message: 'Print',
      excludeFromSemantics: true,
      child: OutlinedButton.icon(
        style: OutlinedButton.styleFrom(minimumSize: size),
        onPressed: onPrint,
        icon: const Icon(Icons.print_outlined),
        label: const Text('Print'),
      ),
    );
    if (MediaQuery.textScalerOf(context).scale(1) > 1.3) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          share,
          const SizedBox(height: AppSpacing.s8),
          print,
        ],
      );
    }
    return Row(
      children: [
        Expanded(flex: 2, child: share),
        const SizedBox(width: AppSpacing.s8),
        Expanded(child: print),
      ],
    );
  }
}
