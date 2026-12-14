// INV-6: Create & Post a cash invoice exactly once (F3, P07-P09, RF-3).
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Map<String, Object?> _previewJson() => {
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
  'amountDue': '120.00',
  'lines': <Object?>[],
};

Map<String, Object?> _postedJson({int id = 41}) => {
  'id': id,
  'invoiceNo': 'SI-B001-0000000$id',
  'primaryDocumentNo': 'SI-B001-0000000$id',
  'receiptNo': 'R-$id',
  'status': 'posted',
  'transactionDate': '2026-12-11',
  'totalAmountDue': '120.00',
};

CatalogItem _rice() => CatalogItem({
  'id': '1',
  'referenceNo': 'PS-2026-0001',
  'status': 'Active',
  'taxCode': '',
  'sku': 'RICE-5',
  'barcode': '01234567891',
  'name': 'Rice 5kg',
  'description': 'Rice 5kg',
  'type': 'Product',
  'unit': 'piece',
  'unitPrice': '120.00',
  'cost': '0.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': null,
  'notes': '',
});

Workspace _workspace({String company = 'c1'}) => Workspace(
  userId: 'u1',
  companyId: company,
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

DioException _answer(int status, Object? body) => DioException(
  requestOptions: RequestOptions(path: '/invoices'),
  type: DioExceptionType.badResponse,
  response: Response(
    requestOptions: RequestOptions(path: '/invoices'),
    statusCode: status,
    data: body,
  ),
);

DioException _lost() => DioException(
  requestOptions: RequestOptions(path: '/invoices'),
  type: DioExceptionType.connectionError,
);

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  Object? Function() answer = () => (200, _postedJson());

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final result = answer();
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
  late LocalDatabase db;
  late OperationRecordStore records;
  late List<(Map<String, Object?>, String)> creates;
  late Future<PostedInvoice> Function(Map<String, Object?>, String) answer;
  late int stale;
  late InvoiceDraftController draft;

  CacheContext ctx() => CacheContext.of(_workspace());

  setUp(() {
    db = LocalDatabase(NativeDatabase.memory());
    records = OperationRecordStore(database: (_) async => db);
    creates = [];
    stale = 0;
    answer = (_, _) async => parsePostedInvoice(_postedJson());
    draft = InvoiceDraftController(
      send: (_) async => parseInvoicePreview(_previewJson()),
      workspace: _workspace(),
      debounce: const Duration(milliseconds: 10),
      create: (body, key) {
        creates.add((body, key));
        return answer(body, key);
      },
      records: () => records,
      onRegisterStale: () => stale++,
    );
  });

  tearDown(() async {
    draft.dispose();
    await db.close();
  });

  Future<void> previewed() async {
    draft
      ..setBuyer(const BuyerPick(name: 'Juan dela Cruz'))
      ..addItem(_rice());
    await Future<void>.delayed(const Duration(milliseconds: 40));
    expect(draft.phase, PreviewPhase.ready);
  }

  test('the write register lists invoice.create, never resent '
      'automatically', () {
    expect(WriteOperation.invoiceCreate.id, 'invoice.create');
    expect(WriteOperation.invoiceCreate.replaySafe, isFalse);
  });

  test(
    'Create & Post needs the server preview of the current entries',
    () async {
      expect(draft.canCreateAndPost, isFalse);
      await draft.createAndPost();
      expect(creates, isEmpty);
      await previewed();
      expect(draft.canCreateAndPost, isTrue);
      draft.setQuantity(0, '2');
      expect(draft.canCreateAndPost, isFalse);
    },
  );

  test('AC1: the operation is saved with its UUID and payload before '
      'dispatch; the button locks; the posted invoice comes back', () async {
    await previewed();
    final hold = Completer<PostedInvoice>();
    OperationRecord? atDispatch;
    answer = (body, key) async {
      atDispatch = await records.find(ctx(), key);
      return hold.future;
    };
    final done = draft.createAndPost();
    await Future<void>.delayed(Duration.zero);
    expect(draft.submitPhase, SubmitPhase.sending);
    expect(draft.locked, isTrue);
    expect(draft.canCreateAndPost, isFalse);
    // A second tap while sending sends nothing.
    await draft.createAndPost();
    await Future<void>.delayed(const Duration(milliseconds: 10));
    expect(creates, hasLength(1));
    final (body, key) = creates.single;
    expect(atDispatch, isNotNull);
    expect(atDispatch!.state, 'pending');
    expect(atDispatch!.payloadJson, jsonEncode(body));
    expect(body['transactionDate'], '2026-12-11');
    expect(body['salesType'], 'cash');
    hold.complete(parsePostedInvoice(_postedJson()));
    await done;
    expect(draft.submitPhase, SubmitPhase.posted);
    expect(draft.posted!.number, 'SI-B001-000000041');
    expect(draft.dirty, isFalse);
    expect(stale, 1);
    final saved = (await records.find(ctx(), key))!;
    expect(saved.state, 'confirmed');
    expect(saved.serverRecordId, '41');
  });

  test('AC4: a lost answer shows outcome unknown, keeps the entries and the '
      'record, refreshes the register and does not resend', () async {
    await previewed();
    answer = (_, _) async => throw _lost();
    await draft.createAndPost();
    expect(creates, hasLength(1));
    expect(draft.submitPhase, SubmitPhase.unknown);
    expect(draft.operationId, creates.single.$2);
    expect(draft.lines, hasLength(1));
    expect(draft.buyer.name, 'Juan dela Cruz');
    expect(draft.dirty, isTrue);
    expect(stale, 1);
    expect((await records.find(ctx(), creates.single.$2))!.state, 'unknown');
    // Entries are locked until the outcome is settled.
    draft.setQuantity(0, '5');
    expect(draft.lines.single.quantity, '1');
    // Try again: the same key and the stored payload.
    answer = (_, _) async => parsePostedInvoice(_postedJson());
    await draft.retryCreate();
    expect(creates, hasLength(2));
    expect(creates[1].$2, creates[0].$2);
    expect(jsonEncode(creates[1].$1), jsonEncode(creates[0].$1));
    expect(draft.submitPhase, SubmitPhase.posted);
  });

  test(
    'AC4: a 409 (already syncing) or a 5xx is an unknown outcome too',
    () async {
      await previewed();
      answer = (_, _) async => throw _answer(409, {
        'message': 'This change is already syncing. Retry it.',
      });
      await draft.createAndPost();
      expect(draft.submitPhase, SubmitPhase.unknown);
      answer = (_, _) async => throw _answer(502, null);
      await draft.retryCreate();
      expect(draft.submitPhase, SubmitPhase.unknown);
      expect(creates.map((c) => c.$2).toSet(), hasLength(1));
    },
  );

  test('a refusal with reasons keeps the entries; the next attempt is a new '
      'operation', () async {
    await previewed();
    answer = (_, _) async => throw const InvoicePreviewRefused([
      PreviewFieldError(field: 'customerId', message: 'Customer is blocked.'),
    ]);
    await draft.createAndPost();
    expect(draft.submitPhase, SubmitPhase.refused);
    expect(draft.submitErrors, ['Customer is blocked.']);
    expect(draft.locked, isFalse);
    expect(draft.lines, hasLength(1));
    expect((await records.find(ctx(), creates.single.$2))!.state, 'refused');
    answer = (_, _) async => parsePostedInvoice(_postedJson());
    await draft.createAndPost();
    expect(creates, hasLength(2));
    expect(creates[1].$2, isNot(creates[0].$2));
  });

  test('AC5: a 403 is shown as a refusal, nothing kept to retry', () async {
    await previewed();
    answer = (_, _) async => throw _answer(403, {'message': 'Forbidden'});
    await draft.createAndPost();
    expect(draft.submitPhase, SubmitPhase.denied);
    expect(draft.operationId, isNull);
  });

  test('an answer after a workspace switch does not reach the new '
      'workspace', () async {
    await previewed();
    final hold = Completer<PostedInvoice>();
    answer = (_, _) => hold.future;
    final done = draft.createAndPost();
    await Future<void>.delayed(const Duration(milliseconds: 10));
    draft.switchedTo(_workspace(company: 'c2'));
    hold.complete(parsePostedInvoice(_postedJson()));
    await done;
    expect(draft.submitPhase, SubmitPhase.editing);
    expect(draft.posted, isNull);
    expect((await records.find(ctx(), creates.single.$2))!.state, 'confirmed');
  });

  group('the create request', () {
    late _Server server;
    late InvoiceEditorRepository repo;

    setUp(() {
      server = _Server();
      repo = InvoiceEditorRepository(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server
          ..interceptors.add(IdempotencyInterceptor()),
      );
    });

    test('carries the operation UUID as Idempotency-Key and parses the '
        'posted invoice', () async {
      final key = newIdempotencyKey();
      final posted = await repo.createAndPost({'companyId': 'c1'}, key: key);
      final request = server.requests.single;
      expect(request.method, 'POST');
      expect(
        request.uri.path,
        endsWith('/sales-invoice-official-receipt/invoices'),
      );
      expect(request.headers['Idempotency-Key'], key);
      expect(posted.id, 41);
      expect(posted.number, 'SI-B001-000000041');
      expect(posted.totalAmountDue, '120.00');
    });

    test('a lost answer is not resent automatically', () async {
      server.answer = _lost;
      await expectLater(
        repo.createAndPost({'companyId': 'c1'}, key: newIdempotencyKey()),
        throwsA(isA<DioException>()),
      );
      expect(server.requests, hasLength(1));
    });

    test('a 400 with reasons is a refusal', () async {
      server.answer = () => (
        400,
        {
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
      await expectLater(
        repo.createAndPost({'companyId': 'c1'}, key: newIdempotencyKey()),
        throwsA(isA<InvoicePreviewRefused>()),
      );
    });

    test('an answer without an id or number is malformed', () {
      expect(
        () => parsePostedInvoice({'status': 'posted'}),
        throwsA(isA<MalformedInvoiceEditorAnswer>()),
      );
      expect(
        parsePostedInvoice({'id': 3, 'primaryDocumentNo': 'SI-3'}).number,
        'SI-3',
      );
    });
  });

  group('the Create & Post section', () {
    Future<void> pump(WidgetTester tester, {required bool canPost}) =>
        tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: ListenableBuilder(
                listenable: draft,
                builder: (context, _) => InvoiceSubmitSection(
                  controller: draft,
                  canPost: canPost,
                  onOpenRegister: () {},
                ),
              ),
            ),
          ),
        );

    FilledButton button(WidgetTester tester) => tester.widget<FilledButton>(
      find.byKey(const ValueKey('invoice-create-post')),
    );

    testWidgets('without invoice.post.write the button is off with the '
        'reason', (tester) async {
      await pump(tester, canPost: false);
      expect(button(tester).onPressed, isNull);
      expect(find.text(postNotGrantedReason), findsOneWidget);
    });

    testWidgets('before the preview the button is off with a hint', (
      tester,
    ) async {
      await pump(tester, canPost: true);
      expect(button(tester).onPressed, isNull);
      expect(find.text(postNeedsPreviewText), findsOneWidget);
    });

    testWidgets('an unknown outcome shows the record ID and Try again', (
      tester,
    ) async {
      answer = (_, _) async => throw _lost();
      await tester.runAsync(() async {
        await previewed();
        await draft.createAndPost();
      });
      await pump(tester, canPost: true);
      expect(find.text(outcomeUnknownTitle), findsOneWidget);
      expect(find.text('Record ID: ${draft.operationId}'), findsOneWidget);
      expect(find.text(tryAgainLabel), findsOneWidget);
      expect(find.text('Open invoice register'), findsOneWidget);
    });

    testWidgets('the posted view shows the official number and opens the '
        'invoice', (tester) async {
      var opened = false;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: InvoicePostedView(
              invoice: parsePostedInvoice(_postedJson()),
              onOpen: () => opened = true,
              onNew: () {},
            ),
          ),
        ),
      );
      expect(find.text('Invoice posted'), findsOneWidget);
      expect(find.text('SI-B001-000000041'), findsOneWidget);
      await tester.tap(find.text('Open invoice'));
      expect(opened, isTrue);
    });
  });
}
