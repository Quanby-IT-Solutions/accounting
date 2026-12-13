import 'package:flutter/material.dart';

/// An identifier (an invoice number, a serial, a reference) on one line
/// (UIUX-P5): never broken in the middle and never cut short. When the
/// line is too narrow the whole text is scaled down instead (UX-002).
class IdentifierText extends StatelessWidget {
  const IdentifierText(
    this.text, {
    super.key,
    this.style,
    this.alignment = AlignmentDirectional.centerStart,
  });

  final String text;
  final TextStyle? style;
  final AlignmentGeometry alignment;

  @override
  Widget build(BuildContext context) => FittedBox(
    fit: BoxFit.scaleDown,
    alignment: alignment,
    child: Text(
      text,
      softWrap: false,
      style: (style ?? DefaultTextStyle.of(context).style).copyWith(
        fontFeatures: const [FontFeature.tabularFigures()],
      ),
    ),
  );
}
