// INV-5: the new-invoice editor's header, buyer, lines and server preview
// (M08, P03, P04, P05, P11, RF-2, WSP-3, WSP-4).
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_numbering_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_editor_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_sections.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

Map<String, Object?> _customer(
  String id,
  String no,
  String name, {
  String type = 'Company',
  bool protected = false,
  String tin = '123-456-789-00000',
  String address = '12 Rizal St, Manila',
}) => {
  'id': id,
  'referenceNo': 'CUST-2026-000$id',
  'status': 'Active',
  'customerNo': no,
  'type': type,
  'name': name,
  'tin': tin,
  'email': '',
  'phone': '',
  'address': address,
  'creditLimit': '0.00',
  'arStatus': 'Good Standing',
  'isProtected': protected ? 'Yes' : 'No',
  'notes': '',
};

Map<String, Object?> _item(
  String id,
  String sku,
  String name, {
  String price = '120.00',
}) => {
  'id': id,
  'referenceNo': 'PS-2026-000$id',
  'status': 'Active',
  'taxCode': '',
  'sku': sku,
  'barcode': '0123456789$id',
  'name': name,
  'description': name,
  'type': 'Product',
  'unit': 'piece',
  'unitPrice': price,
  'cost': '0.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': null,
  'notes': '',
};

final _customers = [
  _customer('1', 'CUST-0001', 'Acme Corp'),
  _customer(
    '2',
    'WALK-IN',
    'Walk-in Customer',
    type: 'Walk-in',
    protected: true,
    tin: '',
    address: '',
  ),
];

final _items = [
  _item('1', 'RICE-5', 'Rice 5kg'),
  _item('2', 'SVC-1', 'Consulting hour', price: '1500.50'),
];

Map<String, Object?> _template(
  String company,
  String type, {
  String vat = 'vat',
}) => {
  'id': null,
  'companyId': company,
  'templateType': type,
  'invoiceNumberDigits': 8,
  'brandName': company == 'c1' ? 'North Trading' : 'South Foods',
  'brandSubtitle': '',
  'logoUrl': '',
  'logoAlt': '',
  'sellerRegisteredName': company == 'c1' ? 'North Trading Inc.' : 'South Inc.',
  'sellerTin': '111-222-333-00000',
  'sellerVatRegistrationType': vat,
  'sellerAddress': 'Somewhere',
  'documentTitle': 'Sales Invoice',
  'accentColor': '#123456',
  'footerHtml': '',
  'showVatBreakdown': true,
  'showDraftBadge': true,
  'createdAt': null,
  'updatedAt': null,
};

Map<String, Object?> _preview({String due = '120.00'}) => {
  'preview': true,
  'transactionDate': '2026-12-11',
  'sellerVatRegistrationType': 'vat',
  'grossAmount': '120.00',
  'discountAmount': '0.00',
  'vatableAmount': '107.14',
  'vatExemptAmount': '0.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '12.86',
  'netAmount': '107.14',
  'statutoryDiscountAmount': '0.00',
  'withholdingTax': '0.00',
  'amountDue': due,
  'lines': [
    {
      'lineNo': 1,
      'productServiceId': 1,
      'unit': 'piece',
      'description': 'Rice 5kg',
      'quantity': '1.00',
      'unitPrice': '120.00',
      'discountAmount': '0.00',
      'taxConfigId': null,
      'taxType': 'vatable',
      'vatInclusive': true,
      'vatAmount': '12.86',
      'netAmount': '107.14',
      'grossAmount': '120.00',
    },
  ],
};

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];

  /// The seller's VAT registration, per company.
  Map<String, String> vat = {'c1': 'vat', 'c2': 'vat'};

  /// When set, the template answer waits for it.
  Completer<void>? holdTemplate;

  /// When set, the next preview answer waits for it.
  Completer<void>? holdPreview;

  /// The preview answer: status and body.
  (int, Object?) Function(Map<String, Object?> body) preview = (_) =>
      (200, _preview());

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
    final path = options.uri.path;
    if (options.method == 'GET' && path.endsWith('/workspace-data/customers')) {
      return _json({'records': _customers});
    }
    if (options.method == 'GET' &&
        path.endsWith('/workspace-data/products-services')) {
      return _json({
        'records': _items,
        'allowedItemTypes': ['Product', 'Service'],
      });
    }
    if (options.method == 'GET' && path.contains('/receipt-template/')) {
      final hold = holdTemplate;
      if (hold != null) await hold.future;
      final company = path.split('/').last;
      return _json(
        _template(
          company,
          options.uri.queryParameters['templateType'] ?? 'vat_invoice',
          vat: vat[company] ?? 'vat',
        ),
      );
    }
    if (options.method == 'POST' && path.endsWith('/totals-preview')) {
      final hold = holdPreview;
      holdPreview = null;
      if (hold != null) await hold.future;
      final (status, body) = preview(
        Map<String, Object?>.from(options.data as Map),
      );
      return _json(body, status: status);
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  Iterable<RequestOptions> get templates =>
      requests.where((r) => r.uri.path.contains('/receipt-template/'));
  List<RequestOptions> get previews =>
      requests.where((r) => r.uri.path.endsWith('/totals-preview')).toList();
  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  @override
  void close({bool force = false}) {}
}

Workspace _workspace({String company = 'c1', int? branch = 1}) => Workspace(
  userId: 'u1',
  companyId: company,
  companyName: company == 'c1' ? 'North' : 'South',
  branchId: branch,
  branchName: branch == null ? 'All branches' : 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

class _Ws extends Notifier<Workspace> {
  _Ws(this.initial);

  final Workspace initial;

  @override
  Workspace build() => initial;

  void set(Workspace next) => state = next;
}

class _Fixed extends ResumeRevalidation {
  _Fixed(this._state);

  final RevalidationState _state;

  @override
  RevalidationState build() => _state;
}

AccessFacts _facts({bool invoiceGrant = true, bool concreteBranch = true}) =>
    AccessFacts(
      // RON-414: setup holds only an administrator who may change it.
      allowedRoutes: {
        GrantRoutes.companyProfile,
        if (invoiceGrant) GrantRoutes.salesInvoice,
      },
      isReadOnlyWorkspace: false,
      isFirmAdmin: false,
      isAdmin: true,
      workspaceRole: null,
      isClientWorkspace: false,
      hasWorkspace: true,
      concreteBranch: concreteBranch,
    );

SetupReadiness _readiness({required bool ready}) => parseSetupReadiness({
  'isComplete': ready,
  'onboardingFinished': ready,
  'requirements': const <String, Object?>{},
  'setupSteps': const {'company': true, 'tax': true, 'template': true},
  'skippedSteps': const <Object?>[],
});

CatalogItem _catalogItem(String id, String name) =>
    CatalogItem(_item(id, 'SKU-$id', name));

Customer _acme() => Customer(_customer('1', 'CUST-0001', 'Acme Corp'));

DioException _refusal(Object? body) => DioException(
  requestOptions: RequestOptions(path: '/totals-preview'),
  type: DioExceptionType.badResponse,
  response: Response(
    requestOptions: RequestOptions(path: '/totals-preview'),
    statusCode: 400,
    data: body,
  ),
);

void main() {
  group('what the editor reads', () {
    test('the template type follows the seller\u2019s VAT registration', () {
      expect(templateTypeFor('vat'), vatInvoiceTemplate);
      expect(templateTypeFor('non_vat'), nonVatInvoiceTemplate);
      expect(templateTypeFor('unconfigured'), vatInvoiceTemplate);
    });

    test('a preview keeps the server\u2019s decimal strings (P05)', () {
      final preview = parseInvoicePreview(_preview(due: '1500.505'));
      expect(preview.amountDue, '1500.505');
      expect(preview.totals.first, ('Gross amount', '120.00'));
      expect(preview.lines.single.grossAmount, '120.00');
      expect(preview.transactionDate, '2026-12-11');
      expect(
        () => parseInvoicePreview({..._preview(), 'preview': false}),
        throwsA(isA<MalformedInvoiceEditorAnswer>()),
      );
      expect(
        () => parseInvoicePreview({..._preview(), 'amountDue': 120}),
        throwsA(isA<MalformedInvoiceEditorAnswer>()),
      );
    });

    test('a refusal is read from data.fieldErrors (AC3)', () {
      final refused = previewRefusalOf(
        _refusal({
          'code': 'BAD_REQUEST',
          'message': 'Line 2: Quantity must be greater than zero.',
          'data': {
            'fieldErrors': [
              {
                'line': 2,
                'field': 'quantity',
                'message': 'Line 2: Quantity must be greater than zero.',
              },
              {'line': null, 'field': 'customerId', 'message': 'Blocked.'},
            ],
          },
        }),
      )!;
      expect(refused.errors, hasLength(2));
      expect(refused.errors.first.line, 2);
      expect(refused.errors.first.field, 'quantity');
      expect(refused.errors.last.line, isNull);
      expect(refused.errors.last.field, 'customerId');
    });

    test('a refusal is read from data.issues too', () {
      final refused = previewRefusalOf(
        _refusal({
          'message': 'Input validation failed',
          'data': {
            'issues': [
              {
                'path': ['lineItems', 0, 'unitPrice'],
                'message': 'Too small',
              },
              {
                'path': ['companyId'],
                'message': 'Required',
              },
            ],
          },
        }),
      )!;
      expect(refused.errors.first.line, 1);
      expect(refused.errors.first.field, 'unitPrice');
      expect(refused.errors.last.line, isNull);
      expect(refused.errors.last.field, 'companyId');
    });

    test('anything but a 400 with reasons is not a refusal', () {
      final forbidden = DioException(
        requestOptions: RequestOptions(path: '/x'),
        type: DioExceptionType.badResponse,
        response: Response(
          requestOptions: RequestOptions(path: '/x'),
          statusCode: 403,
          data: {'message': 'Forbidden'},
        ),
      );
      expect(previewRefusalOf(forbidden), isNull);
      expect(previewRefusalOf(_refusal({'data': {}})), isNull);
    });

    test('the body is the draft-save body, entries as typed', () {
      final rice = LinePick(_catalogItem('7', 'Rice')).withQuantity('2.5');
      final body = previewBody(
        companyId: 'c1',
        branchId: 3,
        buyer: BuyerPick.empty.pick(_acme()),
        lines: [rice.withUnitPrice('99.999')],
        notes: '  Thanks  ',
        now: DateTime(2026, 1, 5, 23, 59),
      );
      expect(body['companyId'], 'c1');
      expect(body['branchId'], 3);
      expect(body['customerId'], 1);
      expect(body['transactionDate'], '2026-01-05');
      expect(body['notes'], 'Thanks');
      final line = (body['lineItems'] as List).single as Map;
      expect(line['productServiceId'], 7);
      expect(line['description'], 'Rice');
      expect(line['quantity'], '2.5');
      expect(line['unitPrice'], '99.999');
      final typed = previewBody(
        companyId: 'c1',
        branchId: 3,
        buyer: const BuyerPick(name: 'Juan'),
        lines: [rice],
        notes: '',
        now: DateTime(2026),
      );
      expect(typed.containsKey('customerId'), isFalse);
      expect(typed.containsKey('notes'), isFalse);
    });

    test('a new line starts at quantity 1 and the saved price', () {
      final line = LinePick(_catalogItem('1', 'Rice'));
      expect(line.quantity, '1');
      expect(line.unitPrice, '120.00');
      expect(line.withUnitPrice('100').unitPrice, '100');
      expect(line.withUnitPrice('100').withQuantity('3').unitPrice, '100');
    });
  });

  group('the editor controller', () {
    late List<Map<String, Object?>> sent;
    late List<Completer<InvoicePreview>> answers;
    late List<bool> dirty;
    late InvoiceDraftController draft;

    setUp(() {
      sent = [];
      answers = [];
      dirty = [];
      draft = InvoiceDraftController(
        send: (body) {
          sent.add(body);
          final answer = Completer<InvoicePreview>();
          answers.add(answer);
          return answer.future;
        },
        workspace: _workspace(),
        debounce: const Duration(milliseconds: 20),
        onDirtyChanged: dirty.add,
      );
    });
    tearDown(() => draft.dispose());

    Future<void> settle() =>
        Future<void>.delayed(const Duration(milliseconds: 60));

    // RON-405: the buyer is optional, so only a line is needed.
    test('asks nothing without a line', () async {
      draft.setBuyer(const BuyerPick(name: 'Juan'));
      await settle();
      expect(sent, isEmpty);
    });

    test('asks once after the last of several quick changes', () async {
      draft.setBuyer(BuyerPick.empty.pick(_acme()));
      draft.addItem(_catalogItem('1', 'Rice'));
      draft.setQuantity(0, '2');
      draft.setQuantity(0, '3');
      expect(draft.phase, PreviewPhase.waiting);
      await settle();
      expect(sent, hasLength(1));
      final line = (sent.single['lineItems'] as List).single as Map;
      expect(line['quantity'], '3');
      answers.single.complete(parseInvoicePreview(_preview()));
      await settle();
      expect(draft.phase, PreviewPhase.ready);
      expect(draft.preview!.amountDue, '120.00');
    });

    test('an answer to an older request is dropped', () async {
      draft.setBuyer(const BuyerPick(name: 'Juan'));
      draft.addItem(_catalogItem('1', 'Rice'));
      await settle();
      draft.setQuantity(0, '5');
      answers.first.complete(parseInvoicePreview(_preview(due: 'OLD')));
      await settle();
      expect(sent, hasLength(2));
      expect(draft.preview, isNull);
      expect(draft.phase, PreviewPhase.loading);
      answers.last.complete(parseInvoicePreview(_preview(due: 'NEW')));
      await settle();
      expect(draft.preview!.amountDue, 'NEW');
    });

    test('an answer that arrives after a switch is dropped (P03)', () async {
      draft.setBuyer(const BuyerPick(name: 'Juan'));
      draft.addItem(_catalogItem('1', 'Rice'));
      await settle();
      expect(sent, hasLength(1));
      draft.switchedTo(_workspace(company: 'c2'));
      answers.single.complete(parseInvoicePreview(_preview()));
      await settle();
      expect(draft.preview, isNull);
      expect(draft.phase, PreviewPhase.idle);
      expect(draft.lines, isEmpty);
      expect(draft.buyer.name, isEmpty);
    });

    test(
      'a refusal keeps the entries and names the line and field (AC3)',
      () async {
        {
          draft.setBuyer(const BuyerPick(name: 'Juan'));
          draft.addItem(_catalogItem('1', 'Rice'));
          draft.addItem(_catalogItem('2', 'Soap'));
          draft.setQuantity(1, '0');
          await settle();
          answers.single.completeError(
            const InvoicePreviewRefused([
              PreviewFieldError(
                line: 2,
                field: 'quantity',
                message: 'Line 2: Quantity must be greater than zero.',
              ),
              PreviewFieldError(
                line: 2,
                field: 'taxConfigId',
                message: 'Line 2: Unsupported tax rate.',
              ),
              PreviewFieldError(message: 'Check the invoice.'),
            ]),
          );
          await settle();
          expect(draft.phase, PreviewPhase.refused);
          expect(draft.lines[1].quantity, '0');
          expect(draft.lines, hasLength(2));
          expect(draft.lineFieldErrors(1, 'quantity'), [
            'Line 2: Quantity must be greater than zero.',
          ]);
          expect(draft.lineFieldErrors(0, 'quantity'), isEmpty);
          // RON-419: on the line's own tax field.
          expect(draft.lineFieldErrors(1, 'taxConfigId'), [
            'Line 2: Unsupported tax rate.',
          ]);
          expect(draft.lineErrors(1), isEmpty);
          expect(draft.invoiceErrors, ['Check the invoice.']);
        }
      },
    );

    test('a failure offers a retry', () async {
      draft.setBuyer(const BuyerPick(name: 'Juan'));
      draft.addItem(_catalogItem('1', 'Rice'));
      await settle();
      answers.single.completeError(Exception('down'));
      await settle();
      expect(draft.phase, PreviewPhase.failed);
      draft.retry();
      expect(sent, hasLength(2));
    });

    test('marks unsaved input and clears it (RF-2)', () async {
      draft.setNotes('hello');
      draft.setNotes('');
      draft.addItem(_catalogItem('1', 'Rice'));
      draft.switchedTo(_workspace(company: 'c2'));
      expect(dirty, [true, false, true, false]);
    });
  });

  group('the editor screen', () {
    late _Server server;
    late ProviderContainer container;
    setUp(() => server = _Server());

    final workspaceState = NotifierProvider<_Ws, Workspace>(
      () => _Ws(_workspace()),
    );

    Future<void> pump(
      WidgetTester tester, {
      AccessFacts? facts,
      Workspace? workspace,
      Future<SetupReadiness> Function()? readiness,
      RevalidationState revalidation = RevalidationState.idle,
      Widget home = const InvoiceEditorScreen(),
      bool settle = true,
    }) async {
      tester.view.physicalSize = const Size(800, 3200);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final f = facts ?? _facts();
      container = ProviderContainer(
        overrides: [
          // RON-414: this seller has a number range.
          invoiceNumberingProvider.overrideWith(
            (ref, _) async => const InvoiceNumberingSaved(),
          ),
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith(
            (ref) async => Access(f, computeCapabilities(f)),
          ),
          workspaceState.overrideWith(() => _Ws(workspace ?? _workspace())),
          currentWorkspaceProvider.overrideWith(
            (ref) => ref.watch(workspaceState),
          ),
          resumeRevalidationProvider.overrideWith(() => _Fixed(revalidation)),
          setupReadinessProvider.overrideWith(
            (ref) => readiness?.call() ?? Future.value(_readiness(ready: true)),
          ),
        ],
      );
      addTearDown(container.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(home: Scaffold(body: home)),
        ),
      );
      if (settle) await tester.pumpAndSettle();
    }

    Future<void> pickBuyerAndItem(WidgetTester tester) async {
      await tester.tap(find.byKey(const ValueKey('buyer-choose')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Acme Corp'));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('line-0-catalog')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Rice 5kg'));
      await tester.pumpAndSettle();
      // RON-419: the quantity is typed, and every line needs a treatment.
      await tester.enterText(
        find.byKey(const ValueKey('line-0-quantity')),
        '1',
      );
      await tester.pump();
    }

    Finder company(String name) => find.descendant(
      of: find.byKey(const ValueKey('invoice-company')),
      matching: find.text(name),
    );

    Future<void> debounce(WidgetTester tester) async {
      await tester.pump(previewDebounce + const Duration(milliseconds: 50));
      await tester.pumpAndSettle();
    }

    testWidgets('AC4: All branches disables the editor with the reason, '
        'even on a deep link', (tester) async {
      await pump(
        tester,
        facts: _facts(concreteBranch: false),
        workspace: _workspace(branch: null),
      );
      expect(find.text(editorDisabledTitle), findsOneWidget);
      expect(find.text(allBranchesReason), findsOneWidget);
      expect(find.byKey(const ValueKey('buyer-choose')), findsNothing);
      expect(server.requests, isEmpty);
    });

    testWidgets('AC4: a seller not ready disables the editor with the reason', (
      tester,
    ) async {
      await pump(
        tester,
        readiness: () => Future.value(_readiness(ready: false)),
      );
      expect(find.text(setupIncompleteReason), findsOneWidget);
      expect(find.byKey(const ValueKey('buyer-choose')), findsNothing);
      expect(server.templates, isEmpty);
    });

    testWidgets('AC4: while readiness loads the editor stays off', (
      tester,
    ) async {
      final pending = Completer<SetupReadiness>();
      await pump(tester, readiness: () => pending.future, settle: false);
      await tester.pump();
      expect(find.text(setupCheckingReason), findsOneWidget);
      expect(find.byKey(const ValueKey('buyer-choose')), findsNothing);
    });

    testWidgets('AC4: readiness that failed keeps the editor off, with Retry', (
      tester,
    ) async {
      await pump(
        tester,
        readiness: () => Future.error(const MalformedSetupState()),
      );
      expect(find.text(setupUnavailableReason), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);
      expect(find.byKey(const ValueKey('buyer-choose')), findsNothing);
      expect(find.text('You don\u2019t have access'), findsNothing);
    });

    testWidgets('the resume check keeps the editor off until it confirms', (
      tester,
    ) async {
      await pump(
        tester,
        revalidation: RevalidationState.checking,
        settle: false,
      );
      await tester.pump();
      expect(find.text(checkingAccessReason), findsOneWidget);
      expect(find.byKey(const ValueKey('buyer-choose')), findsNothing);
    });

    testWidgets('without invoice.draft.write the route is denied', (
      tester,
    ) async {
      await pump(tester, facts: _facts(invoiceGrant: false));
      expect(find.text(draftDeniedMessage), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    testWidgets('AC1: loads the VAT template, no branding while it loads, '
        'company read-only', (tester) async {
      server.holdTemplate = Completer<void>();
      await pump(tester, settle: false);
      await tester.pump();
      await tester.pump();
      expect(find.text(templateLoadingMessage), findsOneWidget);
      expect(find.text('North Trading Inc.'), findsNothing);
      expect(find.byKey(const ValueKey('buyer-choose')), findsNothing);
      server.holdTemplate!.complete();
      server.holdTemplate = null;
      await tester.pumpAndSettle();
      expect(
        server.templates.map((r) => r.uri.queryParameters['templateType']),
        ['vat_invoice'],
      );
      expect(
        server.templates.single.uri.path,
        endsWith('/receipt-template/c1'),
      );
      // RON-419: the web's form names the company, not the branch.
      expect(find.text(createFormHelpText), findsOneWidget);
      expect(company('North Trading Inc.'), findsOneWidget);
      expect(server.writes, isEmpty);
      expect(find.text(noLinesText), findsWidgets);
    });

    testWidgets('AC1: a non-VAT seller gets the non-VAT template', (
      tester,
    ) async {
      server.vat = {'c1': 'non_vat'};
      await pump(tester);
      expect(
        server.templates.map((r) => r.uri.queryParameters['templateType']),
        ['vat_invoice', 'non_vat_invoice'],
      );
      expect(find.byKey(const ValueKey('buyer-choose')), findsOneWidget);
    });

    testWidgets('AC1: a switch shows no other seller\u2019s branding', (
      tester,
    ) async {
      await pump(tester);
      expect(company('North Trading Inc.'), findsOneWidget);
      server.holdTemplate = Completer<void>();
      container.read(workspaceState.notifier).set(_workspace(company: 'c2'));
      await tester.pump();
      await tester.pump();
      expect(find.text('North Trading Inc.'), findsNothing);
      expect(find.text('South Inc.'), findsNothing);
      server.holdTemplate!.complete();
      server.holdTemplate = null;
      await tester.pumpAndSettle();
      expect(company('South Inc.'), findsOneWidget);
    });

    testWidgets('AC2: buyer and catalog line get the server\u2019s totals, '
        'labelled as a preview', (tester) async {
      await pump(tester);
      await pickBuyerAndItem(tester);
      // RON-419: in their own fields.
      expect(find.text('123-456-789-00000'), findsOneWidget);
      expect(find.text('12 Rizal St, Manila'), findsOneWidget);
      expect(container.read(unsavedChangesProvider), isNotEmpty);
      await debounce(tester);
      expect(server.previews, hasLength(1));
      final body = server.previews.single.data as Map;
      expect(body['companyId'], 'c1');
      expect(body['branchId'], 1);
      expect(body['customerId'], 1);
      final line = (body['lineItems'] as List).single as Map;
      expect(line['productServiceId'], 1);
      expect(line['quantity'], '1');
      expect(line['unitPrice'], '120.00');
      expect(server.previews.single.headers['Idempotency-Key'], isNull);
      expect(find.text(previewLabel), findsOneWidget);
      expect(find.byKey(const ValueKey('invoice-preview-totals')), findsOne);
      expect(find.text('Total Amount Due'), findsOneWidget);
      expect(find.text('₱12.86'), findsWidgets);
    });

    testWidgets('AC3: server field errors show on the line and the entries '
        'stay', (tester) async {
      server.preview = (body) {
        final line = (body['lineItems'] as List).single as Map;
        if (line['quantity'] == '0') {
          return (
            400,
            {
              'code': 'BAD_REQUEST',
              'message': 'Line 1: Quantity must be greater than zero.',
              'data': {
                'fieldErrors': [
                  {
                    'line': 1,
                    'field': 'quantity',
                    'message': 'Line 1: Quantity must be greater than zero.',
                  },
                ],
              },
            },
          );
        }
        return (200, _preview());
      };
      await pump(tester);
      await pickBuyerAndItem(tester);
      await debounce(tester);
      await tester.enterText(
        find.byKey(const ValueKey('line-0-quantity')),
        '0',
      );
      await debounce(tester);
      expect(server.previews, hasLength(2));
      expect(
        find.text('Line 1: Quantity must be greater than zero.'),
        findsOneWidget,
      );
      expect(find.text(previewRefusedText), findsOneWidget);
      expect(find.byType(EditorFooterTotal), findsNothing);
      final quantity = tester.widget<TextField>(
        find.descendant(
          of: find.byKey(const ValueKey('line-0-quantity')),
          matching: find.byType(TextField),
        ),
      );
      expect(quantity.controller!.text, '0');
      expect(find.text('Rice 5kg'), findsWidgets);
      expect(find.text('CUST-0001 · Company'), findsOneWidget);
    });

    testWidgets('a preview answer that arrives after a switch is ignored; the '
        'switch clears unsaved input', (tester) async {
      await pump(tester, home: const InvoiceDraftScreen());
      await pickBuyerAndItem(tester);
      expect(container.read(unsavedChangesProvider), isNotEmpty);
      server.holdPreview = Completer<void>();
      final held = server.holdPreview!;
      await tester.pump(previewDebounce + const Duration(milliseconds: 50));
      expect(server.previews, hasLength(1));
      container.read(workspaceState.notifier).set(_workspace(company: 'c2'));
      await tester.pumpAndSettle();
      held.complete();
      await tester.pumpAndSettle();
      expect(find.byType(EditorFooterTotal), findsNothing);
      expect(find.text(descriptionOnlyText), findsOneWidget);
      expect(find.text(noLinesText), findsWidgets);
      expect(container.read(unsavedChangesProvider), isEmpty);
    });

    testWidgets('opening sends nothing; a typed buyer with a line is '
        'previewed without a customer ID', (tester) async {
      await pump(tester, home: const InvoiceDraftScreen());
      // RON-419: only the company's items and taxes are read.
      expect(server.writes, isEmpty);
      expect(server.previews, isEmpty);
      await tester.enterText(
        find.byKey(const ValueKey('buyer-name')),
        'Juan dela Cruz',
      );
      await tester.pump(previewDebounce * 2);
      expect(server.previews, isEmpty);
      await tester.tap(find.byKey(const ValueKey('line-0-catalog')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Rice 5kg'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('line-0-quantity')),
        '1',
      );
      await debounce(tester);
      expect(server.previews, hasLength(1));
      expect(
        (server.previews.single.data as Map).containsKey('customerId'),
        isFalse,
      );
      expect(find.text('123-456-789-00000'), findsNothing);
    });
  });
}
