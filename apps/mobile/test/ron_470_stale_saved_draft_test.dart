// RON-470: after issuing an offline invoice from the saved-draft screen and
// tapping "Not now" on Print/Share, that screen shows the issued invoice
// (Print or share only), never the stale "Draft – not issued" with Issue
// invoice, Remove local draft or Post invoice.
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
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_invoice_face.dart';
import 'package:mobile/features/offline/data/offline_issue.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/presentation/offline_draft_details_screen.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_issue_actions.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

final _now = DateTime.utc(2026, 12, 15, 2);
final _lease = DateTime.utc(2026, 12, 16, 2);

const _ctx = CacheContext(
  env: 'http://10.0.2.2:3000/api',
  userId: 'u1',
  companyId: 'north',
  branch: '1',
  generation: 0,
);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access() {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', '/accounting/sales-invoice'},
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
    'user': {'id': 'u1', 'name': 'Branch One Staff', 'email': 'b1@x.test'},
  });
}

class _OfflineServer implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    throw DioException(
      requestOptions: options,
      type: DioExceptionType.connectionError,
    );
  }

  @override
  void close({bool force = false}) {}
}

/// In-memory ledger: file futures started inside FakeAsync do not complete on
/// Windows (see ron_456_offline_number_pool_test.dart).
class _MemoryLedger extends OfflineNumberLedger {
  _MemoryLedger()
    : super(
        directory: () async =>
            throw UnsupportedError('The in-memory ledger uses no directory.'),
        newDeviceId: () => 'dev-test-0001',
      );

  @override
  Future<String> deviceId() async => 'dev-test-0001';

  @override
  Future<Map<int, int>> marks(String env, String userId) async => {};

  @override
  Future<void> raise(
    String env,
    String userId,
    int blockId,
    int serial,
  ) async {}
}

Map<String, Object?> _block() => {
  'id': 7,
  'branchId': 1,
  'deviceId': 'dev-test-0001',
  'branchCode': '001',
  'seriesCode': '001',
  'documentType': 'sales_invoice',
  'numbers': [
    for (var n = 41; n < 61; n++)
      {
        'seriesNumber': n,
        'invoiceNo': '0010${n.toString().padLeft(6, '0')}',
        'status': 'unused',
      },
  ],
};

Future<void> _prepare(LocalDatabase db) async {
  final body = {
    'userId': 'u1',
    'companyId': 'north',
    'branchId': 1,
    'name': 'Branch One Staff',
    'allowedRoutes': ['/accounting/sales-invoice'],
    'expiresAt': _lease.toIso8601String(),
    'lastInvoiceNumber': 41,
  };
  await PreparedSnapshotStore(
    database: (_) async => db,
    clock: () => _now,
  ).save(_ctx, parseOfflineContext(body), jsonEncode(body));
}

/// Real file I/O (the prepared lease) only completes inside runAsync.
Future<void> settleIo(WidgetTester tester) async {
  for (var i = 0; i < 30; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    await tester.pump();
  }
  await tester.pumpAndSettle();
}

void main() {
  late Directory dir;
  late LocalDatabase db;
  late OfflineNumberStore numbers;

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('ron470-');
    db = LocalDatabase(NativeDatabase(File('${dir.path}/cache.db')));
    await _prepare(db);
    numbers = OfflineNumberStore(
      database: (_) async => db,
      ledger: _MemoryLedger(),
      clock: () => _now,
    );
    await numbers.merge(_ctx, [ReservedBlock.parse(_block())]);
  });

  tearDown(() async {
    await db.close();
    await dir.delete(recursive: true);
  });

  Future<void> pump(WidgetTester tester, Widget home) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = _OfflineServer(),
        ),
        accessProvider.overrideWith((ref) async => _access()),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        authStateProvider.overrideWith(_Auth.new),
        offlineClockProvider.overrideWithValue(() => _now),
        preparedSnapshotStoreProvider.overrideWith(
          (ref) => PreparedSnapshotStore(
            database: (_) async => db,
            clock: () => _now,
          ),
        ),
        offlineDraftStoreProvider.overrideWith(
          (ref) => OfflineDraftStore(database: (_) async => db),
        ),
        offlineCustomersProvider.overrideWith(
          (ref) async => const [
            OfflineCustomer(id: 7, name: 'Walk-in Customer', walkIn: true),
          ],
        ),
        offlineNumberStoreProvider.overrideWithValue(numbers),
        offlineIssuedInvoiceStoreProvider.overrideWithValue(
          OfflineIssuedInvoiceStore(
            database: (_) async => db,
            numbers: numbers,
            clock: () => _now,
          ),
        ),
        // The saved tax treatments, so the totals can be worked out.
        offlineTaxesProvider.overrideWith(
          (ref) async => const OfflineTaxes(
            sellerType: 'vat',
            options: [
              TaxOption(
                id: '5',
                code: 'VAT12',
                name: 'VAT 12%',
                taxType: 'vatable',
                rate: '0.12',
                isDefault: true,
              ),
            ],
          ),
        ),
        offlineInvoiceFaceProvider.overrideWith(
          (ref) async => const OfflineInvoiceFace({
            'sellerRegisteredName': 'North Trading Corp',
            'sellerTin': '123-456-789',
            'sellerAddress': '1 Main St, Manila',
          }),
        ),
      ],
    );
    addTearDown(c.dispose);
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (context, state) => Scaffold(body: home),
        ),
        GoRoute(
          path: '/more/offline-queue/draft/:operationUuid',
          builder: (context, state) => Scaffold(
            body: OfflineDraftDetailsScreen(
              operationUuid: state.pathParameters['operationUuid']!,
            ),
          ),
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
    await settleIo(tester);
  }

  Future<void> saveDraft(WidgetTester tester) async {
    await tester.enterText(
      find.byKey(const ValueKey('buyer-name')),
      'Ana Buyer',
    );
    await tester.enterText(
      find.byKey(const ValueKey('line-0-description')),
      'Coffee',
    );
    await tester.enterText(find.byKey(const ValueKey('line-0-quantity')), '2');
    await tester.enterText(
      find.byKey(const ValueKey('line-0-unit-price')),
      '150.00',
    );
    final save = find.widgetWithText(FilledButton, 'Save on this device');
    await tester.ensureVisible(save);
    await tester.tap(save);
    await settleIo(tester);
    expect(find.text('Saved offline'), findsOneWidget);
    expect(find.text(draftNotIssued), findsOneWidget);
  }

  Future<void> issueAndDismiss(WidgetTester tester) async {
    final issue = find.widgetWithText(FilledButton, issueInvoiceLabel);
    expect(issue, findsOneWidget);
    await tester.ensureVisible(issue);
    await tester.tap(issue);
    await settleIo(tester);
    final confirm = find.descendant(
      of: find.byType(AlertDialog),
      matching: find.widgetWithText(FilledButton, issueInvoiceLabel),
    );
    expect(confirm, findsOneWidget, reason: 'the issue confirmation');
    await tester.tap(confirm);
    await settleIo(tester);
    expect(find.text('Not now'), findsOneWidget);
    await tester.tap(find.text('Not now'));
    await settleIo(tester);
  }

  void expectIssuedOnly(WidgetTester tester) {
    expect(find.text('Print or share'), findsOneWidget);
    expect(find.byType(OfflineIssuedTile), findsOneWidget);
    expect(find.text(draftNotIssued), findsNothing);
    expect(find.text('Saved offline'), findsNothing);
    expect(find.text(issueInvoiceLabel), findsNothing);
    expect(find.text('Remove local draft'), findsNothing);
    expect(find.text('Post invoice'), findsNothing);
    expect(find.textContaining('Post OFF-'), findsNothing);
    expect(find.textContaining('Edit'), findsNothing);
    expect(find.textContaining('Delete'), findsNothing);
    expect(find.text('Waiting to sync'), findsNothing);
  }

  testWidgets('RON-470: issuing from the saved-draft screen, then "Not now", '
      'shows the issued invoice and none of the draft controls', (
    tester,
  ) async {
    await pump(tester, const OfflineDraftScreen());
    await saveDraft(tester);
    await issueAndDismiss(tester);

    final draft = (await db.select(db.offlineDrafts).get()).single;
    expect(draft.status, 'issued');
    expect(find.text('Issued on this phone'), findsOneWidget);
    expect(find.text('0010000041'), findsOneWidget);
    expectIssuedOnly(tester);
  });

  testWidgets('RON-470: the details of a draft issued on this phone show the '
      'issued invoice, not the draft', (tester) async {
    await pump(tester, const OfflineDraftScreen());
    await saveDraft(tester);
    // Open the draft's details while it is still a draft, and issue it there.
    await tester.tap(find.text('View details'));
    await settleIo(tester);
    expect(find.byType(OfflineDraftDetailsScreen), findsOneWidget);
    expect(find.text(draftNotIssued), findsOneWidget);
    await issueAndDismiss(tester);
    expect((await db.select(db.offlineDrafts).get()).single.status, 'issued');
    expect(find.byType(OfflineIssuedTile), findsOneWidget);
    expect(find.text('Print or share'), findsOneWidget);
    expect(find.text(draftNotIssued), findsNothing);
    expect(find.text(issueInvoiceLabel), findsNothing);
    expect(find.text('Remove local draft'), findsNothing);
    expect(
      find.textContaining('Given when the invoice is posted'),
      findsNothing,
    );
    expect(find.text('Remove local draft'), findsNothing);
    expect(find.text('Post invoice'), findsNothing);

    // Back on the saved-draft screen (which still holds the draft as it was
    // saved), it shows the issued invoice, not the stale draft.
    GoRouter.of(tester.element(find.byType(OfflineDraftDetailsScreen))).pop();
    await settleIo(tester);
    expect(find.text('Issued on this phone'), findsOneWidget);
    expectIssuedOnly(tester);
  });
}
