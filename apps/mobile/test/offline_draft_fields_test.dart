// The offline draft form has every field of the online invoice form (owner,
// 2026-12-15). Each is sent as the online save sends it; a typed buyer
// becomes a customer when the draft syncs.
import 'dart:convert';
import 'dart:io';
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
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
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
    'user': {'id': 'u1', 'name': 'Branch One Staff', 'email': 'b1@x.test'},
  });
}

const _customers = [
  OfflineCustomer(id: 7, name: 'Walk-in Customer', walkIn: true),
  OfflineCustomer(
    id: 9,
    name: 'ACME Trading',
    walkIn: false,
    customerNo: 'C-9',
    type: 'Company',
    tin: '111-222-333',
    address: 'Legazpi City',
    email: 'ap@acme.test',
  ),
];

const _items = [
  OfflineItem(
    id: 1,
    name: 'Meal set',
    unit: 'set',
    unitPrice: '500.00',
    taxConfigId: 5,
    isFood: true,
    statutoryClassification: {
      'categoryCodes': ['sc_pwd_20'],
    },
  ),
];

const _taxes = OfflineTaxes(
  sellerType: 'vat',
  options: [
    TaxOption(
      id: '5',
      code: 'VAT12',
      name: 'VAT 12%',
      taxType: 'vatable',
      rate: '0.12',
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

/// A payload as stored before this form had the new fields.
const _oldPayload = {
  'branchId': 1,
  'companyId': 'north',
  'customerId': 9,
  'lineItems': [
    {
      'description': 'Coffee',
      'quantity': '2',
      'unitPrice': '150.00',
      'vatInclusive': true,
    },
  ],
  'salesType': 'cash',
  'transactionDate': '2026-12-01',
};

/// RON-419: [_oldPayload] with the treatment every line now needs.
final _taxedPayload = {
  ..._oldPayload,
  'lineItems': [
    {
      ...(_oldPayload['lineItems']! as List).single as Map<String, Object>,
      'taxConfigId': 5,
    },
  ],
};

/// Every field the form can send.
const _fullPayload = {
  'branchId': 1,
  'companyId': 'north',
  'customerId': 9,
  'transactionDate': '2026-12-01',
  'documentType': 'sales_invoice',
  'salesType': 'credit',
  'dueDate': '2026-12-30',
  'terms': 'Net 30',
  'withholdingTax': '12.50',
  'buyerEmail': 'bills@acme.test',
  'sendToBuyerOnPost': true,
  'referenceInvoiceNo': '000123',
  'ownBilling': true,
  'beneficiaryIdType': 'senior_citizen',
  'beneficiaryIdNo': 'SC-1',
  'discountBeneficiaryName': 'Lola Basyang',
  'discountBeneficiaryAddress': 'Daraga',
  'statutoryBenefitVerification': {
    'identityVerified': true,
    'personalUseVerified': true,
    'evidenceReference': 'ID seen',
    'scPwd20DocumentsVerified': true,
  },
  'notes': 'Deliver Friday',
  'lineItems': [
    {
      'productServiceId': 1,
      'unit': 'pc',
      'discountAmount': '10.00',
      'taxConfigId': 6,
      'excludeFromStatutoryBenefit': true,
      'description': 'Meal set, large',
      'quantity': '2',
      'unitPrice': '500.00',
      'vatInclusive': false,
    },
  ],
};

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  final customers = <Map<String, Object?>>[];
  int syncFailures = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    Object? body;
    var status = 200;
    if (options.path.endsWith('/workspace-data/customers')) {
      if (options.method == 'POST') {
        final data = options.data as Map;
        customers.add({'id': '41', ...data.cast<String, Object?>()});
        body = {'success': true};
      } else {
        body = {'records': customers};
      }
    } else if (options.path.endsWith('/offline/sync')) {
      final data = options.data as Map;
      if (syncFailures > 0) {
        syncFailures--;
        status = 500;
        body = {'message': 'down'};
      } else {
        body = {
          'mutationId': data['mutationId'],
          'recordId': '77',
          'referenceNo': '000001',
        };
      }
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

  setUp(() async {
    db = LocalDatabase(NativeDatabase.memory());
    server = _Server();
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
        offlineCustomersProvider.overrideWith((ref) async => _customers),
        offlineItemsProvider.overrideWith((ref) async => _items),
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

  // RON-419: the form's button is "Save on this device", as on the web.
  Future<Map<String, Object?>> save(WidgetTester tester) async {
    await tap(tester, find.widgetWithText(FilledButton, saveOnDeviceLabel));
    final row = (await db.select(db.offlineDrafts).get()).single;
    return (jsonDecode(row.payloadJson) as Map).cast<String, Object?>();
  }

  testWidgets('prefill keeps every field, and each is saved in the shape the '
      'online save sends', (tester) async {
    await pump(tester, prefill: _fullPayload);
    // The ticks are given again for a new capture.
    for (final label in const [
      'Beneficiary identity and current ID verified',
      'Personal or exclusive beneficiary use verified',
      'Required SC/PWD documents for the covered goods or services verified',
    ]) {
      final tile = find.widgetWithText(CheckboxListTile, label);
      if (tile.evaluate().isNotEmpty) {
        expect(tester.widget<CheckboxListTile>(tile).value, isFalse);
        await tap(tester, tile);
      }
    }
    final payload = await save(tester);
    final line = (payload['lineItems'] as List).single as Map;
    expect(line, (_fullPayload['lineItems'] as List).single);
    for (final key in const [
      'customerId',
      'salesType',
      'dueDate',
      'terms',
      'withholdingTax',
      'buyerEmail',
      'sendToBuyerOnPost',
      'referenceInvoiceNo',
      'ownBilling',
      'beneficiaryIdType',
      'beneficiaryIdNo',
      'discountBeneficiaryName',
      'discountBeneficiaryAddress',
    ]) {
      expect(payload[key], _fullPayload[key], reason: key);
    }
    expect(
      (payload['statutoryBenefitVerification'] as Map)['evidenceReference'],
      'ID seen',
    );
    // As the online save: who it was sold to, under the typed notes.
    expect(
      payload['notes'],
      'Deliver Friday\nSold to: ACME Trading\nTIN: 111-222-333\n'
      'Business address: Legazpi City',
    );
    expect(payload[offlineNotesKey], 'Deliver Friday');

    // The server parses strictly: only contract keys are sent.
    final schema = File(
      '../../packages/contracts/src/modules/v1/'
      'sales-invoice-official-receipt/'
      'sales-invoice-official-receipt.schema.ts',
    ).readAsStringSync();
    final sent = offlineServerPayload(payload) as Map;
    for (final key in [
      ...sent.keys,
      ...line.keys,
      'groupHeadCount',
      'groupDiscountMode',
      'groupBeneficiaries',
    ]) {
      // Declared as `key:`, or spread in from the beneficiary identity.
      expect(schema.contains('\t$key:'), isTrue, reason: '$key');
    }
    expect(sent.containsKey(offlineNotesKey), isFalse);
  });

  testWidgets('a shared-bill group discount is kept and saved', (tester) async {
    await pump(
      tester,
      prefill: {
        ..._oldPayload,
        'groupHeadCount': 4,
        'groupDiscountMode': 'exclusive_items',
        'groupBeneficiaries': [
          {
            'classification': 'pwd',
            'name': 'Ana',
            'idNo': 'P-1',
            'signature': 'Ana',
            'exclusiveShare': 120.5,
          },
        ],
        'lineItems': [
          {
            'productServiceId': 1,
            'unit': 'set',
            'taxConfigId': 5, // RON-419
            'discountAmount': '0',
            'description': 'Meal set',
            'quantity': '1',
            'unitPrice': '500.00',
            'vatInclusive': true,
          },
        ],
      },
    );
    final payload = await save(tester);
    expect(payload['groupHeadCount'], 4);
    expect(payload['groupDiscountMode'], 'exclusive_items');
    expect((payload['groupBeneficiaries'] as List).single, {
      'classification': 'pwd',
      'name': 'Ana',
      'idNo': 'P-1',
      'signature': 'Ana',
      'exclusiveShare': 120.5,
    });
  });

  testWidgets('a draft stored before these fields opens, and is sent '
      'unchanged', (tester) async {
    final store = OfflineDraftStore(database: (_) async => db);
    const uuid = '123e4567-e89b-42d3-a456-426614174000';
    final draft = await store.capture(
      _ctx,
      operationUuid: uuid,
      offReference: formatOfflineReference('2026-12-11T02:00:00.000Z', uuid),
      capturedAt: _now,
      payloadJson: canonicalJson(_oldPayload),
    );
    expect(offlineSyncBody(draft)['payload'], _oldPayload);

    await pump(tester, prefill: _oldPayload);
    expect(find.text('Coffee'), findsOneWidget);
    expect(find.text('ACME Trading'), findsOneWidget);
    // RON-455: an untaxed line gets the company's VAT code, as on the web.
    await tap(tester, find.widgetWithText(FilledButton, saveOnDeviceLabel));
    expect(find.text('Select a tax treatment on line 1.'), findsNothing);
  });

  testWidgets('a typed buyer is saved with the draft, then saved as a '
      'customer once when it syncs; a resend sends the same payload', (
    tester,
  ) async {
    await pump(tester);
    // RON-419: the online form's own fields; a blank line starts with no
    // quantity, and the tax treatment is chosen once for the invoice.
    for (final (field, text) in const [
      ('buyer-name', 'Juan Cruz'),
      ('buyer-tin', '999-888-777'),
      ('buyer-address', 'Naga'),
      ('line-0-description', 'Coffee'),
      ('line-0-quantity', '1'),
      ('line-0-unit-price', '100'),
    ]) {
      await tester.enterText(find.byKey(ValueKey(field)), text);
      await tester.pump();
    }
    await tap(tester, find.byKey(const ValueKey('invoice-tax')));
    await tap(tester, find.text('VATable (12% VAT)').last);
    final payload = await save(tester);
    expect(payload.containsKey('customerId'), isFalse);
    expect(payload['salesType'], 'cash');
    expect(
      payload['notes'],
      'Sold to: Juan Cruz\nTIN: 999-888-777\nBusiness address: Naga',
    );
    final typed = payload[offlineBuyerKey] as Map;
    expect(typed['name'], 'Juan Cruz');
    expect(typed['customerNo'], startsWith('MAN-'));
    expect(server.requests, isEmpty);

    server.syncFailures = 1;
    final c = container();
    c.listen(offlineSyncProvider, (_, _) {});
    await tester.runAsync(() => c.read(offlineSyncProvider.notifier).run());
    await tester.runAsync(() => c.read(offlineSyncProvider.notifier).run());
    final saves = server.requests.where(
      (r) => r.method == 'POST' && r.path.endsWith('/workspace-data/customers'),
    );
    expect(saves, hasLength(1));
    expect((saves.single.data as Map)['customerNo'], typed['customerNo']);
    expect(saves.single.extra[idempotencyKeyExtra], typed['key']);
    final sent = [
      for (final r in server.requests)
        if (r.path.endsWith('/offline/sync')) (r.data as Map)['payload'],
    ];
    expect(sent.length, greaterThan(1));
    expect(sent.map(jsonEncode).toSet(), hasLength(1));
    expect((sent.first as Map)['customerId'], 41);
    expect((sent.first as Map).containsKey(offlineBuyerKey), isFalse);
    final row = (await db.select(db.offlineDrafts).get()).single;
    expect(row.status, 'synced');
  });

  testWidgets('a bad withholding amount and an incomplete beneficiary are '
      'refused', (tester) async {
    await pump(tester, prefill: {..._taxedPayload, 'withholdingTax': '1.005'});
    await tap(tester, find.widgetWithText(FilledButton, saveOnDeviceLabel));
    expect(find.text(OfflineDraftProblem.amounts.message), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await pump(
      tester,
      prefill: {
        ..._taxedPayload,
        'beneficiaryIdType': 'pwd',
        'beneficiaryIdNo': 'P-1',
        // RON-419: the name and address are needed once a benefit is
        // applied; the identification alone may be saved without them.
        'statutoryBenefitVerification': {'evidenceReference': 'ID seen'},
      },
    );
    await tap(tester, find.widgetWithText(FilledButton, saveOnDeviceLabel));
    expect(find.text(OfflineDraftProblem.beneficiary.message), findsOneWidget);
    expect(await db.select(db.offlineDrafts).get(), isEmpty);
  });

  testWidgets('360x640 at 200 % text: every section opens with no overflow', (
    tester,
  ) async {
    await pump(
      tester,
      prefill: _fullPayload,
      size: const Size(360, 640),
      textScale: 2,
    );
    expect(tester.takeException(), isNull);
    // RON-419: one page in the web's order, with nothing to open.
    for (final text in const [
      'Primary Invoice',
      'Price Basis',
      'Due Date',
      'Buyer email',
      'Beneficiary Identification Type',
      'Ordinary promotional discount',
      'Less: Creditable Withholding Tax (CWT)',
      'Reference invoice',
      'Notes',
    ]) {
      await tester.ensureVisible(find.text(text));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull, reason: text);
    }
  });
}
