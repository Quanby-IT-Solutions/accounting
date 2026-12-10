// INV-8: eligible drafts, the saved-unposted answer, and the update and post
// writes (F3, RF-3, P10).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _draftJson({
  String status = 'draft',
  Map<String, Object?> extra = const {},
  List<Object?>? lines,
}) => {
  'id': 41,
  'companyId': 'c1',
  'branchId': 1,
  'status': status,
  'recordOrigin': 'system_issued',
  'customerId': 7,
  'salesType': 'cash',
  'documentType': 'sales_invoice',
  'dueDate': null,
  'terms': null,
  'oscaPwdIdNo': null,
  'statutoryBenefitVerification': null,
  'scPwdDiscount': '0.00',
  'withholdingTax': '0.00',
  'additionalVat': '0.00',
  'manualSerial': null,
  'offlineReference': null,
  'notes': 'Deliver Monday',
  'lineItems':
      lines ??
      [
        {
          'lineNo': 1,
          'productServiceId': 3,
          'description': 'Rice 5kg',
          'unit': 'piece',
          'quantity': '2.0000',
          'unitPrice': '120.00',
          'discountAmount': '0.00',
        },
      ],
  ...extra,
};

DraftEditBlock? _block(Map<String, Object?> json) =>
    draftEditBlockOf(json, companyId: 'c1', branchId: 1);

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  Object? Function(RequestOptions) answer = (_) => (200, _draftJson());

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final result = answer(options);
    if (result is DioException) throw result;
    final (status, body) = result as (int, Object?);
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
  group('eligibility', () {
    test('a system-issued cash draft of this workspace is editable', () {
      expect(_block(_draftJson()), isNull);
    });

    test('AC4: a posted or paid invoice is not; corrections point to a '
        'credit memo (P10)', () {
      for (final status in ['posted', 'paid', 'partially_paid']) {
        expect(_block(_draftJson(status: status)), DraftEditBlock.posted);
      }
      expect(DraftEditBlock.posted.message, contains('credit memo'));
      expect(_block(_draftJson(status: 'voided')), DraftEditBlock.closed);
    });

    test('historical, paper and offline drafts are out of scope', () {
      expect(
        _block(_draftJson(extra: {'recordOrigin': 'historical'})),
        DraftEditBlock.historical,
      );
      expect(
        _block(_draftJson(extra: {'manualSerial': 'P-0001'})),
        DraftEditBlock.manual,
      );
      expect(
        _block(_draftJson(extra: {'offlineReference': 'OFF-1'})),
        DraftEditBlock.offline,
      );
    });

    test('another company or branch is refused (P03)', () {
      expect(
        _block(_draftJson(extra: {'companyId': 'c2'})),
        DraftEditBlock.otherWorkspace,
      );
      expect(
        _block(_draftJson(extra: {'branchId': 2})),
        DraftEditBlock.otherWorkspace,
      );
    });

    test('a draft with facts the editor does not show is not offered, so a '
        'save cannot drop them', () {
      for (final extra in <Map<String, Object?>>[
        {'salesType': 'credit'},
        {'terms': 'Net 30'},
        {'dueDate': '2026-12-31'},
        {'withholdingTax': '10.00'},
        {'scPwdDiscount': '5.00'},
        {'additionalVat': '1.00'},
        {'oscaPwdIdNo': 'PWD-1'},
        {'documentType': 'service_invoice'},
      ]) {
        expect(
          _block(_draftJson(extra: extra)),
          DraftEditBlock.unsupported,
          reason: '$extra',
        );
      }
      expect(
        _block(
          _draftJson(
            lines: [
              {'lineNo': 1, 'description': 'Free text', 'quantity': '1'},
            ],
          ),
        ),
        DraftEditBlock.unsupported,
      );
      expect(_block(_draftJson(lines: [])), DraftEditBlock.unsupported);
    });
  });

  group('loading a draft', () {
    test('keeps the saved lines, quantities, prices and notes', () {
      final draft = parseEditableDraft(_draftJson());
      expect(draft.id, 41);
      expect(draft.customerId, 7);
      expect(draft.notes, 'Deliver Monday');
      final pick = draft.lines.single.toPick();
      expect(pick.itemId, '3');
      expect(pick.label, 'Rice 5kg');
      expect(pick.quantity, '2.0000');
      expect(pick.unitPrice, '120.00');
      expect(pick.item.unit, 'piece');
    });

    test('a malformed record is refused', () {
      expect(
        () => parseEditableDraft({'id': 'x'}),
        throwsA(isA<MalformedInvoiceEditorAnswer>()),
      );
      expect(
        () => parseEditableDraft(
          _draftJson(
            lines: [
              {'productServiceId': 3, 'description': 'x', 'unitPrice': '1'},
            ],
          ),
        ),
        throwsA(isA<MalformedInvoiceEditorAnswer>()),
      );
    });

    test('the buyer is the saved customer record when the list has it', () {
      final draft = parseEditableDraft(_draftJson());
      final known = Customer({'id': '7', 'name': 'Acme', 'status': 'Active'});
      final buyer = buyerOf(draft, [known]);
      expect(buyer.name, 'Acme');
      expect(buyer.customerId, '7');
      final unknown = buyerOf(draft, const []);
      expect(unknown.customerId, '7');
      expect(unknown.name, 'Customer #7');
      final walkIn = buyerOf(
        parseEditableDraft(_draftJson(extra: {'customerId': null})),
        const [],
      );
      expect(walkIn.customerId, isNull);
      expect(walkIn.name, walkInBuyerName);
    });

    test('the update body is the editor body plus the record ID', () {
      expect(updateBody(41, {'companyId': 'c1', 'lineItems': []}), {
        'id': 41,
        'companyId': 'c1',
        'lineItems': <Object?>[],
      });
    });
  });

  group('write register', () {
    test('invoice.update and invoice.post are registered and never resent '
        'automatically', () {
      expect(WriteOperation.invoiceUpdate.id, 'invoice.update');
      expect(WriteOperation.invoicePost.id, 'invoice.post');
      expect(WriteOperation.invoiceUpdate.replaySafe, isFalse);
      expect(WriteOperation.invoicePost.replaySafe, isFalse);
    });
  });

  group('repository', () {
    late _Server server;
    late Dio dio;
    const key = '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b';

    setUp(() {
      server = _Server();
      dio = Dio()
        ..httpClientAdapter = server
        ..interceptors.add(IdempotencyInterceptor());
    });

    test('AC1: a create answered with a saved draft is a SavedUnpostedDraft '
        'carrying its ID', () async {
      server.answer = (_) => (200, {'id': 41, 'status': 'draft'});
      final repo = InvoiceEditorRepository(dio);
      await expectLater(
        repo.createAndPost(const {}, key: key),
        throwsA(isA<SavedUnpostedDraft>().having((d) => d.id, 'id', 41)),
      );
      expect(server.requests, hasLength(1));
      expect(savedUnpostedDraftOf({'id': 41, 'status': 'posted'}), isNull);
      expect(savedUnpostedDraftOf({'id': 'x', 'status': 'draft'}), isNull);
    });

    test('AC2: update is a PATCH of the same record with its key', () async {
      final repo = InvoiceDraftEditRepository(dio);
      final saved = await repo.update(41, {'id': 41}, key: key);
      expect(saved.id, 41);
      final request = server.requests.single;
      expect(request.method, 'PATCH');
      expect(
        request.path,
        endsWith('/sales-invoice-official-receipt/invoices/41'),
      );
      expect(request.headers['Idempotency-Key'], key);
    });

    test('AC3: post is a POST of the same record with its key', () async {
      server.answer = (_) => (
        200,
        {
          'id': 41,
          'status': 'posted',
          'invoiceNo': 'SI-B001-00000041',
          'transactionDate': '2026-12-11',
          'totalAmountDue': '240.00',
        },
      );
      final repo = InvoiceDraftEditRepository(dio);
      final posted = await repo.post(41, key: key);
      expect(posted.id, 41);
      expect(posted.number, 'SI-B001-00000041');
      final request = server.requests.single;
      expect(request.method, 'POST');
      expect(
        request.path,
        endsWith('/sales-invoice-official-receipt/invoices/41/post'),
      );
      expect(request.headers['Idempotency-Key'], key);
    });

    test('a refusal with reasons is an InvoicePreviewRefused; a lost answer '
        'is not resent', () async {
      final repo = InvoiceDraftEditRepository(dio);
      server.answer = (_) =>
          (400, {'message': 'Only draft invoices can be posted.'});
      await expectLater(
        repo.post(41, key: key),
        throwsA(isA<InvoicePreviewRefused>()),
      );
      server.requests.clear();
      server.answer = (options) => DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
      );
      await expectLater(
        repo.update(41, {'id': 41}, key: key),
        throwsA(isA<DioException>()),
      );
      expect(server.requests, hasLength(1));
    });

    test('load reads the record fresh', () async {
      final repo = InvoiceDraftEditRepository(dio);
      final json = await repo.load(41);
      expect(json['id'], 41);
      expect(server.requests.single.method, 'GET');
      expect(server.requests.single.headers['Cache-Control'], 'no-store');
    });
  });
}
