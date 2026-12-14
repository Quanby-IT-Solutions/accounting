// ACC-5: request account deletion, against a stub of the server's answers.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/account_deletion/data/account_deletion_repository.dart';
import 'package:mobile/features/account_deletion/data/account_deletion_request.dart';
import 'package:mobile/features/account_deletion/presentation/providers/account_deletion_providers.dart';
import 'package:mobile/features/account_deletion/presentation/screens/delete_account_screen.dart';
import 'package:mobile/features/account_deletion/presentation/widgets/account_deletion_notice.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_cookie_storage.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/shared/widgets/app_button.dart';

class _StubAdapter implements HttpClientAdapter {
  Future<ResponseBody> Function(RequestOptions options) handler = (_) async =>
      _json({'status': 'requested'}, status: 201);
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    requests.add(options);
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _json(Object? body, {int status = 200}) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

ResponseBody _refusal(int status, String message) => _json({
  'success': false,
  'error': {'code': 'X', 'message': message},
}, status: status);

const _email = 'north@example.test';

Access _access({bool account = true}) {
  final facts = AccessFacts(
    allowedRoutes: {if (account) '/account'},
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

/// Records the purge the screen asks for; the real one is tested below.
class _FakeDeletion implements AccountDeletion {
  _FakeDeletion(this.repository, {this.unsynced = 0});

  final AccountDeletionRepository repository;
  int? unsynced;
  final purged = <String>[];

  @override
  Future<int?> unsyncedCount(String userId) async => unsynced;

  @override
  Future<void> request({
    required String userId,
    required AccountDeletionRequest request,
  }) async {
    await repository.request(request);
    purged.add(userId);
  }
}

void main() {
  late _StubAdapter adapter;
  late Dio dio;

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    adapter = _StubAdapter();
    dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = adapter;
  });

  const request = AccountDeletionRequest(email: _email, password: 'secret');

  Future<AccountDeletionFailure> failureOf() async {
    try {
      await AccountDeletionRepository(dio).request(request);
    } on AccountDeletionFailure catch (failure) {
      return failure;
    }
    fail('expected a failure');
  }

  group('request', () {
    test('sends email and password once, with no Idempotency-Key', () async {
      await AccountDeletionRepository(dio).request(request);
      final sent = adapter.requests.single;
      expect(sent.method, 'POST');
      expect(sent.uri.path, '/api/v1/account-deletion-requests');
      expect(sent.data, {'email': _email, 'password': 'secret'});
      expect(sent.headers.containsKey('Idempotency-Key'), isFalse);
    });

    for (final (status, message) in [
      (403, 'Current password is incorrect'),
      (400, 'At least one active company Admin must remain.'),
    ]) {
      test('$status shows the server message', () async {
        adapter.handler = (_) async => _refusal(status, message);
        final failure = await failureOf();
        expect(failure.reason, AccountDeletionFailureReason.refused);
        expect(failure.message, message);
      });
    }

    test('a message carrying a URL is not shown', () async {
      adapter.handler = (_) async => _refusal(403, 'see https://x.test/a');
      expect((await failureOf()).message, isNot(contains('http')));
    });

    for (final (status, reason) in [
      (401, AccountDeletionFailureReason.sessionEnded),
      (404, AccountDeletionFailureReason.unavailable),
      (429, AccountDeletionFailureReason.rateLimited),
      (500, AccountDeletionFailureReason.unconfirmed),
      (503, AccountDeletionFailureReason.unconfirmed),
    ]) {
      test('$status is ${reason.name}', () async {
        adapter.handler = (_) async => _refusal(status, 'x');
        expect((await failureOf()).reason, reason);
      });
    }

    test('a 200 that is not the expected answer is unconfirmed', () async {
      adapter.handler = (_) async => ResponseBody.fromString('<html>', 200);
      expect(
        (await failureOf()).reason,
        AccountDeletionFailureReason.unconfirmed,
      );
    });

    test('a lost answer is unconfirmed and never resent', () async {
      adapter.handler = (options) async => throw DioException.receiveTimeout(
        timeout: const Duration(seconds: 10),
        requestOptions: options,
      );
      expect(
        (await failureOf()).reason,
        AccountDeletionFailureReason.unconfirmed,
      );
      expect(adapter.requests, hasLength(1));
    });

    test('paused writes are never sent', () async {
      dio.interceptors.add(ContextGenerationInterceptor()..writesPaused = true);
      expect((await failureOf()).reason, AccountDeletionFailureReason.notSent);
      expect(adapter.requests, isEmpty);
    });
  });

  group('screen', () {
    late _FakeDeletion deletion;

    Future<void> pump(
      WidgetTester tester, {
      Access? access,
      int? unsynced = 0,
    }) async {
      tester.view.physicalSize = const Size(800, 2000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      deletion = _FakeDeletion(
        AccountDeletionRepository(dio),
        unsynced: unsynced,
      );
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            accessProvider.overrideWith((ref) async => access ?? _access()),
            currentUserProvider.overrideWithValue(
              const UserModel(id: 'u1', name: 'North', email: _email),
            ),
            accountDeletionProvider.overrideWithValue(deletion),
          ],
          child: const MaterialApp(home: DeleteAccountScreen()),
        ),
      );
      await tester.pumpAndSettle();
    }

    final submit = find.widgetWithText(FilledButton, 'Delete my account');

    bool enabled(WidgetTester tester) =>
        tester.widget<FilledButton>(submit).onPressed != null;

    Future<void> fill(WidgetTester tester, {String email = _email}) async {
      await tester.enterText(
        find.byKey(const Key('delete-account-email')),
        email,
      );
      await tester.enterText(
        find.byKey(const Key('delete-account-password')),
        'secret',
      );
      await tester.pump();
    }

    Future<void> confirm(WidgetTester tester) async {
      await tester.tap(submit);
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Delete account'));
      await tester.pumpAndSettle();
    }

    testWidgets('explains what is kept and why', (tester) async {
      await pump(tester);
      expect(find.textContaining('Invoice records are kept'), findsOneWidget);
      expect(find.textContaining('BIR rules require'), findsOneWidget);
    });

    testWidgets('needs the own email exactly and a password', (tester) async {
      await pump(tester);
      expect(enabled(tester), isFalse);
      await fill(tester, email: 'other@example.test');
      expect(enabled(tester), isFalse);
      await fill(tester, email: 'North@example.test');
      expect(enabled(tester), isFalse);
      await fill(tester);
      expect(enabled(tester), isTrue);
    });

    testWidgets('without account.profile.manage it is denied', (tester) async {
      await pump(tester, access: _access(account: false));
      expect(find.byType(TextField), findsNothing);
      expect(find.text('You don’t have access'), findsOneWidget);
    });

    testWidgets('Cancel sends nothing', (tester) async {
      await pump(tester);
      await fill(tester);
      await tester.tap(submit);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(adapter.requests, isEmpty);
      expect(deletion.purged, isEmpty);
    });

    testWidgets('warns about unconfirmed work before sending (D3)', (
      tester,
    ) async {
      await pump(tester, unsynced: 2);
      await fill(tester);
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(find.textContaining('2 changes on this phone'), findsOneWidget);
      expect(adapter.requests, isEmpty);
    });

    testWidgets('says when unconfirmed work could not be checked', (
      tester,
    ) async {
      await pump(tester, unsynced: null);
      await fill(tester);
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(find.textContaining('could not check'), findsOneWidget);
    });

    testWidgets('one request while in flight', (tester) async {
      await pump(tester);
      final answer = Completer<ResponseBody>();
      adapter.handler = (_) => answer.future;
      await fill(tester);
      await tester.tap(submit);
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Delete account'));
      await tester.pump(const Duration(seconds: 1));
      await tester.pump(const Duration(seconds: 1));
      final button = find.descendant(
        of: find.byType(AppButton),
        matching: find.byType(FilledButton),
      );
      expect(tester.widget<FilledButton>(button).onPressed, isNull);
      expect(adapter.requests, hasLength(1));
      answer.complete(_json({'status': 'requested'}, status: 201));
      await tester.pumpAndSettle();
      expect(deletion.purged, ['u1']);
    });

    testWidgets('a refusal is shown and nothing is purged', (tester) async {
      adapter.handler = (_) async =>
          _refusal(400, 'At least one active company Admin must remain.');
      await pump(tester);
      await fill(tester);
      await confirm(tester);
      expect(
        find.text('At least one active company Admin must remain.'),
        findsOneWidget,
      );
      expect(deletion.purged, isEmpty);
      expect(enabled(tester), isTrue);
    });
  });

  group('purge', () {
    late Directory root;
    late SecureStorageService storage;
    late PersistCookieJar jar;
    late WorkspaceCacheStore store;
    final origin = Uri.parse('http://10.0.2.2:3000/api/v1/auth');
    const context = CacheContext(
      env: 'unused',
      userId: 'u1',
      companyId: 'north',
      branch: '1',
      generation: 0,
    );

    setUp(() async {
      root = await Directory.systemTemp.createTemp('acc5');
      storage = SecureStorageService();
      jar = PersistCookieJar(storage: SecureCookieStorage());
      await jar.saveFromResponse(origin, [
        Cookie('quanby-accounting.session_token', 'STORED')..path = '/',
      ]);
      await storage.setSessionToken('STORED');
      store = WorkspaceCacheStore(
        root: () async => root,
        keys: storage,
        currentGeneration: () => 0,
        requireCipher: false,
      );
      addTearDown(() async {
        await store.close();
        await root.delete(recursive: true);
      });
    });

    ProviderContainer container() {
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(dio),
          cookieJarProvider.overrideWithValue(jar),
          secureStorageProvider.overrideWithValue(storage),
          workspaceCacheStoreProvider.overrideWithValue(store),
          workspacePurgeProvider.overrideWithValue(
            WorkspacePurge(store, storage),
          ),
        ],
      );
      addTearDown(c.dispose);
      return c;
    }

    Future<void> saveOperation(
      ProviderContainer c,
      OperationState state,
    ) async {
      final records = c.read(operationRecordStoreProvider);
      final here = CacheContext(
        env: cacheEnvironment,
        userId: context.userId,
        companyId: context.companyId,
        branch: context.branch,
        generation: 0,
      );
      final record = await records.begin(
        here,
        operation: WriteOperation.invoiceCreate,
        payload: const {},
      );
      await records.settle(here, record.operationUuid, state);
    }

    Future<bool> databaseExists() async =>
        (await store.databaseFile(cacheEnvironment, 'u1')).exists();

    test('counts pending and unknown operations only', () async {
      final c = container();
      final deletion = c.read(accountDeletionProvider);
      expect(await deletion.unsyncedCount('u1'), 0);
      for (final state in OperationState.values) {
        await saveOperation(c, state);
      }
      expect(await deletion.unsyncedCount('u1'), 2);
    });

    test('success removes database, cookies and secure storage', () async {
      final c = container();
      await c.read(authStateProvider.future);
      await saveOperation(c, OperationState.unknown);
      adapter.requests.clear();
      c.listen(accountDeletionNoticeProvider, (_, _) {});

      await c
          .read(accountDeletionProvider)
          .request(userId: 'u1', request: request);

      expect(await databaseExists(), isFalse);
      expect(await jar.loadForRequest(origin), isEmpty);
      expect(await const FlutterSecureStorage().readAll(), isEmpty);
      expect(c.read(authStateProvider).value, isNull);
      expect(c.read(accountDeletionNoticeProvider), isTrue);
      // No server sign-out: the sessions are already gone.
      expect(
        adapter.requests.map((r) => r.uri.path),
        isNot(contains('/api/v1/auth/sign-out')),
      );
    });

    test('a refusal removes nothing', () async {
      final c = container();
      await saveOperation(c, OperationState.unknown);
      adapter.handler = (_) async =>
          _refusal(403, 'Current password is incorrect');

      await expectLater(
        c.read(accountDeletionProvider).request(userId: 'u1', request: request),
        throwsA(isA<AccountDeletionFailure>()),
      );

      expect(await databaseExists(), isTrue);
      expect(await jar.loadForRequest(origin), isNotEmpty);
      expect(await storage.getSessionToken(), 'STORED');
      expect(c.read(accountDeletionNoticeProvider), isFalse);
    });
  });

  testWidgets('the sign-in notice shows and can be dismissed', (tester) async {
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(dio),
        cookieJarProvider.overrideWithValue(
          PersistCookieJar(storage: SecureCookieStorage()),
        ),
        secureStorageProvider.overrideWithValue(SecureStorageService()),
      ],
    );
    addTearDown(c.dispose);
    adapter.handler = (_) async => _json(null);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: const MaterialApp(home: Scaffold(body: AccountDeletionNotice())),
      ),
    );
    expect(find.text(accountDeletionReceivedMessage), findsNothing);
    c.read(accountDeletionNoticeProvider.notifier).show();
    await tester.pumpAndSettle();
    expect(find.text(accountDeletionReceivedMessage), findsOneWidget);
    await tester.tap(find.text('Dismiss'));
    await tester.pumpAndSettle();
    expect(find.text(accountDeletionReceivedMessage), findsNothing);
  });

  test('Account offers the gated action', () {
    final account = shellDestinations.singleWhere((d) => d.id == 'account');
    final action = account.actions.singleWhere(
      (a) => a.label == 'Delete my account',
    );
    expect(action.capability, Capability.accountProfileManage);
    expect(action.route, deleteAccountRoute);
  });
}
