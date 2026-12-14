import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
import 'package:mobile/shared/widgets/display/qr_code_view.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

/// The staff QR of an invoice (QR-1): the same lookup link the printed
/// invoice carries: the app link host, then
/// `/accounting/sales-invoice/scan/` and the invoice ID. Null when no host is configured (`APP_LINK_HOSTS`), where the
/// app can't know the address. The link grants nothing: whoever scans it
/// must sign in, and the server decides (DLV-3).
String? invoiceQrUrl(Set<String> hosts, int invoiceId) =>
    hosts.isEmpty || invoiceId <= 0
    ? null
    : 'https://${hosts.first}/accounting/sales-invoice/scan/$invoiceId';

/// "Invoice QR code" on an issued invoice: a row that opens the code.
/// Hidden when the address is not configured.
class InvoiceQrRow extends ConsumerWidget {
  const InvoiceQrRow({
    super.key,
    required this.invoiceId,
    required this.invoiceNumber,
  });

  final int invoiceId;
  final String invoiceNumber;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final url = invoiceQrUrl(ref.watch(appLinkHostsProvider), invoiceId);
    if (url == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s12),
      child: GroupedListCard(
        children: [
          EntityRowTile(
            icon: LucideIcons.qrCode,
            title: 'Invoice QR code',
            subtitle: 'Staff scan it to open this invoice',
            showChevron: true,
            onTap: () => showModalBottomSheet<void>(
              context: context,
              useRootNavigator: true,
              isScrollControlled: true,
              useSafeArea: true,
              showDragHandle: true,
              builder: (_) =>
                  InvoiceQrSheet(url: url, invoiceNumber: invoiceNumber),
            ),
          ),
        ],
      ),
    );
  }
}

/// The invoice's QR and what scanning it does.
class InvoiceQrSheet extends StatelessWidget {
  const InvoiceQrSheet({
    super.key,
    required this.url,
    required this.invoiceNumber,
  });

  final String url;
  final String invoiceNumber;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.s24,
          0,
          AppSpacing.s24,
          AppSpacing.s24,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              header: true,
              child: Text(
                'QR code for invoice $invoiceNumber',
                style: AppTypography.sectionTitle(theme),
              ),
            ),
            const SizedBox(height: AppSpacing.s16),
            Center(
              child: QrCodeView(
                data: url,
                semanticsLabel: 'Invoice QR code for invoice $invoiceNumber',
              ),
            ),
            const SizedBox(height: AppSpacing.s16),
            const ActionNote(
              'Staff scan this to open the invoice. It asks for sign-in and '
              'gives no access by itself. For the buyer, use Create buyer '
              'link.',
            ),
            const SizedBox(height: AppSpacing.s16),
            OutlinedButton(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(AppSizes.controlSmall),
              ),
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Close'),
            ),
          ],
        ),
      ),
    );
  }
}
