// UIUX-P5, area E: the rebuilt entry and account screens. Layout only: the
// behaviour of each screen is covered by its own test file.
import 'dart:async';

import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/core/app_info/app_version.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/core/widgets/startup_screen.dart';
import 'package:mobile/features/account/data/account_profile.dart';
import 'package:mobile/features/account/presentation/providers/account_provider.dart';
import 'package:mobile/features/account/presentation/screens/account_screen.dart';
import 'package:mobile/features/account_deletion/presentation/screens/delete_account_screen.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/data/password_recovery_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/change_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/forgot_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/screens/reset_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/two_factor_screen.dart';
import 'package:mobile/features/auth/presentation/utils/password_recovery_message.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/auth/presentation/widgets/password_checklist.dart';
import 'package:mobile/features/registration/presentation/screens/register_screen.dart';
import 'package:mobile/features/security/data/security_repository.dart';
import 'package:mobile/features/security/presentation/providers/security_overview_provider.dart';
import 'package:mobile/features/security/presentation/screens/security_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/screens/workspace_screen.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/theme_mode_toggle.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Auth implements AuthRepository {
  _Auth({this.session});

  final Future<SessionModel?> Function()? session;

  @override
  Future<SessionModel?> getSession() async => await session?.call();

  @override
  Future<void> sendSignInCode() async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Recovery extends PasswordRecoveryRepository {
  _Recovery() : super(Dio());

  @override
  Future<void> requestReset(String email) async {}
}

class _Workspaces extends WorkspaceController {
  _Workspaces(this.step);

  final WorkspaceStep step;
  final chosen = <Object?>[];

  @override
  Future<WorkspaceStep> build() async => step;

  @override
  Future<void> chooseCompany(String companyId) async => chosen.add(companyId);

  @override
  Future<void> chooseBranch(int? branchId) async => chosen.add(branchId);
}

ClientWorkspace _company(String id, String name) => ClientWorkspace(
  id: id,
  name: name,
  tradeName: null,
  isHome: id == 'c1',
  isArchived: false,
  canEnter: true,
);

const _branches = BranchWorkspaceDirectory(
  companyId: 'c1',
  isAdmin: true,
  assignedBranchId: null,
  branches: [
    BranchWorkspace(id: 1, name: 'Main', code: '00001', isHeadOffice: true),
    BranchWorkspace(
      id: 2,
      name: 'Downtown Branch With A Long Name',
      code: '00002',
      isHeadOffice: false,
    ),
  ],
);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North Trading',
  branchId: 1,
  branchName: '00001 · Main',
  canSwitchCompany: true,
  canSwitchBranch: true,
);

const _user = UserModel(
  id: 'u1',
  name: 'Sam Staff',
  email: 'sam.staff.with.a.long.address@example.com',
);

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {GrantRoutes.account, '/dashboard'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: true,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

ChooseBranch _branchStep() => const ChooseBranch(
  companyName: 'North Trading',
  directory: _branches,
  preselected: null,
  canSwitchCompany: true,
);

ChooseCompany _companyStep(int count) => ChooseCompany(
  companies: [for (var i = 0; i < count; i++) _company('c$i', 'Company $i')],
  currentCompanyId: 'c1',
);

/// The keyboard on a 360 x 640 phone.
const _keyboard = 280.0;

Future<void> _pump(
  WidgetTester tester,
  Widget screen, {
  Size size = const Size(390, 844),
  double scale = 1,
  bool dark = false,
  bool keyboard = false,
  _Auth? auth,
  _Workspaces? workspaces,
  bool settle = true,
  // REL-7: the installed build, when a test shows it.
  InstalledApp? installed,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.view.viewInsets = keyboard
      ? const FakeViewPadding(bottom: _keyboard)
      : FakeViewPadding.zero;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  final container = ProviderContainer(
    overrides: [
      authRepositoryProvider.overrideWithValue(auth ?? _Auth()),
      passwordRecoveryRepositoryProvider.overrideWithValue(_Recovery()),
      currentUserProvider.overrideWithValue(_user),
      currentWorkspaceProvider.overrideWithValue(_workspace),
      accessProvider.overrideWith((ref) async => _access()),
      accountProfileProvider.overrideWith(
        (ref) async => AccountProfile(
          email: _user.email,
          fields: {
            for (final key in selfProfileKeys)
              key: key == 'name' ? 'Sam Staff' : '',
          },
          image: null,
        ),
      ),
      accountSignatureProvider.overrideWith((ref) async => null),
      securityOverviewProvider.overrideWith(
        (ref) async => SecurityOverview(
          twoFactorEnabled: false,
          signedInSince: DateTime.utc(2026, 12, 1),
          expiresAt: DateTime.utc(2026, 12, 31),
        ),
      ),
      if (workspaces != null)
        workspaceControllerProvider.overrideWith(() => workspaces),
      // REL-7
      if (installed != null) installedAppProvider.overrideWithValue(installed),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      key: UniqueKey(),
      container: container,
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
        home: screen,
      ),
    ),
  );
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The bar of an entry screen names nothing: the heading does.
void _expectHeading(WidgetTester tester, String title) {
  expect(
    find.descendant(of: find.byType(AuthHeading), matching: find.text(title)),
    findsOneWidget,
  );
  expect(
    find.descendant(of: find.byType(AppBar), matching: find.text(title)),
    findsNothing,
  );
}

double _height(WidgetTester tester, String label) =>
    tester.getSize(find.widgetWithText(FilledButton, label)).height;

void main() {
  group('UIUX-P5 entry and account: small phone, large text', () {
    final screens = <String, Widget Function()>{
      'login': () => const LoginScreen(),
      'register': () => const RegisterScreen(),
      'two factor': () => const TwoFactorScreen(),
      'forgot password': () => const ForgotPasswordScreen(),
      'reset password': () =>
          const ResetPasswordScreen(email: 'a@x.test', token: 't'),
      'reset password, unusable link': () =>
          const ResetPasswordScreen(email: '', token: ''),
      'change password': () => const ChangePasswordScreen(),
      'account': () => const Scaffold(body: AccountScreen()),
      'security': () => const Scaffold(body: SecurityScreen()),
      'delete account': () => const DeleteAccountScreen(),
    };

    for (final MapEntry(key: name, value: screen) in screens.entries) {
      testWidgets('$name: 360 x 640 at 200 %, keyboard up and down, both '
          'themes', (tester) async {
        for (final dark in [false, true]) {
          for (final keyboard in [false, true]) {
            await _pump(
              tester,
              screen(),
              size: const Size(360, 640),
              scale: 2,
              dark: dark,
              keyboard: keyboard,
            );
            expect(
              tester.takeException(),
              isNull,
              reason: 'dark $dark, keyboard $keyboard',
            );
          }
        }
        // Stops the resend timer of the code screen.
        await tester.pumpWidget(const SizedBox());
      });
    }

    testWidgets('workspace chooser and startup: 360 x 640 at 200 %', (
      tester,
    ) async {
      for (final dark in [false, true]) {
        for (final keyboard in [false, true]) {
          for (final step in <WorkspaceStep>[_companyStep(12), _branchStep()]) {
            await _pump(
              tester,
              const WorkspaceScreen(),
              size: const Size(360, 640),
              scale: 2,
              dark: dark,
              keyboard: keyboard,
              workspaces: _Workspaces(step),
            );
            expect(tester.takeException(), isNull, reason: '$step $dark');
          }
          await _pump(
            tester,
            const StartupScreen(),
            size: const Size(360, 640),
            scale: 2,
            dark: dark,
            keyboard: keyboard,
            auth: _Auth(session: () async => throw const SessionCheckFailed()),
          );
          expect(tester.takeException(), isNull, reason: 'startup $dark');
        }
      }
    });
  });

  group('UIUX-P5 entry screens', () {
    // REL-7: the installed build under the sign-in form.
    testWidgets('login: the installed version under "Create account", at '
        '360 x 640 and 200 % with the keyboard up', (tester) async {
      const installed = InstalledApp(
        version: '1.0.0',
        build: '1',
        platform: 'android',
      );
      await _pump(tester, const LoginScreen(), installed: installed);
      expect(find.text('Version 1.0.0 (1)'), findsOneWidget);
      expect(
        tester.getTopLeft(find.text('Version 1.0.0 (1)')).dy,
        greaterThan(tester.getBottomLeft(find.text('Create account')).dy - 1),
      );
      expect(find.textContaining('Quanby'), findsOneWidget);

      for (final dark in [false, true]) {
        await _pump(
          tester,
          const LoginScreen(),
          size: const Size(360, 640),
          scale: 2,
          dark: dark,
          keyboard: true,
          installed: installed,
        );
        expect(tester.takeException(), isNull, reason: 'dark $dark');
        expect(
          find.text('Version 1.0.0 (1)', skipOffstage: false),
          findsOneWidget,
        );
        expect(find.textContaining('Quanby'), findsOneWidget);
      }

      // Without a known build the line is not there.
      await _pump(tester, const LoginScreen());
      expect(find.textContaining('Version'), findsNothing);
    });

    testWidgets('register: heading, rules under the password, one action', (
      tester,
    ) async {
      await _pump(tester, const RegisterScreen());
      _expectHeading(tester, 'Create your account');
      expect(find.byType(BackButton), findsOneWidget);

      final password = tester.getRect(
        find.descendant(
          of: find.widgetWithText(FieldLabel, 'Password'),
          matching: find.byType(TextField),
        ),
      );
      final rules = tester.getRect(find.byType(PasswordChecklist));
      final confirm = tester.getRect(
        find.descendant(
          of: find.widgetWithText(FieldLabel, 'Confirm password'),
          matching: find.byType(TextField),
        ),
      );
      expect(rules.top, greaterThanOrEqualTo(password.bottom));
      expect(rules.top - password.bottom, lessThanOrEqualTo(12));
      expect(confirm.top, greaterThanOrEqualTo(rules.bottom));

      // A rule that is met changes its icon and its words.
      expect(find.byIcon(Icons.check_circle), findsNothing);
      expect(find.byIcon(Icons.check_circle), findsNothing);
      final handle = tester.ensureSemantics();
      await tester.enterText(
        find.descendant(
          of: find.widgetWithText(FieldLabel, 'Password'),
          matching: find.byType(TextField),
        ),
        'Quanby-Ledger-2026',
      );
      await tester.pump();
      expect(find.byIcon(Icons.check_circle), findsWidgets);
      expect(find.byIcon(Icons.check_circle), findsWidgets);
      expect(find.bySemanticsLabel(RegExp(r': met$')), findsWidgets);
      handle.dispose();

      expect(find.byType(AppButton), findsOneWidget);
      expect(_height(tester, 'Create account'), greaterThanOrEqualTo(56));
      expect(
        tester.getSize(find.widgetWithText(TextButton, 'Sign in')).height,
        greaterThanOrEqualTo(48),
      );
    });

    testWidgets('forgot password: the form, then a calm confirmation', (
      tester,
    ) async {
      await _pump(
        tester,
        const ForgotPasswordScreen(initialEmail: 'known@x.test'),
      );
      _expectHeading(tester, 'Forgot password');
      expect(find.byType(TextField), findsOneWidget);
      expect(_height(tester, 'Send reset link'), greaterThanOrEqualTo(56));

      await tester.tap(find.widgetWithText(FilledButton, 'Send reset link'));
      await tester.pumpAndSettle();
      expect(find.byType(AuthStatus), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      expect(find.text(resetRequestedMessage), findsOneWidget);
      expect(find.byIcon(Icons.mark_email_read_outlined), findsOneWidget);
      expect(_height(tester, 'Back to sign in'), greaterThanOrEqualTo(56));
    });

    testWidgets('reset and forced change: heading, rules under the new '
        'password', (tester) async {
      await _pump(
        tester,
        const ResetPasswordScreen(email: 'a@x.test', token: 't'),
      );
      _expectHeading(tester, 'Reset password');
      var field = tester.getRect(
        find.descendant(
          of: find.widgetWithText(FieldLabel, 'New password'),
          matching: find.byType(TextField),
        ),
      );
      var rules = tester.getRect(find.byType(PasswordChecklist));
      expect(rules.top - field.bottom, inInclusiveRange(0, 12));
      expect(_height(tester, 'Save new password'), greaterThanOrEqualTo(56));

      await _pump(tester, const ChangePasswordScreen());
      _expectHeading(tester, 'Set a new password');
      // No way back: the exit is Sign out, under the action.
      expect(find.byType(BackButton), findsNothing);
      field = tester.getRect(
        find.descendant(
          of: find.widgetWithText(FieldLabel, 'New password'),
          matching: find.byType(TextField),
        ),
      );
      rules = tester.getRect(find.byType(PasswordChecklist));
      expect(rules.top - field.bottom, inInclusiveRange(0, 12));
      final save = find.widgetWithText(FilledButton, 'Save new password');
      expect(tester.getSize(save).height, greaterThanOrEqualTo(56));
      expect(save.hitTestable(), findsOneWidget);
      expect(
        tester.getTopLeft(find.widgetWithText(TextButton, 'Sign out')).dy,
        greaterThan(tester.getTopLeft(save).dy),
      );
    });

    testWidgets('two-factor: one real code field, large centred digits', (
      tester,
    ) async {
      await _pump(tester, const TwoFactorScreen());
      _expectHeading(tester, 'Two-factor verification');
      expect(find.byType(TextField), findsOneWidget);
      final field = tester.widget<TextField>(find.byType(TextField));
      expect(field.keyboardType, TextInputType.number);
      expect(field.textAlign, TextAlign.center);
      expect(field.autofillHints, contains(AutofillHints.oneTimeCode));
      expect(field.style?.fontSize, greaterThanOrEqualTo(24));
      expect(field.style?.fontFeatures, contains(isA<FontFeature>()));
      expect(find.text(CodeField.label), findsOneWidget);

      // Six digits at most, digits only.
      await tester.enterText(find.byType(TextField), '12a3456789');
      await tester.pump();
      expect(field.controller?.text, '123456');
      expect(_height(tester, 'Verify'), greaterThanOrEqualTo(56));
      for (final link in ['Resend code in 30 s', 'Use a different account']) {
        expect(
          tester.getSize(find.widgetWithText(TextButton, link)).height,
          greaterThanOrEqualTo(48),
        );
      }
      await tester.pumpWidget(const SizedBox());
    });

    // UIUX-P5 polish: the one real field is drawn as six boxes.
    testWidgets('two-factor: six boxes over the one field; the box being '
        'typed has a 2 dp border; the plain field at large text', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await _pump(tester, const TwoFactorScreen(), size: const Size(360, 640));
      expect(tester.takeException(), isNull);
      Finder cell(int i) => find.byKey(ValueKey('code-cell-$i'));
      BoxDecoration box(int i) =>
          tester.widget<DecoratedBox>(cell(i)).decoration as BoxDecoration;
      for (var i = 0; i < 6; i++) {
        expect(cell(i), findsOneWidget);
        expect(tester.getSize(cell(i)).height, 56);
        expect(tester.getSize(cell(i)).width, greaterThanOrEqualTo(40));
      }
      expect(tester.getTopLeft(cell(1)).dx - tester.getTopRight(cell(0)).dx, 8);
      expect(box(0).borderRadius, BorderRadius.circular(12));
      // Still one real field, covering the boxes.
      expect(find.byType(TextField), findsOneWidget);
      final field = tester.getRect(find.byType(TextField));
      expect(field.contains(tester.getCenter(cell(0))), isTrue);
      expect(field.contains(tester.getCenter(cell(5))), isTrue);
      expect(find.bySemanticsLabel(CodeField.label), findsOneWidget);

      // A tap on a box focuses the field; the first box is the active one.
      await tester.tapAt(tester.getCenter(cell(3)));
      await tester.pump();
      expect((box(0).border! as Border).top.width, 2);
      expect((box(1).border! as Border).top.width, 1);

      await tester.enterText(find.byType(TextField), '4821');
      await tester.pump();
      for (final (i, digit) in ['4', '8', '2', '1'].indexed) {
        final text = find.descendant(of: cell(i), matching: find.text(digit));
        expect(text, findsOneWidget);
        final style = tester.widget<Text>(text).style!;
        expect(style.fontSize, 24);
        expect(
          style.fontFeatures,
          contains(const FontFeature.tabularFigures()),
        );
        expect(
          (tester.getCenter(text).dx - tester.getCenter(cell(i)).dx).abs(),
          lessThan(1),
        );
      }
      expect((box(4).border! as Border).top.width, 2, reason: 'the next box');
      expect((box(0).border! as Border).top.width, 1);
      await tester.enterText(find.byType(TextField), '482193');
      await tester.pump();
      expect((box(5).border! as Border).top.width, 2, reason: 'stays last');
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
      await tester.pumpWidget(const SizedBox());

      // Large text: the plain single field, no boxes.
      await _pump(
        tester,
        const TwoFactorScreen(),
        size: const Size(360, 640),
        scale: 2,
      );
      expect(tester.takeException(), isNull);
      expect(cell(0), findsNothing);
      expect(find.widgetWithText(TextField, CodeField.label), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('startup: the mark, then a neutral failure with one Retry', (
      tester,
    ) async {
      final pending = Completer<SessionModel?>();
      await _pump(
        tester,
        const StartupScreen(),
        auth: _Auth(session: () => pending.future),
        settle: false,
      );
      expect(find.byType(BrandLogo), findsOneWidget);
      expect(find.bySemanticsLabel('Loading'), findsOneWidget);
      expect(find.byType(FilledButton), findsNothing);

      for (final dark in [false, true]) {
        await _pump(
          tester,
          const StartupScreen(),
          dark: dark,
          auth: _Auth(session: () async => throw const SessionCheckFailed()),
        );
        final colors = Theme.of(
          tester.element(find.byType(StartupScreen)),
        ).colorScheme;
        expect(find.byType(BrandLogo), findsOneWidget);
        expect(find.byIcon(Icons.cloud_off_outlined), findsOneWidget);
        expect(
          find.textContaining('sign-in on this device was kept'),
          findsOneWidget,
        );
        expect(find.byType(AppButton), findsOneWidget);
        expect(_height(tester, 'Retry'), greaterThanOrEqualTo(56));
        // BRAND-1: nothing red beside the logo.
        for (final text in tester.widgetList<Text>(find.byType(Text))) {
          expect(text.style?.color, isNot(colors.error));
        }
        for (final icon in tester.widgetList<Icon>(find.byType(Icon))) {
          expect(icon.color, isNot(colors.error));
        }
      }
    });

    testWidgets('workspace chooser: company row, branch group, reporting '
        'apart, pinned Continue', (tester) async {
      final branches = _Workspaces(_branchStep());
      await _pump(tester, const WorkspaceScreen(), workspaces: branches);
      _expectHeading(tester, 'Choose workspace');
      expect(find.widgetWithText(TextButton, 'Sign out'), findsOneWidget);
      expect(find.byType(AppAvatar), findsOneWidget);
      expect(find.text('North Trading'), findsOneWidget);
      expect(find.byType(RadioListTile<int>), findsNWidgets(3));

      // "All branches" stands apart, under its own label.
      final reporting = tester.getRect(find.text('Reporting'));
      final lastBranch = tester.getRect(
        find.text('00002 · Downtown Branch With A Long Name'),
      );
      final all = tester.getRect(find.text('All branches'));
      expect(reporting.top, greaterThan(lastBranch.bottom));
      expect(all.top, greaterThan(reporting.bottom));
      expect(
        find.text('Reports only. Invoices need one branch.'),
        findsOneWidget,
      );

      final next = find.widgetWithText(FilledButton, 'Continue');
      expect(tester.widget<FilledButton>(next).onPressed, isNull);
      expect(tester.getSize(next).height, greaterThanOrEqualTo(56));
      // Pinned: under every row, and on screen without scrolling.
      expect(tester.getTopLeft(next).dy, greaterThan(all.bottom));
      expect(next.hitTestable(), findsOneWidget);

      expect(find.byIcon(Icons.check), findsNothing);
      await tester.tap(find.text('00001 · Main'));
      await tester.pump();
      expect(find.byIcon(Icons.check), findsOneWidget);
      await tester.tap(next);
      expect(branches.chosen, [1]);

      await _pump(
        tester,
        const WorkspaceScreen(),
        workspaces: _Workspaces(_companyStep(3)),
      );
      _expectHeading(tester, 'Choose workspace');
      expect(find.text('Seller company'), findsOneWidget);
      expect(find.byType(AppAvatar), findsNWidgets(3));
      expect(find.byType(ListTile), findsNWidgets(3));
    });
  });

  group('UIUX-P5 account', () {
    testWidgets('account: identity card, grouped fields, pinned Save', (
      tester,
    ) async {
      await _pump(
        tester,
        const Scaffold(body: AccountScreen()),
        size: const Size(390, 3200),
      );
      final avatar = find.byWidgetPredicate(
        (w) => w is AppAvatar && w.size == 56,
      );
      expect(avatar, findsOneWidget);
      final name = tester.getRect(
        find.byWidgetPredicate((w) => w is Text && w.data == 'Sam Staff'),
      );
      final email = tester.getRect(find.text(_user.email));
      expect(name.left, greaterThanOrEqualTo(tester.getRect(avatar).right));
      expect(email.left, name.left);
      expect(email.top, greaterThanOrEqualTo(name.bottom));

      // The fields sit in short, named groups.
      for (final title in ['Name', 'Contact', 'Personal']) {
        expect(
          find.descendant(
            of: find.byType(FormSection),
            matching: find.text(title),
          ),
          findsOneWidget,
        );
      }
      expect(find.byType(FormSection), findsNWidgets(3));
      for (final label in ['Display name', 'Phone number', 'Birth date']) {
        expect(find.text(label), findsOneWidget);
      }
      for (final label in ['Profile', 'Photo and signature', 'Account']) {
        expect(
          find.descendant(
            of: find.byType(AppGroupLabel),
            matching: find.text(label),
          ),
          findsOneWidget,
        );
      }
      expect(_height(tester, 'Save profile'), greaterThanOrEqualTo(56));

      // Delete stays last.
      expect(
        tester.getTopLeft(find.text('Delete my account')).dy,
        greaterThan(tester.getTopLeft(find.text('Security')).dy),
      );
    });

    testWidgets('security: state as an icon and words, three sections', (
      tester,
    ) async {
      await _pump(
        tester,
        const Scaffold(body: SecurityScreen()),
        size: const Size(390, 2400),
      );
      expect(find.byType(FormSection), findsNWidgets(3));
      expect(find.text('Status: off'), findsOneWidget);
      expect(find.byIcon(Icons.shield_outlined), findsOneWidget);
      expect(find.byIcon(Icons.login), findsOneWidget);
      expect(find.byIcon(Icons.schedule), findsOneWidget);
      // The rules sit under the new password.
      final field = tester.getRect(
        find.widgetWithText(TextField, 'New password'),
      );
      final rules = tester.getRect(find.byType(PasswordChecklist));
      expect(rules.top - field.bottom, inInclusiveRange(0, 12));
      expect(_height(tester, 'Change password'), greaterThanOrEqualTo(56));
      expect(_height(tester, 'Turn on two-factor'), greaterThanOrEqualTo(56));
    });

    testWidgets('delete account: what must be true, then the action last', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await _pump(
        tester,
        const DeleteAccountScreen(),
        size: const Size(390, 1600),
      );
      expect(find.bySemanticsLabel(RegExp(r': not met$')), findsNWidgets(2));
      final delete = find.widgetWithText(FilledButton, 'Delete my account');
      expect(tester.widget<FilledButton>(delete).onPressed, isNull);
      expect(tester.getSize(delete).height, greaterThanOrEqualTo(56));
      expect(
        tester.getTopLeft(delete).dy,
        greaterThan(
          tester.getRect(find.byKey(const Key('delete-account-password'))).top,
        ),
      );

      await tester.enterText(
        find.byKey(const Key('delete-account-email')),
        _user.email,
      );
      await tester.enterText(
        find.byKey(const Key('delete-account-password')),
        'secret',
      );
      await tester.pump();
      expect(find.bySemanticsLabel(RegExp(r': met$')), findsNWidgets(2));
      expect(find.text('Met'), findsNWidgets(2));
      expect(tester.widget<FilledButton>(delete).onPressed, isNotNull);
      handle.dispose();
    });

    testWidgets('theme toggle: a round tonal button on a 48 dp target', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      await tester.pumpWidget(
        ProviderScope(
          overrides: [sharedPreferencesProvider.overrideWithValue(prefs)],
          child: const MaterialApp(
            home: Scaffold(body: Center(child: ThemeModeIconButton())),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final button = find.byType(IconButton);
      expect(find.byTooltip(RegExp('^Theme: ')), findsOneWidget);
      final size = tester.getSize(button);
      expect(size.width, greaterThanOrEqualTo(48));
      expect(size.height, greaterThanOrEqualTo(48));
      final style = tester.widget<IconButton>(button).style;
      expect(style?.shape?.resolve({}), isA<CircleBorder>());
      expect(style?.backgroundColor?.resolve({}), isNotNull);
    });
  });

  // STR-3: the legal links on the entry screens, on a small phone with
  // large text, in both themes: reachable, 48 dp, nothing overflows.
  group('STR-3 legal links', () {
    final screens = <String, (Widget Function(), List<String>)>{
      'register': (
        () => const RegisterScreen(),
        ['Terms of Use', 'Privacy Policy'],
      ),
    };
    for (final MapEntry(key: name, value: (screen, links)) in screens.entries) {
      testWidgets('$name: 360 x 640 at 200 %, light and dark', (tester) async {
        for (final dark in [false, true]) {
          await _pump(
            tester,
            screen(),
            size: const Size(360, 640),
            scale: 2,
            dark: dark,
          );
          expect(tester.takeException(), isNull, reason: 'dark $dark');
          for (final label in links) {
            final link = find.widgetWithText(TextButton, label);
            await tester.ensureVisible(link);
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull, reason: label);
            final size = tester.getSize(link);
            expect(size.width, greaterThanOrEqualTo(48), reason: label);
            expect(size.height, greaterThanOrEqualTo(48), reason: label);
          }
        }
      });
    }
  });
}
