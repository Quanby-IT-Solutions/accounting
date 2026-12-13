import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/features/delivery/data/invoice_scan.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

/// Builds the live camera view. [onCode] gets each decoded QR text;
/// [onCameraDenied] runs once when camera access is refused or missing.
/// Behind a provider so tests use a fake camera.
typedef QrCameraBuilder =
    Widget Function(
      BuildContext context,
      void Function(String code) onCode,
      VoidCallback onCameraDenied,
    );

/// Below this height (logical pixels) the scan page scrolls (REL-2).
const compactScanHeight = 420.0;

final qrCameraProvider = Provider<QrCameraBuilder>(
  (ref) =>
      (context, onCode, onCameraDenied) => MobileScanner(
        controller: MobileScannerController(
          formats: const [BarcodeFormat.qrCode],
        ),
        onDetect: (capture) {
          for (final barcode in capture.barcodes) {
            final text = barcode.rawValue;
            if (text != null && text.isNotEmpty) return onCode(text);
          }
        },
        errorBuilder: (context, error) {
          WidgetsBinding.instance.addPostFrameCallback((_) => onCameraDenied());
          return const SizedBox.shrink();
        },
      ),
);

enum _Phase { scanning, checking, denied, unavailable, unsupported, failed }

const scanUnsupportedMessage =
    'This QR code is not an invoice from this app. Nothing was opened.';
const scanUnavailableMessage =
    'This invoice can’t be opened in your current company and branch.';
const scanDeniedMessage = 'Your account can’t open invoices in this workspace.';
const scanHintText = 'Point the camera at the QR code on a printed invoice.';
const enterNumberLabel = 'Enter number instead';
const cameraDeniedMessage =
    'The camera is not available. Search for the invoice by its number '
    'instead.';

/// Scan a printed invoice's QR (DLV-3, M13, M28, RF-6).
///
/// - A staff QR on an approved host is checked by the server first
///   (`salesInvoices.scanLookup`, in the current workspace); only then does
///   the invoice's detail open (INV-2). The ID grants nothing.
/// - A refusal shows only that it was refused, never the invoice (AC2, AC5).
/// - A buyer link opens the public buyer view (DLV-4); anything else is
///   ignored (AC3).
/// - Without the camera, the invoice number search stays available (AC4).
class InvoiceScanScreen extends ConsumerStatefulWidget {
  const InvoiceScanScreen({super.key});

  @override
  ConsumerState<InvoiceScanScreen> createState() => _InvoiceScanScreenState();
}

class _InvoiceScanScreenState extends ConsumerState<InvoiceScanScreen> {
  _Phase _phase = _Phase.scanning;
  bool _cameraDenied = false;
  final _number = TextEditingController();
  final _numberFocus = FocusNode();

  @override
  void dispose() {
    _numberFocus.dispose();
    _number.dispose();
    super.dispose();
  }

  Future<void> _onCode(String code) async {
    if (_phase != _Phase.scanning) return;
    final scanned = classifyScannedCode(code, ref.read(appLinkHostsProvider));
    switch (scanned) {
      case UnsupportedCode():
        setState(() => _phase = _Phase.unsupported);
      case BuyerLinkCode(:final location):
        context.go(location);
      case StaffInvoiceCode(:final invoiceId):
        setState(() => _phase = _Phase.checking);
        try {
          await ref.read(invoiceScanRepositoryProvider).lookup(invoiceId);
          if (!mounted) return;
          context.go('/invoices/$invoiceId');
        } on ScanRefused catch (refused) {
          if (!mounted) return;
          setState(
            () => _phase = refused.reason == ScanRefusal.denied
                ? _Phase.denied
                : _Phase.unavailable,
          );
        } catch (_) {
          if (!mounted) return;
          setState(() => _phase = _Phase.failed);
        }
    }
  }

  void _onCameraDenied() {
    if (!mounted || _cameraDenied) return;
    setState(() => _cameraDenied = true);
  }

  void _searchByNumber() {
    final number = _number.text.trim();
    if (number.isEmpty) return;
    final filters = ref.read(invoiceRegisterFiltersProvider.notifier);
    filters.set(
      ref.read(invoiceRegisterFiltersProvider).copyWith(search: number),
    );
    context.go('/invoices');
  }

  final _bodyKey = GlobalKey();
  final _searchKey = GlobalKey();

  void _again() => setState(() => _phase = _Phase.scanning);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final camera = ref.watch(qrCameraProvider);
    final search = Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
      child: Row(
        children: [
          Expanded(
            child: TextField(
              controller: _number,
              focusNode: _numberFocus,
              textInputAction: TextInputAction.search,
              onSubmitted: (_) => _searchByNumber(),
              decoration: const InputDecoration(
                labelText: 'Invoice number',
                border: OutlineInputBorder(),
              ),
            ),
          ),
          const SizedBox(width: 8),
          IconButton.filledTonal(
            tooltip: 'Search invoices',
            constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
            onPressed: _searchByNumber,
            icon: const Icon(Icons.search),
          ),
        ],
      ),
    );

    Widget result(ViewState state, String message) =>
        StateView(state, message: message, onRetry: _again);

    final body = switch (_phase) {
      _Phase.scanning when _cameraDenied => Padding(
        padding: const EdgeInsets.all(16),
        child: Semantics(
          liveRegion: true,
          child: Text(cameraDeniedMessage, style: theme.textTheme.bodyLarge),
        ),
      ),
      _Phase.scanning => Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(22),
          child: ColoredBox(
            color: theme.colorScheme.surfaceContainerHighest,
            child: Semantics(
              label:
                  'Camera view. Point it at the QR code on a printed invoice.',
              child: camera(context, _onCode, _onCameraDenied),
            ),
          ),
        ),
      ),
      _Phase.checking => const StateView(ViewState.loading),
      _Phase.denied => result(ViewState.denied, scanDeniedMessage),
      _Phase.unavailable => result(ViewState.denied, scanUnavailableMessage),
      _Phase.unsupported => result(ViewState.empty, scanUnsupportedMessage),
      _Phase.failed => result(
        ViewState.failed,
        'The invoice could not be checked. Try again.',
      ),
    };

    final title = Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
      child: ShellHeading(
        child: Semantics(
          header: true,
          child: Text('Scan invoice QR', style: theme.textTheme.headlineSmall),
        ),
      ),
    );
    // REL-2: with large text or the keyboard up there may be too little
    // height for the title, the camera and the search; then the page
    // scrolls, with the camera (or its message) at a fixed height.
    // The keys keep the search field (and its focus, so the keyboard stays
    // open) and the camera when the layout switches.
    final keptBody = KeyedSubtree(key: _bodyKey, child: body);
    final keptSearch = KeyedSubtree(key: _searchKey, child: search);
    final framed = _phase == _Phase.scanning && !_cameraDenied;
    final hint = Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: Text(
        scanHintText,
        textAlign: TextAlign.center,
        style: theme.textTheme.bodyMedium,
      ),
    );
    final enterNumber = Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
      child: TextButton(
        onPressed: _numberFocus.requestFocus,
        child: const Text(enterNumberLabel),
      ),
    );
    // Larger text needs more height before the fixed layout fits.
    final scale = MediaQuery.textScalerOf(context).scale(1);
    final compact = compactScanHeight * (scale > 1 ? scale : 1);
    return LayoutBuilder(
      builder: (context, box) => box.maxHeight < compact
          ? SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  title,
                  SizedBox(height: box.maxHeight * 0.6, child: keptBody),
                  if (framed) hint,
                  keptSearch,
                  if (framed) enterNumber,
                ],
              ),
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                title,
                Expanded(child: keptBody),
                if (framed) hint,
                keptSearch,
                if (framed) enterNumber,
              ],
            ),
    );
  }
}
