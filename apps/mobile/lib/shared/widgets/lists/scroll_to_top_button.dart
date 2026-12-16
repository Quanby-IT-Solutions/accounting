import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// A small "Back to top" button for long lists (list UX spec, section 3.3).
/// It appears once [controller] is scrolled past [threshold] (about 1.5
/// screens) and scrolls back in 300 ms, or at once when reduced motion is
/// on. Place it with [ScrollToTopButton.overlay] inside the screen body.
class ScrollToTopButton extends StatefulWidget {
  const ScrollToTopButton({
    super.key,
    required this.controller,
    this.threshold = 700,
  });

  final ScrollController controller;
  final double threshold;

  /// [list] with the button 16 dp from its bottom-right corner, or above a
  /// floating action [above] high.
  static Widget overlay({
    required ScrollController controller,
    required Widget list,
    double above = 0,
  }) => Stack(
    children: [
      Positioned.fill(child: list),
      PositionedDirectional(
        end: 16,
        bottom: 16,
        // Above the floating pill where the list runs under it.
        child: Builder(
          builder: (context) => Padding(
            padding: EdgeInsets.only(
              bottom: MediaQuery.paddingOf(context).bottom + above,
            ),
            child: ScrollToTopButton(controller: controller),
          ),
        ),
      ),
    ],
  );

  @override
  State<ScrollToTopButton> createState() => _ScrollToTopButtonState();
}

class _ScrollToTopButtonState extends State<ScrollToTopButton> {
  bool _visible = false;

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_update);
  }

  @override
  void didUpdateWidget(ScrollToTopButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(_update);
      widget.controller.addListener(_update);
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_update);
    super.dispose();
  }

  void _update() {
    final c = widget.controller;
    final visible =
        c.hasClients && c.positions.length == 1 && c.offset > widget.threshold;
    if (visible != _visible) setState(() => _visible = visible);
  }

  void _toTop() {
    final c = widget.controller;
    if (!c.hasClients) return;
    if (MediaQuery.maybeDisableAnimationsOf(context) ?? false) {
      c.jumpTo(0);
    } else {
      c.animateTo(
        0,
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOut,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!_visible) return const SizedBox.shrink();
    final colors = Theme.of(context).colorScheme;
    // UIUX-P5: a round chip of the page's colour on a hairline, lifted just
    // enough to sit over the rows.
    return FloatingActionButton.small(
      heroTag: null,
      tooltip: 'Back to top',
      onPressed: _toTop,
      elevation: 2,
      highlightElevation: 2,
      backgroundColor: colors.brightness == Brightness.dark
          ? colors.surfaceContainerHigh
          : colors.surface,
      foregroundColor: colors.onSurface,
      shape: CircleBorder(side: AppSurfaces.hairline(colors)),
      child: const Icon(Icons.arrow_upward, size: 20),
    );
  }
}
