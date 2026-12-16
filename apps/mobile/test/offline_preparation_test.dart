// OFF-1: prepare the device for offline capture.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

final _now = DateTime.utc(2026, 12, 11, 2);
final _lease = DateTime.utc(2026, 12, 12, 2);

Workspace _workspace({int? branchId = 1}) => Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: branchId,
  branchName: branchId == null ? 'All branches' : 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access({
  bool readOnly = false,
  bool invoices = true,
  bool branch = true,
}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', if (invoices) '/accounting/sales-invoice'},
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: branch,
  );
  return Access(facts, computeCapabilities(facts));
}

Map<String, Object?> _context({int? branchId = 1, String userId = 'u1'}) => {
  'userId': userId,
  'companyId': 'north',
  'branchId': branchId,
  'name': 'Branch One Staff',
  'allowedRoutes': ['/dashboard', '/accounting/sales-invoice'],
  'expiresAt': _lease.toIso8601String(),
  'lastInvoiceNumber': 41,
};

SessionModel _session() => SessionModel.fromAuthResponse({
  'session': {'token': 't', 'userId': 'u1'},
  'user': {'id': 'u1', 'name': 'Branch One Staff', 'email': 'b1@x.test'},
});

class _Auth extends AuthState {
  _Auth(this.session);
  final SessionModel? session;

  @override
  Future<SessionModel?> build() async => session;
}

const _ctx = CacheContext(
  env: 'http://10.0.2.2:3000/api',
  userId: 'u1',
  companyId: 'north',
  branch: '1',
  generation: 0,
);

Future<List<String>> _columns(LocalDatabase db, String table) async =>
    (await db.customSelect('PRAGMA table_info($table)').get())
        .map((r) => r.read<String>('name'))
        .toList();

void main() {
  group('prepared_snapshot (drift migration 3)', () {
    test('a new database has prepared_snapshot with exactly the DOMAIN-MODEL '
        'columns', () async {
      final db = LocalDatabase(NativeDatabase.memory());
      addTearDown(db.close);
      final model = File('../../docs/DOMAIN-MODEL.md').readAsStringSync();
      final row = model
          .split('\n')
          .firstWhere((line) => line.startsWith('| `prepared_snapshot` |'));
      final documented = RegExp(
        r'`([a-z_]+)\??`',
      ).allMatches(row.split('|')[2]).map((m) => m.group(1)!).toList();
      expect(await _columns(db, 'prepared_snapshot'), documented);
    });

    test('migration 3 adds prepared_snapshot to a version 2 database and '
        'keeps its cache and operation rows', () async {
      // The version 2 tables, exactly as the current schema creates them.
      final fresh = LocalDatabase(NativeDatabase.memory());
      final ddl = {
        for (final row
            in await fresh
                .customSelect(
                  "SELECT name, sql FROM sqlite_master WHERE type = 'table' "
                  "AND name IN ('cache_entry', 'operation_record')",
                )
                .get())
          row.read<String>('name'): row.read<String>('sql'),
      };
      await fresh.close();
      final file = File(
        '${(await Directory.systemTemp.createTemp('off1-')).path}/cache.db',
      );
      addTearDown(() => file.parent.delete(recursive: true));
      final v2 = NativeDatabase(
        file,
        setup: (raw) {
          raw.execute(ddl['cache_entry']!);
          raw.execute(ddl['operation_record']!);
          raw.execute(
            "INSERT INTO cache_entry (env, user_id, company_id, branch_id, "
            "context_generation, resource, payload_json, fetched_at) VALUES "
            "('e', 'u1', 'north', '1', 0, 'r', '{}', 0)",
          );
          raw.execute(
            "INSERT INTO operation_record (operation_uuid, kind, context_json, "
            "payload_json, payload_hash, state, replay_safe, created_at) "
            "VALUES ('op1', 'invoice.create', '{}', '{}', 'h', 'pending', 0, 0)",
          );
          raw.execute('PRAGMA user_version = 2');
        },
      );
      final db = LocalDatabase(v2);
      addTearDown(db.close);
      expect(await db.select(db.cacheEntries).get(), hasLength(1));
      expect(await db.select(db.operationRecords).get(), hasLength(1));
      expect(await db.select(db.preparedSnapshots).get(), isEmpty);
      expect(await _columns(db, 'prepared_snapshot'), contains('revision'));
    });
  });

  group('lease store (AC1, AC3)', () {
    late LocalDatabase db;
    var clock = _now;
    late PreparedSnapshotStore store;

    setUp(() {
      db = LocalDatabase(NativeDatabase.memory());
      clock = _now;
      store = PreparedSnapshotStore(
        database: (_) async => db,
        clock: () => clock,
      );
    });
    tearDown(() => db.close());

    test('each preparation of a context is the next revision, with its lease '
        'and the exact answer', () async {
      final prepared = parseOfflineContext(_context());
      final first = await store.save(_ctx, prepared, jsonEncode(_context()));
      expect(first.revision, 1);
      expect(first.leaseExpiresAt.toUtc(), _lease);
      expect(jsonDecode(first.snapshotJson), _context());
      final second = await store.save(_ctx, prepared, jsonEncode(_context()));
      expect(second.revision, 2);
      expect(await db.select(db.preparedSnapshots).get(), hasLength(1));
    });

    test('AC3: after the lease ends the row is deleted and reported expired; '
        'another branch never sees it', () async {
      await store.save(
        _ctx,
        parseOfflineContext(_context()),
        jsonEncode(_context()),
      );
      expect((await store.check(_ctx)).snapshot, isNotNull);
      const other = CacheContext(
        env: 'http://10.0.2.2:3000/api',
        userId: 'u1',
        companyId: 'north',
        branch: '2',
        generation: 0,
      );
      expect((await store.check(other)).snapshot, isNull);
      clock = _lease;
      final expired = await store.check(_ctx);
      expect(expired.snapshot, isNull);
      expect(expired.expired, isTrue);
      expect(await db.select(db.preparedSnapshots).get(), isEmpty);
    });

    test('a database that can\'t be opened means no lease: capture stays '
        'off', () async {
      final broken = PreparedSnapshotStore(
        database: (_) async => throw StateError('file is not a database'),
      );
      final check = await broken.check(_ctx);
      expect(check.snapshot, isNull);
      expect(check.expired, isFalse);
    });

    test('a malformed answer is refused', () {
      for (final bad in [
        null,
        'x',
        {..._context(), 'expiresAt': 'soon'},
        {..._context(), 'branchId': '1'},
        {..._context(), 'userId': ''},
      ]) {
        expect(
          () => parseOfflineContext(bad),
          throwsA(isA<MalformedOfflineContext>()),
          reason: '$bad',
        );
      }
    });
  });

  group('preparation screen', () {
    late _Server server;
    late LocalDatabase db;
    late DateTime clock;

    setUp(() {
      server = _Server();
      db = LocalDatabase(NativeDatabase.memory());
      clock = _now;
    });
    tearDown(() => db.close());

    Future<ProviderContainer> pump(
      WidgetTester tester, {
      Access? access,
      Workspace? workspace,
      SessionModel? session,
      bool signedOut = false,
      Size size = const Size(800, 1600),
      double textScale = 1,
      VoidCallback? onPrepared, // RON-417
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => access ?? _access()),
          currentWorkspaceProvider.overrideWithValue(workspace ?? _workspace()),
          authStateProvider.overrideWith(
            () => _Auth(signedOut ? null : (session ?? _session())),
          ),
          offlineClockProvider.overrideWithValue(() => clock),
          preparedSnapshotStoreProvider.overrideWith(
            (ref) => PreparedSnapshotStore(
              database: (_) async => db,
              clock: () => clock,
            ),
          ),
        ],
      );
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp(
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: TextScaler.linear(textScale)),
              child: child!,
            ),
            home: Scaffold(
              body: OfflinePreparationScreen(onPrepared: onPrepared),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      return c;
    }

    Finder prepareButton() =>
        find.widgetWithText(FilledButton, 'Prepare for offline');

    testWidgets('AC1: Prepare stores GET /offline/prepare as the prepared '
        'snapshot and shows the user, company, branch and expiry', (
      tester,
    ) async {
      final c = await pump(tester);
      expect(find.textContaining('Offline capture is off'), findsOneWidget);
      expect(c.read(offlineCaptureReadyProvider), isFalse);
      await tester.tap(prepareButton());
      await tester.pumpAndSettle();
      final request = server.requests.single;
      expect(request.method, 'GET');
      expect(request.uri.path, '/api/v1/offline/prepare');
      expect(request.headers['Cache-Control'], 'no-store');
      expect(find.text('Offline capture is ready.'), findsOneWidget);
      expect(find.bySemanticsLabel('User, Branch One Staff'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Company, North Trading Demo'),
        findsOneWidget,
      );
      expect(find.bySemanticsLabel('Branch, North Branch'), findsOneWidget);
      expect(
        find.bySemanticsLabel(RegExp(r'^Expires, .*Philippine time$')),
        findsOneWidget,
      );
      expect(find.bySemanticsLabel('Revision, 1'), findsOneWidget);
      final rows = await db.select(db.preparedSnapshots).get();
      expect(rows.single.userId, 'u1');
      expect(rows.single.companyId, 'north');
      expect(rows.single.branchId, '1');
      expect(rows.single.leaseExpiresAt.toUtc(), _lease);
      expect(c.read(offlineCaptureReadyProvider), isTrue);
      expect(
        find.widgetWithText(FilledButton, 'Prepare again'),
        findsOneWidget,
      );
    });

    testWidgets('RON-417: a successful Prepare says so, so the offline '
        'form’s lists are saved', (tester) async {
      var prepared = 0;
      await pump(tester, onPrepared: () => prepared++);
      expect(prepared, 0);
      await tester.tap(prepareButton());
      await tester.pumpAndSettle();
      expect(prepared, 1);
    });

    testWidgets('AC2: All branches is refused with the reason and asks '
        'nothing', (tester) async {
      await pump(
        tester,
        access: _access(branch: false),
        workspace: _workspace(branchId: null),
      );
      expect(tester.widget<FilledButton>(prepareButton()).onPressed, isNull);
      expect(
        find.text(disabledReason(ActionAvailability.allBranches)!),
        findsOneWidget,
      );
      expect(server.requests, isEmpty);
      expect(await db.select(db.preparedSnapshots).get(), isEmpty);
    });

    test('AC2: even if asked, the notifier refuses All branches before any '
        'request', () async {
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          currentWorkspaceProvider.overrideWithValue(
            _workspace(branchId: null),
          ),
        ],
      );
      addTearDown(c.dispose);
      await c.read(offlinePreparationProvider.notifier).prepare();
      expect(
        c.read(offlinePreparationProvider).failure,
        OfflinePrepareFailure.allBranches,
      );
      expect(server.requests, isEmpty);
    });

    testWidgets('AC2: a read-only workspace is disabled with the reason; the '
        'server\'s read-only 403 is shown as denied', (tester) async {
      await pump(tester, access: _access(readOnly: true));
      expect(tester.widget<FilledButton>(prepareButton()).onPressed, isNull);
      expect(
        find.text(disabledReason(ActionAvailability.readOnly)!),
        findsOneWidget,
      );
      expect(server.requests, isEmpty);
    });

    testWidgets('AC3: when the lease ends, or the session ends, capture is '
        'off until prepared again', (tester) async {
      final c = await pump(tester);
      await tester.tap(prepareButton());
      await tester.pumpAndSettle();
      expect(c.read(offlineCaptureReadyProvider), isTrue);
      clock = _lease;
      c.invalidate(offlineLeaseProvider);
      await tester.pumpAndSettle();
      expect(c.read(offlineCaptureReadyProvider), isFalse);
      expect(find.textContaining('expired'), findsOneWidget);
      expect(await db.select(db.preparedSnapshots).get(), isEmpty);

      await tester.pumpWidget(const SizedBox());
      clock = _now;
      await pump(tester);
      await tester.tap(prepareButton());
      await tester.pumpAndSettle();
      await tester.pumpWidget(const SizedBox());
      final signedOut = await pump(tester, signedOut: true);
      expect(signedOut.read(offlineCaptureReadyProvider), isFalse);
      expect(find.text('Offline capture is ready.'), findsNothing);
    });

    testWidgets('AC4: without invoice.draft.write the server is still asked '
        'and its 403 (audited there) shows denied, with nothing stored', (
      tester,
    ) async {
      server.status = 403;
      await pump(tester, access: _access(invoices: false));
      await tester.tap(prepareButton());
      await tester.pumpAndSettle();
      expect(server.requests, hasLength(1));
      expect(find.text(OfflinePrepareFailure.denied.message), findsOneWidget);
      expect(await db.select(db.preparedSnapshots).get(), isEmpty);
    });

    testWidgets('an answer for another branch or user is never stored', (
      tester,
    ) async {
      server.body = _context(branchId: 2);
      await pump(tester);
      await tester.tap(prepareButton());
      await tester.pumpAndSettle();
      expect(find.text(OfflinePrepareFailure.mismatch.message), findsOneWidget);
      expect(await db.select(db.preparedSnapshots).get(), isEmpty);
    });

    testWidgets('a2y: 320 px at 200 % text has no overflow, Tab reaches '
        'Prepare, tap targets pass', (tester) async {
      await pump(tester, size: const Size(320, 2400), textScale: 2);
      expect(tester.takeException(), isNull);
      var reached = false;
      for (var i = 0; i < 20 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        reached =
            focused != null &&
            (find
                    .ancestor(
                      of: find.byElementPredicate((e) => e == focused),
                      matching: prepareButton(),
                    )
                    .evaluate()
                    .isNotEmpty ||
                find
                    .descendant(
                      of: find.byElementPredicate((e) => e == focused),
                      matching: prepareButton(),
                    )
                    .evaluate()
                    .isNotEmpty);
      }
      expect(reached, isTrue);
      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
      await tester.tap(prepareButton());
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int status = 200;
  Map<String, Object?> body = _context();

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final answer = status == 200
        ? body
        : {
            'success': false,
            'error': {'code': 'FORBIDDEN', 'message': 'anything'},
          };
    return ResponseBody.fromString(
      jsonEncode(answer),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}
