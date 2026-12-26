import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/data/inline_item.dart';
import 'package:mobile/features/invoices/data/invoice_buyer.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_draft_events.dart';
import 'package:mobile/features/offline/data/offline_issue.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/data/workspace_rules.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'offline_sync.g.dart';

/// Why a draft did not sync, in fixed words (`offline_draft.last_error`).
enum OfflineSyncFailure {
  denied(
    'The server refused this draft: your account can’t create invoices in '
    'this workspace anymore. It stays here for review.',
  ),
  refused(
    'The server refused this draft as it is. Edit it as a new draft to fix '
    'it; this one stays recorded.',
  ),
  unconfirmed(
    'No confirmed answer from the server. The same draft is sent again on '
    'the next sync, and the server records it once.',
  ),
  paused('Checking your session and workspace. Sync again when it finishes.'),
  buyerDenied(
    'Your account can’t save new customers here, so the draft was not sent. '
    'Edit it as a new draft and pick a saved customer.',
  ),
  itemDenied(
    'Your account can’t add catalog items here, so the draft was not sent. '
    'Edit it as a new draft without adding the item to the catalog.',
  );

  const OfflineSyncFailure(this.message);
  final String message;

  static OfflineSyncFailure? fromMessage(String? message) {
    for (final failure in values) {
      if (failure.message == message) return failure;
    }
    return null;
  }
}

/// [body] with its error message at the top level, as
/// `isWorkspaceRejection` reads it (the server nests it under `error`).
Object? _errorBody(Object? body) {
  if (body is! Map) return body;
  final nested = body['error'];
  final message = body['message'] ?? (nested is Map ? nested['message'] : null);
  return {...body, 'message': message};
}

/// The body of `POST /offline/sync` for [draft]: its original UUID,
/// capture instant, OFF reference and stored payload, unchanged (AC1) apart
/// from the phone-only keys, which are left out.
Map<String, Object?> offlineSyncBody(OfflineDraft draft) => {
  'companyId': draft.companyId,
  'mutationId': draft.operationUuid,
  'kind': 'sales-draft',
  'createdAt': draft.createdAt,
  'offlineReference': draft.offReference,
  'payload': offlineServerPayload(jsonDecode(draft.payloadJson)),
};

/// The server's acknowledgement: the draft's server record and reference.
class OfflineSyncAck {
  const OfflineSyncAck({required this.recordId, required this.referenceNo});

  final String recordId;
  final String referenceNo;
}

class MalformedOfflineAck implements Exception {
  const MalformedOfflineAck();
}

OfflineSyncAck parseOfflineAck(Object? body, OfflineDraft draft) {
  if (body is! Map) throw const MalformedOfflineAck();
  final recordId = body['recordId'];
  final referenceNo = body['referenceNo'];
  if (body['mutationId'] != draft.operationUuid ||
      recordId is! String ||
      int.tryParse(recordId) == null ||
      referenceNo is! String ||
      referenceNo.isEmpty) {
    throw const MalformedOfflineAck();
  }
  return OfflineSyncAck(recordId: recordId, referenceNo: referenceNo);
}

class OfflineSyncRepository {
  OfflineSyncRepository(this._dio);

  final Dio _dio;

  /// One draft, keyed by its UUID; resent once if the answer is lost
  /// (replay-safe, `offline-sync-replay.e2e-spec.ts`).
  Future<OfflineSyncAck> sync(OfflineDraft draft) async {
    final response = await sendWrite(
      WriteOperation.offlineSync,
      (options) => _dio.post<Object?>(
        ApiConstants.offlineSync,
        data: offlineSyncBody(draft),
        options: options,
      ),
      key: draft.operationUuid,
    );
    return parseOfflineAck(response.data, draft);
  }
}

@riverpod
OfflineSyncRepository offlineSyncRepository(Ref ref) =>
    OfflineSyncRepository(ref.watch(dioProvider));

class OfflineSyncState {
  const OfflineSyncState({this.running = false, this.lastRun});

  final bool running;

  /// How many drafts the last run sent, synced, failed and left
  /// unconfirmed.
  final ({int sent, int synced, int failed, int unconfirmed})? lastRun;
}

/// Foreground sync (OFF-3, F6, RF-5): only the signed-in user's drafts of
/// the current company and branch, in capture order, each its original
/// operation. Never background, never another context's (AC3). In "All
/// branches" it covers every branch of that company: each draft carries its
/// own branch in its payload, which the server accepts from an
/// administrator's `x-workspace-branch-id: all` and checks itself.
@riverpod
class OfflineSync extends _$OfflineSync {
  @override
  OfflineSyncState build() {
    ref.watch(currentWorkspaceProvider);
    return const OfflineSyncState();
  }

  /// The buyer typed into [draft] that still needs its customer record, or
  /// `null`.
  Map? _typedBuyer(OfflineDraft draft) {
    final payload = jsonDecode(draft.payloadJson);
    if (payload is! Map || payload['customerId'] != null) return null;
    final buyer = payload[offlineBuyerKey];
    return buyer is Map ? buyer : null;
  }

  /// [draft]'s payload with the customer its typed buyer is: found, or saved,
  /// as the online save does before it sends an invoice.
  Future<String> _withCustomer(OfflineDraft draft, Map typed) async {
    final customers = ref.read(customersRepositoryProvider);
    final customer =
        await BuyerResolver(
          load: customers.load,
          save: (body, key) => customers.save(body, create: true, key: key),
        ).resolve(
          BuyerPick(
            name: '${typed['name']}',
            tin: '${typed['tin'] ?? ''}',
            address: '${typed['address'] ?? ''}',
          ),
          scope: draft.companyId,
          ids: (customerNo: '${typed['customerNo']}', key: '${typed['key']}'),
        );
    final id = int.tryParse(customer.id);
    if (id == null) throw const MalformedCustomers();
    return canonicalJson({
      ...jsonDecode(draft.payloadJson) as Map,
      'customerId': id,
    });
  }

  /// [draft]'s payload with each new catalog item saved, or found by the SKU
  /// given at capture, and its line naming it. The save's key is also fixed
  /// at capture, so a resend never makes a second item.
  Future<String> _withItems(OfflineDraft draft) async {
    final catalog = ref.read(catalogRepositoryProvider);
    final payload = {...jsonDecode(draft.payloadJson) as Map};
    final lines = [...payload['lineItems'] as List];
    for (final entry in offlineNewItems(payload)) {
      final index = entry['line'] as int;
      final line = {...lines[index] as Map};
      final sku = '${entry['sku']}';
      var id = (await catalog.load()).items
          .where((item) => item.sku == sku)
          .firstOrNull
          ?.id;
      id ??= await catalog.save(
        quickCreateBody(
          type: '${entry['type']}',
          name: '${line['description']}',
          unitPrice: '${line['unitPrice']}',
          unit: '${line['unit'] ?? ''}',
          sku: sku,
          taxConfigId: line['taxConfigId']?.toString(),
        ),
        create: true,
        key: '${entry['key']}',
      );
      final productId = int.tryParse(id ?? '');
      if (productId == null) throw const MalformedCatalog();
      lines[index] = {
        ...line,
        'productServiceId': productId,
        'unit': line['unit'] ?? '',
        'discountAmount': line['discountAmount'] ?? '0',
      };
    }
    payload
      ..remove(offlineItemsKey)
      ..['lineItems'] = lines;
    return canonicalJson(payload);
  }

  /// RON-344 / RON-457: sends the invoices issued on this phone, after the
  /// drafts, in the order they were issued. Only from one concrete branch (the
  /// server records an invoice under the session's branch). Each is its own
  /// operation, keyed by its UUID: a lost answer is unknown and sent again
  /// with the same UUID and facts. No connection, or a workspace rejection,
  /// stops the run with everything left as it was; a refusal stops only that
  /// invoice, which stays on the phone with its reason.
  Future<({int sent, int synced, int failed, int unconfirmed, bool stopped})>
  _syncIssued(CacheContext context, Workspace workspace) async {
    var sent = 0, synced = 0, failed = 0, unconfirmed = 0;
    var stopped = false;
    if (workspace.branchId == null) {
      return (sent: 0, synced: 0, failed: 0, unconfirmed: 0, stopped: false);
    }
    final OfflineIssuedInvoiceStore issued;
    final List<OfflineIssuedInvoice> waiting;
    try {
      issued = ref.read(offlineIssuedInvoiceStoreProvider);
      waiting = await issued.toSync(context);
    } catch (_) {
      // The invoices can't be read now: they wait for the next sync.
      return (sent: 0, synced: 0, failed: 0, unconfirmed: 0, stopped: false);
    }
    if (waiting.isEmpty) {
      return (sent: 0, synced: 0, failed: 0, unconfirmed: 0, stopped: false);
    }
    final drafts = ref.read(offlineDraftStoreProvider);
    final repository = ref.read(offlineIssueRepositoryProvider);
    final numbers = ref.read(offlineNumberStoreProvider);
    for (final row in waiting) {
      if (!ref.mounted) break;
      var draft = await drafts.find(context, row.operationUuid);
      if (draft == null) continue;
      final before = row.state == 'issued' ? 'issued' : 'unconfirmed';
      await issued.settle(context, row.operationUuid, 'syncing');
      sent++;
      var savingBuyer = false;
      var savingItem = false;
      try {
        if (_typedBuyer(draft) case final typed?) {
          savingBuyer = true;
          final payload = await _withCustomer(draft, typed);
          if (!ref.mounted) break;
          await drafts.attachCustomer(context, draft.id, payload);
          draft = draft.copyWith(payloadJson: payload);
          savingBuyer = false;
        }
        if (offlineNewItems(jsonDecode(draft.payloadJson)).isNotEmpty) {
          savingItem = true;
          final payload = await _withItems(draft);
          if (!ref.mounted) break;
          await drafts.attachCustomer(context, draft.id, payload);
          draft = draft.copyWith(payloadJson: payload);
          savingItem = false;
        }
        final result = await repository.sync(
          row,
          jsonDecode(draft.payloadJson),
        );
        await issued.settle(
          context,
          row.operationUuid,
          'synced',
          serverInvoiceId: '${result.invoiceId}',
          result: result,
        );
        await drafts.settle(
          context,
          draft.id,
          'synced',
          serverRecordId: '${result.invoiceId}',
          serverSerial: result.invoiceNo,
        );
        // The number is the server's now.
        await numbers.markUsed(context, row.operationUuid);
        synced++;
      } on DioException catch (error) {
        if (error.error is QueuedOffline ||
            (error.type == DioExceptionType.connectionError &&
                error.response == null)) {
          await issued.settle(
            context,
            row.operationUuid,
            before,
            lastError: row.lastError,
          );
          sent--;
          stopped = true;
          break;
        }
        final status = error.response?.statusCode;
        if (isWorkspaceRejection(
          status,
          _errorBody(error.response?.data),
          allBranches: false,
        )) {
          await issued.settle(
            context,
            row.operationUuid,
            before,
            lastError: row.lastError,
          );
          sent--;
          stopped = true;
          break;
        }
        final reason = reservationReasonOf(error);
        final OfflineIssueFailure failure;
        final String state;
        if (error.error is WritesPaused) {
          failure = OfflineIssueFailure.paused;
          state = 'unconfirmed';
        } else if (status == 409 && reason == null) {
          // The server's flag is off: nothing is wrong with the invoice. It
          // waits, and so does everything after it.
          await issued.settle(
            context,
            row.operationUuid,
            before,
            lastError: OfflineIssueFailure.off.message,
          );
          sent--;
          stopped = true;
          break;
        } else if (savingBuyer || savingItem) {
          failure = status == 403
              ? OfflineIssueFailure.denied
              : OfflineIssueFailure.unconfirmed;
          state = status == 403 ? 'refused' : 'unconfirmed';
        } else if (status != null &&
            status >= 400 &&
            status < 500 &&
            !const {408, 429}.contains(status)) {
          failure = offlineIssueFailureOf(status, reason);
          state = 'refused';
        } else {
          failure = OfflineIssueFailure.unconfirmed;
          state = 'unconfirmed';
        }
        await issued.settle(
          context,
          row.operationUuid,
          state,
          lastError: failure.message,
        );
        if (state == 'refused') {
          failed++;
        } else {
          unconfirmed++;
        }
      } on AmbiguousBuyer {
        await issued.settle(
          context,
          row.operationUuid,
          'refused',
          lastError: ambiguousBuyerText,
        );
        failed++;
      } on CustomerRefused catch (refused) {
        await issued.settle(
          context,
          row.operationUuid,
          'refused',
          lastError: refused.message,
        );
        failed++;
      } on MalformedCatalog {
        await issued.settle(
          context,
          row.operationUuid,
          'unconfirmed',
          lastError: OfflineIssueFailure.unconfirmed.message,
        );
        unconfirmed++;
      } on MalformedCustomers {
        await issued.settle(
          context,
          row.operationUuid,
          'unconfirmed',
          lastError: OfflineIssueFailure.unconfirmed.message,
        );
        unconfirmed++;
      } on MalformedOfflineIssueAck {
        await issued.settle(
          context,
          row.operationUuid,
          'unconfirmed',
          lastError: OfflineIssueFailure.unconfirmed.message,
        );
        unconfirmed++;
      }
    }
    return (
      sent: sent,
      synced: synced,
      failed: failed,
      unconfirmed: unconfirmed,
      stopped: stopped,
    );
  }

  Future<void> run() async {
    if (state.running) return;
    final workspace = ref.read(currentWorkspaceProvider);
    final SessionModel? session;
    try {
      session = await ref.read(authStateProvider.future);
    } catch (_) {
      return; // No session answer (P01): nothing is sent.
    }
    if (!ref.mounted) return;
    // The original user, signed in.
    if (workspace == null ||
        session == null ||
        session.user.id != workspace.userId) {
      return;
    }
    final context = CacheContext.of(workspace);
    final store = ref.read(offlineDraftStoreProvider);
    final repository = ref.read(offlineSyncRepositoryProvider);
    state = const OfflineSyncState(running: true);
    var sent = 0, synced = 0, failed = 0, unconfirmed = 0;
    // No connection or a workspace rejection: the rest waits, events too.
    var stopped = false;
    try {
      for (var draft in await store.toSync(context)) {
        if (!ref.mounted) return;
        await store.settle(context, draft.id, 'syncing');
        sent++;
        var savingBuyer = false;
        var savingItem = false;
        try {
          if (_typedBuyer(draft) case final typed?) {
            savingBuyer = true;
            final payload = await _withCustomer(draft, typed);
            if (!ref.mounted) return;
            await store.attachCustomer(context, draft.id, payload);
            draft = draft.copyWith(payloadJson: payload);
            savingBuyer = false;
          }
          if (offlineNewItems(jsonDecode(draft.payloadJson)).isNotEmpty) {
            savingItem = true;
            final payload = await _withItems(draft);
            if (!ref.mounted) return;
            await store.attachCustomer(context, draft.id, payload);
            draft = draft.copyWith(payloadJson: payload);
            savingItem = false;
          }
          final ack = await repository.sync(draft);
          await store.settle(
            context,
            draft.id,
            'synced',
            serverRecordId: ack.recordId,
            serverSerial: ack.referenceNo,
          );
          synced++;
        } on DioException catch (error) {
          // No connection at all: nothing reached the server. The draft
          // waits as it was, and there is no point sending the rest now.
          // A customer save kept in the offline queue never reached the
          // server either.
          if (error.error is QueuedOffline ||
              (error.type == DioExceptionType.connectionError &&
                  error.response == null)) {
            await store.settle(
              context,
              draft.id,
              draft.status,
              lastError: draft.lastError,
            );
            sent--;
            stopped = true;
            break;
          }
          final status = error.response?.statusCode;
          // The workspace itself was refused ("Workspace changed…"): not a
          // verdict on the draft. It waits as it was until the workspace is
          // resolved again; the rest wait too.
          if (isWorkspaceRejection(
            status,
            _errorBody(error.response?.data),
            allBranches: workspace.branchId == null,
          )) {
            await store.settle(
              context,
              draft.id,
              draft.status,
              lastError: draft.lastError,
            );
            sent--;
            stopped = true;
            break;
          }
          // The catalog's own reason, such as a type the company can't sell.
          if (savingItem) {
            if (catalogRefusalOf(error) case final refusal?) {
              await store.settle(
                context,
                draft.id,
                'failed',
                lastError:
                    'The new catalog item was refused: ${refusal.message} '
                    'The draft was not sent.',
              );
              failed++;
              continue;
            }
          }
          final outcome = error.error is WritesPaused
              ? (status: 'unconfirmed', failure: OfflineSyncFailure.paused)
              : status == 403 && savingBuyer
              ? (status: 'failed', failure: OfflineSyncFailure.buyerDenied)
              : status == 403 && savingItem
              ? (status: 'failed', failure: OfflineSyncFailure.itemDenied)
              : status == 403
              ? (status: 'failed', failure: OfflineSyncFailure.denied)
              : status != null &&
                    status >= 400 &&
                    status < 500 &&
                    !const {408, 409, 429}.contains(status)
              ? (status: 'failed', failure: OfflineSyncFailure.refused)
              : (
                  status: 'unconfirmed',
                  failure: OfflineSyncFailure.unconfirmed,
                );
          await store.settle(
            context,
            draft.id,
            outcome.status,
            lastError: outcome.failure.message,
          );
          if (outcome.status == 'failed') {
            failed++;
          } else {
            unconfirmed++;
          }
        } on AmbiguousBuyer {
          await store.settle(
            context,
            draft.id,
            'failed',
            lastError: ambiguousBuyerText,
          );
          failed++;
        } on CustomerRefused catch (refused) {
          await store.settle(
            context,
            draft.id,
            'failed',
            lastError: refused.message,
          );
          failed++;
        } on MalformedCatalog {
          await store.settle(
            context,
            draft.id,
            'unconfirmed',
            lastError: OfflineSyncFailure.unconfirmed.message,
          );
          unconfirmed++;
        } on MalformedCustomers {
          await store.settle(
            context,
            draft.id,
            'unconfirmed',
            lastError: OfflineSyncFailure.unconfirmed.message,
          );
          unconfirmed++;
        } on MalformedOfflineAck {
          await store.settle(
            context,
            draft.id,
            'unconfirmed',
            lastError: OfflineSyncFailure.unconfirmed.message,
          );
          unconfirmed++;
        }
      }
      // RON-344 / RON-457: invoices issued on this phone with reserved numbers.
      if (!stopped && ref.mounted) {
        final issued = await _syncIssued(context, workspace);
        sent += issued.sent;
        synced += issued.synced;
        failed += issued.failed;
        unconfirmed += issued.unconfirmed;
        stopped = issued.stopped;
      }
      // RON-339: the drafts' audit trail (created, edited, printed, removed),
      // also of drafts removed from this phone. Best effort: what is not
      // confirmed waits for the next sync.
      if (!stopped && ref.mounted) {
        try {
          await deliverOfflineDraftEvents(
            context: context,
            store: ref.read(offlineDraftEventStoreProvider),
            repository: ref.read(offlineDraftEventRepositoryProvider),
          );
        } catch (_) {
          // The events stay on the phone for the next sync.
        }
      }
    } finally {
      if (ref.mounted) {
        state = OfflineSyncState(
          lastRun: (
            sent: sent,
            synced: synced,
            failed: failed,
            unconfirmed: unconfirmed,
          ),
        );
      }
    }
  }
}
