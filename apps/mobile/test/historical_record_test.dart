// INV-14: Save Historical Draft and the post attempt (M29).
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/historical_record.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/presentation/providers/historical_record_controller.dart';
import 'package:mobile/features/invoices/presentation/screens/historical_record_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Workspace _workspace({String company = 'c1'}) => Workspace(
  userId: 'u1',
  companyId: company,
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

/// The draft the shared fixture (`fixtures/historical_save_body.json`) is
/// built from. The backend's `historical-capture-body.spec.ts` parses the
/// same fixture with the server's schema and rules.
const _draft = HistoricalDraft(
  customerName: '  Old Buyer Co. ',
  customerTin: '123-456-789-000',
  customerAddress: '12 Rizal St, Cebu City',
  evidenceType: HistoricalEvidenceType.clientLedgerExtract,
  sourceReference: 'AGTS/January.xlsx \u00b7 JANUARY \u00b7 B137:L137',
  originalInvoiceNo: '0002359',
  originalDate: '2025-01-02',
  sellerVat: HistoricalSellerVat.vat,
  notes: 'From the January ledger',
  lines: [
    HistoricalLine(
      description: 'LOA service fee',
      quantity: '1',
      unitPrice: '1120.00',
      taxTreatment: HistoricalTaxTreatment.vatable,
      recordedVat: '120.00',
    ),
    HistoricalLine(
      description: 'Courier',
      quantity: '2',
      unitPrice: '50.00',
      discount: '10.00',
      taxTreatment: HistoricalTaxTreatment.vatExempt,
    ),
  ],
);

Map<String, Object?> _savedJson({int id = 77, String status = 'draft'}) => {
  'id': id,
  'status': status,
  'recordOrigin': 'historical',
  'receiptNo': 'HIST-5f0c',
  'invoiceNo': '0002359',
  'originalInvoiceNo': '0002359',
  'sourceReference': 'AGTS/January.xlsx \u00b7 JANUARY \u00b7 B137:L137',
  'evidenceType': 'client_ledger_extract',
  'historicalFactsConfirmed': false,
  'historicalReceivableConfirmed': false,
  'paymentStatus': 'unconfirmed',
  'postingStatus': 'not_posted',
  'amountPaid': '0.00',
  'balanceDue': '0.00',
  'netAmount': '1210.00',
  'transactionDate': '2025-01-02',
};

const _guardMessage =
    'Historical records remain unconfirmed drafts until original invoice, VAT '
    'and outstanding-balance facts are reviewed.';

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
  final bodies = <Object?>[];
  (int, Object?) Function(RequestOptions options) answer = (_) =>
      (200, _savedJson());

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    bodies.add(options.data);
    final (status, body) = answer(options);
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
  group('the save body', () {
    test('matches the shared fixture: provenance kept, both confirmation '
        'flags false, no current adjustments (AC1, AC4)', () {
      final fixture = jsonDecode(
        File('test/fixtures/historical_save_body.json').readAsStringSync(),
      );
      final body = historicalSaveBody(
        companyId: 'c1',
        branchId: 1,
        draft: _draft,
      );
      expect(body, fixture);
      expect(body['historicalFactsConfirmed'], isFalse);
      expect(body['historicalReceivableConfirmed'], isFalse);
      for (final key in [
        'withholdingTax',
        'scPwdDiscount',
        'additionalVat',
        'customerId',
        'reservedOfficialNumber',
        'manualSerial',
        'buyerEmail',
        'sendToBuyerOnPost',
      ]) {
        expect(body.containsKey(key), isFalse, reason: key);
      }
      for (final line in body['lineItems'] as List) {
        expect((line as Map).containsKey('productServiceId'), isFalse);
      }
    });

    test('names the required fields still empty', () {
      expect(historicalMissing(const HistoricalDraft()), [
        'Source customer name',
        'Evidence type',
        'Source reference',
        'Original invoice date',
        'At least one source line',
      ]);
      expect(
        historicalMissing(
          const HistoricalDraft(
            customerName: 'A',
            evidenceType: HistoricalEvidenceType.originalInvoice,
            sourceReference: 'Box 3',
            originalDate: '2025-1-2',
            lines: [HistoricalLine(description: 'x')],
          ),
        ),
        ['Original invoice date', 'Line 1 quantity', 'Line 1 unit price'],
      );
      expect(historicalMissing(_draft), isEmpty);
    });

    test('reads the saved record: unconfirmed, no payment', () {
      final record = parseHistoricalRecord(_savedJson());
      expect(record.id, 77);
      expect(record.isDraft, isTrue);
      expect(record.historical, isTrue);
      expect(record.factsConfirmed, isFalse);
      expect(record.receivableConfirmed, isFalse);
      expect(record.amountPaid, '0.00');
      expect(record.evidenceType, HistoricalEvidenceType.clientLedgerExtract);
      expect(
        () => parseHistoricalRecord({'status': 'draft'}),
        throwsA(isA<MalformedInvoiceEditorAnswer>()),
      );
    });
  });

  group('the repository', () {
    late _Server server;
    late HistoricalRecordRepository repo;

    setUp(() {
      server = _Server();
      repo = HistoricalRecordRepository(
        Dio()
          ..httpClientAdapter = server
          ..interceptors.add(IdempotencyInterceptor()),
      );
    });

    test(
      'Save Historical Draft is salesInvoices.create with the key',
      () async {
        final key = newIdempotencyKey();
        final body = historicalSaveBody(
          companyId: 'c1',
          branchId: 1,
          draft: _draft,
        );
        final saved = await repo.save(body, key: key);
        expect(saved.id, 77);
        final request = server.requests.single;
        expect(request.method, 'POST');
        expect(
          request.path,
          endsWith('/sales-invoice-official-receipt/invoices'),
        );
        expect(request.headers['Idempotency-Key'], key);
        expect(request.extra[writeOperationExtra], 'invoice.create');
        expect((server.bodies.single as Map)['recordOrigin'], 'historical');
      },
    );

    test('a lost save answer is not resent (invoice.create is not '
        'replay-safe)', () async {
      var calls = 0;
      final lostRepo = HistoricalRecordRepository(
        Dio()
          ..httpClientAdapter = _ThrowingAdapter(() {
            calls++;
            throw _lost();
          }),
      );
      await expectLater(
        lostRepo.save(const {}, key: newIdempotencyKey()),
        throwsA(isA<DioException>()),
      );
      expect(calls, 1);
    });

    test('the server guard refusing a post is shown with its reason (AC2); '
        'the post carries no key', () async {
      server.answer = (_) => (
        400,
        {'code': 'BAD_REQUEST', 'status': 400, 'message': _guardMessage},
      );
      await expectLater(
        repo.post(77),
        throwsA(
          isA<HistoricalPostRefused>().having(
            (e) => e.message,
            'message',
            _guardMessage,
          ),
        ),
      );
      final request = server.requests.single;
      expect(
        request.path,
        endsWith('/sales-invoice-official-receipt/invoices/77/post'),
      );
      expect(request.headers.containsKey('Idempotency-Key'), isFalse);
    });

    test('a refused save reads data.issues', () async {
      server.answer = (_) => (
        400,
        {
          'message': 'Input validation failed',
          'data': {
            'issues': [
              {
                'path': ['sourceReference'],
                'message': 'Required',
              },
            ],
          },
        },
      );
      await expectLater(
        repo.save(const {}, key: newIdempotencyKey()),
        throwsA(
          isA<InvoicePreviewRefused>().having(
            (e) => e.errors.single.message,
            'message',
            'Required',
          ),
        ),
      );
    });
  });

  group('the controller', () {
    late LocalDatabase db;
    late OperationRecordStore records;
    late List<(Map<String, Object?>, String)> saves;
    late Future<HistoricalRecord> Function(Map<String, Object?>, String) answer;
    late List<int> posts;
    late Future<HistoricalRecord> Function(int) postAnswer;
    late int stale;
    late List<bool> dirty;
    late HistoricalRecordController record;

    CacheContext ctx() => CacheContext.of(_workspace());

    setUp(() {
      db = LocalDatabase(NativeDatabase.memory());
      records = OperationRecordStore(database: (_) async => db);
      saves = [];
      posts = [];
      stale = 0;
      dirty = [];
      answer = (_, _) async => parseHistoricalRecord(_savedJson());
      postAnswer = (_) async =>
          throw const HistoricalPostRefused(_guardMessage);
      record = HistoricalRecordController(
        workspace: _workspace(),
        save: (body, key) {
          saves.add((body, key));
          return answer(body, key);
        },
        records: () => records,
        post: (id) {
          posts.add(id);
          return postAnswer(id);
        },
        onDirtyChanged: dirty.add,
        onRegisterStale: () => stale++,
      );
    });

    tearDown(() async {
      record.dispose();
      await db.close();
    });

    void fill() {
      record
        ..setCustomerName('Old Buyer Co.')
        ..setEvidenceType(HistoricalEvidenceType.clientLedgerExtract)
        ..setSourceReference('Ledger B137')
        ..setOriginalDate('2025-01-02')
        ..addLine()
        ..updateLine(
          0,
          const HistoricalLine(
            description: 'LOA service fee',
            quantity: '1',
            unitPrice: '1120.00',
          ),
        );
    }

    test('opening sends nothing; Save waits for the required fields', () {
      expect(record.canSave, isFalse);
      expect(saves, isEmpty);
      fill();
      expect(record.canSave, isTrue);
      expect(dirty, [true]);
    });

    test('the operation is saved before dispatch, its UUID is the key, and '
        'the saved draft is shown (AC1)', () async {
      fill();
      answer = (body, key) async {
        final stored = await records.find(ctx(), key);
        expect(stored, isNotNull);
        expect(stored!.state, OperationState.pending.name);
        expect(stored.kind, 'invoice.create');
        expect(stored.replaySafe, isFalse);
        expect(OperationRecordStore.payloadOf(stored), body);
        return parseHistoricalRecord(_savedJson());
      };
      await record.save();
      expect(saves, hasLength(1));
      final (body, key) = saves.single;
      expect(body['recordOrigin'], 'historical');
      expect(body['historicalFactsConfirmed'], isFalse);
      expect(body['historicalReceivableConfirmed'], isFalse);
      final stored = await records.find(ctx(), key);
      expect(stored!.state, OperationState.confirmed.name);
      expect(stored.serverRecordId, '77');
      expect(record.phase, HistoricalSavePhase.saved);
      expect(record.saved!.factsConfirmed, isFalse);
      expect(record.locked, isTrue);
      expect(dirty, [true, false]);
      expect(stale, 1);
    });

    test('a refusal keeps the entries and shows the reasons; the next save '
        'is a new operation', () async {
      fill();
      answer = (_, _) async => throw InvoicePreviewRefused(const [
        PreviewFieldError(
          message: 'Recorded VAT is invalid for the source line.',
        ),
      ]);
      await record.save();
      expect(record.phase, HistoricalSavePhase.refused);
      expect(record.reasons, ['Recorded VAT is invalid for the source line.']);
      expect(record.draft.customerName, 'Old Buyer Co.');
      expect(record.locked, isFalse);
      final firstKey = saves.single.$2;
      expect(
        (await records.find(ctx(), firstKey))!.state,
        OperationState.refused.name,
      );
      answer = (_, _) async => parseHistoricalRecord(_savedJson());
      await record.save();
      expect(saves, hasLength(2));
      expect(saves.last.$2, isNot(firstKey));
    });

    test('a forced save without invoice.draft.write is shown as denied '
        '(the server audits it, AC5)', () async {
      fill();
      answer = (_, _) async => throw _answer(403, {'message': 'Forbidden'});
      await record.save();
      expect(record.phase, HistoricalSavePhase.denied);
      expect(record.saved, isNull);
    });

    test('a lost answer is "outcome unknown"; Try again sends the same key '
        'and the stored payload', () async {
      fill();
      answer = (_, _) async => throw _lost();
      await record.save();
      expect(record.phase, HistoricalSavePhase.unknown);
      expect(record.locked, isTrue);
      expect(record.operationId, saves.single.$2);
      // Locked: an edit is ignored.
      record.setCustomerName('Changed');
      expect(record.draft.customerName, 'Old Buyer Co.');
      answer = (_, _) async => parseHistoricalRecord(_savedJson());
      await record.retrySave();
      expect(saves, hasLength(2));
      expect(saves[1].$2, saves[0].$2);
      expect(jsonEncode(saves[1].$1), jsonEncode(saves[0].$1));
      expect(record.phase, HistoricalSavePhase.saved);
    });

    test(
      'posting the saved draft shows why the server refused it (AC2)',
      () async {
        fill();
        await record.save();
        await record.post();
        expect(posts, [77]);
        expect(record.postPhase, HistoricalPostPhase.refused);
        expect(record.postReason, _guardMessage);
        // The record is still the saved draft.
        expect(record.saved!.isDraft, isTrue);
      },
    );

    test('a workspace switch drops the entries', () {
      fill();
      record.switchedTo(_workspace(company: 'c2'));
      expect(record.draft.customerName, isEmpty);
      expect(record.draft.lines, isEmpty);
      expect(dirty, [true, false]);
    });
  });

  testWidgets('the saved view shows the unconfirmed labels, nothing issued, '
      'and the guard reason after Post (AC1, AC2, AC4)', (tester) async {
    final db = LocalDatabase(NativeDatabase.memory());
    final records = OperationRecordStore(database: (_) async => db);
    final controller = HistoricalRecordController(
      workspace: _workspace(),
      save: (_, _) async => parseHistoricalRecord(_savedJson()),
      records: () => records,
      post: (_) async => throw const HistoricalPostRefused(_guardMessage),
    );
    controller
      ..setCustomerName('Old Buyer Co.')
      ..setEvidenceType(HistoricalEvidenceType.clientLedgerExtract)
      ..setSourceReference('Ledger B137')
      ..setOriginalDate('2025-01-02')
      ..addLine()
      ..updateLine(
        0,
        const HistoricalLine(description: 'Fee', quantity: '1', unitPrice: '1'),
      );
    await tester.runAsync(controller.save);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ListenableBuilder(
            listenable: controller,
            builder: (context, _) => HistoricalSavedView(
              controller: controller,
              record: controller.saved!,
              onOpen: () {},
              onNew: () {},
            ),
          ),
        ),
      ),
    );
    expect(find.text(historicalSavedTitle), findsOneWidget);
    expect(find.text(historicalNothingIssuedText), findsOneWidget);
    expect(find.text('Unconfirmed', skipOffstage: false), findsNWidgets(2));
    expect(find.text('0.00', skipOffstage: false), findsOneWidget);
    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('historical-post')),
      200,
    );
    await tester.tap(find.byKey(const ValueKey('historical-post')));
    await tester.pump();
    expect(find.text(historicalPostRefusedTitle), findsOneWidget);
    expect(find.text(_guardMessage), findsOneWidget);
    controller.dispose();
    await tester.runAsync(db.close);
  });
}

class _ThrowingAdapter implements HttpClientAdapter {
  _ThrowingAdapter(this.onFetch);

  final Never Function() onFetch;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async => onFetch();

  @override
  void close({bool force = false}) {}
}
