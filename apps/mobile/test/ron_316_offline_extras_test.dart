// RON-316: a server draft's edit is queued with no connection, and the
// unsynced drafts can be downloaded.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/offline/data/offline_draft_export.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

const _key = '11111111-1111-4111-8111-111111111111';

class _Server implements HttpClientAdapter {
  bool online = false;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (!online) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
      );
    }
    return ResponseBody.fromString(
      '{}',
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

DioException _noAnswer() => DioException(
  requestOptions: RequestOptions(path: '/x'),
  type: DioExceptionType.connectionError,
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  test(
    'the queue keeps a draft edit with no connection, never a historical '
    'one, and a save that reaches the server drops the waiting one',
    () async {
      final store = QueuedWriteStore(SecureStorageService());
      final server = _Server();
      final dio = Dio()
        ..httpClientAdapter = server
        ..interceptors.addAll([
          WorkspaceInterceptor()..bind(
            const WorkspaceHeaders(userId: 'u1', companyId: 'c1', branch: '1'),
          ),
          IdempotencyInterceptor(),
          OfflineQueueInterceptor(store, pausedOffline: () => false),
        ]);
      Future<Object?> save(Map<String, Object?> body) async {
        try {
          await sendWrite(
            WriteOperation.invoiceUpdate,
            (options) => dio.patch<Object?>(
              '${ApiConstants.versionedUrl}/sales-invoice-official-receipt/'
              'invoices/41',
              data: body,
              options: options,
            ),
            key: _key,
          );
          return null;
        } on DioException catch (error) {
          return error.error;
        }
      }

      Future<List<QueuedWrite>> kept() => store.all(cacheEnvironment, 'u1');

      expect(
        await save({'id': 41, 'recordOrigin': 'historical'}),
        isNot(isA<QueuedOffline>()),
      );
      expect(await kept(), isEmpty);

      expect(await save({'id': 41, 'notes': 'one'}), isA<QueuedOffline>());
      expect(await save({'id': 41, 'notes': 'two'}), isA<QueuedOffline>());
      final item = (await kept()).single;
      expect(item.title, 'Invoice draft #41');
      expect(item.method, 'PATCH');
      expect(item.body!['notes'], 'two');

      server.online = true;
      expect(await save({'id': 41, 'notes': 'three'}), isNull);
      expect(await kept(), isEmpty);
    },
  );

  test('with no connection the editor saves a draft on the phone and does not '
      'offer to post it', () async {
    final db = LocalDatabase(NativeDatabase.memory());
    addTearDown(db.close);
    final records = OperationRecordStore(database: (_) async => db);
    final updates = <Map<String, Object?>>[];
    var posts = 0;
    final draft = InvoiceDraftController(
      send: (_) async => throw _noAnswer(),
      workspace: _workspace,
      debounce: const Duration(milliseconds: 5),
      records: () => records,
      update: (id, body, key) async {
        updates.add(body);
        throw DioException(
          requestOptions: RequestOptions(path: '/x'),
          type: DioExceptionType.cancel,
          error: const QueuedOffline(),
        );
      },
      post: (id, key) async {
        posts++;
        throw _noAnswer();
      },
    );
    addTearDown(draft.dispose);
    draft.loadDraft(
      parseEditableDraft({
        'id': 41,
        'companyId': 'c1',
        'branchId': 1,
        'customerId': 7,
        'notes': '',
        'lineItems': [
          {
            'lineNo': 1,
            'productServiceId': 3,
            'description': 'Rice 5kg',
            'unit': 'piece',
            'quantity': '2',
            'unitPrice': '120.00',
          },
        ],
      }),
      BuyerPick(
        name: 'Acme',
        customer: Customer({'id': '7', 'name': 'Acme', 'status': 'Active'}),
      ),
    );
    Future<void> settle() =>
        Future<void>.delayed(const Duration(milliseconds: 30));
    await settle();
    expect(draft.canSaveDraft, isFalse);

    draft.setNotes('Changed');
    await settle();
    expect(draft.phase, PreviewPhase.failed);
    expect(draft.canSaveOffline, isTrue);
    await draft.saveDraft();
    expect(updates.single['notes'], contains('Changed'));
    expect(draft.savedOnPhone, isTrue);
    expect(draft.submitPhase, SubmitPhase.saved);
    expect(draft.dirty, isFalse);
    expect(draft.canSaveAndPost, isFalse);
    expect(posts, 0);
  });

  test('the download holds the unsynced drafts and queued saves only', () {
    OfflineDraft draft(int id, String status) => OfflineDraft(
      id: id,
      env: 'e',
      userId: 'u1',
      companyId: 'c1',
      branchId: '1',
      offReference: 'OFF-$id',
      operationUuid: 'uuid-$id',
      capturedAtDevice: DateTime.utc(2026, 12, 14).millisecondsSinceEpoch,
      payloadJson: '{"customerId":7}',
      payloadHash: 'h',
      status: status,
    );
    final json =
        jsonDecode(
              unsyncedDraftsJson(
                companyId: 'c1',
                exportedAt: DateTime.utc(2026, 12, 14, 1),
                drafts: [draft(1, 'captured'), draft(2, 'synced')],
                queued: const [
                  QueuedWrite(
                    key: 'k',
                    operation: 'invoice.update',
                    label: 'Invoice draft',
                    title: 'Invoice draft #41',
                    method: 'PATCH',
                    path: '/sales-invoice-official-receipt/invoices/41',
                    body: {'id': 41},
                    companyId: 'c1',
                    branch: '1',
                    status: QueuedStatus.waiting,
                  ),
                ],
              ),
            )
            as Map;
    expect(json['companyId'], 'c1');
    final rows = (json['drafts'] as List).cast<Map>();
    expect(rows.map((r) => r['id']), ['uuid-1', 'k']);
    expect(rows.first['offlineReference'], 'OFF-1');
    expect(rows.first['payload'], {'customerId': 7});
  });
}
