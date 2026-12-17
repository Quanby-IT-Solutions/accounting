// RON-419: the invoice form is the web's Create Invoice form on one page, and
// the online and offline screens show the same sections, labels and rules.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_form.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_numbering_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

final _now = DateTime.utc(2026, 12, 17, 2);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North Trading',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

const _template = InvoiceTemplate(
  companyId: 'c1',
  templateType: 'vat_invoice',
  sellerVatRegistrationType: 'vat',
  brandName: 'North Trading',
  documentTitle: 'Sales Invoice',
  sellerRegisteredName: 'North Trading Incorporated',
  sellerTin: '111-222-333-00000',
  sellerAddress: 'Somewhere',
);

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {
      '/dashboard',
      '/accounting/sales-invoice',
      '/accounting/customers',
      '/accounting/products-services',
    },
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Staff', 'email': 'staff@x.test'},
  });
}

/// A server that prices whatever it is asked, and saves drafts.
class _Server implements HttpClientAdapter {
  final creates = <Map<String, Object?>>[];
  final previews = <Map<String, Object?>>[];
  final customers = <Map<String, Object?>>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    Object? body = const <String, Object?>{};
    var status = 200;
    if (path.endsWith('/workspace-data/customers')) {
      if (options.method == 'POST') {
        final data = (options.data as Map).cast<String, Object?>();
        customers.add({...data, 'id': '9'});
        body = {'success': true};
      } else {
        body = {'records': customers};
      }
    } else if (path.endsWith('/workspace-data/products-services')) {
      body = {
        'records': [
          {
            'id': '1',
            'referenceNo': 'PS-1',
            'status': 'Active',
            'taxCode': 'VAT12',
            'sku': 'RICE-5',
            'barcode': '',
            'name': 'Rice 5kg',
            'description': 'Rice',
            'type': 'Product',
            'unit': 'piece',
            'unitPrice': '120.00',
            'cost': '80.00',
            'discountable': 'No',
            'isFood': 'No',
            'statutoryDiscountClassification': null,
            'notes': '',
          },
        ],
        'allowedItemTypes': ['Product', 'Service'],
        'taxOptions': [
          for (final tax in _taxes.options)
            {
              'id': int.parse(tax.id),
              'code': tax.code,
              'name': tax.name,
              'taxType': tax.taxType,
              'rate': tax.rate,
            },
        ],
      };
    } else if (path.endsWith('/totals-preview')) {
      previews.add((options.data as Map).cast());
      body = _preview;
    } else if (path.endsWith('/invoices') && options.method == 'POST') {
      creates.add((options.data as Map).cast());
      body = {
        'id': 41,
        'invoiceNo': null,
        'status': 'draft',
        'transactionDate': '2026-12-17',
        'totalAmountDue': '240.00',
      };
    } else {
      status = 404;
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

const _preview = {
  'preview': true,
  'transactionDate': '2026-12-17',
  'sellerVatRegistrationType': 'vat',
  'grossAmount': '240.00',
  'discountAmount': '0.00',
  'vatableAmount': '214.29',
  'vatExemptAmount': '0.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '25.71',
  'netAmount': '214.29',
  'statutoryDiscountAmount': '0.00',
  'withholdingTax': '0.00',
  'amountDue': '240.00',
  'lines': <Object?>[],
};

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

/// The web's sections, in its order.
const _sections = [
  'Primary Invoice',
  'Customer Information',
  'Delivery and beneficiary',
  'Statutory benefits',
  'Item Description',
  totalsTitle,
  'Reference and notes',
];

/// Every labelled entry and fact of the form, in the web's order.
const _labels = [
  'Invoice No.',
  'Invoice Type',
  'Company',
  'Invoice Date (system-managed)',
  'Sales Type',
  'Price Basis',
  'Tax Treatment',
  'Due Date',
  'Registered Name (optional)',
  'TIN (optional)',
  'Business Address (optional)',
  'Buyer email',
  'Beneficiary Identification Type',
  applyBenefitsText,
  'Product/Service catalog link (optional)',
  'Quantity',
  'Unit',
  'Unit Price',
  'Ordinary promotional discount',
  'Calculated amount',
  withholdingLabel,
  'Total Amount Due',
  'Reference invoice',
  'Quanby own billing',
  'Notes',
];

void main() {
  late LocalDatabase db;
  late _Server server;

  setUp(() async {
    db = LocalDatabase(NativeDatabase.memory());
    server = _Server();
    final lease = {
      'userId': 'u1',
      'companyId': 'c1',
      'branchId': 1,
      'name': 'Staff',
      'allowedRoutes': ['/accounting/sales-invoice'],
      'expiresAt': DateTime.utc(2026, 12, 18, 2).toIso8601String(),
      'lastInvoiceNumber': 41,
    };
    await PreparedSnapshotStore(
      database: (_) async => db,
      clock: () => _now,
    ).save(
      CacheContext.of(_workspace),
      parseOfflineContext(lease),
      jsonEncode(lease),
    );
  });
  tearDown(() => db.close());

  Future<void> pump(
    WidgetTester tester,
    Widget screen, {
    Size size = const Size(800, 6000),
    double textScale = 1,
    Brightness brightness = Brightness.light,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const SizedBox());
    final container = ProviderContainer(
      overrides: [
        invoiceNumberingProvider.overrideWith(
          (ref, _) async => const InvoiceNumberingSaved(),
        ),
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith((ref) async => _access()),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        operationRecordStoreProvider.overrideWith(
          (ref) => OperationRecordStore(database: (_) async => db),
        ),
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
        offlineCustomersProvider.overrideWith((ref) async => const []),
        offlineItemsProvider.overrideWith((ref) async => const []),
        offlineTaxesProvider.overrideWith((ref) async => _taxes),
      ],
    );
    addTearDown(container.dispose);
    addTearDown(() => tester.pumpWidget(const SizedBox()));
    await tester.pumpWidget(
      UncontrolledProviderScope(
        key: UniqueKey(),
        container: container,
        child: MaterialApp(
          theme: brightness == Brightness.dark
              ? FlexThemeConfig.dark(AppColorScheme.brand)
              : FlexThemeConfig.light(AppColorScheme.brand),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
          home: Scaffold(body: screen),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  Finder key(String name) => find.byKey(ValueKey(name));

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  Future<void> pick(WidgetTester tester, String field, String option) async {
    await tap(tester, key(field));
    await tester.tap(find.text(option).last);
    await tester.pumpAndSettle();
  }

  Future<void> type(WidgetTester tester, String field, String text) async {
    await tester.ensureVisible(key(field));
    await tester.enterText(key(field), text);
    await tester.pumpAndSettle();
  }

  Future<void> priced(WidgetTester tester) async {
    await tester.pump(previewDebounce + const Duration(milliseconds: 50));
    await tester.pumpAndSettle();
  }

  const online = InvoiceDraftScreen(template: _template);
  const offline = OfflineDraftScreen();

  for (final (name, screen) in [('online', online), ('offline', offline)]) {
    testWidgets('$name: one page with the web’s sections and entries, in its '
        'order', (tester) async {
      await pump(tester, screen);
      var last = 0.0;
      for (final title in _sections) {
        final y = tester.getTopLeft(find.text(title).first).dy;
        expect(y, greaterThan(last), reason: title);
        last = y;
      }
      for (final label in _labels) {
        expect(find.text(label), findsWidgets, reason: label);
      }
      // What left the form.
      for (final gone in const [
        'Terms (optional)',
        'Scan document',
        'Record a historical invoice instead',
        'Continue',
      ]) {
        expect(find.text(gone), findsNothing, reason: gone);
      }
      // A cash sale: no due date to pick, with the reason.
      expect(find.text(dueDateCashText), findsOneWidget);
      expect(
        tester.widget<IconButton>(key('invoice-due-date-pick')).onPressed,
        isNull,
      );
      await tap(tester, find.text('Charge Sales'));
      expect(find.text(dueDateChargeText), findsOneWidget);
      expect(
        tester.widget<IconButton>(key('invoice-due-date-pick')).onPressed,
        isNotNull,
      );
      expect(find.text('Registered Name'), findsOneWidget);
      expect(find.text('Cancel'), findsOneWidget);
    });

    testWidgets('$name: fits 360x640 at 200 % text, light and dark', (
      tester,
    ) async {
      for (final brightness in Brightness.values) {
        await pump(
          tester,
          screen,
          size: const Size(360, 640),
          textScale: 2,
          brightness: brightness,
        );
        expect(tester.takeException(), isNull, reason: brightness.name);
        for (final at in const [
          'invoice-due-date',
          'buyer-address',
          'benefit-id',
          'line-0-tax',
          'invoice-withholding',
          'invoice-total-amount-due',
          'invoice-notes',
        ]) {
          await tester.ensureVisible(key(at));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: at);
        }
      }
    });
  }

  testWidgets('online: Save as Draft saves a draft with no number and posts '
      'nothing', (tester) async {
    await pump(tester, online);
    FilledButton save() =>
        tester.widget<FilledButton>(key('invoice-save-as-draft'));
    expect(find.text(saveAsDraftLabel), findsOneWidget);
    // Owner, 2026-12-17: the button is never greyed out; a press says why.
    save().onPressed!();
    await tester.pump();
    expect(find.byType(SnackBar), findsOneWidget);
    expect(server.creates, isEmpty);
    await type(tester, 'line-0-description', 'Rice 5kg');
    await type(tester, 'line-0-quantity', '2');
    await type(tester, 'line-0-unit-price', '120');
    // The tax treatment is needed on every line; once for the invoice does.
    expect(find.text('Select a tax treatment on line 1.'), findsWidgets);
    await pick(tester, 'invoice-tax', 'VATable (12% VAT)');
    await priced(tester);
    expect(save().onPressed, isNotNull);
    await tester.runAsync(() async {
      await tester.tap(key('invoice-save-as-draft'));
      await Future<void>.delayed(const Duration(milliseconds: 100));
    });
    await tester.pumpAndSettle();
    final body = server.creates.single;
    expect(body['saveAsDraft'], isTrue);
    expect(body['salesType'], 'cash');
    expect(body.containsKey('customerId'), isFalse);
    final line = (body['lineItems'] as List).single as Map;
    expect(line['taxConfigId'], 5);
    expect(line['vatInclusive'], isTrue);
    expect(key('invoice-saved-draft'), findsOneWidget);
    expect(find.text('Saved as draft 41'), findsOneWidget);
    expect(find.text(savedDraftHelpText), findsOneWidget);
  });

  // Owner, 2026-12-17.
  testWidgets('online: a press before the totals are in saves once they are', (
    tester,
  ) async {
    await pump(tester, online);
    await type(tester, 'line-0-description', 'Rice 5kg');
    await type(tester, 'line-0-quantity', '2');
    await pick(tester, 'invoice-tax', 'VATable (12% VAT)');
    await type(tester, 'line-0-unit-price', '120');
    tester.widget<FilledButton>(key('invoice-save-as-draft')).onPressed!();
    await tester.pump();
    expect(find.text(savingLabel), findsOneWidget);
    for (var i = 0; i < 3; i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 100)),
      );
      await tester.pump(const Duration(milliseconds: 100));
    }
    await tester.pumpAndSettle();
    expect(server.creates, hasLength(1));
    expect(key('invoice-saved-draft'), findsOneWidget);
  });

  testWidgets('online: a beneficiary ID is saved with no benefit applied', (
    tester,
  ) async {
    await pump(tester, online);
    await type(tester, 'line-0-description', 'Rice 5kg');
    await type(tester, 'line-0-quantity', '2');
    await type(tester, 'line-0-unit-price', '120');
    await pick(tester, 'invoice-tax', 'VATable (12% VAT)');
    await pick(tester, 'benefit-type', 'Senior citizen');
    // The type and the number go together.
    tester.widget<FilledButton>(key('invoice-save-as-draft')).onPressed!();
    await tester.pump();
    expect(find.byType(SnackBar), findsOneWidget);
    expect(server.creates, isEmpty);
    ScaffoldMessenger.of(
      tester.element(key('invoice-save-as-draft')),
    ).removeCurrentSnackBar();
    await tester.pump();
    await type(tester, 'benefit-id', 'SC-1');
    await priced(tester);
    await tester.runAsync(() async {
      await tester.tap(key('invoice-save-as-draft'));
      await Future<void>.delayed(const Duration(milliseconds: 100));
    });
    await tester.pumpAndSettle();
    final body = server.creates.single;
    expect(body['beneficiaryIdType'], 'senior_citizen');
    expect(body['beneficiaryIdNo'], 'SC-1');
    expect(body['statutoryBenefitVerification'], isNull);
  });

  testWidgets('offline: saves on this device, with the estimate marked', (
    tester,
  ) async {
    await pump(tester, offline);
    expect(find.text(offlineNumberHelpText), findsOneWidget);
    expect(find.text('Estimate'), findsOneWidget);
    await type(tester, 'line-0-description', 'Rice 5kg');
    await type(tester, 'line-0-quantity', '2');
    await type(tester, 'line-0-unit-price', '120');
    await pick(tester, 'invoice-tax', 'VATable (12% VAT)');
    expect(
      find.descendant(
        of: key('invoice-total-amount-due'),
        matching: find.textContaining('240.00'),
      ),
      findsOneWidget,
    );
    await tap(tester, find.widgetWithText(FilledButton, saveOnDeviceLabel));
    final row = (await db.select(db.offlineDrafts).get()).single;
    final payload = jsonDecode(row.payloadJson) as Map;
    expect(payload.containsKey('saveAsDraft'), isFalse);
    expect(payload['salesType'], 'cash');
    expect(((payload['lineItems'] as List).single as Map)['taxConfigId'], 5);
    expect(server.creates, isEmpty);
  });

  group('the whole-invoice choices', () {
    InvoiceDraftController controller() {
      final draft = InvoiceDraftController(
        form: true,
        send: (_) async => throw StateError('not previewed'),
        workspace: _workspace,
        previews: false,
      );
      addTearDown(draft.dispose);
      return draft;
    }

    LinePick line(String name, {bool inclusive = true, String? tax}) =>
        LinePick.freeText(
          description: name,
          unitPrice: '10',
        ).withVatInclusive(inclusive).withTaxConfig(tax);

    test('one price basis and treatment reach every line', () {
      final draft = controller()
        ..setOfflineLines([line('A', tax: '5'), line('B', tax: '6')]);
      expect(draft.invoiceTax, '');
      draft
        ..setInvoiceTax('5')
        ..setPriceIncludesVat(false);
      expect(draft.lines.map((l) => l.taxConfigId), ['5', '5']);
      expect(draft.lines.map((l) => l.vatInclusive), [false, false]);
      draft.addBlankLine();
      expect(draft.lines.last.taxConfigId, '5');
      expect(draft.lines.last.vatInclusive, isFalse);
    });

    test('a draft with different price bases is never repriced by itself', () {
      final draft = controller()
        ..setOfflineLines([line('A'), line('B', inclusive: false)]);
      expect(draft.priceIncludesVat, isNull);
      expect(draft.lines.map((l) => l.vatInclusive), [true, false]);
    });
  });
}
