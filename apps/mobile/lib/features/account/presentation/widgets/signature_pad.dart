import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/account/data/account_image.dart';

/// The stroke width on screen; the export scales it with the drawing.
const _strokeWidth = 2.5;

/// The web canvas is 900 px wide (`signature-field.tsx`).
const _exportWidth = 900.0;

void _paintStrokes(Canvas canvas, List<List<Offset>> strokes) {
  final pen = Paint()
    ..color = BrandColors.qrInk
    ..strokeWidth = _strokeWidth
    ..strokeCap = StrokeCap.round
    ..strokeJoin = StrokeJoin.round
    ..style = PaintingStyle.stroke;
  for (final stroke in strokes) {
    if (stroke.length == 1) {
      canvas.drawCircle(
        stroke.first,
        _strokeWidth / 2,
        Paint()..color = BrandColors.qrInk,
      );
      continue;
    }
    final path = Path()..moveTo(stroke.first.dx, stroke.first.dy);
    for (final point in stroke.skip(1)) {
      path.lineTo(point.dx, point.dy);
    }
    canvas.drawPath(path, pen);
  }
}

/// [strokes], drawn on a pad of [size], as the web saves a drawing: a PNG of
/// black strokes on a transparent ground.
Future<PreparedImage> renderSignature(
  List<List<Offset>> strokes,
  Size size,
) async {
  final scale = _exportWidth / size.width;
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder)..scale(scale);
  _paintStrokes(canvas, strokes);
  final picture = recorder.endRecording();
  final image = await picture.toImage(
    _exportWidth.round(),
    (size.height * scale).round(),
  );
  final png = await image.toByteData(format: ui.ImageByteFormat.png);
  picture.dispose();
  image.dispose();
  return PreparedImage(
    bytes: png!.buffer.asUint8List(png.offsetInBytes, png.lengthInBytes),
    type: AccountImageType.png,
  );
}

/// RON-318: draw a signature with a finger, as on the web's canvas. Pops the
/// drawing as a PNG, or nothing when backed out.
class SignaturePadScreen extends StatefulWidget {
  const SignaturePadScreen({super.key});

  @override
  State<SignaturePadScreen> createState() => _SignaturePadScreenState();
}

class _SignaturePadScreenState extends State<SignaturePadScreen> {
  final _strokes = <List<Offset>>[];
  Size _size = Size.zero;

  /// The finger that draws; a second one is ignored.
  int? _pointer;
  bool _busy = false;

  Offset _clamp(Offset point) =>
      Offset(point.dx.clamp(0, _size.width), point.dy.clamp(0, _size.height));

  Future<void> _use() async {
    setState(() => _busy = true);
    final image = await renderSignature(_strokes, _size);
    if (mounted) Navigator.of(context).pop(image);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Draw signature')),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: Center(
                  child: AspectRatio(
                    aspectRatio: 2,
                    child: LayoutBuilder(
                      builder: (context, box) {
                        _size = box.biggest;
                        return Semantics(
                          label: 'Signature drawing area',
                          child: Listener(
                            key: const ValueKey('signature-pad'),
                            behavior: HitTestBehavior.opaque,
                            onPointerDown: (event) {
                              if (_pointer != null || _busy) return;
                              _pointer = event.pointer;
                              setState(
                                () =>
                                    _strokes.add([_clamp(event.localPosition)]),
                              );
                            },
                            onPointerMove: (event) {
                              if (event.pointer != _pointer) return;
                              setState(
                                () => _strokes.last.add(
                                  _clamp(event.localPosition),
                                ),
                              );
                            },
                            onPointerUp: (_) => _pointer = null,
                            onPointerCancel: (_) => _pointer = null,
                            child: DecoratedBox(
                              decoration: BoxDecoration(
                                // Black ink needs a light ground in both
                                // themes.
                                color: BrandColors.white,
                                border: Border.all(
                                  color: theme.colorScheme.outline,
                                ),
                              ),
                              child: CustomPaint(
                                painter: _SignaturePainter(_strokes),
                                size: Size.infinite,
                              ),
                            ),
                          ),
                        );
                      },
                    ),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.s12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _strokes.isEmpty || _busy
                          ? null
                          : () => setState(_strokes.clear),
                      child: const Text('Clear'),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.s12),
                  Expanded(
                    flex: 2,
                    child: FilledButton(
                      onPressed: _strokes.isEmpty || _busy ? null : _use,
                      child: const Text('Use signature'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SignaturePainter extends CustomPainter {
  _SignaturePainter(this.strokes);

  final List<List<Offset>> strokes;

  @override
  void paint(Canvas canvas, Size size) => _paintStrokes(canvas, strokes);

  // The same list grows in place, so every rebuild paints again.
  @override
  bool shouldRepaint(_SignaturePainter oldDelegate) => true;
}
