// SET-8: products and services list, form, archive and restore (M22, G06, G08).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/setup/presentation/screens/products_services_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _row(
  String id,
  String sku,
  String name, {
  String type = 'Product',
  String status = 'Active',
  String price = '120.00',
  Object? classification,
}) => {
  'id': id,
  'referenceNo': 'PS-2026-000$id',
  'status': status,
  'taxCode': '',
  'sku': sku,
  'barcode': type == 'Product' ? '012345678901$id' : '',
  'name': name,
  'description': '$name description',
  'type': type,
  'unit': 'piece',
  'unitPrice': price,
  'cost': '80.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': classification,
  'notes': '',
  'salesAccount': '4000 - Sales',
  'inventoryAccount': '',
  'cogsAccount': '',
};

class _Server implements HttpClientAdapter {
  List<Map<String, Object?>> records = [
    _row(
      '1',
      'RICE-5',
      'Rice 5kg',
      classification: {
        'version': 1,
        'categoryCodes': ['bnpc_general_5'],
        'evidence': 'Reviewed',
        'reviewedById': 'u1',
        'reviewedAt': '2026-11-28T00:00:00Z',
      },
    ),
    _row('2', 'SVC-1', 'Consulting hour', type: 'Service', price: '1500.00'),
    _row('3', 'OLD-1', 'Old soap', status: 'Archived'),
    _row('4', 'FEE-1', 'Processing fee', type: 'Fee'),
  ];
  List<String> allowed = ['Product', 'Service', 'Fee'];
  final requests = <RequestOptions>[];
  (int, Object?)? saveAnswer;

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
    if (options.uri.path.endsWith('/workspace-data/products-services')) {
      if (options.method == 'GET') {
        return _json({'records': records, 'allowedItemTypes': allowed});
      }
      final answer = saveAnswer;
      saveAnswer = null;
      if (answer != null) return _json(answer.$2, status: answer.$1);
      final body = (options.data as Map).cast<String, Object?>();
      if (body['mode'] == 'edit') {
        records = [
          for (final r in records) r['id'] == body['id'] ? {...r, ...body} : r,
        ];
      } else {
        records = [
          ...records,
          {...body, 'id': '${records.length + 1}'},
        ];
      }
      return _json({'ok': true, 'id': 9});
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  List<RequestOptions> get saves =>
      requests.where((r) => r.method == 'POST').toList();

  @override
  void close({bool force = false}) {}
}

AccessFacts _facts({bool readOnly = false, bool grant = true}) => AccessFacts(
  allowedRoutes: {if (grant) '/accounting/products-services'},
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

void main() {
  late _Server server;
  setUp(() => server = _Server());

  Future<void> pump(WidgetTester tester, {AccessFacts? facts}) async {
    tester.view.physicalSize = const Size(800, 3000);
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
            companyName: 'Example',
            branchId: 1,
            branchName: 'Head Office',
            canSwitchCompany: false,
            canSwitchBranch: false,
          ),
        ),
      ],
    );
    addTearDown(c.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: const MaterialApp(
          home: Scaffold(body: ProductsServicesScreen()),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  test('the form rules match the web form', () {
    final ok = {
      'type': 'Product',
      'name': 'Rice',
      'description': 'Rice',
      'sku': 'RICE',
      'unitPrice': '10.00',
      'cost': '0',
    };
    expect(validateItemDraft(ok, create: true), isEmpty);
    expect(validateItemDraft({...ok, 'sku': ''}, create: true).keys, ['sku']);
    expect(
      validateItemDraft({...ok, 'type': 'Service', 'sku': ''}, create: true),
      isEmpty,
    );
    expect(validateItemDraft({...ok, 'unitPrice': '-1'}, create: true).keys, [
      'unitPrice',
    ]);
    expect(validateItemDraft({...ok, 'cost': '1.234'}, create: true).keys, [
      'cost',
    ]);
    expect(validateItemDraft({...ok, 'type': 'Fee'}, create: true).keys, [
      'type',
    ]);
    expect(validateItemDraft({...ok, 'type': 'Fee'}, create: false), isEmpty);
  });

  test('a malformed catalog is refused', () {
    expect(() => parseCatalog({'nope': 1}), throwsA(isA<MalformedCatalog>()));
    expect(
      () => parseCatalog({
        'records': [1],
      }),
      throwsA(isA<MalformedCatalog>()),
    );
  });

  test(
    'sellable items: active and allowed by the issuing scope only (AC4)',
    () {
      final catalog = parseCatalog({
        'records': [
          _row('1', 'A', 'Active product'),
          _row('2', 'B', 'Archived product', status: 'Archived'),
          _row('3', 'C', 'Draft product', status: 'Draft'),
          _row('4', 'D', 'Active service', type: 'Service'),
        ],
        'allowedItemTypes': ['Product'],
      });
      expect(sellableItems(catalog).map((i) => i.name), ['Active product']);
      expect(catalog.newTypes, ['Product']);
    },
  );

  test('a save leaves out the account mappings and the classification', () {
    final item = CatalogItem(
      _row('1', 'RICE', 'Rice', classification: {'categoryCodes': []}),
    );
    final draft = item.draft({'unitPrice': '130.00'});
    expect(draft['unitPrice'], '130.00');
    expect(draft['sku'], 'RICE');
    for (final key in [
      'salesAccount',
      'inventoryAccount',
      'cogsAccount',
      'statutoryDiscountClassification',
    ]) {
      expect(draft.containsKey(key), isFalse, reason: key);
    }
  });

  testWidgets(
    'tabs list the server\'s items; archived ones are behind the filter',
    (tester) async {
      await pump(tester);
      expect(server.requests.first.headers['Cache-Control'], 'no-store');
      expect(find.text('Rice 5kg'), findsOneWidget);
      expect(find.textContaining('Price 120.00'), findsOneWidget);
      expect(find.text('Consulting hour'), findsNothing);
      expect(find.text('Old soap'), findsNothing);
      await tester.tap(find.text('Show archived and inactive'));
      await tester.pumpAndSettle();
      expect(find.text('Old soap'), findsOneWidget);
      await tester.tap(find.text('Services'));
      await tester.pumpAndSettle();
      expect(find.text('Consulting hour'), findsOneWidget);
      expect(find.text('Rice 5kg'), findsNothing);
      await tester.tap(find.text('Fees'));
      await tester.pumpAndSettle();
      expect(find.text('Processing fee'), findsOneWidget);
    },
  );

  testWidgets(
    'add: the web rules stop a bad draft; a good one is one keyed POST',
    (tester) async {
      await pump(tester);
      await tester.tap(find.text('Add item'));
      await tester.pumpAndSettle();
      await tester.enterText(field('Name'), 'Soap');
      await tester.enterText(field('Description'), 'Bath soap');
      await tester.tap(find.widgetWithText(FilledButton, 'Add item'));
      await tester.pumpAndSettle();
      expect(find.text('SKU is required for Products.'), findsOneWidget);
      expect(server.saves, isEmpty);
      await tester.enterText(field('SKU'), 'SOAP-1');
      await tester.enterText(field('Unit price'), '45.50');
      await tester.tap(find.widgetWithText(FilledButton, 'Add item'));
      await tester.pumpAndSettle();
      expect(server.saves, hasLength(1));
      final sent = server.saves.single;
      expect(sent.headers['Idempotency-Key'], isA<String>());
      final body = sent.data as Map;
      expect(body['mode'], 'create');
      expect(body['type'], 'Product');
      expect(body['sku'], 'SOAP-1');
      expect(body['unitPrice'], '45.50');
      expect(body['status'], 'Draft');
      expect(body.containsKey('statutoryDiscountClassification'), isFalse);
      expect(find.text('Item added'), findsOneWidget);
    },
  );

  testWidgets('a new item is a Product or a Service, never a Fee', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(find.text('Add item'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Product').last);
    await tester.pumpAndSettle();
    expect(find.text('Service'), findsWidgets);
    expect(find.text('Fee'), findsNothing);
  });

  testWidgets('a server refusal names its field and nothing is lost', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(find.text('Rice 5kg'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Reviewed eligible: bnpc_general_5'), findsOne);
    server.saveAnswer = (
      409,
      {
        'message': 'SKU already exists for this company. Use a different SKU.',
        'field': 'sku',
      },
    );
    await tester.enterText(field('SKU'), 'SVC-1');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Save item'));
    await tester.pumpAndSettle();
    expect(
      find.text('Not saved. Check the highlighted field.'),
      findsOneWidget,
    );
    expect(find.textContaining('SKU already exists'), findsOneWidget);
    expect(find.text('SVC-1'), findsOneWidget);
    final sent = server.saves.single.data as Map;
    expect(sent['mode'], 'edit');
    expect(sent['id'], '1');
    expect(sent.containsKey('salesAccount'), isFalse);
    expect(sent.containsKey('statutoryDiscountClassification'), isFalse);
  });

  testWidgets(
    'archive asks first, then sends the record as Archived; restore sends Active',
    (tester) async {
      await pump(tester);
      await tester.tap(find.text('Rice 5kg'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Archive item'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(server.saves, isEmpty);
      await tester.tap(find.text('Archive item'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Archive'));
      await tester.pumpAndSettle();
      final archived = server.saves.single.data as Map;
      expect(archived['mode'], 'edit');
      expect(archived['id'], '1');
      expect(archived['status'], 'Archived');
      expect(archived['name'], 'Rice 5kg');
      await tester.tap(find.text('Show archived and inactive'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Rice 5kg'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Restore item'));
      await tester.pumpAndSettle();
      expect((server.saves.last.data as Map)['status'], 'Active');
    },
  );

  testWidgets('a 403 is shown, never retried', (tester) async {
    await pump(tester);
    await tester.tap(find.text('Rice 5kg'));
    await tester.pumpAndSettle();
    server.saveAnswer = (
      403,
      {'message': 'This client workspace is read-only'},
    );
    await tester.enterText(field('Description'), 'Edited');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Save item'));
    await tester.pumpAndSettle();
    expect(find.textContaining('did not accept this change'), findsOneWidget);
    expect(server.saves, hasLength(1));
  });

  testWidgets('no grant: the denied state, nothing loaded', (tester) async {
    await pump(tester, facts: _facts(grant: false));
    expect(find.text('Rice 5kg'), findsNothing);
    expect(server.requests, isEmpty);
  });

  testWidgets('read-only workspace: no add, fields locked (G08)', (
    tester,
  ) async {
    await pump(tester, facts: _facts(readOnly: true));
    expect(find.text('Add item'), findsNothing);
    await tester.tap(find.text('Rice 5kg'));
    await tester.pumpAndSettle();
    expect(tester.widget<TextFormField>(field('Name')).enabled, isFalse);
    expect(find.text('Save item'), findsNothing);
  });
}
