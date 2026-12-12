import 'package:flutter/material.dart';
import '../../core/theme/app_styles.dart';

/// The one card style (UI/UX spec 1.2, C10): flat `surfaceContainer`,
/// radius 22, no shadow. A tappable card darkens to
/// `surfaceContainerHigh` while pressed.
class AppCard extends StatefulWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry margin;

  const AppCard({
    super.key,
    required this.child,
    this.padding = EdgeInsets.zero,
    this.onTap,
    this.margin = EdgeInsets.zero,
  });

  @override
  State<AppCard> createState() => _AppCardState();
}

class _AppCardState extends State<AppCard> {
  bool _isPressed = false;

  void _handleTapDown(TapDownDetails details) {
    if (widget.onTap != null) setState(() => _isPressed = true);
  }

  void _handleTapUp(TapUpDetails details) {
    if (widget.onTap != null) setState(() => _isPressed = false);
  }

  void _handleTapCancel() {
    if (widget.onTap != null) setState(() => _isPressed = false);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isTappable = widget.onTap != null;

    Widget content = AnimatedContainer(
      duration: AppMotion.of(context, AppMotion.durationFast),
      curve: AppMotion.enterCurve,
      margin: widget.margin,
      decoration: BoxDecoration(
        color: _isPressed
            ? theme.colorScheme.surfaceContainerHigh
            : theme.colorScheme.surfaceContainer,
        borderRadius: AppRadii.cardRadius,
      ),
      child: ClipRRect(
        borderRadius: AppRadii.cardRadius,
        child: Padding(padding: widget.padding, child: widget.child),
      ),
    );

    if (isTappable) {
      return GestureDetector(
        onTapDown: _handleTapDown,
        onTapUp: _handleTapUp,
        onTapCancel: _handleTapCancel,
        onTap: widget.onTap,
        child: content,
      );
    }

    return content;
  }
}
