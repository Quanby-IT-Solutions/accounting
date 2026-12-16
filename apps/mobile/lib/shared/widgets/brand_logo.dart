import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Which lockup [BrandLogo] draws.
enum BrandLogoLayout {
  /// Receipt icon and wordmark side by side. The first choice.
  horizontal,

  /// The receipt icon alone.
  icon,
}

/// The invoices.ph logo (BRAND-1, brand guidelines 01 to 03 and 07).
///
/// - Always one of the supplied logo files, never text set in a typeface.
/// - Full colour on a light theme, the reversed version on a dark one.
/// - Never stretched: the box has the artwork's aspect ratio.
/// - Keeps the clear space of half the receipt width (½ R) on every side.
/// - Never smaller than the minimum screen size; an icon under 24 px is the
///   simplified one from the favicon set.
/// - No shadow, tilt, tint or other effect. The one motion is [wave], for the
///   loading screen only.
///
/// Screen readers get one node, "invoices.ph". Place nothing, and no red
/// error message, inside the clear space.
class BrandLogo extends StatelessWidget {
  const BrandLogo({
    super.key,
    this.layout = BrandLogoLayout.horizontal,
    this.width,
    this.header = false,
    this.wave = false,
  });

  /// The name, always lower case and with the "s".
  static const String name = 'invoices.ph';

  /// Minimum on-screen widths of the artwork (guidelines 03).
  static const double minHorizontalWidth = 120;
  static const double minIconWidth = 16;

  /// Under this width the icon is the simplified favicon drawing.
  static const double simplifiedIconBelow = 24;

  static const double defaultHorizontalWidth = 200;
  static const double defaultIconWidth = 56;

  final BrandLogoLayout layout;

  /// Width of the artwork itself in logical pixels, without its clear
  /// space. Raised to the layout's minimum when smaller.
  final double? width;

  /// Marks the logo as the screen's heading for screen readers.
  final bool header;

  /// Lifts the letters one after the other, like the web's loading screen
  /// (`invoices-ph-loader.svg`). Horizontal layout only; the logo stays still
  /// under reduced motion.
  final bool wave;

  /// The size the widget takes, clear space included.
  static Size sizeFor(BrandLogoLayout layout, {double? width}) =>
      _geometry(layout, width).outer;

  static _Geometry _geometry(BrandLogoLayout layout, double? width) {
    switch (layout) {
      case BrandLogoLayout.horizontal:
        return _Geometry(
          art: _horizontal,
          width: math.max(width ?? defaultHorizontalWidth, minHorizontalWidth),
        );
      case BrandLogoLayout.icon:
        final w = math.max(width ?? defaultIconWidth, minIconWidth);
        return _Geometry(
          art: w < simplifiedIconBelow ? _iconSmall : _icon,
          width: w,
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final g = _geometry(layout, width);
    final image = Image.asset(
      g.art.asset(dark: dark),
      fit: BoxFit.contain,
      filterQuality: FilterQuality.medium,
      excludeFromSemantics: true,
    );
    final waves =
        wave &&
        layout == BrandLogoLayout.horizontal &&
        !AppMotion.reduced(context);
    return Semantics(
      container: true,
      image: true,
      header: header,
      label: name,
      excludeSemantics: true,
      child: Padding(
        padding: EdgeInsets.all(g.padding),
        child: SizedBox.fromSize(
          size: g.image,
          child: waves ? _LetterWave(image: image) : image,
        ),
      ),
    );
  }
}

/// The web loader's wave over the horizontal logo file: each letter rises
/// 5 units and settles, 75 ms after the one before it, every 1.65 s. The
/// receipt stays still. The file is cut in the empty gaps between letters.
class _LetterWave extends StatefulWidget {
  const _LetterWave({required this.image});

  final Widget image;

  @override
  State<_LetterWave> createState() => _LetterWaveState();
}

class _LetterWaveState extends State<_LetterWave>
    with SingleTickerProviderStateMixin {
  static const _fileWidth = 225.935;
  static const _lift = 5.0;
  static const _period = Duration(milliseconds: 1650);
  static const _stagger = 75 / 1650;

  /// The middle of each gap, in the file's units: after the receipt, then
  /// after every letter of "invoices.ph".
  static const _cuts = [
    0.0, 51.8, 64.5, 82.4, 100.1, 117.4, 124.4, //
    141.2, 158.3, 172.7, 180.7, 199.4, _fileWidth,
  ];

  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: _period,
  )..repeat();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  /// How far letter [step] is raised, 0 to 1: up until 18 % of the period,
  /// down until 36 %, then still.
  double _raised(int step) {
    final t = (_controller.value - step * _stagger) % 1.0;
    if (t >= 0.36) return 0;
    return Curves.easeInOut.transform(t < 0.18 ? t / 0.18 : 2 - t / 0.18);
  }

  Widget _slice(int index) => ClipRect(
    clipper: _SliceClipper(
      _cuts[index] / _fileWidth,
      _cuts[index + 1] / _fileWidth,
    ),
    child: widget.image,
  );

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final lift = _lift * constraints.maxWidth / _fileWidth;
      return Stack(
        fit: StackFit.expand,
        clipBehavior: Clip.none,
        children: [
          _slice(0),
          for (var i = 1; i < _cuts.length - 1; i++)
            AnimatedBuilder(
              animation: _controller,
              builder: (context, child) => Transform.translate(
                offset: Offset(0, -lift * _raised(i - 1)),
                child: child,
              ),
              child: _slice(i),
            ),
        ],
      );
    },
  );
}

/// Keeps the part of the file between two fractions of its width.
class _SliceClipper extends CustomClipper<Rect> {
  const _SliceClipper(this.from, this.to);

  final double from;
  final double to;

  @override
  Rect getClip(Size size) =>
      Rect.fromLTRB(size.width * from, 0, size.width * to, size.height);

  @override
  bool shouldReclip(_SliceClipper old) => old.from != from || old.to != to;
}

/// One logo file: its pixel proportions and where the artwork sits in it.
/// The kit's files carry a margin of 10 units around the artwork.
class _Art {
  const _Art({
    required this.full,
    required this.reversed,
    required this.aspect,
    required this.artFraction,
    required this.receiptFraction,
  });

  final String full;
  final String reversed;

  /// File width / height.
  final double aspect;

  /// Artwork width / file width.
  final double artFraction;

  /// Receipt width (R) / file width.
  final double receiptFraction;

  String asset({required bool dark}) => dark ? reversed : full;
}

// Proportions from the kit's SVG view boxes: 225.935 x 68.870 with a
// 35.240 wide receipt (horizontal) and 90.840 x 118.240 with a 70.840 wide
// receipt (icon), both with a margin of 10 on every side.
const _horizontal = _Art(
  full: 'assets/brand/logo_horizontal_full.png',
  reversed: 'assets/brand/logo_horizontal_reversed.png',
  aspect: 1600 / 488,
  artFraction: 205.935 / 225.935,
  receiptFraction: 35.240 / 225.935,
);
const _icon = _Art(
  full: 'assets/brand/logo_icon_full.png',
  reversed: 'assets/brand/logo_icon_reversed.png',
  aspect: 800 / 1041,
  artFraction: 70.840 / 90.840,
  receiptFraction: 70.840 / 90.840,
);

/// The simplified forest tile (favicon-16): one file for light and dark,
/// no margin, and the tile is the receipt width.
const _iconSmall = _Art(
  full: 'assets/brand/logo_icon_small.png',
  reversed: 'assets/brand/logo_icon_small.png',
  aspect: 1,
  artFraction: 1,
  receiptFraction: 1,
);

class _Geometry {
  _Geometry({required this.art, required this.width});

  final _Art art;

  /// Artwork width.
  final double width;

  double get _fileWidth => width / art.artFraction;

  /// The box the file is drawn in.
  Size get image => Size(_fileWidth, _fileWidth / art.aspect);

  /// What must be added around the file so the artwork has ½ R clear.
  double get padding {
    final clear = _fileWidth * art.receiptFraction / 2;
    final builtIn = _fileWidth * (1 - art.artFraction) / 2;
    return math.max(0, clear - builtIn);
  }

  Size get outer => Size(image.width + 2 * padding, image.height + 2 * padding);
}
