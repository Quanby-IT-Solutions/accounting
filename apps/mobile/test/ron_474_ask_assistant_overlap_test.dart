// RON-474: the floating "Ask Assistant" button never covers the bottom
// last rows on Help and information ("About"), and its round
// form covers nothing on the Sign-in screen.
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/core/app_info/mobile_app_info.dart';
import 'package:mobile/core/legal/legal_links.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/password_recovery_repository.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_routes.dart';

class _Auth implements AuthRepository {
  @override
  Future<SessionModel?> getSession() async => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Recovery extends PasswordRecoveryRepository {
  _Recovery() : super(Dio());
}

const _sizes = [Size(360, 800), Size(412, 915)];

void _size(WidgetTester tester, Size size) {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
}

Finder get _launcher => find.byType(FloatingActionButton);

ScrollPosition _position(WidgetTester tester) =>
    tester.state<ScrollableState>(find.byType(Scrollable).first).position;

/// The button floats over the page (owner, 2026-12-26): scrolled to the end,
/// [target] is on screen, clear of the button and takes the tap.
Future<void> _expectClearAtEnd(WidgetTester tester, Finder target) async {
  expect(_launcher, findsOneWidget);
  // The list is not cut short above the button.
  expect(
    tester.getRect(find.byType(Scrollable).first).bottom,
    greaterThan(tester.getRect(_launcher).top),
  );
  // A lazy list learns its full height as it scrolls.
  var end = -1.0;
  while (_position(tester).maxScrollExtent != end) {
    end = _position(tester).maxScrollExtent;
    _position(tester).jumpTo(end);
    await tester.pumpAndSettle();
  }
  final rect = tester.getRect(target);
  expect(rect.overlaps(tester.getRect(_launcher)), isFalse);
  final button = _launcher.evaluate().single.renderObject;
  expect(
    tester
        .hitTestOnBinding(rect.center)
        .path
        .any((e) => identical(e.target, button)),
    isFalse,
  );
}

void main() {
  Future<void> pumpLogin(WidgetTester tester, Size size) async {
    _size(tester, size);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          openLegalPageProvider.overrideWithValue((uri) async => true),
          authRepositoryProvider.overrideWithValue(_Auth()),
          passwordRecoveryRepositoryProvider.overrideWithValue(_Recovery()),
          installedAppProvider.overrideWithValue(null),
          mobileAppInfoProvider.overrideWith(
            (ref) async => const MobileAppInfo(
              softwareName: 'Registered Software Name',
              softwareVersion: '1.0.0',
              softwareVersionLabel: 'Version 1',
            ),
          ),
        ],
        child: const MaterialApp(home: LoginScreen()),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> pumpHub(WidgetTester tester, Size size) async {
    _size(tester, size);
    final router = GoRouter(
      initialLocation: PublicInfoRoutes.hub,
      routes: [
        GoRoute(path: '/', builder: (_, _) => const Text('Home')),
        publicInfoRoute(),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp.router(
          routerConfig: router,
          theme: FlexThemeConfig.light(AppColorScheme.brand),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  for (final size in _sizes) {
    final w = size.width.toInt();
    testWidgets(
      'RON-474: the Ask Assistant icon covers nothing on Sign-in at $w px',
      (tester) async {
        await pumpLogin(tester, size);
        // The round button floats; scrolled to the end, the last link is
        // clear of it.
        final position = _position(tester);
        position.jumpTo(position.maxScrollExtent);
        await tester.pumpAndSettle();
        final button = tester.getRect(find.byType(FloatingActionButton));
        final link = tester.getRect(
          find.widgetWithText(TextButton, 'Create account'),
        );
        expect(link.overlaps(button), isFalse);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets(
      'RON-474: Help and information "About" row is clear of Ask Assistant '
      'at $w px',
      (tester) async {
        await pumpHub(tester, size);
        expect(find.text('Help and information'), findsWidgets);
        await _expectClearAtEnd(tester, find.text(NavCopy.about));
        expect(tester.takeException(), isNull);
      },
    );
  }
}
