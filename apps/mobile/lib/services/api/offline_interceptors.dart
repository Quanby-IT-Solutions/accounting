/// Offline, "same as web" (owner decision, 2026-12-14). Two interceptors,
/// installed by main.dart only:
///
/// - [OfflineQueueInterceptor] keeps a write that never left the phone, when
///   its operation is one the web queues, and fails it with [QueuedOffline].
/// - [OfflineReadInterceptor] keeps the answers forms and lists open from and
///   serves them only when the server gives no answer.
library;

import 'dart:async';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// The write is saved on this phone and waits to be sent. The server does not
/// have it.
class QueuedOffline implements Exception {
  const QueuedOffline();
}

/// What the web queues and the app can keep safely. Left out: posting,
/// credits, refunds, collections and email (money and delivery stay online),
/// anything carrying a password, file uploads, and what the web itself does
/// not queue (document retry, the downtime paper register, the applicant's
/// application, the series footer).
const queueableWrites = <WriteOperation, String>{
  WriteOperation.customerSave: 'Customer',
  WriteOperation.catalogSave: 'Product or service',
  WriteOperation.setupSaveCompany: 'Company profile',
  WriteOperation.setupSaveTemplate: 'Invoice template',
  WriteOperation.setupSkipStep: 'Setup step skipped',
  WriteOperation.setupFinishOnboarding: 'Finish setup',
  WriteOperation.taxCreate: 'Tax code',
  WriteOperation.taxUpdate: 'Tax code',
  WriteOperation.taxStatus: 'Tax code status',
  WriteOperation.taxDelete: 'Delete tax code',
  WriteOperation.taxPreset: 'Tax preset',
  WriteOperation.branchSave: 'Branch',
  WriteOperation.branchSeriesSave: 'Branch series',
  WriteOperation.terminalSave: 'POS terminal',
  WriteOperation.userUpdate: 'User access',
  WriteOperation.accountUpdateProfile: 'Your profile',
  WriteOperation.supportTicketOpen: 'Support ticket',
  WriteOperation.supportTicketAcknowledge: 'Acknowledge ticket',
  WriteOperation.supportTicketResolve: 'Resolve ticket',
  WriteOperation.serviceNoticeAcknowledge: 'Acknowledge notice',
  // RON-316: a server draft's edit, as the web queues it. A failed post
  // is never kept by itself: only "Post invoice" while offline keeps one.
  WriteOperation.invoiceUpdate: 'Invoice draft',
};

/// Saves of one whole record: a newer one replaces the waiting one.
const _replaces = {'setup.saveCompany', 'setup.saveTemplate', 'invoice.update'};

/// Set on a resend, so it is never queued a second time.
const queuedReplayExtra = 'queuedReplay';

/// Set on a read that must come from the server, never from a kept answer
/// (saved copies, RON-335).
const noKeptAnswerExtra = 'noKeptAnswer';

bool _hasPassword(Object? body) {
  if (body is Map) {
    return body.entries.any(
      (e) =>
          '${e.key}'.toLowerCase().contains('password') && e.value is String ||
          _hasPassword(e.value),
    );
  }
  return body is List && body.any(_hasPassword);
}

/// The path of [url] under the versioned API, or null when it is elsewhere.
String? _apiPath(String url) => url.startsWith(ApiConstants.versionedUrl)
    ? url.substring(ApiConstants.versionedUrl.length)
    : null;

class OfflineQueueInterceptor extends Interceptor {
  OfflineQueueInterceptor(this.store, {required this.pausedOffline});

  final QueuedWriteStore store;

  /// Writes are paused because a resume check found no connection (WSP-4):
  /// the request would be refused on the phone.
  final bool Function() pausedOffline;

  /// The write to keep, or null when this request must not be queued.
  QueuedWrite? _queueable(RequestOptions options) {
    if (options.extra[queuedReplayExtra] == true) return null;
    final id = options.extra[writeOperationExtra];
    final label = queueableWrites.entries
        .where((e) => e.key.id == id)
        .map((e) => e.value)
        .firstOrNull;
    final key = options.extra[idempotencyKeyExtra];
    final company = options.headers[workspaceCompanyHeader];
    final branch = options.headers[workspaceBranchHeader];
    final path = _apiPath(options.path);
    final body = options.data;
    if (label == null ||
        key is! String ||
        company is! String ||
        branch is! String ||
        path == null ||
        (body != null && body is! Map) ||
        // The invoice editor's inline item needs the new ID at once.
        (body is Map && body['quickCreate'] == true) ||
        // A historical record's correction stays online (INV-14).
        (body is Map && body['recordOrigin'] == 'historical') ||
        _hasPassword(body)) {
      return null;
    }
    final map = body == null ? null : Map<String, Object?>.from(body as Map);
    final name = id == WriteOperation.invoiceUpdate.id
        ? 'Invoice draft #${map?['id']}'
        : '${map?['name'] ?? map?['subject'] ?? ''}'.trim();
    return QueuedWrite(
      key: key,
      operation: id as String,
      label: label,
      title: name.isEmpty ? label : name,
      method: options.method.toUpperCase(),
      path: path,
      body: map,
      companyId: company,
      branch: branch,
      status: QueuedStatus.waiting,
    );
  }

  Future<bool> _keep(RequestOptions options) async {
    final write = _queueable(options);
    final user = options.headers[workspaceUserHeader];
    if (write == null || user is! String) return false;
    return store.add(
      cacheEnvironment,
      user,
      write,
      replace: _replaces.contains(write.operation),
    );
  }

  DioException _queued(RequestOptions options) => DioException(
    requestOptions: options,
    type: DioExceptionType.cancel,
    error: const QueuedOffline(),
    message: queuedMessage,
  );

  /// A draft saved online makes an earlier save of it that still waits out of
  /// date: sending it later would undo this one.
  @override
  Future<void> onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) async {
    final options = response.requestOptions;
    final user = options.headers[workspaceUserHeader];
    if (options.extra[writeOperationExtra] == WriteOperation.invoiceUpdate.id &&
        user is String) {
      final write = _queueable(options);
      if (write != null) {
        try {
          await store.drop(cacheEnvironment, user, write);
        } catch (_) {
          // Left waiting: the server refuses it if it no longer applies.
        }
      }
    }
    handler.next(response);
  }

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    if (pausedOffline() && await _keep(options)) {
      return handler.reject(_queued(options));
    }
    handler.next(options);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    if (nothingSent(err) && await _keep(err.requestOptions)) {
      return handler.next(_queued(err.requestOptions));
    }
    handler.next(err);
  }
}

/// The reads forms and lists open from. Invoices, documents, reports and
/// credits are never kept: they are shown only from the server (P11).
final _keptReads = RegExp(
  r'^/(?:workspace-data/(?:customers|products-services|pos-terminals|'
  r'branches|issuing-scope|resolve-document-series|document-series)'
  r'|setup/(?:module-records|state)'
  r'|einvoice/(?:branches|branch-series)'
  r'|sales-invoice-official-receipt/receipt-template/[^/]+'
  r'|users(?:/[^/]+(?:/esign)?)?'
  r'|support-tickets|service-notices)/?$',
);

class OfflineReadInterceptor extends Interceptor {
  OfflineReadInterceptor(this.cache, {required this.generation});

  final WorkspaceCacheStore cache;
  final int Function() generation;

  /// The cache context and resource name of [options], or null when it is not
  /// a read that is kept.
  (CacheContext, String)? _of(RequestOptions options) {
    if (options.method.toUpperCase() != 'GET') return null;
    final path = _apiPath(options.path);
    if (path == null || !_keptReads.hasMatch(path)) return null;
    final user = options.headers[workspaceUserHeader];
    final company = options.headers[workspaceCompanyHeader];
    final branch = options.headers[workspaceBranchHeader];
    if (user is! String || company is! String || branch is! String) return null;
    final query = options.queryParameters.entries.map(
      (e) => '${e.key}=${e.value}',
    );
    return (
      CacheContext(
        env: cacheEnvironment,
        userId: user,
        companyId: company,
        branch: branch,
        generation: generation(),
      ),
      'read:$path?${query.join('&')}',
    );
  }

  @override
  void onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) {
    final kept = _of(response.requestOptions);
    final data = response.data;
    if (kept != null &&
        response.statusCode == 200 &&
        (data is Map || data is List)) {
      unawaited(
        cache
            .write(
              kept.$1,
              kept.$2,
              data,
              expiresAt: DateTime.now().add(OfflineSessionStore.lease),
            )
            .then<void>((_) {}, onError: (_) {}),
      );
    }
    handler.next(response);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final kept = _of(err.requestOptions);
    if (kept != null &&
        err.requestOptions.extra[noKeptAnswerExtra] != true &&
        noServerAnswer(err)) {
      Object? data;
      try {
        data = await cache.read(kept.$1, kept.$2);
      } catch (_) {
        data = null;
      }
      if (data != null) {
        return handler.resolve(
          Response<dynamic>(
            requestOptions: err.requestOptions,
            data: data,
            statusCode: 200,
          ),
        );
      }
    }
    handler.next(err);
  }
}

/// Puts both on [dio], ahead of [before] (the context generation
/// interceptor, which refuses writes while they are paused).
void installOfflineInterceptors(
  Dio dio, {
  required Interceptor before,
  required OfflineQueueInterceptor queue,
  required OfflineReadInterceptor read,
}) {
  final at = dio.interceptors.indexOf(before);
  dio.interceptors.insertAll(at < 0 ? dio.interceptors.length : at, [
    queue,
    read,
  ]);
}
