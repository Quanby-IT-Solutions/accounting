// WSP-3: gate work on setup readiness (F1 step 5, F2, P08, P09, P11, G08).
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_readiness_panel.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _state({
  bool complete = false,
  Map<String, bool> steps = const {},
  List<String> skipped = const [],
  Map<String, bool> requirements = const {},
  bool finished = false,
}) => {
  'companyId': 'c1',
  'isComplete': complete,
  'onboardingFinished': finished,
  'requirements': {
    'companyProfile': true,
    'taxConfiguration': false,
    'documentSeries': false,
    'productsServices': true,
    'customers': true,
    'usersRoles': true,
    ...requirements,
  },
  'setupSteps': {
    'company': true,
    'accounts': false,
    'tax': false,
    'template': false,
    'opening': false,
    ...steps,
  },
  'skippedSteps': skipped,
};

AccessFacts _facts({
  bool admin = true,
  bool readOnly = false,
  Set<String> routes = const {
    '/accounting/sales-invoice',
    '/accounting/company-profile',
  },
}) => AccessFacts(
  allowedRoutes: routes,
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: admin,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

class _Server implements HttpClientAdapter {
  _Server(this.state);

  Map<String, Object?>? state;
  int stateStatus = 200;
  bool holdState = false;
  final requests = <RequestOptions>[];

  /// Answers to the next writes, in order: a status, or `null` for a lost answer.
  final writeAnswers = <int?>[];

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/setup/state')) {
      if (holdState) await Completer<void>().future;
      return _json(
        stateStatus == 200 ? state : {'message': 'down'},
        status: stateStatus,
      );
    }
    if (path.endsWith('/setup/skip-step') ||
        path.endsWith('/setup/finish-onboarding')) {
      final answer = writeAnswers.isEmpty ? 201 : writeAnswers.removeAt(0);
      if (answer == null) {
        throw DioException.connectionError(
          requestOptions: options,
          reason: 'lost',
        );
      }
      if (answer >= 400) return _json({'message': 'refused'}, status: answer);
      if (path.endsWith('/skip-step')) {
        final step = (options.data as Map)['step'] as String;
        state = {
          ...state!,
          'skippedSteps': [...(state!['skippedSteps'] as List), step],
        };
      } else {
        state = {...state!, 'onboardingFinished': true};
      }
      return _json({'ok': true, ...state!}, status: 201);
    }
    return _json({'message': 'unexpected $path'}, status: 404);
  }

  List<RequestOptions> get writes =>
      requests.where((r) => r.method == 'POST').toList();

  @override
  void close({bool force = false}) {}
}

void main() {
  group('parse', () {
    test(
      'steps read Saved, Skipped or Needs setup; readiness is the server\'s',
      () {
        final readiness = parseSetupReadiness(
          _state(skipped: ['tax'], steps: {'template': true}),
        );
        expect(readiness.ready, isFalse);
        expect(readiness.steps[OnboardingStep.company], StepStatus.saved);
        expect(readiness.steps[OnboardingStep.tax], StepStatus.skipped);
        expect(StepStatus.skipped.label, 'Skipped');
        expect(readiness.steps[OnboardingStep.template], StepStatus.saved);
        expect(readiness.missing, [
          SetupRequirement.taxConfiguration,
          SetupRequirement.documentSeries,
        ]);
        expect(readiness.canFinishOnboarding, isTrue);
      },
    );

    test('a malformed answer is refused, never guessed', () {
      expect(
        () => parseSetupReadiness({'isComplete': 'yes'}),
        throwsA(isA<MalformedSetupState>()),
      );
      expect(
        () => parseSetupReadiness(null),
        throwsA(isA<MalformedSetupState>()),
      );
    });
  });

  group('issuing actions wait for readiness (AC3, AC4)', () {
    final access = Access(_facts(), computeCapabilities(_facts()));
    test(
      'create and post are disabled until the server says ready; other actions are not',
      () {
        for (final capability in issuingCapabilities) {
          expect(
            actionAvailability(
              access,
              capability,
              readiness: IssueReadiness.checking,
            ),
            ActionAvailability.setupChecking,
          );
          expect(
            actionAvailability(
              access,
              capability,
              readiness: IssueReadiness.failed,
            ),
            ActionAvailability.setupUnavailable,
          );
          expect(
            actionAvailability(
              access,
              capability,
              readiness: IssueReadiness.incomplete,
            ),
            ActionAvailability.setupIncomplete,
          );
          expect(
            actionAvailability(
              access,
              capability,
              readiness: IssueReadiness.ready,
            ),
            ActionAvailability.enabled,
          );
        }
        expect(
          actionAvailability(
            access,
            Capability.setupCompanyManage,
            readiness: IssueReadiness.failed,
          ),
          ActionAvailability.enabled,
        );
      },
    );

    test('no readiness reason claims a denial (P11)', () {
      for (final reason in [
        setupCheckingReason,
        setupUnavailableReason,
        setupIncompleteReason,
      ]) {
        expect(reason.toLowerCase(), isNot(contains('denied')));
        expect(reason.toLowerCase(), isNot(contains('administrator')));
        expect(reason.toLowerCase(), isNot(contains('permission')));
      }
    });
  });

  group('idempotency (P09)', () {
    test('keys are random UUID v4, one per intent', () {
      final keys = {for (var i = 0; i < 50; i++) newIdempotencyKey()};
      expect(keys, hasLength(50));
      for (final key in keys) {
        expect(
          key,
          matches(
            RegExp(
              r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
            ),
          ),
        );
      }
    });

    test(
      'the interceptor sends Idempotency-Key only on writes that carry one',
      () async {
        final server = _Server(_state());
        final dio = Dio()
          ..httpClientAdapter = server
          ..interceptors.add(IdempotencyInterceptor());
        final repo = SetupRepository(dio);
        await repo.state();
        await repo.skipStep(OnboardingStep.tax, key: 'not-a-uuid');
        final key = newIdempotencyKey();
        await repo.finishOnboarding(key: key);
        expect(server.requests[0].headers['Idempotency-Key'], isNull);
        expect(server.requests[1].headers['Idempotency-Key'], isNull);
        expect(server.requests[2].headers['Idempotency-Key'], key);
      },
    );

    test(
      'a lost answer is resent once with the same key; a refusal is not resent',
      () async {
        final server = _Server(_state());
        final dio = Dio()
          ..httpClientAdapter = server
          ..interceptors.add(IdempotencyInterceptor());
        final repo = SetupRepository(dio);
        server.writeAnswers.addAll([null, 201]);
        await repo.skipStep(OnboardingStep.tax);
        expect(server.writes, hasLength(2));
        expect(
          server.writes[0].headers['Idempotency-Key'],
          server.writes[1].headers['Idempotency-Key'],
        );
        server.writeAnswers.add(403);
        await expectLater(
          repo.finishOnboarding(),
          throwsA(isA<DioException>()),
        );
        expect(server.writes, hasLength(3));
        // Every registered write is replay-safe except SET-7's customer save
        // and SET-8's catalog save, never resent until their replay tests run.
        expect(WriteOperation.values.where((op) => !op.replaySafe), [
          WriteOperation.userCreate,
          WriteOperation.userUpdate,
          WriteOperation.customerSave,
          WriteOperation.catalogSave,
          // SET-4 (approved by the user, Dec 11).
          WriteOperation.taxCreate,
          WriteOperation.taxUpdate,
          WriteOperation.taxStatus,
          WriteOperation.branchSave,
          WriteOperation.branchSeriesSave,
          // SET-3 (approved by the user, Dec 11).
          WriteOperation.setupSaveTemplate,
          WriteOperation.terminalSave,
          WriteOperation.invoiceCreate,
          WriteOperation.invoiceUpdate,
          WriteOperation.invoicePost,
          WriteOperation.creditMemoIssue, // RON-406
          // ACC-6, until their replay tests are written.
          WriteOperation.accountUpdateProfile,
          WriteOperation.accountSetSignature,
          WriteOperation.accountUploadImage,
          // CRD-4 (approved by the user, Dec 11).
          WriteOperation.creditMemoPost,
          // CRD-6 (standing decision, Dec 11).
          WriteOperation.creditRefundPost,
          // DLV-2 (standing decision, Dec 11).
          WriteOperation.invoiceEmail,
          // ACC-9 (standing decision): guarded by the application version.
          WriteOperation.applicantSave,
          WriteOperation.applicantUploadDocument,
          WriteOperation.applicantRemoveDocument,
          WriteOperation.applicantSubmit,
          // SET-13, SET-14, SET-16 (standing decision, Dec 14).
          WriteOperation.seriesFooterSave,
          WriteOperation.taxPreset,
          WriteOperation.taxDelete,
          // SUP-1, SUP-2 (standing decision; approved append).
          WriteOperation.supportTicketOpen,
          WriteOperation.supportTicketAcknowledge,
          WriteOperation.supportTicketResolve,
          WriteOperation.serviceNoticeAcknowledge,
          // SET-18 (standing decision; approved append).
          WriteOperation.seriesCreate,
          // RON-320 (approved append).
          WriteOperation.clientCreate,
          WriteOperation.clientStatus,
          WriteOperation.clientDelete,
          WriteOperation.clientMemberSave,
          WriteOperation.clientMemberRemove,
          // RON-321 (approved append).
          WriteOperation.onboardingDecide,
          // RON-322 (approved append).
          WriteOperation.operationsProbe,
          WriteOperation.operationsExercise,
          WriteOperation.filingPrepare,
          WriteOperation.filingReceipt,
          WriteOperation.filingPublish,
          WriteOperation.incidentCreate,
          WriteOperation.incidentProgress,
          WriteOperation.incidentResolve,
          WriteOperation.releaseCreate,
          WriteOperation.supportContacts,
          WriteOperation.noticePublish,
          WriteOperation.noticeWithdraw,
          // RON-366 (standing decision; approved append).
          WriteOperation.branchRequestSubmit,
          WriteOperation.branchRequestCancel,
          // RON-367 (standing decision; approved append).
          WriteOperation.branchRequestDecide,
        ]);
      },
    );
  });

  group('panel', () {
    late _Server server;

    Future<GoRouter> pump(
      WidgetTester tester, {
      AccessFacts? facts,
      Size size = const Size(800, 2000),
      double textScale = 1,
      bool settle = true,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final f = facts ?? _facts();
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith(
            (ref) async => Access(f, computeCapabilities(f)),
          ),
          resumeRevalidationProvider.overrideWith(_Idle.new),
          currentWorkspaceProvider.overrideWithValue(
            const Workspace(
              userId: 'u1',
              companyId: 'c1',
              companyName: 'Company',
              branchId: 1,
              branchName: 'Head Office',
              canSwitchCompany: false,
              canSwitchBranch: false,
            ),
          ),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/invoices',
        routes: [
          GoRoute(
            path: '/invoices',
            builder: (context, state) => Scaffold(
              body: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  DestinationActions(
                    shellDestinations.firstWhere((d) => d.id == 'invoices'),
                  ),
                  const SetupReadinessPanel(),
                ],
              ),
            ),
          ),
          for (final path in [
            '/more/company-profile',
            '/more/tax-settings',
            '/more/invoice-setup',
            '/more/branch-numbering',
          ])
            GoRoute(
              path: path,
              builder: (context, state) => Scaffold(body: Text('screen $path')),
            ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp.router(
            routerConfig: router,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: TextScaler.linear(textScale)),
              child: child!,
            ),
          ),
        ),
      );
      if (settle) {
        await tester.pumpAndSettle();
      } else {
        for (var i = 0; i < 5; i++) {
          await tester.pump(const Duration(milliseconds: 50));
        }
      }
      return router;
    }

    FilledButton button(WidgetTester tester, String label) =>
        tester.widget<FilledButton>(
          find.ancestor(
            of: find.text(label),
            matching: find.byWidgetPredicate((w) => w is FilledButton),
          ),
        );

    setUp(() => server = _Server(_state()));

    testWidgets(
      'AC1: an administrator sees each missing step with a link to its screen',
      (tester) async {
        final router = await pump(tester);
        expect(find.text('Finish invoice setup'), findsOneWidget);
        expect(find.bySemanticsLabel('Company Profile: Saved'), findsOneWidget);
        expect(
          find.bySemanticsLabel('Tax Settings: Needs setup'),
          findsOneWidget,
        );
        expect(find.text('Open Company Profile'), findsNothing);
        expect(
          find.text('Branch and numbering (document series)'),
          findsOneWidget,
        );
        await tester.tap(find.text('Open Tax Settings'));
        await tester.pumpAndSettle();
        expect(router.state.matchedLocation, '/more/tax-settings');
      },
    );

    testWidgets(
      'AC2: staff see what an administrator must finish, with no setup links',
      (tester) async {
        await pump(
          tester,
          facts: _facts(admin: false, routes: {'/accounting/sales-invoice'}),
        );
        expect(find.text('Invoicing is not set up yet'), findsOneWidget);
        expect(
          find.text(
            'An administrator must finish: Tax settings, Branch and numbering (document series).',
          ),
          findsOneWidget,
        );
        expect(find.textContaining('Open '), findsNothing);
        expect(find.text('Skip'), findsNothing);
        expect(find.text('Finish onboarding'), findsNothing);
        expect(find.byType(TextButton), findsNothing);
        expect(button(tester, 'New invoice').onPressed, isNull);
      },
    );

    testWidgets('AC3: a skipped step reads Skipped, and issuing stays blocked', (
      tester,
    ) async {
      server.state = _state(skipped: ['tax'], steps: {'template': true});
      await pump(tester);
      expect(find.bySemanticsLabel('Tax Settings: Skipped'), findsOneWidget);
      expect(button(tester, 'New invoice').onPressed, isNull);
      expect(find.text(setupIncompleteReason), findsWidgets);
      // Finishing onboarding is offered, and still does not make the seller ready.
      expect(find.text('Finish onboarding'), findsOneWidget);
    });

    testWidgets('a ready seller: no panel, and issuing is enabled', (
      tester,
    ) async {
      server.state = _state(complete: true);
      await pump(tester);
      expect(find.text('Finish invoice setup'), findsNothing);
      expect(button(tester, 'New invoice').onPressed, isNotNull);
    });

    testWidgets(
      'AC4: while loading, create and post are disabled and nothing claims a denial',
      (tester) async {
        server.holdState = true;
        await pump(tester, settle: false);
        expect(find.text('Checking invoice setup'), findsOneWidget);
        expect(button(tester, 'New invoice').onPressed, isNull);
        expect(find.textContaining('denied'), findsNothing);
        expect(find.textContaining('administrator'), findsNothing);
      },
    );

    testWidgets(
      'AC4: when it fails, create and post stay disabled, with Retry and no denial',
      (tester) async {
        server.stateStatus = 503;
        await pump(tester);
        expect(find.text('Invoice setup could not be checked'), findsOneWidget);
        expect(button(tester, 'New invoice').onPressed, isNull);
        expect(find.textContaining('denied'), findsNothing);
        expect(find.textContaining('administrator'), findsNothing);
        server.stateStatus = 200;
        server.state = _state(complete: true);
        await tester.tap(find.text('Retry'));
        await tester.pumpAndSettle();
        expect(button(tester, 'New invoice').onPressed, isNotNull);
      },
    );

    testWidgets(
      'AC5: a read-only workspace sees the readiness view read-only',
      (tester) async {
        await pump(tester, facts: _facts(readOnly: true));
        expect(find.text(readOnlyReason), findsWidgets);
        expect(find.text('Skip'), findsNothing);
        expect(find.text('Finish onboarding'), findsNothing);
        expect(find.textContaining('Open '), findsNothing);
        expect(server.writes, isEmpty);
      },
    );

    testWidgets(
      'skip asks first; Cancel sends nothing; Skip sends one keyed write',
      (tester) async {
        await pump(tester);
        await tester.tap(find.widgetWithText(OutlinedButton, 'Skip').first);
        await tester.pumpAndSettle();
        expect(find.text('Skip Tax Settings for now?'), findsOneWidget);
        await tester.tap(find.text('Cancel'));
        await tester.pumpAndSettle();
        expect(server.writes, isEmpty);

        await tester.tap(find.widgetWithText(OutlinedButton, 'Skip').first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('Skip for now'));
        await tester.pumpAndSettle();
        expect(server.writes, hasLength(1));
        expect(server.writes.single.data, {'step': 'tax'});
        expect(server.writes.single.headers['Idempotency-Key'], isA<String>());
        // The server's new state is shown: the step now reads Skipped.
        expect(find.bySemanticsLabel('Tax Settings: Skipped'), findsOneWidget);
      },
    );

    testWidgets(
      'a refused skip shows a visible error and the server\'s state',
      (tester) async {
        server.writeAnswers.add(403);
        await pump(tester);
        await tester.tap(find.widgetWithText(OutlinedButton, 'Skip').first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('Skip for now'));
        await tester.pumpAndSettle();
        expect(
          find.text('The server did not accept this change for your account.'),
          findsOneWidget,
        );
        expect(
          find.bySemanticsLabel('Tax Settings: Needs setup'),
          findsOneWidget,
        );
      },
    );

    testWidgets('320 px wide at 200% text: no overflow', (tester) async {
      await pump(tester, size: const Size(320, 4000), textScale: 2);
      expect(tester.takeException(), isNull);
      expect(find.text('Finish invoice setup'), findsOneWidget);
    });

    testWidgets('Tab reaches the step link and Skip', (tester) async {
      await pump(tester);
      Future<bool> reaches(Finder target) async {
        for (var i = 0; i < 40; i++) {
          await tester.sendKeyEvent(LogicalKeyboardKey.tab);
          await tester.pump();
          final focused = FocusManager.instance.primaryFocus?.context;
          if (focused == null) continue;
          final node = find.byElementPredicate((e) => e == focused);
          if (find
              .descendant(of: node, matching: target)
              .evaluate()
              .isNotEmpty) {
            return true;
          }
        }
        return false;
      }

      expect(await reaches(find.text('Open Tax Settings')), isTrue);
      expect(await reaches(find.text('Skip')), isTrue);
    });

    testWidgets('meets tap-target and label guidelines', (tester) async {
      final handle = tester.ensureSemantics();
      await pump(tester);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });
  });
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}
