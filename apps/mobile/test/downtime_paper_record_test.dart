// OFF-8: recording a paper original in the downtime register (M27, F7).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/offline/data/downtime_paper_record.dart';
import 'package:mobile/features/offline/presentation/downtime_paper_record_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: null,
  branchName: 'All branches',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access(Set<String> routes, {bool readOnly = false}) {
  final facts = AccessFacts(
    allowedRoutes: routes,
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: false,
  );
  return Access(facts, computeCapabilities(facts));
}

final _writer = _access({
  '/accounting/reports/invoices-issued-during-downtime',
});
final _now = DateTime.utc(2026, 12, 10, 2); // 10:00 on 10 Dec in Manila

void main() {
  group('the draft (AC2)', () {
    PaperRecordDraft draft({
      BusinessDate? date,
      String time = '',
      String total = '',
      String vatable = '100.00',
    }) => PaperRecordDraft(
      bookletSerial: 'PB-0007',
      date: date ?? BusinessDate.tryCreate(2026, 12, 4),
      time: time,
      vatable: vatable,
      vat: '12.00',
      total: total,
    );

    test('no time: date-only, never a time from the device clock', () {
      final body = draft().payload();
      expect(body['issuedDate'], '2026-12-04');
      expect(body.containsKey('issuedAt'), isFalse);
    });

    test('a printed time is sent as its UTC instant', () {
      final body = draft(time: '14:30').payload();
      expect(body['issuedAt'], '2026-12-04T06:30:00.000Z');
      expect(body.containsKey('issuedDate'), isFalse);
    });

    test('no date picked is refused, never filled in', () {
      const empty = PaperRecordDraft(bookletSerial: 'PB-1', date: null);
      expect(empty.problems(_now), contains(PaperDraftProblem.date));
    });

    test('a future date or time is refused', () {
      expect(
        draft(date: BusinessDate.tryCreate(2026, 12, 11)).problems(_now),
        contains(PaperDraftProblem.future),
      );
      expect(
        draft(
          date: BusinessDate.tryCreate(2026, 12, 10),
          time: '10:30',
        ).problems(_now),
        contains(PaperDraftProblem.future),
      );
      expect(
        draft(
          date: BusinessDate.tryCreate(2026, 12, 10),
          time: '09:30',
        ).problems(_now),
        isEmpty,
      );
    });

    test('amounts are exact decimal strings; the total must reconcile', () {
      expect(draft().problems(_now), isEmpty);
      expect(draft(total: '112.00').problems(_now), isEmpty);
      expect(
        draft(total: '112.01').problems(_now),
        contains(PaperDraftProblem.total),
      );
      expect(
        draft(vatable: '1.005').problems(_now),
        contains(PaperDraftProblem.amount),
      );
      expect(draft().totalLabel, '112.00');
      // Cents stay exact far beyond a double's precision (P05).
      expect(paperCents('99999999999999.99'), BigInt.parse('9999999999999999'));
    });
  });

  test('downtime.paper.record is the server rule: write on a REPORT_PAGES '
      'grant (AC4)', () {
    for (final route in [
      '/accounting/reports/invoices-issued-during-downtime',
      '/accounting/sales-invoice',
      '/accounting/manual-invoices',
    ]) {
      expect(_access({route}).can(Capability.downtimePaperRecord), isTrue);
      expect(
        _access({route}, readOnly: true).can(Capability.downtimePaperRecord),
        isFalse,
      );
    }
    expect(
      _access({
        '/accounting/offline-reconciliation',
      }).can(Capability.downtimePaperRecord),
      isFalse,
    );
    expect(WriteOperation.downtimePaperRecord.replaySafe, isTrue);
  });

  group('screen', () {
    late _Server server;
    late LocalDatabase db;
    late OperationRecordStore records;

    setUp(() {
      server = _Server();
      db = LocalDatabase(NativeDatabase.memory());
      records = OperationRecordStore(database: (_) async => db);
      server.records = records;
    });
    tearDown(() => db.close());

    Future<void> pump(
      WidgetTester tester, {
      Access? access,
      Size size = const Size(800, 2600),
      double textScale = 1,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith((ref) async => access ?? _writer),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          operationRecordStoreProvider.overrideWithValue(records),
          paperRecordClockProvider.overrideWithValue(() => _now),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: downtimePaperRecordPath,
        routes: [
          GoRoute(
            path: downtimePaperRecordPath,
            builder: (context, state) =>
                const Scaffold(body: DowntimePaperRecordScreen()),
          ),
          GoRoute(
            path: '/more/downtime-report',
            builder: (context, state) =>
                const Scaffold(body: Text('report screen')),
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
      await tester.pumpAndSettle();
    }

    Future<void> enter(String label, String text, WidgetTester tester) async {
      await tester.enterText(find.widgetWithText(TextField, label), text);
    }

    Future<void> fill(WidgetTester tester, {String time = ''}) async {
      await enter('Booklet serial', 'PB-0007', tester);
      await tester.tap(find.bySemanticsLabel(RegExp('^Printed date')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('4'));
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();
      if (time.isNotEmpty) {
        await enter(
          'Printed time, HH:MM (leave blank if unknown)',
          time,
          tester,
        );
      }
      await enter('VATable amount', '100.00', tester);
      await enter('VAT', '12.00', tester);
      await enter('Customer name (optional)', 'Walk-in buyer', tester);
    }

    Future<void> record(WidgetTester tester) async {
      await tester.ensureVisible(find.text('Record paper invoice'));
      await tester.tap(find.text('Record paper invoice'));
      await tester.pumpAndSettle();
    }

    testWidgets('AC1: confirmed, saved on the phone first, sent once as '
        'report-only evidence', (tester) async {
      await pump(tester);
      await fill(tester);
      await record(tester);
      expect(find.text('Record this paper invoice?'), findsOneWidget);
      expect(find.textContaining('creates no sale, VAT'), findsOneWidget);
      await tester.tap(find.text('Record'));
      await tester.pumpAndSettle();

      final posts = server.posts;
      expect(posts, hasLength(1));
      final body = posts.single.data as Map;
      expect(body, {
        'bookletSerial': 'PB-0007',
        'issuedDate': '2026-12-04',
        'customerName': 'Walk-in buyer',
        'vatable': '100.00',
        'vat': '12.00',
      });
      // The operation_record existed, with this exact payload, before the
      // request left the phone.
      expect(server.recordAtPost, isNotNull);
      expect(OperationRecordStore.payloadOf(server.recordAtPost!), body);
      expect(
        server.recordAtPost!.operationUuid,
        posts.single.headers['Idempotency-Key'],
      );
      expect(find.text('Paper invoice recorded'), findsOneWidget);
      expect(find.textContaining('₱112.00'), findsOneWidget);
    });

    testWidgets('Cancel in the confirmation sends nothing', (tester) async {
      await pump(tester);
      await fill(tester);
      await record(tester);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(server.posts, isEmpty);
    });

    testWidgets('AC2: no date picked: refused with its reason, nothing sent', (
      tester,
    ) async {
      await pump(tester);
      await enter('Booklet serial', 'PB-0007', tester);
      await enter('VATable amount', '100.00', tester);
      await record(tester);
      expect(
        find.textContaining(PaperDraftProblem.date.message),
        findsOneWidget,
      );
      expect(find.text('Record this paper invoice?'), findsNothing);
      expect(server.posts, isEmpty);
    });

    testWidgets('AC2: a printed time is sent as an instant, and only then', (
      tester,
    ) async {
      await pump(tester);
      await fill(tester, time: '14:30');
      await record(tester);
      await tester.tap(find.text('Record'));
      await tester.pumpAndSettle();
      final body = server.posts.single.data as Map;
      expect(body['issuedAt'], '2026-12-04T06:30:00.000Z');
      expect(body.containsKey('issuedDate'), isFalse);
    });

    testWidgets('AC3: a lost answer is resent once with the same key and '
        'body; the server keeps one record', (tester) async {
      server.postStatus = [null, 200];
      await pump(tester);
      await fill(tester);
      await record(tester);
      await tester.tap(find.text('Record'));
      await tester.pumpAndSettle();
      final posts = server.posts;
      expect(posts, hasLength(2));
      expect(
        posts[1].headers['Idempotency-Key'],
        posts[0].headers['Idempotency-Key'],
      );
      expect(posts[1].data, posts[0].data);
      expect(find.text('Paper invoice recorded'), findsOneWidget);
    });

    testWidgets('AC3: a second loss locks the form; Try again sends the same '
        'key and payload', (tester) async {
      server.postStatus = [null, null, 200];
      await pump(tester);
      await fill(tester);
      await record(tester);
      await tester.tap(find.text('Record'));
      await tester.pumpAndSettle();
      expect(find.text(paperUnknownMessage), findsOneWidget);
      final serial = tester.widget<TextField>(
        find.widgetWithText(TextField, 'Booklet serial'),
      );
      expect(serial.enabled, isFalse);
      await tester.tap(find.text('Try again'));
      await tester.pumpAndSettle();
      final posts = server.posts;
      expect(posts, hasLength(3));
      expect(
        posts.map((p) => p.headers['Idempotency-Key']).toSet(),
        hasLength(1),
      );
      expect(posts.map((p) => jsonEncode(p.data)).toSet(), hasLength(1));
      expect(find.text('Paper invoice recorded'), findsOneWidget);
    });

    testWidgets('AC3: changed facts or a legacy serial (409) show the '
        'conflict and are never resent', (tester) async {
      server.postStatus = [409];
      await pump(tester);
      await fill(tester);
      await record(tester);
      await tester.tap(find.text('Record'));
      await tester.pumpAndSettle();
      expect(server.posts, hasLength(1));
      expect(find.text(PaperRecordFailure.conflict.message), findsOneWidget);
      // The entered facts are kept for review.
      expect(find.text('PB-0007'), findsOneWidget);
    });

    testWidgets('AC4: a server refusal (403) shows denied; nothing resent', (
      tester,
    ) async {
      server.postStatus = [403];
      await pump(tester);
      await fill(tester);
      await record(tester);
      await tester.tap(find.text('Record'));
      await tester.pumpAndSettle();
      expect(server.posts, hasLength(1));
      expect(find.text(PaperRecordFailure.denied.message), findsOneWidget);
      expect(find.text('Paper invoice recorded'), findsNothing);
    });

    testWidgets('AC4: without the key the form is not offered', (tester) async {
      await pump(
        tester,
        access: _access({'/accounting/offline-reconciliation'}),
      );
      expect(find.byType(StateView), findsOneWidget);
      expect(find.text('Record paper invoice'), findsNothing);
      expect(server.posts, isEmpty);
    });

    testWidgets('a read-only workspace: shown disabled with the reason', (
      tester,
    ) async {
      await pump(
        tester,
        access: _access({
          '/accounting/reports/invoices-issued-during-downtime',
        }, readOnly: true),
      );
      final button = tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, 'Record paper invoice'),
      );
      expect(button.onPressed, isNull);
    });

    group('accessibility', () {
      testWidgets('no overflow at 320 px with 200 % text', (tester) async {
        await pump(tester, size: const Size(320, 5200), textScale: 2);
        expect(tester.takeException(), isNull);
      });

      testWidgets('tap targets and labels', (tester) async {
        final handle = tester.ensureSemantics();
        await pump(tester);
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        expect(
          find.bySemanticsLabel('Printed date, Not picked yet. Change'),
          findsOneWidget,
        );
        handle.dispose();
      });

      testWidgets('keyboard: Tab moves focus through the fields', (
        tester,
      ) async {
        await pump(tester);
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final first = FocusManager.instance.primaryFocus;
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        expect(FocusManager.instance.primaryFocus, isNot(first));
      });

      testWidgets('errors are visible text', (tester) async {
        await pump(tester);
        await record(tester);
        expect(
          find.textContaining(PaperDraftProblem.serial.message),
          findsOneWidget,
        );
      });
    });
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];

  /// Answers for successive POSTs: a status, or `null` for a lost answer.
  List<int?> postStatus = [];
  late OperationRecordStore records;
  OperationRecord? recordAtPost;

  List<RequestOptions> get posts =>
      requests.where((r) => r.method == 'POST').toList();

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
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    if (options.uri.path.endsWith('/einvoice/downtime-paper-invoices') &&
        options.method == 'POST') {
      final key = options.headers['Idempotency-Key'] as String;
      recordAtPost ??= await records.find(CacheContext.of(_workspace()), key);
      final status = postStatus.isEmpty ? 200 : postStatus.removeAt(0);
      if (status == null) {
        throw DioException(
          requestOptions: options,
          type: DioExceptionType.connectionError,
        );
      }
      if (status != 200) {
        return _json({
          'success': false,
          'error': {'code': 'CONFLICT', 'message': 'anything'},
        }, status: status);
      }
      return _json({'id': 7, 'bookletSerial': 'PB-0007', 'total': '112.00'});
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
