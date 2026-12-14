// Release 2 QA (F2): the invoice detail Paid row is the cash collected,
// so a cash sale with withholding shows Paid equal to Total due.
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
  group('F2: Paid on a cash sale with withholding', () {
    final cwt = _detail(
      buyerName: 'Buyer',
      withholding: '10.00',
      amountPaid: '1120.00',
      totalDue: '1110.00',
      balance: '0.00',
      cashPaid: '1110.00',
    );

    test('the cash collected comes from the server', () {
      final invoice = parseInvoiceDetail(cwt);
      expect(invoice.cashPaid, '1110.00');
      expect(invoice.paidShown, '1110.00');
      expect(invoice.paid, '1120.00');
    });

    test('without cashPaid the saved amount paid is shown', () {
      final invoice = parseInvoiceDetail({...cwt, 'cashPaid': null});
      expect(invoice.paidShown, '1120.00');
    });

    testWidgets('Paid matches Total due, Balance is zero', (tester) async {
      await _pump(tester, cwt);
      expect(find.text('\u20b11,110.00'), findsNWidgets(2));
      expect(find.text('\u20b10.00'), findsWidgets);
    });
  });
}
