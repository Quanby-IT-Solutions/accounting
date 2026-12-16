// Release 2 QA (F1): the invoice detail shows the saved buyer.
// (a picked customer is not "Not recorded").
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Map<String, Object?> _detail({
  Object? customerId = 3,
  String? buyerName,
  String? cashPaid,
  String withholding = '0.00',
  String amountPaid = '0.00',
  String totalDue = '1120.00',
  String balance = '1120.00',
}) => {
  'id': 1,
  'invoiceNo': '000000000001',
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-12-11',
  'dueDate': null,
  'status': 'posted',
  'paymentStatus': amountPaid == '0.00' ? 'unpaid' : 'paid',
  'recordOrigin': 'system_issued',
  'manualSerial': null,
  'customerId': customerId,
  'buyerName': buyerName,
  'cashPaid': cashPaid,
  'salesType': 'cash',
  'grossAmount': '1000.00',
  'discountAmount': '0.00',
  'outputVatAmount': '120.00',
  'netAmount': '1120.00',
  'withholdingTax': withholding,
  'totalAmountDue': totalDue,
  'amountPaid': amountPaid,
  'balanceDue': balance,
  'lineItems': [
    {
      'id': 1,
      'lineNo': 1,
      'description': 'Demo Service',
      'quantity': '1.0000',
      'unitPrice': '1000.00',
      'netAmount': '1120.00',
    },
  ],
};

class _Server implements HttpClientAdapter {
  _Server(this.detail);
  final Map<String, Object?> detail;

  ResponseBody _json(Object? body) => ResponseBody.fromString(
    jsonEncode(body),
    200,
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
    if (options.uri.path.endsWith('/accounting/documents')) {
      return _json({'documents': []});
    }
    return _json(detail);
  }

  @override
  void close({bool force = false}) {}
}

Access _access() {
  const facts = AccessFacts(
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

Future<void> _pump(
  WidgetTester tester,
  Map<String, Object?> detail, {
  String? buyerHint,
}) async {
  tester.view.physicalSize = const Size(800, 3000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final c = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = _Server(detail),
      ),
      accessProvider.overrideWith((ref) async => _access()),
      currentWorkspaceProvider.overrideWithValue(
        const Workspace(
          userId: 'u1',
          companyId: 'north',
          companyName: 'North Trading Demo',
          branchId: 1,
          branchName: 'North Branch',
          canSwitchCompany: false,
          canSwitchBranch: false,
        ),
      ),
      workspaceCacheStoreProvider.overrideWith(
        (ref) => throw UnsupportedError('no cache'),
      ),
    ],
  );
  addTearDown(c.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: c,
      child: MaterialApp(
        home: Scaffold(body: InvoiceDetailScreen(id: 1, buyerHint: buyerHint)),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('F1: buyer on the invoice detail', () {
    test('a picked customer shows the saved buyer name', () {
      final invoice = parseInvoiceDetail(
        _detail(buyerName: 'North Trading Demo Sample Buyer'),
      );
      expect(invoice.buyer, 'North Trading Demo Sample Buyer');
    });

    // RON-405: no customer is no buyer name, whatever the server calls it.
    test('no customer has no buyer name', () {
      expect(parseInvoiceDetail(_detail(customerId: null)).buyer, isNull);
      expect(
        parseInvoiceDetail(
          _detail(customerId: null, buyerName: 'Walk-in Customer'),
        ).buyer,
        isNull,
      );
      expect(parseInvoiceDetail(_detail()).buyer, isNull);
    });

    testWidgets('opened without the register hint, the buyer is not '
        '"Not recorded"', (tester) async {
      await _pump(
        tester,
        _detail(buyerName: 'North Trading Demo Sample Buyer'),
      );
      expect(find.text('North Trading Demo Sample Buyer'), findsOneWidget);
      expect(find.text('Not recorded'), findsNothing);
    });

    testWidgets('the register hint still fills in for an older server', (
      tester,
    ) async {
      await _pump(tester, _detail(), buyerHint: 'ACME Trading');
      expect(find.text('ACME Trading'), findsOneWidget);
    });
  });
}
