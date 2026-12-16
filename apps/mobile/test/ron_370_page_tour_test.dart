// RON-370: the workspace welcome and the page tour, as on the web.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/page_tour/data/sample_terms.dart';
import 'package:mobile/features/page_tour/data/welcome_progress.dart';
import 'package:mobile/features/page_tour/presentation/tour_target.dart';
import 'package:mobile/features/page_tour/presentation/workspace_tour.dart';
import 'package:mobile/features/page_tour/presentation/workspace_welcome.dart';
import 'package:mobile/features/setup/presentation/screens/setup_wizard_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Server implements HttpClientAdapter {
  bool finished = true;
  int status = 200;
  final skipped = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    if (path.endsWith('/setup/skip-step')) {
      skipped.add((options.data as Map)['step'] as String);
    }
    if (path.endsWith('/setup/finish-onboarding')) finished = true;
    final setup =
        path.endsWith('/setup/state') || options.method.toUpperCase() == 'POST';
    return ResponseBody.fromString(
      jsonEncode(
        setup && status == 200
            ? {
                'companyId': 'c1',
                'isComplete': false,
                'onboardingFinished': finished,
                'requirements': const <String, Object?>{},
                'setupSteps': const <String, Object?>{},
                'skippedSteps': skipped,
              }
            : {'message': 'not in this test'},
      ),
      setup ? status : 404,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

class _Auth extends AuthState {
  _Auth(this.createdAt, this.onSignOut);

  final DateTime? createdAt;
  final VoidCallback onSignOut;

  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {
      'id': 'u1',
      'name': 'Staff',
      'email': 's@x.test',
      'createdAt': ?createdAt?.toIso8601String(),
    },
  });

  @override
  Future<void> signOut({bool discardDrafts = false}) async => onSignOut();
}

Access _access({bool admin = false, Set<String>? routes}) {
  final facts = AccessFacts(
    allowedRoutes:
        routes ??
        {
          '/dashboard',
          '/accounting/sales-invoice',
          '/accounting/credit-memo',
          '/accounting/company-profile',
          '/accounting/customers',
          if (admin) '/accounting/audit-trail', // RON-416: the tab's grant
        },
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: admin,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

const _phone = Size(360, 640);
const _layouts = [
  (_phone, 1.0),
  (_phone, 2.0),
  (Size(600, 960), 1.0),
  (Size(800, 1280), 1.0),
  (Size(1280, 800), 1.0),
  // A phone on its side: the rail scrolls.
  (Size(640, 360), 1.0),
];

void main() {
  late _Server server;
  late SharedPreferences prefs;
  late GoRouter router;
  late WelcomeProgressStore store;

  setUp(() async {
    server = _Server();
    SharedPreferences.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
    store = WelcomeProgressStore(prefs);
  });

  /// One launch of the app. [prefs] outlives it, as on a phone.
  Future<void> pump(
    WidgetTester tester, {
    String start = '/dashboard',
    Size size = _phone,
    double textScale = 1,
    Brightness brightness = Brightness.light,
    bool reducedMotion = false,
    DateTime? createdAt,
    Access? access,
    String companyId = 'c1',
    bool autoStart = true,
    bool settle = true,
  }) async {
    await tester.pumpWidget(const SizedBox());
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        authStateProvider.overrideWith(
          () => _Auth(createdAt, () => router.go('/login')),
        ),
        accessProvider.overrideWith((ref) async => access ?? _access()),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        sharedPreferencesProvider.overrideWithValue(prefs),
        pageTourAutoStartProvider.overrideWithValue(autoStart),
        currentWorkspaceProvider.overrideWithValue(
          Workspace(
            userId: 'u1',
            companyId: companyId,
            companyName: 'Example Trading',
            branchId: 1,
            branchName: 'Head Office',
            canSwitchCompany: false,
            canSwitchBranch: true,
          ),
        ),
      ],
    );
    addTearDown(container.dispose);
    await container.read(authStateProvider.future);
    container.listen(currentUserProvider, (_, _) {});
    store = container.read(welcomeProgressStoreProvider);
    router = GoRouter(
      initialLocation: start,
      routes: [
        GoRoute(path: '/login', builder: (_, _) => const Text('sign-in page')),
        GoRoute(
          path: setupWizardRoute,
          builder: (_, _) => const SetupWizardScreen(),
        ),
        ShellRoute(
          builder: (context, state, child) =>
              AppShell(sideRail: true, child: child),
          routes: [
            GoRoute(path: '/', builder: (_, _) => const ShellHome()),
            for (final path in [
              '/dashboard',
              '/invoices',
              '/credit-memos',
              '/more/accounting-audit', // RON-416
            ])
              GoRoute(path: path, builder: (_, _) => Text('page $path')),
            GoRoute(path: '/more', builder: (_, _) => const MoreScreen()),
          ],
        ),
      ],
    );
    addTearDown(router.dispose);
    addTearDown(() => tester.pumpWidget(const SizedBox()));
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
          routerConfig: router,
          theme: brightness == Brightness.dark
              ? FlexThemeConfig.dark(AppColorScheme.brand)
              : FlexThemeConfig.light(AppColorScheme.brand),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: TextScaler.linear(textScale),
              disableAnimations: reducedMotion,
            ),
            child: child!,
          ),
        ),
      ),
    );
    if (settle) await tester.pumpAndSettle();
  }

  DateTime daysAgo(int days) => DateTime.now().subtract(Duration(days: days));
  String location() => router.routerDelegate.currentConfiguration.uri.path;
  final tour = find.byType(WorkspaceTour);
  final welcome = find.byType(WorkspaceWelcome);
  final agree = find.widgetWithText(FilledButton, 'I’ve read and agree');

  Future<void> press(WidgetTester tester, String label) async {
    await tester.ensureVisible(find.text(label).last);
    await tester.pumpAndSettle();
    await tester.tap(find.text(label).last);
    await tester.pumpAndSettle();
  }

  Future<void> readTerms(WidgetTester tester) async {
    for (var i = 0; i < 40; i++) {
      if (tester.widget<FilledButton>(agree).onPressed != null) break;
      await tester.drag(
        find.descendant(
          of: welcome,
          matching: find.byType(SingleChildScrollView),
        ),
        const Offset(0, -300),
      );
      await tester.pumpAndSettle();
    }
  }

  group('progress', () {
    test('is kept by user, and survives a broken value', () async {
      store.queue('u1', 'c1');
      expect(store.read('u1').stageFor('c1'), WelcomeStage.congratulations);
      expect(store.read('u1').stageFor('c2'), isNull);
      store.showTerms('u1');
      store.tourSeen('u1');
      store.agree('u1', version: termsVersion, companyId: 'c1');
      final progress = WelcomeProgressStore(prefs).read('u1');
      expect(progress.stage, isNull);
      expect(progress.tourSeen, isTrue);
      expect(progress.terms, containsPair('version', 'sample-1'));
      expect(progress.terms, containsPair('companyId', 'c1'));
      expect(DateTime.parse('${progress.terms!['agreedAt']}').isUtc, isTrue);
      expect(store.read('u2').tourSeen, isFalse);
      for (final broken in ['{', '[]', '{"companyId":4}', '{"stage":"x"}']) {
        await prefs.setString(WelcomeProgressStore.keyFor('u1'), broken);
        expect(store.read('u1').stage, isNull, reason: broken);
        expect(store.read('u1').tourSeen, isFalse, reason: broken);
      }
    });

    test('the tour starts by itself only once, for a new account on a first '
        'page', () {
      final now = DateTime.utc(2026, 12, 16);
      bool starts({
        WelcomeProgress progress = const WelcomeProgress(),
        String location = '/dashboard',
        DateTime? created,
        bool known = true,
      }) => shouldStartTour(
        progress: progress,
        location: location,
        accountCreatedAt: known ? created ?? DateTime.utc(2026, 12, 10) : null,
        now: now,
      );
      expect(starts(), isTrue);
      expect(starts(location: '/invoices'), isTrue);
      expect(starts(progress: const WelcomeProgress(tourSeen: true)), isFalse);
      expect(starts(location: '/credit-memos'), isFalse);
      expect(starts(created: DateTime.utc(2026)), isFalse);
      expect(starts(known: false), isFalse);
    });
  });

  group('steps', () {
    test('name only the pages a person can open', () {
      expect(
        [
          for (final step in tourSteps(_access(routes: {'/dashboard'})))
            step.title,
        ],
        ['Your dashboard', 'Choose your branch', 'Take this tour again'],
      );
      expect(
        [for (final step in tourSteps(_access())) step.title],
        [
          'Your dashboard',
          'Invoices',
          'Credit memos',
          'Setup',
          'Choose your branch',
          'Take this tour again',
        ],
      );
      expect([
        for (final step in tourSteps(_access(admin: true))) step.title,
      ], contains('Audit trail'));
    });

    test('show no amount, number or name', () {
      for (final step in tourSteps(_access(admin: true))) {
        expect('${step.title} ${step.body}', isNot(matches(r'[0-9₱@]')));
      }
      expect(sampleTerms, hasLength(10));
    });
  });

  group('the tour', () {
    testWidgets('opens once for a new account, and skipping is remembered', (
      tester,
    ) async {
      await pump(tester, createdAt: daysAgo(3));
      expect(tour, findsOneWidget);
      expect(find.text('1 of 6'), findsOneWidget);
      await press(tester, 'Skip tour');
      expect(tour, findsNothing);
      router.go('/invoices');
      await tester.pumpAndSettle();
      expect(tour, findsNothing);
      await pump(tester, createdAt: daysAgo(3));
      expect(tour, findsNothing);
    });

    testWidgets('also from the way in, and system Back skips it', (
      tester,
    ) async {
      await pump(tester, start: '/', createdAt: daysAgo(3));
      expect(location(), '/dashboard');
      expect(tour, findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(tour, findsNothing);
      expect(location(), '/dashboard');
      expect(store.read('u1').tourSeen, isTrue);
    });

    testWidgets('leaves others alone: an older account, another first page, a '
        'test run', (tester) async {
      await pump(tester, createdAt: daysAgo(60));
      expect(tour, findsNothing);
      await pump(tester);
      expect(tour, findsNothing);
      await pump(tester, createdAt: daysAgo(3), autoStart: false);
      expect(tour, findsNothing);
      await pump(tester, start: '/credit-memos', createdAt: daysAgo(3));
      expect(tour, findsNothing);
      // Moving on to a first page is not landing on one.
      router.go('/dashboard');
      await tester.pumpAndSettle();
      expect(tour, findsNothing);
      expect(store.read('u1').tourSeen, isFalse);
    });

    testWidgets('waits for an administrator’s setup', (tester) async {
      server.finished = false;
      final admin = _access(admin: true);
      await pump(tester, createdAt: daysAgo(3), access: admin);
      expect(tour, findsNothing);
      server.status = 500;
      await pump(tester, createdAt: daysAgo(3), access: admin);
      expect(tour, findsNothing);
      server
        ..status = 200
        ..finished = true;
      await pump(tester, createdAt: daysAgo(3), access: admin);
      expect(tour, findsOneWidget);
    });

    testWidgets('is reopened from More, and goes forward and back', (
      tester,
    ) async {
      store.tourSeen('u1');
      await pump(tester, start: '/more');
      await tester.scrollUntilVisible(find.text('Take a tour'), 200);
      await press(tester, 'Take a tour');
      expect(find.text('Your dashboard'), findsOneWidget);
      expect(find.text('Back'), findsNothing);
      await press(tester, 'Next');
      expect(find.text('2 of 6'), findsOneWidget);
      await press(tester, 'Back');
      expect(find.text('1 of 6'), findsOneWidget);
      for (var i = 0; i < 5; i++) {
        await press(tester, 'Next');
      }
      expect(find.text('Take this tour again'), findsOneWidget);
      expect(find.text('Skip tour'), findsNothing);
      await press(tester, 'Finish');
      expect(tour, findsNothing);
      expect(location(), '/more');
    });

    for (final (size, scale) in _layouts) {
      for (final brightness in Brightness.values) {
        testWidgets('fits ${size.width}x${size.height} at ${scale}x, '
            '${brightness.name}, beside what it explains', (tester) async {
          await pump(
            tester,
            createdAt: daysAgo(3),
            size: size,
            textScale: scale,
            brightness: brightness,
          );
          final steps = tourSteps(_access());
          final screen = Offset.zero & size;
          for (final (index, step) in steps.indexed) {
            expect(find.text(step.title), findsWidgets);
            final card = tester.getRect(
              find
                  .ancestor(
                    of: find.text('${index + 1} of ${steps.length}'),
                    matching: find.byType(Material),
                  )
                  .first,
            );
            final target = tourTargetRect(
              tester.element(find.byType(Navigator).first),
              step.target,
            )!;
            expect(screen.expandToInclude(card), screen, reason: step.title);
            expect(screen.expandToInclude(target), screen, reason: step.title);
            expect(card.overlaps(target), isFalse, reason: step.title);
            expect(tester.takeException(), isNull, reason: step.title);
            await expectLater(
              tester,
              meetsGuideline(androidTapTargetGuideline),
            );
            await tester.tap(find.byKey(const ValueKey('tour-next')));
            await tester.pumpAndSettle();
          }
          expect(tour, findsNothing);
        });
      }
    }

    testWidgets('follows the tabs to the side when the window changes', (
      tester,
    ) async {
      await pump(tester, createdAt: daysAgo(3));
      tester.view.physicalSize = const Size(1280, 800);
      await tester.pumpAndSettle();
      final card = tester.getRect(find.text('1 of 6'));
      expect(card.left, greaterThan(AppLayout.navRailWidth));
      expect(card.left, lessThan(AppLayout.navRailWidth + 100));
      expect(tester.takeException(), isNull);
    });
  });

  group('the welcome', () {
    testWidgets('follows a setup finished in the wizard', (tester) async {
      server.finished = false;
      await pump(
        tester,
        start: setupWizardRoute,
        size: const Size(400, 1400),
        access: _access(admin: true),
      );
      await press(tester, 'Skip for now');
      await press(tester, 'Skip for now');
      expect(welcome, findsNothing);
      await press(tester, 'Skip and open invoices');
      expect(server.finished, isTrue);
      expect(find.text('Congratulations, you’re all set!'), findsOneWidget);
    });

    testWidgets('congratulates, needs the terms read and agreed to, then opens '
        'the first tab and the tour', (tester) async {
      store.queue('u1', 'c1');
      await pump(tester, start: '/invoices');
      expect(find.text('Congratulations, you’re all set!'), findsOneWidget);
      await press(tester, 'Continue');
      expect(find.text('Scroll to the end to continue.'), findsOneWidget);
      expect(tester.widget<FilledButton>(agree).onPressed, isNull);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(welcome, findsOneWidget);
      await readTerms(tester);
      expect(find.text('You’ve reached the end.'), findsOneWidget);
      await press(tester, 'I’ve read and agree');
      expect(welcome, findsNothing);
      expect(location(), '/dashboard');
      expect(store.read('u1').terms, containsPair('version', termsVersion));
      expect(tour, findsOneWidget);
      await press(tester, 'Skip tour');
      await pump(tester);
      expect(welcome, findsNothing);
      expect(tour, findsNothing);
    });

    testWidgets('comes back at the terms until they are agreed to', (
      tester,
    ) async {
      store
        ..queue('u1', 'c1')
        ..tourSeen('u1');
      await pump(tester);
      await press(tester, 'Continue');
      await pump(tester);
      expect(agree, findsOneWidget);
      await readTerms(tester);
      await press(tester, 'I’ve read and agree');
      // The tour was seen before: it does not open again.
      expect(tour, findsNothing);
    });

    testWidgets('can be left by signing out, and is not lost', (tester) async {
      store.queue('u1', 'c1');
      await pump(tester);
      await press(tester, 'Continue');
      await press(tester, 'Sign out');
      expect(find.text('sign-in page'), findsOneWidget);
      expect(welcome, findsNothing);
      expect(store.read('u1').stage, WelcomeStage.terms);
      expect(store.read('u1').tourSeen, isFalse);
    });

    testWidgets('waits for its own company', (tester) async {
      store.queue('u1', 'c2');
      await pump(tester);
      expect(welcome, findsNothing);
      await pump(tester, companyId: 'c2');
      expect(welcome, findsOneWidget);
    });

    for (final (size, scale) in _layouts) {
      for (final brightness in Brightness.values) {
        testWidgets('fits ${size.width}x${size.height} at ${scale}x, '
            '${brightness.name}', (tester) async {
          store.queue('u1', 'c1');
          await pump(
            tester,
            size: size,
            textScale: scale,
            brightness: brightness,
          );
          expect(tester.takeException(), isNull);
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await press(tester, 'Continue');
          expect(tester.takeException(), isNull);
          await readTerms(tester);
          expect(tester.takeException(), isNull);
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          expect(
            tester.getSize(agree).width,
            lessThanOrEqualTo(AppLayout.contentWidth),
          );
          await press(tester, 'I’ve read and agree');
          expect(welcome, findsNothing);
        });
      }
    }
  });

  testWidgets('nothing moves with reduced motion', (tester) async {
    store.queue('u1', 'c1');
    await pump(tester, reducedMotion: true);
    await tester.tap(find.text('Continue'));
    await tester.pump();
    expect(agree, findsOneWidget);
    expect(tester.hasRunningAnimations, isFalse);
    store
      ..showTerms('u1')
      ..agree('u1', version: termsVersion, companyId: 'c1');
    await pump(tester, reducedMotion: true, createdAt: daysAgo(3));
    expect(tour, findsOneWidget);
    Rect card() => tester.getRect(find.byKey(const ValueKey('tour-next')));
    final ring = find.descendant(of: tour, matching: find.byType(CustomPaint));
    expect(ring, findsWidgets);
    await tester.tap(find.byKey(const ValueKey('tour-next')));
    await tester.pump();
    await tester.pump();
    final at = card();
    await tester.pumpAndSettle();
    expect(card(), at);
  });
}
