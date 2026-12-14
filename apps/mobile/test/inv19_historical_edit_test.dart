// INV-19: a saved historical draft opens in the historical form and a save
// updates the same record, as the web's edit does.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/invoices/data/historical_record.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/presentation/providers/historical_record_controller.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

Map<String, Object?> _saved({Map<String, Object?> extra = const {}}) => {
  'id': 77,
  'companyId': 'c1',
  'branchId': 1,
  'terminalId': 4,
  'customerId': null,
  'status': 'draft',
  'recordOrigin': 'historical',
  'paymentStatus': 'unpaid',
  'evidenceType': 'original_invoice',
  'sourceReference': 'Box 3',
  'originalInvoiceNo': '0002359',
  'invoiceNo': '0002359',
  'transactionDate': '2025-01-02',
  'documentType': 'service_invoice',
  'historicalSellerVatRegistrationType': 'vat',
  'historicalFactsConfirmed': false,
  'historicalReceivableConfirmed': false,
  'sourceCustomerName': 'Old Buyer Co.',
  'sourceCustomerTin': '123-456-789-000',
  'sourceCustomerAddress': null,
  'notes': 'From the box',
  'amountPaid': '0.00',
  'netAmount': '1120.00',
  'lineItems': [
    {
      'lineNo': 1,
      'description': 'LOA service fee',
      'quantity': '1.0000',
      'unitPrice': '1120.00',
      'discountAmount': '0.00',
      'taxType': 'vatable',
      'vatAmount': '120.00',
      'vatInclusive': true,
    },
  ],
  ...extra,
};

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return ResponseBody.fromString(
      jsonEncode(_saved()),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  test('the saved record loads into the form as the web loads it', () {
    final draft = parseHistoricalDraft(_saved());
    expect(draft.customerName, 'Old Buyer Co.');
    expect(draft.customerTin, '123-456-789-000');
    expect(draft.customerAddress, '');
    expect(draft.evidenceType, HistoricalEvidenceType.originalInvoice);
    expect(draft.sourceReference, 'Box 3');
    expect(draft.originalInvoiceNo, '0002359');
    expect(draft.originalDate, '2025-01-02');
    expect(draft.sellerVat, HistoricalSellerVat.vat);
    expect(draft.documentType, InvoiceDocumentType.serviceInvoice);
    final line = draft.lines.single;
    expect(line.quantity, '1.0000');
    expect(line.unitPrice, '1120.00');
    expect(line.discount, '');
    expect(line.taxTreatment, HistoricalTaxTreatment.vatable);
    expect(line.recordedVat, '120.00');
  });

  test('only a historical draft of this company opens', () {
    expect(historicalEditBlock(_saved(), companyId: 'c1'), isNull);
    expect(
      historicalEditBlock(_saved(extra: {'status': 'posted'}), companyId: 'c1'),
      isNotNull,
    );
    expect(
      historicalEditBlock(
        _saved(extra: {'recordOrigin': 'system_issued'}),
        companyId: 'c1',
      ),
      isNotNull,
    );
    expect(historicalEditBlock(_saved(), companyId: 'c2'), isNotNull);
  });

  test('the edit route hides the shell nav, like the new form', () {
    expect(hidesShellNav('/invoices/historical/77/edit'), isTrue);
    expect(hidesShellNav('/invoices/77'), isFalse);
  });

  group('the form', () {
    late LocalDatabase db;
    late OperationRecordStore records;
    late List<(int, Map<String, Object?>, String)> updates;
    late List<Map<String, Object?>> creates;
    late HistoricalRecordController record;

    setUp(() {
      db = LocalDatabase(NativeDatabase.memory());
      records = OperationRecordStore(database: (_) async => db);
      updates = [];
      creates = [];
      record = HistoricalRecordController(
        workspace: _workspace(),
        save: (body, key) async {
          creates.add(body);
          return parseHistoricalRecord(_saved());
        },
        records: () => records,
        post: (id) async => parseHistoricalRecord(_saved()),
        update: (id, body, key) async {
          updates.add((id, body, key));
          return parseHistoricalRecord(_saved());
        },
      );
    });

    tearDown(() async {
      record.dispose();
      await db.close();
    });

    test('opens clean; Save is offered only after a change, and updates the '
        'same record with the stored operation', () async {
      record.loadRecord(77, _saved());
      expect(record.recordId, 77);
      expect(record.dirty, isFalse);
      expect(record.canSave, isFalse);
      record.setNotes('Checked against the box');
      expect(record.dirty, isTrue);
      expect(record.canSave, isTrue);
      await record.save();
      expect(creates, isEmpty);
      final (id, body, key) = updates.single;
      expect(id, 77);
      expect(body['id'], 77);
      expect(body['recordOrigin'], 'historical');
      expect(body['documentType'], 'service_invoice');
      expect(body['terminalId'], 4);
      expect(body['historicalFactsConfirmed'], isFalse);
      expect(body['notes'], 'Checked against the box');
      final stored = await records.find(CacheContext.of(_workspace()), key);
      expect(stored!.kind, 'invoice.update');
      expect(stored.state, 'confirmed');
      expect(stored.serverRecordId, '77');
      expect(record.phase, HistoricalSavePhase.saved);
    });

    test('the type can change on the form', () {
      record
        ..loadRecord(77, _saved())
        ..setDocumentType(InvoiceDocumentType.commercialInvoice);
      expect(record.draft.documentType, InvoiceDocumentType.commercialInvoice);
      expect(record.canSave, isTrue);
    });
  });

  test('the repository reads fresh and updates with the key', () async {
    final server = _Server();
    final dio = Dio(BaseOptions(baseUrl: 'https://api.test'))
      ..httpClientAdapter = server;
    final repository = HistoricalRecordRepository(dio);
    final json = await repository.load(77);
    expect(json['id'], 77);
    expect(server.requests.single.method, 'GET');
    expect(server.requests.single.headers['Cache-Control'], 'no-store');
    final saved = await repository.update(77, {'id': 77}, key: 'k-1');
    expect(saved.id, 77);
    final patch = server.requests.last;
    expect(patch.method, 'PATCH');
    expect(patch.path, endsWith('/invoices/77'));
    expect(patch.extra[idempotencyKeyExtra], 'k-1');
  });
}
