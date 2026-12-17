// RON-341: the offline draft form estimates its totals, splits CWT by tax
// class, adds new catalog items and previews the slip, with no network.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_estimate.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/features/offline/presentation/offline_draft_estimate.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_draft_slip.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

final _now = DateTime.utc(2026, 12, 11, 2);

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
    allowedRoutes: const {
      '/dashboard',
      '/accounting/sales-invoice',
      '/accounting/products-services',
    },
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

class _NoPages implements PdfPlatform {
  final rendered = <Uint8List>[];

  @override
  Stream<PdfPageImage> pages(Uint8List bytes) {
    rendered.add(bytes);
    return const Stream.empty();
  }

  @override
  Future<void> share(Uint8List bytes, String filename) async {}

  @override
  Future<void> print(Uint8List bytes, String name) async {}
}

const _taxes = OfflineTaxes(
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
    TaxOption(
      id: '6',
      code: 'EX',
      name: 'Exempt',
      taxType: 'vat_exempt',
      rate: '0',
    ),
  ],
);

const _twoClasses = {
  'branchId': 1,
  'companyId': 'north',
  'customerId': 7,
  'salesType': 'cash',
  'transactionDate': '2026-12-01',
  'withholdingTax': '30.00',
  'lineItems': [
    {
      'description': 'Coffee',
      'quantity': '1',
      'unitPrice': '1120.00',
      'taxConfigId': 5,
      'vatInclusive': true,
    },
    {
      'description': 'Rice',
      'quantity': '1',
      'unitPrice': '500.00',
      'taxConfigId': 6,
      'vatInclusive': true,
    },
  ],
};

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  final items = <Map<String, Object?>>[];
  int catalogStatus = 200;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    Object? body;
    var status = 200;
    if (options.path.endsWith('/workspace-data/products-services')) {
      if (options.method == 'POST') {
        status = catalogStatus;
        if (status == 200) {
          final data = (options.data as Map).cast<String, Object?>();
          items.add({...data, 'id': '31', 'status': 'Active'});
          body = {'ok': true, 'id': 31};
        } else {
          body = {'message': 'no'};
        }
      } else {
        body = {'records': items};
      }
    } else if (options.path.endsWith('/offline/sync')) {
      body = {
        'mutationId': (options.data as Map)['mutationId'],
        'recordId': '77',
        'referenceNo': '000001',
      };
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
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
  late _Server server;
  late _NoPages pdf;

  setUp(() async {
    db = LocalDatabase(NativeDatabase.memory());
    server = _Server();
    pdf = _NoPages();
    final body = {
      'userId': 'u1',
      'companyId': 'north',
      'branchId': 1,
      'name': 'Branch One Staff',
      'allowedRoutes': ['/accounting/sales-invoice'],
      'expiresAt': DateTime.utc(2026, 12, 12, 2).toIso8601String(),
      'lastInvoiceNumber': 41,
    };
    await PreparedSnapshotStore(
      database: (_) async => db,
      clock: () => _now,
    ).save(_ctx, parseOfflineContext(body), jsonEncode(body));
  });
  tearDown(() => db.close());

  ProviderContainer container() {
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith((ref) async => _access()),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        authStateProvider.overrideWith(_Auth.new),
        pdfPlatformProvider.overrideWithValue(pdf),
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
        offlineItemsProvider.overrideWith((ref) async => const []),
        offlineTaxesProvider.overrideWith((ref) async => _taxes),
      ],
    );
    addTearDown(c.dispose);
    return c;
  }

  Future<void> pump(
    WidgetTester tester, {
    Map<String, Object?>? prefill,
    Size size = const Size(800, 6000),
    double textScale = 1,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container(),
        child: MaterialApp(
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
          home: Scaffold(
            body: OfflineDraftScreen(
              prefill: prefill == null ? null : jsonEncode(prefill),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  Future<Map<String, Object?>> save(WidgetTester tester) async {
    await tap(tester, find.widgetWithText(FilledButton, 'Save on this device'));
    final row = (await db.select(db.offlineDrafts).get()).single;
    return (jsonDecode(row.payloadJson) as Map).cast<String, Object?>();
  }

  Future<void> typeLine(WidgetTester tester) async {
    await tester.enterText(
      find.byKey(const ValueKey('line-0-description')),
      'Coffee',
    );
    await tester.enterText(
      find.byKey(const ValueKey('line-0-unit-price')),
      '112',
    );
    // RON-419: a blank line starts with no quantity.
    await tester.enterText(find.byKey(const ValueKey('line-0-quantity')), '1');
    await tester.pumpAndSettle();
  }

  // RON-419: the estimate is the form's own totals, and a line with no tax
  // treatment waits for one instead of counting as VAT-exempt.
  testWidgets('the estimate follows the entries and waits for a line with '
      'no tax treatment', (tester) async {
    await pump(tester);
    await typeLine(tester);
    expect(find.text('Select a tax treatment on line 1.'), findsOneWidget);
    expect(find.textContaining('₱112.00'), findsNothing);
    await tap(tester, find.byKey(const ValueKey('invoice-tax')));
    await tester.tap(find.text('VATable (12% VAT)').last);
    await tester.pumpAndSettle();
    expect(find.text('Select a tax treatment on line 1.'), findsNothing);
    expect(find.text(estimateConfirmedText), findsOneWidget);
    expect(find.textContaining('₱112.00'), findsWidgets);
  });

  testWidgets('a refusal is shown in words', (tester) async {
    await pump(tester, prefill: {..._twoClasses, 'withholdingTax': '5000.00'});
    expect(
      find.textContaining('$noEstimateText Withholding tax cannot exceed'),
      findsOneWidget,
    );
  });

  testWidgets('CWT is split by tax class, checked and saved', (tester) async {
    await pump(tester, prefill: _twoClasses);
    await tester.enterText(
      find.byKey(const ValueKey('invoice-withholding-vatable')),
      '20',
    );
    await tester.pumpAndSettle();
    await tap(tester, find.widgetWithText(FilledButton, 'Save on this device'));
    expect(
      find.text(
        'Withholding by tax class must add up to the total '
        'withholding tax.',
      ),
      findsWidgets,
    );
    await tester.ensureVisible(
      find.byKey(const ValueKey('invoice-withholding-vat_exempt')),
    );
    await tester.enterText(
      find.byKey(const ValueKey('invoice-withholding-vat_exempt')),
      '10',
    );
    await tester.pumpAndSettle();
    final payload = await save(tester);
    expect(payload['withholdingTaxAllocation'], {
      'vatable': '20.00',
      'vat_exempt': '10.00',
    });
  });

  testWidgets('a new item is saved with the draft, then added to the catalog '
      'once when it syncs, before the draft', (tester) async {
    await pump(tester);
    await typeLine(tester);
    await tap(tester, find.text(addToCatalogText));
    await tap(tester, find.widgetWithText(ChoiceChip, 'Service'));
    final payload = await save(tester);
    final entry = offlineNewItems(payload).single;
    expect(entry['type'], 'Service');
    expect(
      (payload['lineItems'] as List).single,
      containsPair('taxConfigId', 5),
    );
    expect(server.requests, isEmpty);
    final row = (await db.select(db.offlineDrafts).get()).single;
    expect(
      (offlineSyncBody(row)['payload'] as Map).containsKey(offlineItemsKey),
      isFalse,
    );

    final c = container();
    c.listen(offlineSyncProvider, (_, _) {});
    await tester.runAsync(() => c.read(offlineSyncProvider.notifier).run());
    final saved = server.requests.singleWhere(
      (r) => r.method == 'POST' && r.path.endsWith('products-services'),
    );
    expect(saved.extra[idempotencyKeyExtra], entry['key']);
    expect(saved.data, containsPair('sku', entry['sku']));
    expect(saved.data, containsPair('quickCreate', true));
    final sent = server.requests.singleWhere(
      (r) => r.path.endsWith('/offline/sync'),
    );
    expect(
      server.requests.indexOf(saved),
      lessThan(server.requests.indexOf(sent)),
    );
    final line =
        (((sent.data as Map)['payload'] as Map)['lineItems'] as List).single;
    expect(line, containsPair('productServiceId', 31));
    expect((await db.select(db.offlineDrafts).get()).single.status, 'synced');
  });

  testWidgets('a refused new item leaves the draft unsent, with why', (
    tester,
  ) async {
    await pump(tester);
    await typeLine(tester);
    await tap(tester, find.text(addToCatalogText));
    await save(tester);
    server.catalogStatus = 403;
    final c = container();
    c.listen(offlineSyncProvider, (_, _) {});
    await tester.runAsync(() => c.read(offlineSyncProvider.notifier).run());
    final row = (await db.select(db.offlineDrafts).get()).single;
    expect(row.status, 'failed');
    expect(row.lastError, OfflineSyncFailure.itemDenied.message);
    expect(
      server.requests.where((r) => r.path.endsWith('/offline/sync')),
      isEmpty,
    );
  });

  testWidgets('the draft layout is made on the phone', (tester) async {
    await pump(tester, prefill: _twoClasses);
    await tester.ensureVisible(find.text(showDraftLayoutLabel));
    await tester.tap(find.text(showDraftLayoutLabel));
    await tester.pump();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 500)),
    );
    await tester.pump();
    await tester.pump();
    // Owner, 2026-12-17: the invoice layout with the entries, no PDF.
    expect(find.byKey(const ValueKey('offline-invoice-paper')), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 100));
    expect(pdf.rendered, isEmpty);
    expect(server.requests.where((r) => r.method != 'GET'), isEmpty);
  });

  testWidgets('360x640 at 200 % text: the estimate, split and new item fit', (
    tester,
  ) async {
    await pump(
      tester,
      prefill: _twoClasses,
      size: const Size(360, 640),
      textScale: 2,
    );
    final scrollable = find.byType(Scrollable).first;
    for (final finder in [
      find.byKey(const ValueKey('offline-new-item-0')),
      find.byKey(const ValueKey('invoice-withholding-vatable')),
      find.text(estimateConfirmedText),
      find.text(showDraftLayoutLabel),
    ]) {
      await tester.scrollUntilVisible(finder, 200, scrollable: scrollable);
      expect(tester.takeException(), isNull, reason: '$finder');
    }
    // The type chips, once a line is to be added.
    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('offline-new-item-0')),
      -200,
      scrollable: scrollable,
    );
    await tap(tester, find.byKey(const ValueKey('offline-new-item-0')));
    expect(tester.takeException(), isNull);
  });

  test('the item type is saved, so goods-only programmes can be estimated', () {
    const item = OfflineItem(id: 1, name: 'Rice', type: 'Product');
    expect(OfflineItem.fromJson(item.toJson())!.type, 'Product');
    final catalog = OfflineTotalsCatalog.fromSaved(_taxes, const [item]);
    expect(catalog.items.single.type, 'Product');
  });

  test('the slip carries the estimate when the taxes are saved', () {
    final slip = offlineSlipOf(
      _twoClasses,
      offReference: 'OFF-X',
      capturedAt: _now,
      sellerName: 'North',
      taxes: _taxes,
    );
    final totals = slip.totals as OfflineTotals;
    expect(totals.amountDue, '1590.00');
    expect(estimateRows(totals).map((r) => r.$1), contains('VAT'));
    expect(
      estimateOfflineTotals(_twoClasses, const OfflineTaxes(), const []),
      isA<OfflineTotalsRefused>(),
    );
  });
}
