// RON-414: once setup is finished, invoices are never blocked by the old
// "Still required before issuing" list; a missing number range is asked for
// in the new-invoice form, as on the web.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_numbering_section.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_readiness_panel.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _state({required bool finished}) => {
  'companyId': 'c1',
  // Products, customers and the number range are still missing.
  'isComplete': false,
  'onboardingFinished': finished,
  'requirements': {'companyProfile': true, 'taxConfiguration': true},
  'setupSteps': {'company': true, 'tax': true, 'template': true},
  'skippedSteps': <String>[],
};

Access _access({bool admin = true, bool readOnly = false}) {
  final facts = AccessFacts(
    allowedRoutes: const {
      '/accounting/sales-invoice',
      '/accounting/company-profile',
      '/settings/branches',
    },
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: admin,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

const _series = {
  'id': 7,
  'companyId': 'c1',
  'documentType': 'sales_invoice',
  'prefix': '',
  'startNo': 1,
  'nextNo': 1,
  'endNo': 500,
  'isActive': true,
  'isPrimary': true,
};

class _Server implements HttpClientAdapter {
  bool finished = true;

  /// The numbering answer.
  (int, Object?) numbering = (
    404,
    {'message': 'No active sales invoice series is configured.'},
  );
  int saveStatus = 201;
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    ResponseBody json(Object? body, int status) => ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
    if (path.endsWith('/setup/state')) {
      return json(_state(finished: finished), 200);
    }
    if (path.endsWith('/resolve-document-series')) {
      return json(numbering.$2, numbering.$1);
    }
    if (path.endsWith('/document-series') && options.method == 'POST') {
      if (saveStatus != 201) {
        return json({'message': 'That range overlaps another.'}, saveStatus);
      }
      numbering = (200, {'source': 'company', 'series': _series});
      return json({'series': _series}, 201);
    }
    return json({'message': 'unexpected $path'}, 500);
  }

  List<RequestOptions> get saves =>
      requests.where((r) => r.method == 'POST').toList();

  @override
  void close({bool force = false}) {}
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

void main() {
  late _Server server;
  setUp(() => server = _Server());

  Future<GoRouter> pump(
    WidgetTester tester,
    Widget child, {
    Access? access,
    Size size = const Size(400, 3000),
    double scale = 1,
  }) async {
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
        accessProvider.overrideWith((ref) async => access ?? _access()),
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
    addTearDown(container.dispose);
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) =>
              Scaffold(body: SingleChildScrollView(child: child)),
        ),
        GoRoute(
          path: '/more/branch-numbering',
          builder: (_, _) => const Text('branch numbering'),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
          routerConfig: router,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(scale)),
            child: child!,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    return router;
  }

  final invoices = shellDestinations.firstWhere((d) => d.id == 'invoices');
  Widget page() => Column(
    children: [DestinationActions(invoices), const SetupReadinessPanel()],
  );
  bool createEnabled(WidgetTester tester) =>
      tester
          .widget<FilledButton>(
            find.ancestor(
              of: find.text('New invoice'),
              matching: find.byWidgetPredicate((w) => w is FilledButton),
            ),
          )
          .onPressed !=
      null;

  group('setup no longer blocks invoices once it is finished', () {
    testWidgets('finished but not complete: no card, and create is on', (
      tester,
    ) async {
      await pump(tester, page());
      expect(find.text('Finish invoice setup'), findsNothing);
      expect(find.text('Still required before issuing'), findsNothing);
      expect(createEnabled(tester), isTrue);
    });

    testWidgets('unfinished: the administrator sees the steps, no list', (
      tester,
    ) async {
      server.finished = false;
      await pump(tester, page());
      expect(find.text('Finish invoice setup'), findsOneWidget);
      expect(find.text('Still required before issuing'), findsNothing);
      expect(createEnabled(tester), isFalse);
    });

    testWidgets('staff are never held by setup, and it is not read', (
      tester,
    ) async {
      server.finished = false;
      await pump(tester, page(), access: _access(admin: false));
      expect(find.text('Invoicing is not set up yet'), findsNothing);
      expect(createEnabled(tester), isTrue);
      expect(server.requests, isEmpty);
    });

    test('readiness follows onboarding, not the requirements', () {
      for (final finished in [true, false]) {
        expect(
          issueReadinessOf(
            AsyncData(parseSetupReadiness(_state(finished: finished))),
          ),
          finished ? IssueReadiness.ready : IssueReadiness.incomplete,
        );
      }
    });
  });

  group('the number range in the new-invoice form', () {
    Future<void> fill(WidgetTester tester, String key, String text) async {
      await tester.enterText(find.byKey(ValueKey('series-$key')), text);
      await tester.pump();
    }

    Widget section({int? digits = 6}) =>
        InvoiceNumberingSection(documentType: 'sales_invoice', digits: digits);

    testWidgets('an administrator adds only the range, then it goes away', (
      tester,
    ) async {
      await pump(tester, section());
      expect(
        find.text('No active sales invoice series is configured.'),
        findsOneWidget,
      );
      expect(find.text('Set up sales invoice numbering'), findsOneWidget);
      // The web's rangeOnly: no prefix, references or branch series.
      expect(find.text('Prefix (optional)'), findsNothing);
      expect(find.text('Client BIR references (optional)'), findsNothing);
      expect(find.text('Branch invoice series'), findsNothing);

      await fill(tester, 'startNo', '000001');
      // A new range starts unused: the next number follows the first.
      expect(
        tester
            .widget<TextFormField>(find.byKey(const ValueKey('series-nextNo')))
            .controller!
            .text,
        '000001',
      );
      await fill(tester, 'endNo', '000500');
      expect(
        find.text('Your invoices will be numbered 000001 to 000500.'),
        findsOneWidget,
      );
      await tester.tap(find.text('Save invoice numbering'));
      await tester.pumpAndSettle();

      expect(server.saves, hasLength(1));
      final body = server.saves.single.data as Map;
      expect(body['startNo'], 1);
      expect(body['nextNo'], 1);
      expect(body['endNo'], 500);
      expect(body['documentType'], 'sales_invoice');
      expect(server.saves.single.headers['Idempotency-Key'], isA<String>());
      expect(find.text('Save invoice numbering'), findsNothing);
    });

    testWidgets('a short number is refused before anything is sent', (
      tester,
    ) async {
      await pump(tester, section());
      await fill(tester, 'startNo', '1');
      await tester.tap(find.text('Save invoice numbering'));
      await tester.pumpAndSettle();
      expect(
        find.text(
          'Starting number must have exactly 6 digits. You typed 1. To use 1, '
          'type 000001.',
        ),
        findsOneWidget,
      );
      expect(server.saves, isEmpty);
    });

    testWidgets('a refused range shows the reason and keeps the entries', (
      tester,
    ) async {
      server.saveStatus = 400;
      await pump(tester, section());
      await fill(tester, 'startNo', '000001');
      await fill(tester, 'endNo', '000500');
      await tester.tap(find.text('Save invoice numbering'));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('That range overlaps another.'),
        findsOneWidget,
      );
      expect(find.text('000500'), findsOneWidget);
    });

    testWidgets('staff see who can add it, and no fields', (tester) async {
      await pump(tester, section(), access: _access(admin: false));
      expect(
        find.text(
          'Ask your company administrator to configure invoice numbering '
          'before saving an invoice.',
        ),
        findsOneWidget,
      );
      expect(find.byType(TextFormField), findsNothing);
    });

    testWidgets('a branch with its own series gets the link instead', (
      tester,
    ) async {
      server.numbering = (
        404,
        {'source': 'branch', 'message': 'This branch has no series.'},
      );
      await pump(tester, section());
      expect(find.text('This branch has no series.'), findsOneWidget);
      expect(find.byType(TextFormField), findsNothing);
      await tester.tap(find.text('Open Branch & Numbering'));
      await tester.pumpAndSettle();
      expect(find.text('branch numbering'), findsOneWidget);
    });

    testWidgets('a saved range shows nothing', (tester) async {
      server.numbering = (200, {'source': 'company', 'series': _series});
      await pump(tester, section());
      expect(find.byType(TextFormField), findsNothing);
      expect(find.byType(Text), findsNothing);
    });

    testWidgets('a failed read says so, with Retry', (tester) async {
      server.numbering = (503, {'message': 'down'});
      await pump(tester, section());
      expect(
        find.text('Unable to load invoice numbering. Please retry.'),
        findsOneWidget,
      );
      server.numbering = (200, {'source': 'company', 'series': _series});
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.byType(Text), findsNothing);
    });

    testWidgets('360x640 at 200 % text: no overflow', (tester) async {
      await pump(tester, section(), size: const Size(360, 640), scale: 2);
      expect(tester.takeException(), isNull);
    });
  });

  test('number entry is the web’s (invoice-numbering.ts)', () {
    expect(formatSerial(1, 6), '000001');
    expect(serialCount('12', 6), '2 of 6 digits');
    expect(typeSerial('00000', '00000x', 6), '00000');
    expect(typeSerial('000001', '0000012', 6), '000001');
    // A saved longer number can still be shortened.
    expect(typeSerial('00000001', '0000000', 6), '0000000');
    expect(
      serialError('Starting number', '', 6),
      'Enter the starting number with all 6 digits, for example 000001.',
    );
    expect(
      serialError('Starting number', '000000', 6),
      'Starting number cannot be 000000. The lowest number is 000001.',
    );
    expect(serialError('Starting number', '000001', 6), isNull);
  });
}
