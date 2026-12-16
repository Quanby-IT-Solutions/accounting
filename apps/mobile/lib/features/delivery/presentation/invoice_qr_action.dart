import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/delivery/data/buyer_link.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/qr_code_view.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

/// The staff QR of an invoice (QR-1): the app link host, then
/// `/accounting/sales-invoice/scan/` and the invoice ID. Null when no host is configured (`APP_LINK_HOSTS`), where the
/// app can't know the address. The link grants nothing: whoever scans it
/// must sign in, and the server decides (DLV-3).
String? invoiceQrUrl(Set<String> hosts, int invoiceId) =>
    hosts.isEmpty || invoiceId <= 0
    ? null
    : 'https://${hosts.first}/accounting/sales-invoice/scan/$invoiceId';

/// "Invoice QR code" on an issued invoice: a row that opens the code.
/// Hidden when there is no code to show: not [shareable], and no staff
/// address configured.
class InvoiceQrRow extends ConsumerWidget {
  const InvoiceQrRow({
    super.key,
    required this.invoiceId,
    required this.invoiceNumber,
    this.shareable = false,
  });

  final int invoiceId;
  final String invoiceNumber;

  /// The web's rule for asking for the public code (`canShareWithBuyer`).
  /// Anything else, such as a voided invoice, has the staff code.
  final bool shareable;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final staffUrl = invoiceQrUrl(ref.watch(appLinkHostsProvider), invoiceId);
    if (!shareable && staffUrl == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s12),
      child: GroupedListCard(
        children: [
          EntityRowTile(
            icon: LucideIcons.qrCode,
            title: 'Invoice QR code',
            subtitle: 'Scan it to open this invoice',
            showChevron: true,
            onTap: () => showModalBottomSheet<void>(
              context: context,
              useRootNavigator: true,
              isScrollControlled: true,
              useSafeArea: true,
              showDragHandle: true,
              builder: (_) => InvoiceQrSheet(
                invoiceId: invoiceId,
                invoiceNumber: invoiceNumber,
                staffUrl: staffUrl,
                shareable: shareable,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The invoice's QR and who can open it (RON-413, the web's
/// `InvoiceCardQr`): the public code printed on an issued invoice, or the
/// staff code when the server has none. The public address is a secret like a
/// buyer link: it lives only in this state, and is never shown as text,
/// cached or logged (P14).
class InvoiceQrSheet extends ConsumerStatefulWidget {
  const InvoiceQrSheet({
    super.key,
    required this.invoiceId,
    required this.invoiceNumber,
    required this.staffUrl,
    required this.shareable,
  });

  final int invoiceId;
  final String invoiceNumber;
  final String? staffUrl;
  final bool shareable;

  @override
  ConsumerState<InvoiceQrSheet> createState() => _InvoiceQrSheetState();
}

class _InvoiceQrSheetState extends ConsumerState<InvoiceQrSheet> {
  late Future<PrintedInvoiceQr?> _printed = _load();

  Future<PrintedInvoiceQr?> _load() async => widget.shareable
      ? await ref.read(buyerLinkRepositoryProvider).printedQr(widget.invoiceId)
      : null;

  @override
  Widget build(BuildContext context) {
    // Nothing of the old workspace stays on screen (P03).
    ref.listen(currentWorkspaceProvider, (previous, next) {
      if (previous != null && previous != next) {
        final route = ModalRoute.of(context);
        if (route != null) Navigator.of(context).removeRoute(route);
      }
    });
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
                'QR code for invoice ${widget.invoiceNumber}',
                style: AppTypography.sectionTitle(theme),
              ),
            ),
            const SizedBox(height: AppSpacing.s16),
            if (widget.shareable)
              FutureBuilder<PrintedInvoiceQr?>(
                future: _printed,
                builder: (context, snapshot) {
                  if (snapshot.connectionState != ConnectionState.done) {
                    return const LinearProgressIndicator(
                      semanticsLabel: 'Loading invoice QR',
                    );
                  }
                  if (snapshot.error case final error?) return _failed(error);
                  return _code(theme, snapshot.data);
                },
              )
            else
              _code(theme, null),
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

  /// By status only, never the server's words.
  Widget _failed(Object error) {
    final denied = error is DioException && error.response?.statusCode == 403;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        ActionNote(
          denied
              ? 'Your account can’t see this invoice’s QR code in this '
                    'workspace.'
              : 'The invoice QR code could not be loaded. Try again.',
          live: true,
          tone: ActionNoteTone.danger,
        ),
        if (!denied) ...[
          const SizedBox(height: AppSpacing.s8),
          TextButton(
            onPressed: () => setState(() {
              _printed = _load();
            }),
            child: const Text('Try again'),
          ),
        ],
      ],
    );
  }

  Widget _code(ThemeData theme, PrintedInvoiceQr? printed) {
    final data = printed?.url ?? widget.staffUrl;
    if (data == null) {
      return const ActionNote(
        'No QR code is available for this invoice.',
        live: true,
      );
    }
    final public = printed != null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Center(
          child: QrCodeView(
            data: data,
            semanticsLabel:
                'Invoice QR code for invoice ${widget.invoiceNumber}',
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        Text(
          public ? 'Opens without sign-in' : 'Needs sign-in',
          textAlign: TextAlign.center,
          style: AppTypography.helper(theme),
        ),
        const SizedBox(height: AppSpacing.s16),
        ActionNote(
          public
              ? 'Anyone who scans this code can view this invoice.'
              : 'Staff scan this to open the invoice. It asks for sign-in and '
                    'gives no access by itself.',
        ),
      ],
    );
  }
}
