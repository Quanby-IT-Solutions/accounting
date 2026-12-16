// RON-358: offline prints a provisional slip only. No official number is
// reserved, issued or printed on the phone; the server gives it at sync.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_draft_events.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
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

const _ctx = CacheContext(
  env: _env,
  userId: 'u1',
  companyId: 'north',
  branch: '1',
  generation: 0,
);

class _SignedOut implements AuthRepository {
  @override
  Future<SessionModel?> getSession() async => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _NoNetwork implements HttpClientAdapter {
  final paths = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    paths.add(options.uri.path);
    throw DioException.connectionError(
      requestOptions: options,
      reason: 'offline',
    );
  }

  @override
  void close({bool force = false}) {}
}

class _Pdf extends PdfPlatform {
  final printed = <String>[];
  Uint8List? bytes;

  @override
  Future<void> print(Uint8List bytes, String name) async {
    this.bytes = bytes;
    printed.add(name);
  }

  @override
  Future<void> share(Uint8List bytes, String filename) async {}
}

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Staff', 'email': 's@x.test'},
  });
}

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

List<String> _paths(List<RouteBase> routes, [String parent = '']) {
  final out = <String>[];
  for (final route in routes) {
    var base = parent;
    if (route is GoRoute) {
      base = route.path.startsWith('/')
          ? route.path
          : '${parent == '/' ? '' : parent}/${route.path}';
      out.add(base);
    }
    out.addAll(_paths(route.routes, base));
  }
  return out;
}

/// Code with `//` comments dropped, so a comment that says "never calls X"
/// is not counted as a call.
String _code(String source) => source
    .split('\n')
    .map((line) {
      final at = line.indexOf('//');
      return at < 0 ? line : line.substring(0, at);
    })
    .join('\n');

Map<String, String> _sources() => {
  for (final file in Directory('lib').listSync(recursive: true))
    if (file is File && file.path.endsWith('.dart'))
      file.path.replaceAll(r'\', '/'): file.readAsStringSync(),
};

void main() {
  group('RON-358: no call path to number reservation or offline issue', () {
    test('lib/ names neither server route', () {
      final hits = <String>[];
      for (final MapEntry(key: path, value: text) in _sources().entries) {
        final code = _code(text);
        for (final fragment in const [
          'offline-number-reservations',
          'offline-issued-invoices',
          'reserveOfflineNumbers',
          'syncOfflineIssuedInvoice',
        ]) {
          if (code.contains(fragment)) hits.add('$path: $fragment');
        }
      }
      expect(hits, isEmpty);
    });

    test('the reservation and issue code is gone', () {
      for (final gone in const [
        'lib/features/offline/data/offline_numbers.dart',
        'lib/features/offline/data/offline_issue.dart',
        'lib/features/offline/data/offline_invoice_face.dart',
        'lib/features/offline/presentation/offline_issue_actions.dart',
        'lib/features/offline/presentation/offline_invoice_pdf.dart',
      ]) {
        expect(File(gone).existsSync(), isFalse, reason: gone);
      }
      // The two tables stay in the local database (unused), so its files and
      // the purge that clears them are left out of this scan.
      final sources = [
        for (final e in _sources().entries)
          if (!e.key.contains('local_database') &&
              !e.key.endsWith('workspace_cache.dart'))
            _code(e.value),
      ].join('\n');
      expect(sources, isNot(contains('offlineNumberReserve')));
      expect(sources, isNot(contains('offlineIssuedInvoice')));
      expect(sources, isNot(contains('OfflineNumberStore')));
      expect(sources, isNot(contains('OfflineIssuedInvoiceStore')));
    });

    test('the router has no reservation or issue route', () {
      final c = ProviderContainer(
        overrides: [authRepositoryProvider.overrideWithValue(_SignedOut())],
      );
      addTearDown(c.dispose);
      final paths = _paths(c.read(appRouterProvider).configuration.routes);
      expect(paths, isNotEmpty);
      expect(
        paths.where(
          (p) => RegExp(
            r'reserv|issue-offline|offline-issue|offline/issue|official',
            caseSensitive: false,
          ).hasMatch(p),
        ),
        isEmpty,
      );
    });
  });

  testWidgets('the Offline Queue shows no Issue, Reserve or official print '
      'action, and the provisional slip still prints', (tester) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final db = LocalDatabase(NativeDatabase.memory());
    addTearDown(db.close);
    final store = OfflineDraftStore(database: (_) async => db);
    final events = OfflineDraftEventStore(database: (_) async => db);
    final at = DateTime.utc(2026, 12, 11, 2);
    final uuid = newOperationUuid();
    final createdAt = canonicalInstant(at);
    final draft = (await tester.runAsync(
      () => store.capture(
        _ctx,
        operationUuid: uuid,
        offReference: formatOfflineReference(createdAt, uuid),
        capturedAt: DateTime.parse(createdAt),
        payloadJson: canonicalJson(
          offlinePayload(
            companyId: 'north',
            branchId: 1,
            customerId: 7,
            capturedAt: at,
            lines: const [
              OfflineLine(
                description: 'Coffee',
                quantity: '2',
                unitPrice: '112.50',
              ),
            ],
          ),
        ),
      ),
    ))!;
    final server = _NoNetwork();
    final pdf = _Pdf();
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
        offlineDraftEventStoreProvider.overrideWithValue(events),
        pdfPlatformProvider.overrideWithValue(pdf),
        preparedSnapshotStoreProvider.overrideWith(
          (ref) => PreparedSnapshotStore(database: (_) async => db),
        ),
        offlineCustomersRefreshProvider.overrideWith((ref) async {}),
        offlineCustomersProvider.overrideWith((ref) async => const []),
      ],
    );
    addTearDown(c.dispose);
    final queue = shellDestinations.firstWhere((d) => d.id == 'offline-queue');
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

    expect(find.textContaining(draft.offReference), findsWidgets);
    for (final label in [
      'Issue offline',
      'Issue invoice',
      'Reserve numbers',
      'Reserve',
      'Print invoice',
      'Print official',
    ]) {
      expect(find.textContaining(label), findsNothing, reason: label);
    }
    expect(find.textContaining('Issued on this phone'), findsNothing);
    expect(find.textContaining('reserved'), findsNothing);
    // No reservation or issue request was made while the screen opened.
    expect(
      server.paths.where(
        (p) =>
            p.contains('offline-number-reservations') ||
            p.contains('offline-issued-invoices'),
      ),
      isEmpty,
    );

    await tester.tap(find.widgetWithText(OutlinedButton, 'Provisional slip'));
    await tester.pumpAndSettle();
    expect(find.textContaining('not an official invoice'), findsOneWidget);
    await tester.runAsync(() async {
      await tester.tap(find.text('Print slip'));
      await Future<void>.delayed(const Duration(milliseconds: 500));
    });
    await tester.pumpAndSettle();
    expect(pdf.printed, ['provisional-slip-${draft.offReference}']);
    expect(ascii.decode(pdf.bytes!.sublist(0, 5)), '%PDF-');
  });
}
