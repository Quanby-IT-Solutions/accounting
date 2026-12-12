// BRAND-1: the invoices.ph brand kit on the app. One group per item of the
// ticket: (a) palette roles, (b) contrast, (c) fonts, (d) sign-in header,
// (e) app name, (f) launcher and launch files, (g) BrandLogo.
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/brand_typography.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/core/theme/theme_provider.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _forest = Color(0xFF0B3C2F);
const _verified = Color(0xFF0FAA68);
const _signal = Color(0xFF3EDC99);
const _sage = Color(0xFF5BAE8A);
const _white = Color(0xFFFFFFFF);

/// WCAG 2 relative luminance and contrast ratio, computed here.
double _luminance(Color c) {
  double channel(double v) =>
      v <= 0.04045 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

double _contrast(Color a, Color b) {
  final la = _luminance(a);
  final lb = _luminance(b);
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

List<Color> _surfaces(ColorScheme s) => [
  s.surface,
  s.surfaceDim,
  s.surfaceBright,
  s.surfaceContainerLowest,
  s.surfaceContainerLow,
  s.surfaceContainer,
  s.surfaceContainerHigh,
  s.surfaceContainerHighest,
];

/// Every text-on-background pair of a scheme, by name.
Map<String, (Color, Color)> _textPairs(ColorScheme s) => {
  'onPrimary on primary': (s.onPrimary, s.primary),
  'onPrimaryContainer on primaryContainer': (
    s.onPrimaryContainer,
    s.primaryContainer,
  ),
  'onSecondary on secondary': (s.onSecondary, s.secondary),
  'onSecondaryContainer on secondaryContainer': (
    s.onSecondaryContainer,
    s.secondaryContainer,
  ),
  'onTertiary on tertiary': (s.onTertiary, s.tertiary),
  'onTertiaryContainer on tertiaryContainer': (
    s.onTertiaryContainer,
    s.tertiaryContainer,
  ),
  'onError on error': (s.onError, s.error),
  'onErrorContainer on errorContainer': (s.onErrorContainer, s.errorContainer),
  'onInverseSurface on inverseSurface': (s.onInverseSurface, s.inverseSurface),
  for (final (i, surface) in _surfaces(s).indexed) ...{
    'onSurface on surface #$i': (s.onSurface, surface),
    'onSurfaceVariant on surface #$i': (s.onSurfaceVariant, surface),
    // The roles the app uses as text or icon colour on a surface.
    'primary on surface #$i': (s.primary, surface),
    'error on surface #$i': (s.error, surface),
  },
};

// Line endings and separators normalised, so a Windows checkout reads the same.
String _read(String path) =>
    File(path).readAsStringSync().replaceAll('\r\n', '\n');

/// The one file allowed to name colour values.
bool _isPalette(File file) =>
    file.uri.path.endsWith('core/theme/brand_colors.dart');

Iterable<File> _libSources() => Directory('lib')
    .listSync(recursive: true)
    .whereType<File>()
    .where((f) => f.path.endsWith('.dart') && !f.path.endsWith('.g.dart'));

/// The tables of a TrueType file: tag to offset.
Map<String, int> _fontTables(Uint8List bytes) {
  final data = ByteData.sublistView(bytes);
  final count = data.getUint16(4);
  return {
    for (var i = 0; i < count; i++)
      String.fromCharCodes(bytes.sublist(12 + i * 16, 16 + i * 16)): data
          .getUint32(12 + i * 16 + 8),
  };
}

/// The `fonts:` entries of pubspec.yaml: (family, asset, weight).
List<(String, String, int)> _pubspecFonts() {
  final out = <(String, String, int)>[];
  String? family;
  String? asset;
  for (final line in _read('pubspec.yaml').split('\n')) {
    final f = RegExp(r'^\s+- family:\s*(\S+)').firstMatch(line);
    final a = RegExp(r'^\s+- asset:\s*(\S+)').firstMatch(line);
    final w = RegExp(r'^\s+weight:\s*(\d+)').firstMatch(line);
    if (f != null) family = f.group(1);
    if (a != null) asset = a.group(1);
    if (w != null) out.add((family!, asset!, int.parse(w.group(1)!)));
  }
  return out;
}

/// PNG header facts: width, height and whether the file carries alpha.
({int width, int height, bool alpha}) _png(String path) {
  final bytes = File(path).readAsBytesSync();
  final data = ByteData.sublistView(bytes);
  expect(bytes.sublist(1, 4), 'PNG'.codeUnits, reason: path);
  final colourType = bytes[25];
  final hasTrns = String.fromCharCodes(bytes).contains('tRNS');
  return (
    width: data.getUint32(16),
    height: data.getUint32(20),
    alpha: colourType == 4 || colourType == 6 || hasTrns,
  );
}

class _NoSession implements AuthRepository {
  @override
  Future<SessionModel?> getSession() async => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> _pump(
  WidgetTester tester,
  Widget home, {
  required bool dark,
  Size size = const Size(390, 844),
  double scale = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [authRepositoryProvider.overrideWithValue(_NoSession())],
      child: MaterialApp(
        theme: FlexThemeConfig.light(FlexThemeConfig.defaultColorScheme),
        darkTheme: FlexThemeConfig.dark(FlexThemeConfig.defaultColorScheme),
        themeMode: dark ? ThemeMode.dark : ThemeMode.light,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: home,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

String _logoAsset(WidgetTester tester) {
  final image = tester.widget<Image>(
    find.descendant(of: find.byType(BrandLogo), matching: find.byType(Image)),
  );
  return (image.image as AssetImage).assetName;
}

void main() {
  final light = FlexThemeConfig.light(AppColorScheme.brand);
  final dark = FlexThemeConfig.dark(AppColorScheme.brand);

  group('BRAND-1 (a) palette roles', () {
    test(
      'brand is the default, and the fallback for an unknown value',
      () async {
        expect(FlexThemeConfig.defaultColorScheme, AppColorScheme.brand);
        expect(ThemeState.defaults().colorScheme, AppColorScheme.brand);

        SharedPreferences.setMockInitialValues({'color_scheme': 'teal'});
        final storage = ThemeStorageService(
          await SharedPreferences.getInstance(),
        );
        expect(storage.getColorScheme(), AppColorScheme.brand);
        // The other schemes stay selectable.
        expect(AppColorScheme.values, contains(AppColorScheme.blue));
      },
    );

    /// The surface steps, hairline, input border and text of a scheme.
    List<Color> neutrals(ColorScheme s) => [
      ..._surfaces(s),
      s.outline,
      s.outlineVariant,
      s.onSurface,
      s.onSurfaceVariant,
      s.inverseSurface,
      s.onInverseSurface,
    ];

    test('light: the exact neutral values reach the theme', () {
      final s = light.colorScheme;
      expect(s, BrandColors.light);
      expect(s.brightness, Brightness.light);
      expect(neutrals(s), const [
        _white,
        Color(0xFFE1E3E7),
        _white,
        _white,
        Color(0xFFF9FAFB),
        Color(0xFFF4F5F7),
        Color(0xFFECEEF1),
        Color(0xFFE5E7EB),
        Color(0xFF6B7280),
        Color(0xFFE5E7EB),
        Color(0xFF111827),
        Color(0xFF4B5563),
        Color(0xFF1F2937),
        Color(0xFFF3F4F6),
      ]);
      expect(s.primary, _forest);
      expect(s.onPrimary, _white);
      for (final (fill, on) in [
        (s.primaryContainer, s.onPrimaryContainer),
        (s.secondaryContainer, s.onSecondaryContainer),
        (s.tertiaryContainer, s.onTertiaryContainer),
      ]) {
        expect(fill, const Color(0xFFE5E7EB));
        expect(on, const Color(0xFF111827));
      }
      expect(s.secondary, const Color(0xFF374151));
      expect(s.tertiary, s.secondary);
      expect(s.error, const Color(0xFFBA1A1A));
      expect(s.surfaceTint.a, 0);
      expect(light.scaffoldBackgroundColor, _white);
      expect(light.appBarTheme.backgroundColor, _white);
    });

    test('dark: the exact neutral values reach the theme', () {
      final s = dark.colorScheme;
      const canvas = Color(0xFF0F1115);
      expect(s, BrandColors.dark);
      expect(s.brightness, Brightness.dark);
      expect(neutrals(s), const [
        canvas,
        canvas,
        Color(0xFF2A2F38),
        Color(0xFF0B0D10),
        Color(0xFF14171B),
        Color(0xFF181B20),
        Color(0xFF22262E),
        Color(0xFF2A2F38),
        Color(0xFF747B89),
        Color(0xFF2C313A),
        Color(0xFFF3F4F6),
        Color(0xFF9CA3AF),
        Color(0xFFE5E7EB),
        Color(0xFF111827),
      ]);
      expect(s.primary, _sage);
      expect(s.primary, isNot(_signal));
      expect(s.onPrimary, canvas);
      expect(_contrast(s.onPrimary, s.primary), greaterThanOrEqualTo(4.5));
      expect(_contrast(s.primary, canvas), greaterThanOrEqualTo(4.5));
      for (final (fill, on) in [
        (s.primaryContainer, s.onPrimaryContainer),
        (s.secondaryContainer, s.onSecondaryContainer),
        (s.tertiaryContainer, s.onTertiaryContainer),
      ]) {
        expect(fill, const Color(0xFF2A2F38));
        expect(on, const Color(0xFFF3F4F6));
      }
      expect(s.secondary, const Color(0xFFC4C9D0));
      expect(s.tertiary, s.secondary);
      expect(s.error, const Color(0xFFFFB4AB));
      expect(s.surfaceTint.a, 0);
      expect(dark.scaffoldBackgroundColor, canvas);
      expect(dark.appBarTheme.backgroundColor, canvas);
    });

    test('no neutral or container has a green bias', () {
      for (final s in [BrandColors.light, BrandColors.dark]) {
        for (final c in [
          ...neutrals(s),
          s.primaryContainer,
          s.secondaryContainer,
          s.tertiaryContainer,
          s.secondary,
          s.tertiary,
        ]) {
          expect(c.g, lessThanOrEqualTo(math.max(c.r, c.b)), reason: '$c');
        }
      }
      final d = BrandColors.dark;
      final steps = [
        d.surfaceContainerLowest,
        d.surface,
        d.surfaceContainerLow,
        d.surfaceContainer,
        d.surfaceContainerHigh,
        d.surfaceContainerHighest,
        d.surfaceBright,
      ].map(_luminance).toList();
      expect(steps, [...steps]..sort(), reason: 'each step is lighter');
    });

    test('the tab indicator is a light tint and other accents are ink', () {
      for (final theme in [light, dark]) {
        final s = theme.colorScheme;
        final indicator = theme.navigationBarTheme.indicatorColor!;
        expect(indicator.a, inInclusiveRange(0.1, 0.2));
        expect(indicator.withValues(alpha: 1), s.primary);
        final icons = theme.navigationBarTheme.iconTheme!;
        final selected = icons.resolve({WidgetState.selected})!.color!;
        final inactive = icons.resolve({})!.color!;
        expect(selected, s.primary);
        expect(inactive, s.onSurfaceVariant);
        final pill = Color.alphaBlend(indicator, s.surfaceContainer);
        expect(_contrast(selected, pill), greaterThanOrEqualTo(3));
        for (final style in [
          theme.textButtonTheme.style!,
          theme.outlinedButtonTheme.style!,
        ]) {
          expect(style.foregroundColor!.resolve({}), s.onSurface);
        }
        expect(theme.listTileTheme.selectedColor, s.onSurface);
        expect(BrandColors.accentInk(s), s.onSurface);
      }
      // The other schemes keep their own accent.
      final blue = FlexThemeConfig.light(AppColorScheme.blue).colorScheme;
      expect(BrandColors.accentInk(blue), blue.primary);
      expect(BrandColors.hero(blue), (blue.primary, blue.onPrimary));
    });

    test('the dark hero is the deep forest, with legible ink', () {
      final (fill, ink) = BrandColors.hero(BrandColors.dark);
      expect(fill, _forest);
      expect(_contrast(ink, fill), greaterThanOrEqualTo(4.5));
      expect(BrandColors.hero(BrandColors.light), (_forest, _white));
    });

    test('no colour value is written in lib/ outside the palette file', () {
      final hex = RegExp(r'Color(\.fromARGB|\.fromRGBO)?\(\s*(0x|\d)');
      final named = RegExp(r'\bColors\.(?!transparent\b)[a-z]\w*');
      for (final file in _libSources()) {
        if (_isPalette(file)) continue;
        final code = file.readAsStringSync();
        expect(hex.hasMatch(code), isFalse, reason: file.path);
        expect(named.hasMatch(code), isFalse, reason: file.path);
      }
    });
  });

  group('BRAND-1 (b) contrast', () {
    for (final (name, scheme) in [
      ('light', BrandColors.light),
      ('dark', BrandColors.dark),
    ]) {
      test('$name: every text pair is at least 4.5:1', () {
        _textPairs(scheme).forEach((pair, colors) {
          expect(
            _contrast(colors.$1, colors.$2),
            greaterThanOrEqualTo(4.5),
            reason: '$name: $pair',
          );
        });
      });

      test('$name: the outline is at least 3:1 on every surface', () {
        for (final (i, surface) in _surfaces(scheme).indexed) {
          expect(
            _contrast(scheme.outline, surface),
            greaterThanOrEqualTo(3),
            reason: '$name: outline on surface #$i',
          );
        }
      });
    }

    test(
      'the guidelines’ ratios hold, and verified green never takes white',
      () {
        expect(_contrast(_white, _forest), closeTo(12.3, 0.1));
        expect(_contrast(_verified, _white), closeTo(3.0, 0.1));
        expect(_contrast(_white, _verified), lessThan(4.5));
        for (final s in [BrandColors.light, BrandColors.dark]) {
          for (final (on, bg) in [
            (s.onSecondary, s.secondary),
            (s.onTertiary, s.tertiary),
          ]) {
            if (bg == _verified) expect(on, isNot(_white));
          }
        }
      },
    );

    test('nothing in lib/ uses secondary or tertiary as a colour', () {
      // 3.0:1 on white: graphics and large text only. The app has neither
      // today, so any use is a small-text use.
      final use = RegExp(r'\.(secondary|tertiary)\b(?!\s*:)');
      for (final file in _libSources()) {
        if (_isPalette(file)) continue;
        expect(
          use.hasMatch(file.readAsStringSync()),
          isFalse,
          reason: file.path,
        );
      }
    });
  });

  group('BRAND-1 (c) typography', () {
    test('Parkinsans Bold headings, Inter for everything else', () {
      for (final theme in [light, dark]) {
        final t = theme.textTheme;
        for (final heading in [
          t.displayLarge,
          t.displayMedium,
          t.displaySmall,
          t.headlineLarge,
          t.headlineMedium,
          t.headlineSmall,
          t.titleLarge,
          AppTypography.screenTitle(theme),
          AppTypography.sectionTitle(theme),
          AppTypography.subScreenTitle(theme),
        ]) {
          expect(heading!.fontFamily, 'Parkinsans');
          expect(heading.fontWeight, FontWeight.w700);
          expect(heading.fontFamilyFallback, ['Inter']);
        }
        for (final body in [
          t.titleMedium,
          t.titleSmall,
          t.bodyLarge,
          t.bodyMedium,
          t.bodySmall,
          t.labelLarge,
          t.labelMedium,
          t.labelSmall,
          AppTypography.rowTitle(theme),
          AppTypography.helper(theme),
          AppTypography.kicker(theme),
        ]) {
          expect(body!.fontFamily, 'Inter');
        }
        for (final money in [
          AppTypography.moneyHero(theme),
          AppTypography.moneyKpi(theme),
          AppTypography.moneyRow(theme),
        ]) {
          expect(money.fontFamily, 'Inter');
          expect(money.fontFamilyFallback, isEmpty);
          expect(money.fontFeatures, const [FontFeature.tabularFigures()]);
        }
      }
    });

    test('the brand scale sits on the Material roles', () {
      void expectScale(TextStyle? style, double size, double line) {
        expect(style!.fontSize, size);
        expect(style.fontSize! * style.height!, closeTo(line, 0.001));
      }

      final t = light.textTheme;
      expectScale(t.displaySmall, 40, 48);
      expectScale(t.headlineMedium, 28, 36);
      expectScale(t.titleLarge, 20, 28);
      expectScale(t.bodyLarge, 16, 24);
      expectScale(t.bodySmall, 13, 20);
      expectScale(t.labelSmall, 11, 16);
      // Sizes the screens already had.
      expect(AppTypography.screenTitle(light).fontSize, 28);
      expect(AppTypography.sectionTitle(light).fontSize, 19);
      expect(AppTypography.screenTitleEmphasis, FontWeight.w700);
    });

    test('pubspec declares only static TTFs that exist, at their weight', () {
      final fonts = _pubspecFonts();
      expect(fonts.map((f) => (f.$1, f.$3)).toSet(), {
        ('Inter', 400),
        ('Inter', 500),
        ('Inter', 600),
        ('Inter', 700),
        ('Parkinsans', 700),
      });
      for (final (family, asset, weight) in fonts) {
        expect(asset, endsWith('.ttf'));
        expect(asset.toLowerCase(), isNot(contains('variable')));
        final file = File(asset);
        expect(file.existsSync(), isTrue, reason: asset);
        final bytes = file.readAsBytesSync();
        final tables = _fontTables(bytes);
        // A variable font carries an fvar table. FontWeight can't drive it.
        expect(tables.keys, isNot(contains('fvar')), reason: asset);
        final usWeightClass = ByteData.sublistView(
          bytes,
        ).getUint16(tables['OS/2']! + 4);
        expect(usWeightClass, weight, reason: '$family $asset');
      }
      // Nothing else in the folder ships by accident.
      final shipped = Directory(
        'assets/fonts',
      ).listSync().map((f) => f.uri.pathSegments.last).toSet();
      expect(shipped, {...fonts.map((f) => f.$2.split('/').last), 'OFL.txt'});
    });

    test('the font licence notice is bundled and registered', () {
      final pubspec = _read('pubspec.yaml');
      expect(pubspec, contains('- ${BrandFonts.licenceAsset}'));
      final notice = _read(BrandFonts.licenceAsset);
      expect(notice, contains('SIL Open Font License, Version 1.1'));
      expect(notice, contains('The Inter Project Authors'));
      expect(notice, contains('The Parkinsans Project Authors'));
      expect(_read('lib/main.dart'), contains('BrandFonts.registerLicence()'));
    });
  });

  group('BRAND-1 (d) sign-in header', () {
    for (final isDark in [false, true]) {
      final mode = isDark ? 'dark' : 'light';
      testWidgets('$mode: the logo is the heading, named invoices.ph', (
        tester,
      ) async {
        final handle = tester.ensureSemantics();
        await _pump(tester, const LoginScreen(), dark: isDark);

        expect(find.bySemanticsLabel('invoices.ph'), findsOneWidget);
        expect(
          tester.getSemantics(find.byType(BrandLogo)),
          matchesSemantics(label: 'invoices.ph', isHeader: true, isImage: true),
        );
        expect(find.textContaining('Quanby'), findsNothing);
        expect(find.bySemanticsLabel(RegExp('Quanby')), findsNothing);
        expect(find.byIcon(Icons.receipt_long_rounded), findsNothing);
        expect(
          find.text('Sign in with your accounting account'),
          findsOneWidget,
        );
        handle.dispose();
      });

      testWidgets('$mode: no overflow at 320 px and 200 % text', (
        tester,
      ) async {
        await _pump(
          tester,
          const LoginScreen(),
          dark: isDark,
          size: const Size(320, 640),
          scale: 2,
        );
        expect(tester.takeException(), isNull);
        final logo = tester.getRect(find.byType(BrandLogo));
        expect(logo.left, greaterThanOrEqualTo(0));
        expect(logo.right, lessThanOrEqualTo(320));
        // Text size never changes the logo.
        final expected = BrandLogo.sizeFor(BrandLogoLayout.horizontal);
        expect(logo.width, closeTo(expected.width, 0.01));
        expect(logo.height, closeTo(expected.height, 0.01));
      });
    }

    testWidgets('an error sits in the form card, outside the clear space', (
      tester,
    ) async {
      await _pump(tester, const LoginScreen(), dark: false);
      // Empty fields: the validators show their errors.
      await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
      await tester.pumpAndSettle();
      final errorText = find.text('Email is required');
      expect(errorText, findsOneWidget);
      expect(
        find.ancestor(of: errorText, matching: find.byType(AuthCard)),
        findsOneWidget,
      );
      final logo = tester.getRect(find.byType(BrandLogo));
      final subtitle = tester.getRect(
        find.text('Sign in with your accounting account'),
      );
      // Logo (with its clear space), then the subtitle, then the error.
      expect(subtitle.top, greaterThanOrEqualTo(logo.bottom));
      expect(tester.getRect(errorText).top, greaterThan(subtitle.bottom));
    });
  });

  group('BRAND-1 (e) app name', () {
    test('MaterialApp, Android and iOS all say invoices.ph', () {
      expect(_read('lib/app.dart'), contains("title: 'invoices.ph'"));
      expect(
        _read('android/app/src/main/AndroidManifest.xml'),
        contains('android:label="invoices.ph"'),
      );
      expect(
        _read('ios/Runner/Info.plist'),
        matches(
          RegExp(
            r'<key>CFBundleDisplayName</key>\s*<string>invoices\.ph</string>',
          ),
        ),
      );
      expect(BrandLogo.name, 'invoices.ph');
    });

    test('the app never writes the name another way', () {
      final wrong = RegExp(
        r'''['"][^'"\n]*(invoice\.ph|Invoices\.ph|Invoices\.PH|INVOICES\.PH)''',
      );
      for (final file in _libSources()) {
        expect(
          wrong.hasMatch(file.readAsStringSync()),
          isFalse,
          reason: file.path,
        );
      }
    });
  });

  group('BRAND-1 (f) launcher and launch files', () {
    const res = 'android/app/src/main/res';
    const densities = {
      'mdpi': 1.0,
      'hdpi': 1.5,
      'xhdpi': 2.0,
      'xxhdpi': 3.0,
      'xxxhdpi': 4.0,
    };

    test('Android: adaptive icon on forest and a legacy icon per density', () {
      final adaptive = _read('$res/mipmap-anydpi-v26/ic_launcher.xml');
      expect(adaptive, contains('@color/ic_launcher_background'));
      expect(adaptive, contains('@mipmap/ic_launcher_foreground'));
      expect(
        _read('$res/values/colors.xml'),
        contains('<color name="ic_launcher_background">#0B3C2F</color>'),
      );
      expect(
        _read('android/app/src/main/AndroidManifest.xml'),
        contains('android:icon="@mipmap/ic_launcher"'),
      );
      densities.forEach((density, scale) {
        final legacy = _png('$res/mipmap-$density/ic_launcher.png');
        expect(legacy.width, 48 * scale, reason: density);
        expect(legacy.height, 48 * scale, reason: density);
        final foreground = _png(
          '$res/mipmap-$density/ic_launcher_foreground.png',
        );
        expect(foreground.width, 108 * scale, reason: density);
        expect(foreground.height, 108 * scale, reason: density);
        // Transparent around the receipt: the forest shows through.
        expect(foreground.alpha, isTrue, reason: density);
      });
    });

    test('the adaptive receipt stays inside the 66 dp safe zone', () {
      final svg = _read('assets/brand/launcher/foreground.svg');
      final m = RegExp(
        r'translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)',
      ).firstMatch(svg)!;
      final scale = double.parse(m.group(3)!);
      // The receipt is 70.84 x 98.24 units, centred on the 108 dp canvas.
      final w = 70.84 * scale;
      final h = 98.24 * scale;
      expect(double.parse(m.group(1)!), closeTo((108 - w) / 2, 0.01));
      expect(double.parse(m.group(2)!), closeTo((108 - h) / 2, 0.01));
      expect(math.sqrt(w * w + h * h), lessThanOrEqualTo(66));
      expect(svg, contains('#eafbf1'));
    });

    test('Android: launch icon on white, and on near-black at night', () {
      for (final dir in ['drawable', 'drawable-v21']) {
        final xml = _read('$res/$dir/launch_background.xml');
        expect(xml, contains('android:color="#FFFFFF"'), reason: dir);
        expect(xml, contains('@drawable/launch_icon'), reason: dir);
      }
      final night = _read('$res/drawable-night/launch_background.xml');
      expect(night, contains('android:color="#0F1115"'));
      expect(night, contains('@drawable/launch_icon'));
      for (final style in ['values', 'values-night']) {
        expect(
          _read('$res/$style/styles.xml'),
          contains('@drawable/launch_background'),
        );
      }
      for (final density in densities.keys) {
        for (final dir in ['drawable-$density', 'drawable-night-$density']) {
          expect(File('$res/$dir/launch_icon.png').existsSync(), isTrue);
        }
      }
    });

    test('iOS: every app icon exists at its size; the 1024 has no alpha', () {
      const set = 'ios/Runner/Assets.xcassets/AppIcon.appiconset';
      final entries = RegExp(
        r'"size" : "([\d.]+)x[\d.]+",\s*"idiom" : "[^"]+",\s*'
        r'"filename" : "([^"]+)",\s*"scale" : "(\d)x"',
      ).allMatches(_read('$set/Contents.json')).toList();
      expect(entries.length, greaterThanOrEqualTo(15));
      for (final e in entries) {
        final px = (double.parse(e.group(1)!) * int.parse(e.group(3)!)).round();
        final png = _png('$set/${e.group(2)}');
        expect((png.width, png.height), (px, px), reason: e.group(2));
        // App Store Connect refuses alpha; iOS rounds the corners itself.
        expect(png.alpha, isFalse, reason: e.group(2));
      }
      final store = _png('$set/Icon-App-1024x1024@1x.png');
      expect((store.width, store.height, store.alpha), (1024, 1024, false));
    });

    test('iOS: the launch screen shows the icon on white', () {
      const set = 'ios/Runner/Assets.xcassets/LaunchImage.imageset';
      final sizes = [
        for (final f in ['LaunchImage', 'LaunchImage@2x', 'LaunchImage@3x'])
          _png('$set/$f.png'),
      ];
      expect(sizes.map((s) => s.width), [72, 144, 216]);
      for (final s in sizes) {
        expect(s.width / s.height, closeTo(800 / 1041, 0.01));
      }
      final storyboard = _read('ios/Runner/Base.lproj/LaunchScreen.storyboard');
      expect(storyboard, contains('<image name="LaunchImage" width="72"'));
      expect(
        storyboard,
        contains('<color key="backgroundColor" red="1" green="1" blue="1"'),
      );
    });

    test('the logo files ship at 1x, 2x and 3x', () {
      expect(_read('pubspec.yaml'), contains('- assets/brand/\n'));
      const widths = {
        'logo_horizontal_full': 240,
        'logo_horizontal_reversed': 240,
        'logo_icon_full': 96,
        'logo_icon_reversed': 96,
        'logo_icon_small': 24,
      };
      widths.forEach((name, width) {
        for (final (dir, scale) in [('', 1), ('2.0x/', 2), ('3.0x/', 3)]) {
          final png = _png('assets/brand/$dir$name.png');
          expect(png.width, width * scale, reason: '$dir$name');
          expect(png.alpha, isTrue, reason: '$dir$name');
        }
      });
    });
  });

  group('BRAND-1 (g) BrandLogo', () {
    testWidgets('full colour on light, reversed on dark', (tester) async {
      await _pump(tester, const Center(child: BrandLogo()), dark: false);
      expect(_logoAsset(tester), 'assets/brand/logo_horizontal_full.png');
      await _pump(tester, const Center(child: BrandLogo()), dark: true);
      expect(_logoAsset(tester), 'assets/brand/logo_horizontal_reversed.png');

      const icon = Center(child: BrandLogo(layout: BrandLogoLayout.icon));
      await _pump(tester, icon, dark: false);
      expect(_logoAsset(tester), 'assets/brand/logo_icon_full.png');
      await _pump(tester, icon, dark: true);
      expect(_logoAsset(tester), 'assets/brand/logo_icon_reversed.png');
    });

    testWidgets('never stretched, even in a box of another shape', (
      tester,
    ) async {
      for (final (layout, aspect) in [
        (BrandLogoLayout.horizontal, 1600 / 488),
        (BrandLogoLayout.icon, 800 / 1041),
      ]) {
        await _pump(
          tester,
          // Stretching parents must not change the picture's box.
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [Center(child: BrandLogo(layout: layout))],
          ),
          dark: false,
        );
        final image = find.descendant(
          of: find.byType(BrandLogo),
          matching: find.byType(Image),
        );
        final box = tester.getSize(image);
        expect(box.width / box.height, closeTo(aspect, 0.001));
        expect(tester.widget<Image>(image).fit, BoxFit.contain);
        expect(tester.widget<Image>(image).color, isNull);
      }
    });

    testWidgets('keeps ½ R clear space and the minimum sizes', (tester) async {
      Future<(Size, Size)> sizes(BrandLogo logo) async {
        await _pump(tester, Center(child: logo), dark: false);
        return (
          tester.getSize(find.byType(BrandLogo)),
          tester.getSize(
            find.descendant(
              of: find.byType(BrandLogo),
              matching: find.byType(Image),
            ),
          ),
        );
      }

      // Horizontal, 200 px of artwork. The file has a margin of 10 units
      // on a 225.935 unit width; the receipt is 35.24 units wide.
      var (outer, file) = await sizes(const BrandLogo(width: 200));
      var unit = file.width / 225.935;
      expect(file.width - 20 * unit, closeTo(200, 0.01));
      var clear = (outer.width - file.width) / 2 + 10 * unit;
      expect(clear, closeTo(35.24 * unit / 2, 0.01));
      expect(
        (outer.height - file.height) / 2 + 10 * unit,
        closeTo(clear, 0.01),
      );

      // Too small a request is raised to 120 px.
      (outer, file) = await sizes(const BrandLogo(width: 40));
      expect(file.width * (205.935 / 225.935), closeTo(120, 0.01));

      // Icon: R is the artwork width, so the clear space is half of it.
      (outer, file) = await sizes(
        const BrandLogo(layout: BrandLogoLayout.icon, width: 56),
      );
      unit = file.width / 90.84;
      expect(70.84 * unit, closeTo(56, 0.01));
      expect((outer.width - file.width) / 2 + 10 * unit, closeTo(28, 0.01));
      expect(_logoAsset(tester), 'assets/brand/logo_icon_full.png');

      // Under 24 px: the simplified favicon drawing, never under 16 px.
      (outer, file) = await sizes(
        const BrandLogo(layout: BrandLogoLayout.icon, width: 20),
      );
      expect(_logoAsset(tester), 'assets/brand/logo_icon_small.png');
      expect(file, const Size(20, 20));
      expect(outer, const Size(40, 40));
      (outer, file) = await sizes(
        const BrandLogo(layout: BrandLogoLayout.icon, width: 4),
      );
      expect(file, const Size(16, 16));
    });

    testWidgets('one semantics node and no effect around the picture', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await _pump(tester, const Center(child: BrandLogo()), dark: true);
      expect(find.bySemanticsLabel('invoices.ph'), findsOneWidget);
      expect(
        tester.getSemantics(find.byType(BrandLogo)),
        matchesSemantics(label: 'invoices.ph', isImage: true),
      );
      for (final effect in [
        DecoratedBox,
        Transform,
        Opacity,
        ColorFiltered,
        ShaderMask,
        PhysicalModel,
      ]) {
        expect(
          find.descendant(
            of: find.byType(BrandLogo),
            matching: find.byType(effect),
          ),
          findsNothing,
          reason: '$effect',
        );
      }
      handle.dispose();
    });

    test('the logo files are the only way the name is drawn', () {
      // Guidelines 05: never set the logo text in a typeface.
      final code = _read('lib/shared/widgets/brand_logo.dart');
      expect(code, isNot(contains('Text(')));
      final login = _read(
        'lib/features/auth/presentation/screens/login_screen.dart',
      );
      expect(login, contains('BrandLogo(header: true)'));
      expect(
        _read('lib/core/widgets/startup_screen.dart'),
        contains('BrandLogo(layout: BrandLogoLayout.icon)'),
      );
    });
  });
}
