// RON-375: the sign-in card and the two workspace steps (mockups 01, 02),
// on a phone and a tablet. What the screens do is covered elsewhere.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/core/app_info/app_version.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/google_id_token_source.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/auth/presentation/widgets/google_sign_in_button.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/screens/workspace_screen.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/shared/widgets/display/step_progress_bar.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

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

class FakeWorkspaces extends WorkspaceController {
  FakeWorkspaces(this.step);

  final WorkspaceStep step;
  final chosen = <Object?>[];

  @override
  Future<WorkspaceStep> build() async => step;

  @override
  Future<void> chooseCompany(String companyId) async => chosen.add(companyId);

  @override
  void chooseBranch(int? branchId) => chosen.add(branchId);
}

ClientWorkspace _company(int i, {String? tin}) => ClientWorkspace(
  id: 'c$i',
  name: i == 0 ? 'North Ledger Partners' : 'Client Company $i',
  tradeName: null,
  isHome: i == 0,
  isArchived: false,
  canEnter: true,
  tin: tin,
);

ChooseCompany companyStep(
  int count, {
  String? current = 'c0',
  int first = 0,
  bool rejected = false,
}) => ChooseCompany(
  companies: [
    for (var i = first; i < first + count; i++)
      _company(i, tin: i == 2 ? null : '000-000-00$i'),
  ],
  currentCompanyId: current,
  rejected: rejected,
);

ChooseBranch branchStep({bool canSwitchCompany = true}) => ChooseBranch(
  companyName: 'Client Company 1',
  directory: const BranchWorkspaceDirectory(
    companyId: 'c1',
    isAdmin: true,
    assignedBranchId: null,
    branches: [
      BranchWorkspace(id: 1, name: 'Main', code: '00001', isHeadOffice: true),
      BranchWorkspace(id: 2, name: 'South', code: '00002', isHeadOffice: false),
    ],
  ),
  preselected: 1,
  canSwitchCompany: canSwitchCompany,
);

/// The sizes every screen is checked at (RON-382), with the text scales.
const windows = <(Size, double)>[
  (Size(360, 640), 1),
  (Size(360, 640), 2),
  (Size(600, 960), 1),
  (Size(800, 1280), 1),
  (Size(1280, 800), 1),
];

Future<FakeWorkspaces?> pumpEntry(
  WidgetTester tester, {
  WorkspaceStep? step,
  Size size = const Size(390, 844),
  double scale = 1,
  bool dark = false,
  bool keyboard = false,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.view.viewInsets = keyboard
      ? const FakeViewPadding(bottom: 280)
      : FakeViewPadding.zero;
  addTearDown(tester.view.reset);
  final workspaces = step == null ? null : FakeWorkspaces(step);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        authRepositoryProvider.overrideWithValue(_Auth()),
        googleIdTokenSourceProvider.overrideWithValue(_Google()),
        installedAppProvider.overrideWithValue(
          const InstalledApp(version: '1.0.0', build: '1', platform: 'android'),
        ),
        if (workspaces != null)
          workspaceControllerProvider.overrideWith(() => workspaces),
      ],
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        // As the router wraps both screens.
        home: CentredPage(
          child: step == null ? const LoginScreen() : const WorkspaceScreen(),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return workspaces;
}

void main() {
  final screens = <String, WorkspaceStep?>{
    'sign-in': null,
    'company step': companyStep(5),
    'company step, searchable': companyStep(12, rejected: true),
    'branch step': branchStep(),
  };
  for (final MapEntry(key: name, value: step) in screens.entries) {
    testWidgets('$name: nothing overflows on a phone or a tablet, light and '
        'dark, keyboard up and down', (tester) async {
      for (final (size, scale) in windows) {
        for (final dark in [false, true]) {
          for (final keyboard in [false, true]) {
            await pumpEntry(
              tester,
              step: step,
              size: size,
              scale: scale,
              dark: dark,
              keyboard: keyboard,
            );
            expect(
              tester.takeException(),
              isNull,
              reason: '$size x$scale dark $dark keyboard $keyboard',
            );
          }
        }
      }
    });

    testWidgets('$name: tap targets and labels', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpEntry(tester, step: step);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });
  }

  group('sign-in', () {
    testWidgets('one card holds the greeting, the fields and both ways to '
        'sign in; the links sit under it', (tester) async {
      await pumpEntry(tester);
      final card = find.byType(AuthCard);
      Finder inCard(Finder what) => find.descendant(of: card, matching: what);
      for (final what in [
        find.text('Welcome back'),
        find.widgetWithText(TextFormField, 'Email'),
        find.widgetWithText(TextFormField, 'Password'),
        find.text('Forgot password?'),
        find.text('Keep me signed in'),
        find.widgetWithText(FilledButton, 'Sign in'),
        find.byType(OrDivider),
        find.text(GoogleSignInButton.label),
      ]) {
        expect(inCard(what), findsOneWidget, reason: '$what');
      }
      expect(inCard(find.byType(BrandLogo)), findsNothing);
      expect(
        tester.getSize(find.widgetWithText(FilledButton, 'Sign in')).height,
        AppSizes.control,
      );
      final bottom = tester.getRect(card).bottom;
      for (final label in [
        'Create account',
        'Help and information',
        'Privacy policy',
        'Version 1.0.0 (1)',
      ]) {
        expect(
          tester.getRect(find.text(label)).top,
          greaterThanOrEqualTo(bottom),
          reason: label,
        );
      }
    });

    testWidgets('"Keep me signed in" is one switch with its explanation', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpEntry(tester);
      final node = tester.getSemantics(find.text('Keep me signed in'));
      expect(node.label, contains('signed out when the app closes'));
      expect(
        node,
        isSemantics(hasToggledState: true, isToggled: true, hasTapAction: true),
      );
      await tester.tap(find.text('Keep me signed in'));
      await tester.pumpAndSettle();
      expect(tester.widget<Switch>(find.byType(Switch)).value, isFalse);
      handle.dispose();
    });

    testWidgets('the card is centred on a tablet', (tester) async {
      for (final size in const [Size(800, 1280), Size(1280, 800)]) {
        await pumpEntry(tester, size: size);
        final card = tester.getRect(find.byType(AuthCard));
        expect(card.center.dx, closeTo(size.width / 2, 1));
        expect(card.width, lessThanOrEqualTo(authMaxWidth));
      }
    });
  });

  group('company step', () {
    testWidgets('step 1 of 2; the firm apart from its clients; the TIN the '
        'server sent', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpEntry(tester, step: companyStep(5));
      expect(find.bySemanticsLabel('Step 1 of 2'), findsOneWidget);
      expect(find.byType(GroupedListCard), findsNWidgets(2));
      final clients = tester.getRect(find.text('Client companies'));
      expect(
        tester.getRect(find.text('North Ledger Partners')).bottom,
        lessThan(clients.top),
      );
      expect(
        tester.getRect(find.text('Client Company 1')).top,
        greaterThan(clients.bottom),
      );
      expect(find.text('TIN 000-000-001'), findsOneWidget);
      // Company 2 has none: no empty line and no placeholder.
      expect(find.textContaining('TIN'), findsNWidgets(4));
      // The open company is marked by an icon, not by its tint alone.
      expect(find.byIcon(Icons.check_circle), findsOneWidget);
      handle.dispose();
    });

    testWidgets('"Continue with" opens the company of the session; a row '
        'opens its own', (tester) async {
      final workspaces = await pumpEntry(tester, step: companyStep(5));
      final button = find.widgetWithText(
        FilledButton,
        'Continue with North Ledger Partners',
      );
      expect(button.hitTestable(), findsOneWidget);
      expect(
        tester.getSize(button).height,
        greaterThanOrEqualTo(AppSizes.control),
      );
      await tester.tap(button);
      await tester.tap(find.text('Client Company 3'));
      expect(workspaces!.chosen, ['c0', 'c3']);
    });

    testWidgets('no button when the session is in none of them, and no firm '
        'group when the firm is not offered', (tester) async {
      await pumpEntry(
        tester,
        step: companyStep(3, first: 1, current: 'elsewhere'),
      );
      expect(find.byType(FilledButton), findsNothing);
      expect(find.byType(GroupedListCard), findsOneWidget);
      expect(find.text('Your firm'), findsNothing);
    });

    testWidgets('search keeps only the group that matches', (tester) async {
      await pumpEntry(tester, step: companyStep(12));
      await tester.enterText(find.byType(TextField), 'company 7');
      await tester.pump();
      expect(find.byType(GroupedListCard), findsOneWidget);
      expect(find.text('Client Company 7'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'nothing like it');
      await tester.pump();
      expect(find.text('No companies match.'), findsOneWidget);
    });
  });

  group('branch step', () {
    testWidgets('step 2 of 2 only when there was a step 1', (tester) async {
      await pumpEntry(tester, step: branchStep());
      expect(
        tester.widget<StepProgressBar>(find.byType(StepProgressBar)).step,
        2,
      );
      await pumpEntry(tester, step: branchStep(canSwitchCompany: false));
      expect(find.byType(StepProgressBar), findsNothing);
    });
  });

  testWidgets('both steps: the pinned button lines up with the page', (
    tester,
  ) async {
    for (final (size, scale) in windows.where((w) => w.$2 == 1)) {
      for (final step in <WorkspaceStep>[companyStep(5), branchStep()]) {
        await pumpEntry(tester, step: step, size: size, scale: scale);
        final button = tester.getRect(find.byType(FilledButton));
        final card = tester.getRect(find.byType(GroupedListCard).first);
        expect(button.left, card.left, reason: '$size $step');
        expect(button.right, card.right, reason: '$size $step');
        expect(card.width, lessThanOrEqualTo(AppLayout.contentWidth));
        expect(card.center.dx, size.width / 2);
      }
    }
  });

  test('a directory without a TIN is still accepted', () {
    Map<String, Object?> row(Object? tin) => {
      'id': 'c1',
      'name': 'Client',
      'tradeName': null,
      'isHome': false,
      'isArchived': false,
      'canEnter': true,
      'tin': tin,
    };
    expect(ClientWorkspace.fromJson(row('000-000-001')).tin, '000-000-001');
    for (final tin in ['', ' ', null, 7]) {
      expect(ClientWorkspace.fromJson(row(tin)).tin, isNull);
    }
  });
}
