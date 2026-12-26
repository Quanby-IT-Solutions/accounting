// RON-373: the create-account screen as the pair of sign-in (mockup 01).
// Layout and where each error is shown; what is sent is covered by
// registration_test.dart.
import 'dart:async';

import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/core/app_info/app_version.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/google_id_token_source.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/auth/presentation/widgets/google_sign_in_button.dart';
import 'package:mobile/features/registration/data/registration_repository.dart';
import 'package:mobile/features/registration/presentation/screens/register_screen.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';

class _Auth implements AuthRepository {
  @override
  Future<SessionModel?> getSession() async => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Google implements GoogleIdTokenSource {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Registration extends RegistrationRepository {
  _Registration(this.answer) : super(Dio());

  final Future<String> Function() answer;
  int calls = 0;

  @override
  Future<String> register({
    required String name,
    required String email,
    required String password,
  }) {
    calls++;
    return answer();
  }
}

RegistrationFailure _refusal(int status, Map<String, Object?> error) {
  final options = RequestOptions(path: '/registration');
  return RegistrationFailure.from(
    DioException(
      requestOptions: options,
      type: DioExceptionType.badResponse,
      response: Response<Object?>(
        requestOptions: options,
        statusCode: status,
        data: {'success': false, 'error': error},
      ),
    ),
  );
}

const _small = Size(360, 640);
const _sizes = [_small, Size(600, 960), Size(800, 1280), Size(1280, 800)];

Future<void> _pump(
  WidgetTester tester, {
  Size size = const Size(390, 844),
  double scale = 1,
  bool dark = false,
  double keyboard = 0,
  bool google = false,
  _Registration? registration,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.view.viewInsets = FakeViewPadding(bottom: keyboard);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        authRepositoryProvider.overrideWithValue(_Auth()),
        googleIdTokenSourceProvider.overrideWithValue(
          google ? _Google() : null,
        ),
        installedAppProvider.overrideWithValue(
          const InstalledApp(version: '1.0.0', build: '7', platform: 'android'),
        ),
        if (registration != null)
          registrationRepositoryProvider.overrideWithValue(registration),
      ],
      child: MaterialApp(
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        // As the router shows it.
        home: const CentredPage(child: RegisterScreen()),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

final _button = find.widgetWithText(FilledButton, 'Create account');
Finder _field(String label) => find.descendant(
  of: find.widgetWithText(FieldLabel, label),
  matching: find.byType(TextField),
);

Future<void> _fill(WidgetTester tester) async {
  for (final (label, text) in [
    ('Full name', 'New Owner'),
    ('Email address', 'new@x.test'),
    ('Password', 'Quanby-Ledger-2026'),
    ('Confirm password', 'Quanby-Ledger-2026'),
  ]) {
    await tester.enterText(_field(label), text);
  }
  await tester.pump();
}

Future<void> _submit(WidgetTester tester) async {
  await tester.ensureVisible(_button);
  await tester.tap(_button);
  await tester.pumpAndSettle();
}

void main() {
  for (final dark in [false, true]) {
    for (final size in _sizes) {
      for (final scale in [1.0, if (size == _small) 2.0]) {
        testWidgets('fits ${size.width.toInt()}x${size.height.toInt()} at '
            '${(scale * 100).toInt()} %, ${dark ? 'dark' : 'light'}, keyboard '
            'down and up', (tester) async {
          for (final keyboard in [0.0, size == _small ? 280.0 : 360.0]) {
            await _pump(
              tester,
              size: size,
              scale: scale,
              dark: dark,
              keyboard: keyboard,
              google: true,
            );
            expect(tester.takeException(), isNull, reason: '$keyboard');
            expect(_button, findsOneWidget);
            expect(tester.getSize(_button).height, greaterThanOrEqualTo(56));

            // Centred at the signed-out forms' width.
            final card = tester.getRect(find.byType(AuthCard));
            expect(card.center.dx, closeTo(size.width / 2, 0.5));
            expect(card.width, lessThanOrEqualTo(authMaxWidth));
            if (keyboard > 0) {
              final action = tester.getRect(_button);
              expect(action.bottom, lessThanOrEqualTo(size.height - keyboard));
              expect(action.left, closeTo(card.left, 0.5));
              expect(action.right, closeTo(card.right, 0.5));
            }
          }
        });
      }
    }
  }

  testWidgets('one card holds the heading, the fields and the action; the '
      'links sit under it', (tester) async {
    await _pump(tester);
    final card = find.byType(AuthCard);
    for (final inside in [
      find.text('Create your account'),
      _field('Full name'),
      _field('Confirm password'),
      _button,
    ]) {
      expect(find.descendant(of: card, matching: inside), findsOneWidget);
    }
    // The reference's fields carry their names above, and no leading icons.
    for (final icon in [
      Icons.person_outlined,
      Icons.email_outlined,
      Icons.lock_outlined,
    ]) {
      expect(find.byIcon(icon), findsNothing);
    }
    final under = tester.getBottomLeft(card).dy;
    for (final text in [
      'Already have an account?',
      'Privacy Policy',
      'Terms of Use',
    ]) {
      expect(
        tester.getTopLeft(find.text(text)).dy,
        greaterThanOrEqualTo(under),
      );
    }
    // Help and information is the icon in the corner.
    expect(find.byTooltip('Help and information'), findsOneWidget);
    expect(find.textContaining('Version 1.0.0'), findsOneWidget);
    expect(find.byType(GoogleSignInButton), findsNothing);
    expect(find.text('or'), findsNothing);

    await _pump(tester, google: true);
    expect(find.byType(GoogleSignInButton), findsOneWidget);
    expect(find.text('or'), findsOneWidget);
  });

  testWidgets('the action is pinned only while the keyboard is up, and typing '
      'goes on through the change', (tester) async {
    await _pump(tester, size: _small);
    expect(find.byType(StickyActionBar), findsNothing);
    await tester.showKeyboard(_field('Email address'));
    await tester.enterText(_field('Email address'), 'a@x.test');
    tester.view.viewInsets = const FakeViewPadding(bottom: 280);
    await tester.pumpAndSettle();
    expect(
      find.descendant(of: find.byType(StickyActionBar), matching: _button),
      findsOneWidget,
    );
    final email = tester.widget<TextField>(_field('Email address'));
    expect(email.focusNode!.hasFocus, isTrue);
    expect(email.controller!.text, 'a@x.test');
    tester.view.viewInsets = FakeViewPadding.zero;
    await tester.pumpAndSettle();
    expect(find.byType(StickyActionBar), findsNothing);
    expect(email.focusNode!.hasFocus, isTrue);
  });

  testWidgets('each server error sits under its own field, away from the '
      'logo, until that field is edited', (tester) async {
    final registration = _Registration(
      () async => throw _refusal(400, {
        'message': 'Validation failed',
        'details': {
          'errors': [
            {
              'message': 'Enter another email',
              'path': ['email'],
            },
            {
              'message': 'Password must contain a digit',
              'path': ['password'],
            },
            {'message': 'Something else', 'path': <Object>[]},
          ],
        },
      }),
    );
    await _pump(tester, registration: registration);
    await _fill(tester);
    await _submit(tester);

    for (final (label, message) in [
      ('Email address', 'Enter another email'),
      ('Password', 'Password must contain a digit'),
    ]) {
      expect(
        find.descendant(of: _field(label), matching: find.text(message)),
        findsOneWidget,
      );
    }
    expect(
      find.descendant(
        of: find.byType(AuthError),
        matching: find.text('Something else'),
      ),
      findsOneWidget,
    );
    expect(
      find.ancestor(
        of: find.byType(BrandLogo),
        matching: find.byType(AuthCard),
      ),
      findsNothing,
    );
    expect(
      tester.widget<TextField>(_field('Email address')).focusNode!.hasFocus,
      true,
    );

    await tester.enterText(_field('Email address'), 'other@x.test');
    await tester.pump();
    expect(find.text('Enter another email'), findsNothing);
    expect(find.text('Password must contain a digit'), findsOneWidget);
  });

  test(
    'details.field places a message too; an unknown field stays general',
    () {
      final named = _refusal(400, {
        'message': 'Not this email.',
        'details': {'field': 'email'},
      });
      expect(named.fieldMessages, {'email': 'Not this email.'});
      expect(named.formMessage, isNull);
      expect(named.serverMessage, 'Not this email.');

      final unknown = _refusal(400, {
        'message': 'Not allowed.',
        'details': {'field': 'company'},
      });
      expect(unknown.fieldMessages, isEmpty);
      expect(unknown.formMessage, 'Not allowed.');
    },
  );

  testWidgets('disabled while the request runs; a lost answer keeps what was '
      'typed', (tester) async {
    final answer = Completer<String>();
    final registration = _Registration(() => answer.future);
    await _pump(tester, registration: registration);
    await _fill(tester);
    await tester.ensureVisible(_button);
    await tester.tap(_button);
    await tester.pump();
    final action = find.descendant(
      of: find.byType(AuthCard),
      matching: find.byType(FilledButton),
    );
    expect(tester.widget<FilledButton>(action).onPressed, isNull);
    expect(tester.widget<TextField>(_field('Full name')).enabled, isFalse);

    answer.completeError(
      const RegistrationFailure(RegistrationFailureReason.unconfirmed),
    );
    await tester.pumpAndSettle();
    expect(registration.calls, 1);
    expect(find.textContaining('We could not confirm'), findsOneWidget);
    expect(find.text('Go to sign in'), findsOneWidget);
    for (final (label, text) in [
      ('Full name', 'New Owner'),
      ('Email address', 'new@x.test'),
      ('Password', 'Quanby-Ledger-2026'),
      ('Confirm password', 'Quanby-Ledger-2026'),
    ]) {
      expect(tester.widget<TextField>(_field(label)).controller!.text, text);
    }
  });

  testWidgets('48 dp targets with labels', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester, google: true);
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    handle.dispose();
  });
}
