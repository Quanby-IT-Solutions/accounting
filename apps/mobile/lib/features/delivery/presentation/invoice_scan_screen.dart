import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/delivery/data/invoice_scan.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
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
    final colors = theme.colorScheme;
    final camera = ref.watch(qrCameraProvider);
    final framed = _phase == _Phase.scanning && !_cameraDenied;
    // UIUX-P5: the number search is a panel that never leaves the bottom
    // of the screen (the scan screens of GCash and Maya); without the
    // camera it is the whole screen.
    final search = DecoratedBox(
      decoration: BoxDecoration(
        color: AppSurfaces.cardFill(colors),
        border: Border(top: AppSurfaces.hairline(colors)),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.s16,
          AppSpacing.s8,
          AppSpacing.s16,
          AppSpacing.s16,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            // Always the first child, so the field under it keeps its
            // place (and its focus) when the camera view comes and goes.
            if (framed)
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(
                    'Can’t scan the code?',
                    style: AppTypography.groupLabel(theme),
                  ),
                  TextButton(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                      shape: const StadiumBorder(),
                    ),
                    onPressed: _numberFocus.requestFocus,
                    child: const Text(enterNumberLabel),
                  ),
                ],
              )
            else
              const SizedBox(height: AppSpacing.s8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _number,
                    focusNode: _numberFocus,
                    textInputAction: TextInputAction.search,
                    onSubmitted: (_) => _searchByNumber(),
                    decoration: const InputDecoration(
                      labelText: 'Invoice number',
                      prefixIcon: Icon(Icons.tag),
                      border: OutlineInputBorder(),
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.s8),
                IconButton.filled(
                  tooltip: 'Search invoices',
                  constraints: const BoxConstraints(
                    minWidth: AppSizes.control,
                    minHeight: AppSizes.control,
                  ),
                  onPressed: _searchByNumber,
                  icon: const Icon(Icons.search),
                ),
              ],
            ),
          ],
        ),
      ),
    );

    Widget result(ViewState state, String message) =>
        StateView(state, message: message, onRetry: _again);

    // On the camera picture: light in both themes.
    final onCamera = colors.brightness == Brightness.dark
        ? colors.onSurface
        : colors.surface;
    final body = switch (_phase) {
      _Phase.scanning when _cameraDenied => SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.s24,
          AppSpacing.s24,
          AppSpacing.s24,
          AppSpacing.s16,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            const AppAvatar(icon: Icons.videocam_off_outlined, size: 56),
            const SizedBox(height: AppSpacing.s16),
            Semantics(
              liveRegion: true,
              child: Text(
                cameraDeniedMessage,
                style: theme.textTheme.bodyLarge,
              ),
            ),
          ],
        ),
      ),
      _Phase.scanning => Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.s16,
          AppSpacing.s8,
          AppSpacing.s16,
          AppSpacing.s16,
        ),
        child: ClipRRect(
          borderRadius: AppRadii.heroRadius,
          child: ColoredBox(
            color: colors.surfaceContainerHighest,
            child: Stack(
              fit: StackFit.expand,
              children: [
                Semantics(
                  label:
                      'Camera view. Point it at the QR code on a printed '
                      'invoice.',
                  child: camera(context, _onCode, _onCameraDenied),
                ),
                // Where to hold the code: a rounded frame of four corners.
                IgnorePointer(
                  child: CustomPaint(painter: _ReticlePainter(onCamera)),
                ),
                PositionedDirectional(
                  start: AppSpacing.s16,
                  end: AppSpacing.s16,
                  bottom: AppSpacing.s16,
                  child: Center(
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: colors.scrim.withValues(alpha: 0.7),
                        borderRadius: AppRadii.cardRadius,
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.s16,
                          vertical: AppSpacing.s8,
                        ),
                        child: Text(
                          scanHintText,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: onCamera,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ],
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
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.s16,
        AppSpacing.s16,
        AppSpacing.s16,
        AppSpacing.s4,
      ),
      child: ShellHeading(
        child: Semantics(
          header: true,
          child: Text(
            'Scan invoice QR',
            style: AppTypography.subScreenTitle(theme),
          ),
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
                  keptSearch,
                ],
              ),
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                title,
                Expanded(child: keptBody),
                keptSearch,
              ],
            ),
    );
  }
}

/// The scan frame: the four rounded corners of a square, centred a little
/// above the middle so the hint under it stays clear. Static; nothing
/// animates.
class _ReticlePainter extends CustomPainter {
  const _ReticlePainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final side = (size.shortestSide * 0.62).clamp(96.0, 260.0);
    if (size.width < side || size.height < side) return;
    final rect = Rect.fromCenter(
      center: Offset(size.width / 2, size.height * 0.44),
      width: side,
      height: side,
    );
    const radius = 20.0;
    final arm = side * 0.22;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 4
      ..strokeCap = StrokeCap.round;
    final path = Path()
      // Top left.
      ..moveTo(rect.left, rect.top + arm)
      ..lineTo(rect.left, rect.top + radius)
      ..arcToPoint(
        Offset(rect.left + radius, rect.top),
        radius: const Radius.circular(radius),
      )
      ..lineTo(rect.left + arm, rect.top)
      // Top right.
      ..moveTo(rect.right - arm, rect.top)
      ..lineTo(rect.right - radius, rect.top)
      ..arcToPoint(
        Offset(rect.right, rect.top + radius),
        radius: const Radius.circular(radius),
      )
      ..lineTo(rect.right, rect.top + arm)
      // Bottom right.
      ..moveTo(rect.right, rect.bottom - arm)
      ..lineTo(rect.right, rect.bottom - radius)
      ..arcToPoint(
        Offset(rect.right - radius, rect.bottom),
        radius: const Radius.circular(radius),
      )
      ..lineTo(rect.right - arm, rect.bottom)
      // Bottom left.
      ..moveTo(rect.left + arm, rect.bottom)
      ..lineTo(rect.left + radius, rect.bottom)
      ..arcToPoint(
        Offset(rect.left, rect.bottom - radius),
        radius: const Radius.circular(radius),
      )
      ..lineTo(rect.left, rect.bottom - arm);
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(_ReticlePainter oldDelegate) => oldDelegate.color != color;
}
