// Behind the invoices.ph proxy, which drops `Idempotency-Key`, a collection
// without a reference number is never resent blind.
import 'dart:convert';
import 'dart:io' show HttpDate;

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/collections/data/collection.dart';
import 'package:mobile/features/collections/presentation/providers/collection_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Map<String, Object?> _invoice(List<Map<String, Object?>> payments) => {
  'id': 7,
  'invoiceNo': '0000770007',
  'status': 'posted',
  'paymentStatus': 'unpaid',
  'salesType': 'credit',
  'transactionDate': '2026-12-01',
  'lineItems': <Object>[],
  'grossAmount': '1254.40',
  'discountAmount': '0.00',
  'outputVatAmount': '134.40',
  'netAmount': '1254.40',
  'withholdingTax': '0.00',
  'totalAmountDue': '1254.40',
  'amountPaid': '0.00',
  'balanceDue': '1254.40',
  'payments': payments,
};

Map<String, Object?> _collection(int id, {DateTime? at}) => {
  'id': id,
  'receiptNo': 'CR-$id',
  'receiptType': 'collection_receipt',
  'tenderType': 'cash',
  'amountTendered': '500.00',
  'amountApplied': '400.00',
  'withholdingApplied': '0.00',
  'changeAmount': '100.00',
  'balanceDueAfter': '854.40',
  'referenceNo': null,
  'status': 'posted',
  'receivedAt': (at ?? DateTime.now()).toUtc().toIso8601String(),
};

class _Server implements HttpClientAdapter {
  final posts = <RequestOptions>[];
  int lostAnswers = 1;
  List<Map<String, Object?>> history = [];
  bool historyFails = false;

  ResponseBody _json(Object? body) => ResponseBody.fromString(
    jsonEncode(body),
    200,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
      'date': [HttpDate.format(DateTime.now())],
    },
  );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    DioException lost() => DioException(
      requestOptions: options,
      type: DioExceptionType.connectionError,
    );
    if (options.method == 'POST') {
      posts.add(options);
      if (lostAnswers-- > 0) throw lost();
      return _json(_collection(41));
    }
    if (options.uri.path.endsWith('/payments')) {
      if (historyFails) throw lost();
      return _json(history);
    }
    return _json(_invoice([]));
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late _Server server;
  late LocalDatabase db;

  setUp(() {
    server = _Server();
    db = LocalDatabase(NativeDatabase.memory());
  });
  tearDown(() => db.close());

  ProviderContainer container({required bool forwarded}) {
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'https://invoices.ph/api'))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        operationRecordStoreProvider.overrideWithValue(
          OperationRecordStore(database: (_) async => db),
        ),
        idempotencyKeyForwardedProvider.overrideWithValue(forwarded),
      ],
    );
    addTearDown(c.dispose);
    addTearDown(c.listen(collectionProvider(7), (_, _) {}).close);
    return c;
  }

  Future<void> submit(ProviderContainer c, {String reference = ''}) => c
      .read(collectionProvider(7).notifier)
      .submit(
        CollectionDraft(
          source: parseCollectionSource(_invoice([])),
          tender: CollectionTender.cash,
          received: '500.00',
          applied: '400.00',
          withholding: '',
          reference: reference,
        ),
      );

  Future<void> retry(ProviderContainer c) =>
      c.read(collectionProvider(7).notifier).retry();

  CollectionState state(ProviderContainer c) => c.read(collectionProvider(7));

  test('only the invoices.ph proxy drops the key', () {
    expect(forwardsIdempotencyKey('https://invoices.ph/api'), isFalse);
    expect(forwardsIdempotencyKey('https://www.invoices.ph/api'), isFalse);
    expect(forwardsIdempotencyKey('https://qcas-be.quanbyit.com/api'), isTrue);
    expect(forwardsIdempotencyKey('http://10.0.2.2:3000/api'), isTrue);
  });

  test(
    'not resent on its own; Try again settles the one the server has',
    () async {
      final c = container(forwarded: false);
      await submit(c);
      expect(server.posts, hasLength(1));
      expect(state(c).phase, CollectionPhase.unknown);
      expect(state(c).checksFirst, isTrue);
      server.history = [_collection(41)];
      await retry(c);
      expect(server.posts, hasLength(1));
      expect(state(c).phase, CollectionPhase.recorded);
      expect(state(c).receipt!.receiptNo, 'CR-41');
    },
  );

  test('not there: Try again sends the same request once', () async {
    final c = container(forwarded: false);
    await submit(c);
    await retry(c);
    expect(server.posts, hasLength(2));
    expect(server.posts.map((p) => jsonEncode(p.data)).toSet(), hasLength(1));
    expect(state(c).phase, CollectionPhase.recorded);
  });

  test('the check gets no answer: nothing is sent', () async {
    final c = container(forwarded: false);
    await submit(c);
    server.historyFails = true;
    await retry(c);
    expect(server.posts, hasLength(1));
    expect(state(c).phase, CollectionPhase.unknown);
  });

  test(
    'after leaving the screen, only one received since the attempt counts',
    () async {
      await submit(container(forwarded: false));
      server.history = [
        _collection(9, at: DateTime.now().subtract(const Duration(hours: 1))),
      ];
      final again = container(forwarded: false);
      await again.read(collectionProvider(7).notifier).restore();
      expect(state(again).checksFirst, isTrue);
      server.lostAnswers = 1;
      await retry(again);
      expect(server.posts, hasLength(2));
      expect(state(again).phase, CollectionPhase.unknown);
      server.history = [_collection(41)];
      await retry(again);
      expect(server.posts, hasLength(2));
      expect(state(again).phase, CollectionPhase.recorded);
    },
  );

  test(
    'with a reference number, or the key forwarded, resent as before',
    () async {
      final c = container(forwarded: false);
      await submit(c, reference: 'OR-1');
      expect(server.posts, hasLength(2));
      server
        ..posts.clear()
        ..lostAnswers = 1;
      final other = container(forwarded: true);
      await submit(other);
      expect(server.posts, hasLength(2));
      expect(state(other).phase, CollectionPhase.recorded);
    },
  );
}
