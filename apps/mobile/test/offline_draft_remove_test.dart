// OFF-9: remove one unsynced offline draft from this phone (web parity,
// "Remove local draft"); never touches the server.
// OFF-10: the authenticated web link to a paper record's source-record copy.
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
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/presentation/manual_invoice_history_screen.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

const _env = 'http://10.0.2.2:3000/api';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

CacheContext _ctx({String userId = 'u1', String branch = '1'}) => CacheContext(
  env: _env,
  userId: userId,
  companyId: 'north',
  branch: branch,
  generation: 0,
);

Access _access() {
  final facts = AccessFacts(
    allowedRoutes: const {'/dashboard', '/accounting/sales-invoice'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Staff', 'email': 's@x.test'},
  });
}

Future<OfflineDraft> _capture(OfflineDraftStore store, CacheContext ctx) {
  final at = DateTime.utc(2026, 12, 11, 2);
  final uuid = newOperationUuid();
  final createdAt = canonicalInstant(at);
  return store.capture(
    ctx,
    operationUuid: uuid,
    offReference: formatOfflineReference(createdAt, uuid),
    capturedAt: DateTime.parse(createdAt),
    payloadJson: canonicalJson(
      offlinePayload(
        companyId: ctx.companyId,
        branchId: int.parse(ctx.branch),
        customerId: 7,
        capturedAt: at,
        lines: const [
          OfflineLine(description: 'Coffee', quantity: '1', unitPrice: '1.00'),
        ],
      ),
    ),
  );
}

/// Refuses every sync (403), so a draft ends failed; counts every request.
class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final refused = options.uri.path.endsWith('/offline/sync');
    return ResponseBody.fromString(
      jsonEncode(
        refused
            ? {
                'success': false,
                'error': {'code': 'REFUSED', 'message': 'x'},
              }
            : {'records': <Object?>[]},
      ),
      refused ? 403 : 200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late LocalDatabase db;
  late OfflineDraftStore store;

  setUp(() {
    db = LocalDatabase(NativeDatabase.memory());
    store = OfflineDraftStore(database: (_) async => db);
  });
  tearDown(() => db.close());

  group('OFF-9 store', () {
    test('removes only this context\'s unsynced draft', () async {
      final mine = await _capture(store, _ctx());
      final other = await _capture(store, _ctx(branch: '2'));
      final colleague = await _capture(store, _ctx(userId: 'u2'));
      // Another context's row is never touched.
      expect(await store.remove(_ctx(), other.id), isFalse);
      expect(await store.remove(_ctx(), colleague.id), isFalse);
      expect(await store.remove(_ctx(), mine.id), isTrue);
      expect(await store.list(_ctx()), isEmpty);
      expect(await store.list(_ctx(branch: '2')), hasLength(1));
      expect(await store.list(_ctx(userId: 'u2')), hasLength(1));
    });

    test('a synced or syncing draft is never removed', () async {
      final synced = await _capture(store, _ctx());
      final syncing = await _capture(store, _ctx());
      await store.settle(_ctx(), synced.id, 'synced', serverRecordId: '5');
      await store.settle(_ctx(), syncing.id, 'syncing');
      expect(await store.remove(_ctx(), synced.id), isFalse);
      expect(await store.remove(_ctx(), syncing.id), isFalse);
      expect(await store.list(_ctx()), hasLength(2));
    });

    test('the button follows the web rule: anything not synced', () {
      for (final status in ['captured', 'pending', 'unconfirmed', 'failed']) {
        expect(canRemoveOfflineDraft(status), isTrue, reason: status);
      }
      expect(canRemoveOfflineDraft('synced'), isFalse);
      expect(canRemoveOfflineDraft('syncing'), isFalse);
    });
  });

  group('OFF-9 queue screen', () {
    Future<_Server> pump(WidgetTester tester) async {
      tester.view.physicalSize = const Size(800, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final server = _Server();
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: _env))
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith((ref) async => _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace),
          authStateProvider.overrideWith(_Auth.new),
          offlineDraftStoreProvider.overrideWithValue(store),
          preparedSnapshotStoreProvider.overrideWith(
            (ref) => PreparedSnapshotStore(database: (_) async => db),
          ),
          offlineCustomersRefreshProvider.overrideWith((ref) async {}),
          offlineCustomersProvider.overrideWith((ref) async => const []),
        ],
      );
      addTearDown(c.dispose);
      final queue = shellDestinations.firstWhere(
        (d) => d.id == 'offline-queue',
      );
      final router = GoRouter(
        initialLocation: '/more/offline-queue',
        routes: [
          GoRoute(
            path: '/more/offline-queue',
            builder: (_, _) => Scaffold(body: OfflineQueueScreen(queue)),
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      for (var i = 0; i < 2; i++) {
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 300)),
        );
        await tester.pumpAndSettle();
      }
      return server;
    }

    testWidgets('a failed draft is removed after the confirmation, with no '
        'request to the server', (tester) async {
      await tester.runAsync(() => _capture(store, _ctx()));
      final server = await pump(tester);
      final before = server.requests.length;
      final remove = find.widgetWithText(OutlinedButton, 'Remove local draft');
      expect(remove, findsOneWidget);

      // Cancel keeps it.
      await tester.tap(remove);
      await tester.pumpAndSettle();
      expect(find.text(removeOfflineDraftQuestion), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(await tester.runAsync(() => store.list(_ctx())), hasLength(1));

      await tester.tap(remove);
      await tester.pumpAndSettle();
      await tester.runAsync(() async {
        await tester.tap(find.widgetWithText(FilledButton, 'Remove'));
        await Future<void>.delayed(const Duration(milliseconds: 100));
      });
      await tester.pumpAndSettle();
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 100)),
      );
      await tester.pumpAndSettle();
      expect(await tester.runAsync(() => store.list(_ctx())), isEmpty);
      expect(find.text('Local draft removed from this phone.'), findsOneWidget);
      expect(server.requests.length, before);
    });
  });

  group('OFF-10 paper copy link', () {
    test('built from the first web host; none without one', () {
      expect(
        paperCopyLink({'app.example.test', 'b.example.test'}, 12).toString(),
        'https://app.example.test/api/v1/einvoice/downtime-paper-invoices/12/copy',
      );
      expect(paperCopyLink(const {}, 12), isNull);
      expect(paperCopyLink({'app.example.test'}, 0), isNull);
    });

    testWidgets('copies the link and says only the web words', (tester) async {
      final copied = <String>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'Clipboard.setData') {
            copied.add((call.arguments as Map)['text'] as String);
          }
          return null;
        },
      );
      addTearDown(
        () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          null,
        ),
      );
      final link = paperCopyLink({'app.example.test'}, 12)!;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => copyPaperCopyLink(context, link),
                child: const Text('Copy'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Copy'));
      await tester.pumpAndSettle();
      expect(copied, [link.toString()]);
      expect(find.text(paperCopyLinkCopied), findsOneWidget);
      // The link itself is never shown in the message.
      expect(find.textContaining('app.example.test'), findsNothing);
    });
  });
}
