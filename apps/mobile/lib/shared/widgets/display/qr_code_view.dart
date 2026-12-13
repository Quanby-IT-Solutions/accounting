import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:qr/qr.dart';

/// A QR code drawn on the phone (QR-1): black modules on a white tile with
/// the four-module quiet zone scanners need, the same in light and dark.
/// [data] is never shown as text, logged or kept; [semanticsLabel] says
/// what the code is for.
class QrCodeView extends StatelessWidget {
  const QrCodeView({
    super.key,
    required this.data,
    required this.semanticsLabel,
    this.size = 220,
  });

  final String data;
  final String semanticsLabel;

  /// The tile's side, quiet zone included.
  final double size;

  @override
  Widget build(BuildContext context) {
    final image = QrImage(
      QrCode.fromData(data: data, errorCorrectLevel: QrErrorCorrectLevel.M),
    );
    return Semantics(
      image: true,
      label: semanticsLabel,
      child: ExcludeSemantics(
        child: Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
            color: BrandColors.white,
            borderRadius: AppRadii.mediumRadius,
            border: Border.fromBorderSide(
              AppSurfaces.hairline(Theme.of(context).colorScheme),
            ),
          ),
          child: CustomPaint(painter: _QrPainter(image)),
        ),
      ),
    );
  }
}

class _QrPainter extends CustomPainter {
  _QrPainter(this.image);

  final QrImage image;

  static const _quiet = 4;

  @override
  void paint(Canvas canvas, Size size) {
    final count = image.moduleCount;
    final cell = size.shortestSide / (count + _quiet * 2);
    final paint = Paint()
      ..color = BrandColors.qrInk
      ..isAntiAlias = false;
    for (var row = 0; row < count; row++) {
      for (var col = 0; col < count; col++) {
        if (!image.isDark(row, col)) continue;
        // A hair wider than the cell, so no seam shows between modules.
        canvas.drawRect(
          Rect.fromLTWH(
            (col + _quiet) * cell,
            (row + _quiet) * cell,
            cell + 0.5,
            cell + 0.5,
          ),
          paint,
        );
      }
    }
  }

  @override
  bool shouldRepaint(_QrPainter oldDelegate) => oldDelegate.image != image;
}
