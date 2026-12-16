// RON-418: an invoice gets its number when it is posted, so a draft shows
// "No number yet" and is named "draft 41"; every issued invoice is Posted.

import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/admin/presentation/system_invoices_screen.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_number.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// A draft as the server answers it now: no number, and "Draft" labels.
Map<String, Object?> _json([Map<String, Object?> extra = const {}]) => {
  'id': 41,
  'status': 'draft',
  'source': 'draft',
  'invoiceNo': null,
  'receiptNo': 'Draft',
  'primaryDocumentNo': 'Draft',
  'transactionDate': '2026-12-17',
  'customerId': null,
  'lineItems': <Object?>[],
  'grossAmount': '0.00',
  'discountAmount': '0.00',
  'outputVatAmount': '0.00',
  'netAmount': '0.00',
  'withholdingTax': '0.00',
  'totalAmountDue': '0.00',
  'amountPaid': '0.00',
  'balanceDue': '0.00',
  ...extra,
};

void main() {
  test('a draft has no number in the list or the detail, and is named by '
      'its record', () {
    final row = parseRegisterRow(_json());
    final detail = parseInvoiceDetail(_json());
    expect(row.number, noNumberYet);
    expect(row.reference, 'draft 41');
    expect(detail.number, noNumberYet);
    expect(detail.reference, 'draft 41');
  });

  test('two drafts can be told apart in the list', () {
    expect(
      invoiceNumberLine(id: 41, number: noNumberYet),
      'No number yet · Draft 41',
    );
    expect(invoiceNumberLine(id: 41, number: '000012'), '000012');
  });

  test('a draft saved with a number before this rule still shows none', () {
    final row = parseRegisterRow(
      _json({'invoiceNo': '000007', 'receiptNo': '000007'}),
    );
    expect(row.number, noNumberYet);
  });

  test('a posted invoice shows its number, leading zeros kept', () {
    final posted = _json({
      'status': 'posted',
      'source': 'electronic',
      'invoiceNo': '000000000012',
    });
    expect(parseRegisterRow(posted).number, '000000000012');
    expect(parseInvoiceDetail(posted).reference, '000000000012');
  });

  test('paper and historical records keep their own numbers', () {
    final paper = _json({
      'status': 'posted',
      'source': 'manual',
      'manualSerial': 'BK-0007',
    });
    expect(parseRegisterRow(paper).number, 'BK-0007');
    final historical = _json({
      'source': 'historical',
      'recordOrigin': 'historical',
      'originalInvoiceNo': 'OLD-19',
    });
    expect(parseRegisterRow(historical).number, 'OLD-19');
    expect(
      parseRegisterRow({...historical, 'originalInvoiceNo': null}).number,
      historicalNumberMissing,
    );
  });

  test('a draft label or placeholder is never an official number', () {
    for (final value in ['Draft', 'DRAFT-0b1c', ' draft 4', '', null]) {
      expect(usableInvoiceNumber(value), isNull, reason: '$value');
    }
    expect(
      () => parsePostedInvoice(_json({'status': 'posted'})),
      throwsA(isA<MalformedInvoiceEditorAnswer>()),
    );
  });

  group('the Posted filter', () {
    RegisterRow row(String status, String payment) => parseRegisterRow(
      _json({
        'status': status,
        'source': status == 'draft' ? 'draft' : 'electronic',
        'invoiceNo': '000012',
        'paymentStatus': payment,
      }),
    );

    test('every issued invoice is Posted, whatever is paid', () {
      for (final status in ['posted', 'paid', 'partially_paid']) {
        expect(row(status, 'paid').statusLabel, 'Posted');
        expect(RegisterView.submitted.matches(row(status, 'paid')), isTrue);
      }
      expect(RegisterView.submitted.matches(row('draft', 'unpaid')), isFalse);
      expect(row('voided', 'unpaid').statusLabel, 'Voided');
    });

    test('asks the server for every status, as the web does', () {
      const filters = RegisterFilters(view: RegisterView.submitted);
      expect(
        filters.toQuery(limit: 25, offset: 0).containsKey('status'),
        isFalse,
      );
      expect(filters.cacheKey, contains('view=submitted'));
    });
  });

  test('system administration never shows "Draft" as a number', () {
    expect(
      systemInvoiceNumber({'id': 7, 'number': 'Draft', 'status': 'draft'}),
      noNumberYet,
    );
    expect(
      systemInvoiceNumber({'id': 7, 'number': '0000042', 'status': 'posted'}),
      '0000042',
    );
  });

  testWidgets('posting a draft shows its new number without reopening it', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final db = LocalDatabase(NativeDatabase.memory());
    addTearDown(db.close);
    final server = _Server();
    const workspace = Workspace(
      userId: 'u1',
      companyId: 'c1',
      companyName: 'North',
      branchId: 1,
      branchName: 'Head Office',
      canSwitchCompany: false,
      canSwitchBranch: false,
    );
    const facts = AccessFacts(
      allowedRoutes: {'/accounting/sales-invoice'},
      isReadOnlyWorkspace: false,
      isFirmAdmin: false,
      isAdmin: false,
      workspaceRole: null,
      isClientWorkspace: false,
      hasWorkspace: true,
      concreteBranch: true,
    );
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith(
            (ref) async => Access(facts, computeCapabilities(facts)),
          ),
          setupReadinessProvider.overrideWith(
            (ref) async => parseSetupReadiness({
              'isComplete': true,
              'onboardingFinished': true,
              'requirements': const <String, Object?>{},
              'setupSteps': const {
                'company': true,
                'tax': true,
                'template': true,
              },
              'skippedSteps': const <Object?>[],
            }),
          ),
          currentWorkspaceProvider.overrideWithValue(workspace),
          operationRecordStoreProvider.overrideWithValue(
            OperationRecordStore(database: (_) async => db),
          ),
          workspaceCacheStoreProvider.overrideWith(
            (ref) => throw UnsupportedError('no cache'),
          ),
        ],
        child: const MaterialApp(
          home: Scaffold(body: InvoiceDetailScreen(id: 41)),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text(noNumberYet), findsWidgets);
    expect(find.text('Invoice draft 41'), findsOneWidget);

    final post = find.byKey(const ValueKey('invoice-post-draft-button'));
    await tester.ensureVisible(post);
    await tester.tap(post);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('invoice-post-confirm')));
    await tester.pumpAndSettle();

    expect(find.text('Invoice 0000012'), findsOneWidget);
    expect(find.text(noNumberYet), findsNothing);
  });
}

class _Server implements HttpClientAdapter {
  bool posted = false;

  Map<String, Object?> get _invoice => _json({
    'companyId': 'c1',
    'branchId': 1,
    'recordOrigin': 'system_issued',
    'manualSerial': null,
    'salesType': 'cash',
    'documentType': 'sales_invoice',
    'paymentStatus': 'unpaid',
    'netAmount': '240.00',
    'grossAmount': '240.00',
    'totalAmountDue': '240.00',
    'balanceDue': '240.00',
    'lineItems': [
      {
        'id': 1,
        'lineNo': 1,
        'productServiceId': 3,
        'description': 'Rice 5kg',
        'quantity': '2.0000',
        'unitPrice': '120.00',
        'discountAmount': '0.00',
        'taxConfigId': 5,
        'taxType': 'vatable',
        'vatInclusive': true,
        'vatAmount': '25.71',
        'netAmount': '240.00',
        'grossAmount': '240.00',
      },
    ],
    if (posted) ...{
      'status': 'posted',
      'invoiceNo': '0000012',
      'receiptNo': '0000012',
      'primaryDocumentNo': '0000012',
    },
  });

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    if (path.endsWith('/41/post')) posted = true;
    final Object body = RegExp(r'/41(/post)?$').hasMatch(path)
        ? _invoice
        : path.endsWith('/accounting/documents')
        ? {'documents': <Object?>[]}
        : <Object?>[];
    return ResponseBody.fromString(
      jsonEncode(body),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}
