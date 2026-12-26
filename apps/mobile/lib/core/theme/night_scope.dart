import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/system_bars.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';

/// The night look of the entry screens: [FlexThemeConfig.night] on the
/// forest canvas with its glow. [child] is a whole page, so dialogs and
/// sheets opened from it share the theme.
class NightScope extends StatelessWidget {
  const NightScope({super.key, this.onlyInDark = false, required this.child});

  /// For a screen of the signed-in app: a user in the light mode keeps it.
  final bool onlyInDark;

  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (onlyInDark && Theme.of(context).brightness == Brightness.light) {
      return child;
    }
    final colors = BrandColors.night;
    return Theme(
      data: FlexThemeConfig.night(),
      child: AnnotatedRegion<SystemUiOverlayStyle>(
        value: systemBarsOn(colors.surface, colors.brightness),
        // Opaque: a page under this one never shows through.
        child: DecoratedBox(
          decoration: BoxDecoration(
            gradient: RadialGradient(
              center: Alignment.topRight,
              radius: 1.1,
              colors: [BrandColors.nightGlow, colors.surface],
            ),
          ),
          child: child,
        ),
      ),
    );
  }
}
