// The start screen and the wait after sign-in are one loader: the reversed
// logo on black, with the phone's bars black too.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/core/theme/system_bars.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/shared/widgets/profile_check_view.dart';

void main() {
  for (final size in const [Size(360, 640), Size(1280, 800)]) {
    testWidgets('the wait after sign-in fills $size with the logo on black', (
      tester,
    ) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: FlexThemeConfig.light(FlexThemeConfig.defaultColorScheme),
          home: const ProfileCheckView(),
        ),
      );
      await tester.pump(const Duration(milliseconds: 300));
      expect(tester.widget<BrandLogo>(find.byType(BrandLogo)).wave, isTrue);
      expect(tester.getSize(find.byType(ProfileCheckView)), size);
      expect(
        find.descendant(
          of: find.byType(ProfileCheckView),
          matching: find.byWidgetPredicate(
            (w) => w is Material && w.color == BrandColors.launchBlack,
          ),
        ),
        findsOneWidget,
      );
      final bars = tester
          .widget<AnnotatedRegion<SystemUiOverlayStyle>>(
            find.descendant(
              of: find.byType(ProfileCheckView),
              matching: find.byType(AnnotatedRegion<SystemUiOverlayStyle>),
            ),
          )
          .value;
      expect(bars.systemNavigationBarColor, BrandColors.launchBlack);
      expect(bars.systemNavigationBarContrastEnforced, isFalse);
      expect(tester.takeException(), isNull);
    });
  }

  test('bar icons contrast with the page', () {
    final light = systemBarsOn(BrandColors.white, Brightness.light);
    expect(light.statusBarIconBrightness, Brightness.dark);
    expect(light.systemNavigationBarIconBrightness, Brightness.dark);
    final dark = systemBarsOn(BrandColors.launchBlack, Brightness.dark);
    expect(dark.statusBarIconBrightness, Brightness.light);
    expect(dark.systemNavigationBarIconBrightness, Brightness.light);
  });
}
