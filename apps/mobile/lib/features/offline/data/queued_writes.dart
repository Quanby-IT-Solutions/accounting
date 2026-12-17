/// Saves made with no network (owner decision,
/// 2026-12-14: queue what the web queues). Kept encrypted on the phone for one
/// user; sent only in the company and branch they were made in. These writes
/// are not replay-safe, so one is sent again on its own only when nothing
/// reached the server; a lost answer waits for the user to check.
///
/// A post made offline waits here too (owner, 2026-12-17). It is the one save
/// resent after a lost answer, because the server posts a record only once,
/// and posts go in the order they were made, so the earlier one gets the
/// earlier invoice number.
library;

import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/offline/data/number_limit.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/account/presentation/providers/account_provider.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_editor_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/setup/presentation/providers/branch_registry_provider.dart';
import 'package:mobile/features/setup/presentation/providers/company_profile_provider.dart';
import 'package:mobile/features/setup/presentation/providers/customers_provider.dart';
import 'package:mobile/features/setup/presentation/providers/pos_terminals_provider.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/providers/staff_users_provider.dart';
import 'package:mobile/features/setup/presentation/providers/tax_settings_provider.dart';
import 'package:mobile/features/setup/presentation/providers/products_services_provider.dart';
import 'package:mobile/features/workspace/data/workspace_rules.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

const queuedMessage = 'Saved on this phone, will sync';

/// Whether the request certainly never reached the server. [offline] is the
/// resume check's own "offline" answer, which pauses writes before sending.
bool nothingSent(DioException error, {bool offline = false}) {
  if (error.error is WritesPaused) return offline;
  return error.response == null &&
      (error.type == DioExceptionType.connectionError ||
          error.type == DioExceptionType.connectionTimeout);
}

enum QueuedStatus {
  waiting(queuedMessage),
  sending('Sending…'),
  check(
    'No answer from the server. Check the list before sending this again, or '
    'it may be saved twice.',
  ),
  failed(
    'The server refused this change. Discard it and make it again while '
    'online.',
  );

  const QueuedStatus(this.message);
  final String message;
}

const _invoicePath = '/sales-invoice-official-receipt/invoices';
const _draftMark = 'draft:';

/// The post of a draft the server already has.
String queuedPostPath(int invoiceId) => '$_invoicePath/$invoiceId/post';

/// The post of a draft still on this phone. Its server ID takes the place of
/// the operation UUID once the draft has synced.
String queuedDraftPostPath(String operationUuid) =>
    '$_invoicePath/$_draftMark$operationUuid/post';

class QueuedWrite {
  const QueuedWrite({
    required this.key,
    required this.operation,
    required this.label,
    required this.title,
    required this.method,
    required this.path,
    required this.body,
    required this.companyId,
    required this.branch,
    required this.status,
    this.documentType,
    this.reason,
  });

  factory QueuedWrite.fromJson(Map<String, dynamic> json) => QueuedWrite(
    key: json['key'] as String,
    operation: json['operation'] as String,
    label: json['label'] as String,
    title: json['title'] as String,
    method: json['method'] as String,
    path: json['path'] as String,
    body: json['body'] == null
        ? null
        : Map<String, Object?>.from(json['body'] as Map),
    companyId: json['companyId'] as String,
    branch: json['branch'] as String,
    status: QueuedStatus.values.byName(json['status'] as String),
    documentType: json['documentType'] as String?,
    reason: json['reason'] as String?,
  );

  /// The intent's `Idempotency-Key`.
  final String key;

  /// The write register's id (`WriteOperation.id`).
  final String operation;

  /// What kind of change it is, and the record it is about.
  final String label;
  final String title;

  final String method;

  /// Under the versioned API, so it follows the build's server.
  final String path;
  final Map<String, Object?>? body;
  final String companyId;
  final String branch;
  final QueuedStatus status;

  /// A post's invoice type, which decides the series its number comes from.
  final String? documentType;

  /// Why the server refused a post, in its own words.
  final String? reason;

  bool belongsTo(CacheContext context) =>
      companyId == context.companyId && branch == context.branch;

  /// An invoice posted offline.
  bool get isPost => operation == WriteOperation.invoicePost.id;

  /// The operation UUID of the phone's draft this posts, until it has synced.
  String? get draftUuid {
    if (!isPost || !path.startsWith('$_invoicePath/$_draftMark')) return null;
    return path.substring(
      '$_invoicePath/$_draftMark'.length,
      path.length - '/post'.length,
    );
  }

  /// What its state means to the user.
  String get message => !isPost
      ? status.message
      : switch (status) {
          QueuedStatus.waiting =>
            'Waiting for the connection. Invoices are posted in the order '
                'you posted them.',
          QueuedStatus.sending => status.message,
          QueuedStatus.check =>
            'No answer from the server yet. It is sent again by itself; the '
                'server posts an invoice only once.',
          QueuedStatus.failed when reason != null =>
            'Not posted: $reason It is still a draft. Fix this, then post it '
                'again.',
          QueuedStatus.failed =>
            'Not posted. It is still a draft: open it to see what to fix, '
                'then post it again.',
        };

  QueuedWrite withStatus(QueuedStatus status, {String? reason}) =>
      _copy(status: status, path: path, reason: reason);

  QueuedWrite withPath(String path) =>
      _copy(status: status, path: path, reason: reason);

  QueuedWrite _copy({
    required QueuedStatus status,
    required String path,
    String? reason,
  }) => QueuedWrite(
    key: key,
    operation: operation,
    label: label,
    title: title,
    method: method,
    path: path,
    body: body,
    companyId: companyId,
    branch: branch,
    status: status,
    documentType: documentType,
    reason: reason,
  );

  Map<String, Object?> toJson() => {
    'key': key,
    'operation': operation,
    'label': label,
    'title': title,
    'method': method,
    'path': path,
    'body': body,
    'companyId': companyId,
    'branch': branch,
    'status': status.name,
    if (documentType != null) 'documentType': documentType,
    if (reason != null) 'reason': reason,
  };
}

/// The server's reasons for refusing a post, as sentences; `null` for none.
String? _refusalOf(DioException error) {
  final reasons = [
    for (final reason in previewRefusalOf(error)?.errors ?? const [])
      if (reason.message.trim() case final String text when text.isNotEmpty)
        RegExp(r'[.!?]$').hasMatch(text) ? text : '$text.',
  ];
  if (reasons.isNotEmpty) return reasons.join(' ');
  final body = error.response?.data;
  final nested = body is Map ? body['error'] : null;
  final message = nested is Map ? nested['message'] : null;
  return error.response?.statusCode == 400 &&
          message is String &&
          message.trim().isNotEmpty &&
          message.length <= 300
      ? message.trim()
      : null;
}

class QueuedWriteStore {
  QueuedWriteStore(this._storage);

  /// Null keeps nothing (see [offlineStorageProvider]).
  final SecureStorageService? _storage;

  /// Kept by sign-out (`clearSessionData`), like the drafts' database keys.
  static const prefix = 'queued_writes.';
  static const limit = 100;

  /// Bumped after every change, so lists reload.
  final revision = ValueNotifier<int>(0);

  Future<void> _turn = Future<void>.value();

  String _key(String env, String userId) => '$prefix$env|$userId';

  Future<List<QueuedWrite>> all(String env, String userId) async {
    final text = await _storage?.readValue(_key(env, userId));
    if (text == null) return const [];
    return [
      for (final row in jsonDecode(text) as List)
        QueuedWrite.fromJson(Map<String, dynamic>.from(row as Map)),
    ];
  }

  Future<bool> _change(
    String env,
    String userId,
    List<QueuedWrite>? Function(List<QueuedWrite> items) edit,
  ) {
    final done = _turn.then((_) async {
      final storage = _storage;
      if (storage == null) return false;
      final next = edit(await all(env, userId));
      if (next == null) return false;
      if (next.isEmpty) {
        await storage.deleteValue(_key(env, userId));
      } else {
        await storage.writeValue(
          _key(env, userId),
          jsonEncode([for (final item in next) item.toJson()]),
        );
      }
      revision.value++;
      return true;
    });
    _turn = done.then((_) {}, onError: (_) {});
    return done;
  }

  /// False when it could not be stored (no secure storage, or full). With
  /// [replace], a waiting save of the same record gives way to this one.
  Future<bool> add(
    String env,
    String userId,
    QueuedWrite write, {
    bool replace = false,
  }) async {
    try {
      return await _change(env, userId, (items) {
        final kept = [
          for (final item in items)
            if (!(replace &&
                item.status == QueuedStatus.waiting &&
                item.operation == write.operation &&
                item.path == write.path &&
                item.companyId == write.companyId &&
                item.branch == write.branch))
              item,
        ];
        return kept.length >= limit ? null : [...kept, write];
      });
    } catch (_) {
      return false;
    }
  }

  /// Removes the waiting saves of the record [write] saves.
  Future<void> drop(String env, String userId, QueuedWrite write) =>
      _change(env, userId, (items) {
        final kept = [
          for (final item in items)
            if (!(item.status == QueuedStatus.waiting &&
                item.operation == write.operation &&
                item.path == write.path &&
                item.companyId == write.companyId &&
                item.branch == write.branch))
              item,
        ];
        return kept.length == items.length ? null : kept;
      });

  Future<void> setStatus(
    String env,
    String userId,
    String key,
    QueuedStatus status, {
    String? reason,
  }) => _change(
    env,
    userId,
    (items) => [
      for (final item in items)
        item.key == key ? item.withStatus(status, reason: reason) : item,
    ],
  );

  Future<void> setPath(String env, String userId, String key, String path) =>
      _change(
        env,
        userId,
        (items) => [
          for (final item in items)
            item.key == key ? item.withPath(path) : item,
        ],
      );

  /// Removes the posts at [path] of [context]'s workspace.
  Future<void> removePosts(CacheContext context, String path) =>
      _change(context.env, context.userId, (items) {
        final kept = [
          for (final item in items)
            if (!(item.isPost && item.path == path && item.belongsTo(context)))
              item,
        ];
        return kept.length == items.length ? null : kept;
      });

  Future<void> remove(String env, String userId, String key) => _change(
    env,
    userId,
    (items) => [
      for (final item in items)
        if (item.key != key) item,
    ],
  );

  Future<void> clear(String env, String userId) async {
    try {
      await _change(env, userId, (_) => const []);
    } catch (_) {
      // Nothing was queued.
    }
  }

  Future<int> count(String env, String userId) async {
    try {
      return (await all(env, userId)).length;
    } catch (_) {
      return 0;
    }
  }
}

final queuedWriteStoreProvider = Provider<QueuedWriteStore>(
  (ref) => QueuedWriteStore(ref.watch(offlineStorageProvider)),
);

/// This workspace's queued saves.
final queuedWritesProvider = FutureProvider.autoDispose<List<QueuedWrite>>((
  ref,
) async {
  final store = ref.watch(queuedWriteStoreProvider);
  store.revision.addListener(ref.invalidateSelf);
  ref.onDispose(() => store.revision.removeListener(ref.invalidateSelf));
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return const [];
  final context = CacheContext.of(workspace);
  final items = await store.all(context.env, context.userId);
  return [
    for (final item in items)
      if (item.belongsTo(context)) item,
  ];
});

/// Sends this workspace's waiting saves, oldest first.
class QueuedWriteSync extends Notifier<bool> {
  @override
  bool build() => false;

  Future<void> run() async {
    if (state) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    final context = CacheContext.of(workspace);
    final env = context.env;
    final user = context.userId;
    final store = ref.read(queuedWriteStoreProvider);
    state = true;
    // A post that can't go yet holds the later ones, so an earlier post never
    // gets a later number.
    var postsHeld = false;
    var posted = false;
    try {
      await _namePosted(context, store);
      for (final item in await store.all(env, user)) {
        if (!item.belongsTo(context)) continue;
        // Left `sending` by a killed app: the answer was never seen.
        if (item.status == QueuedStatus.sending && !item.isPost) {
          await store.setStatus(env, user, item.key, QueuedStatus.check);
          continue;
        }
        if (item.isPost) {
          if (item.status == QueuedStatus.failed || postsHeld) continue;
          switch (await _postReady(context, store, item)) {
            case null:
              postsHeld = true;
              continue;
            case false:
              await store.setStatus(env, user, item.key, QueuedStatus.failed);
              continue;
            case true:
          }
        } else if (item.status != QueuedStatus.waiting) {
          continue;
        }
        final now = ref.read(currentWorkspaceProvider);
        if (now == null || !item.belongsTo(CacheContext.of(now))) return;
        await store.setStatus(env, user, item.key, QueuedStatus.sending);
        try {
          await _send(item);
          await store.remove(env, user, item.key);
          posted = posted || item.isPost;
          _reload();
        } on DioException catch (error) {
          final status = error.response?.statusCode;
          final body = error.response?.data;
          final nested = body is Map ? body['error'] : null;
          final waits =
              nothingSent(error) ||
              error.error is WritesPaused ||
              status == 401 ||
              isWorkspaceRejection(status, {
                if (nested is Map) 'message': nested['message'],
                if (body is Map) ...body,
              });
          final next = waits
              ? QueuedStatus.waiting
              : status != null &&
                    status >= 400 &&
                    status < 500 &&
                    status != 408 &&
                    // Only "the same post is still being made".
                    !(item.isPost && status == 409) &&
                    status != 429
              ? QueuedStatus.failed
              : QueuedStatus.check;
          await store.setStatus(
            env,
            user,
            item.key,
            next,
            reason: item.isPost && next == QueuedStatus.failed
                ? _refusalOf(error)
                : null,
          );
          // Nothing else will get through either.
          if (waits) return;
          if (item.isPost && next == QueuedStatus.check) postsHeld = true;
        } catch (_) {
          await store.setStatus(env, user, item.key, QueuedStatus.check);
          if (item.isPost) postsHeld = true;
        }
      }
    } finally {
      state = false;
      // The posts took numbers: count again from the server's next one.
      if (posted) ref.invalidate(numberingRefreshProvider);
      if (posted) unawaited(ref.read(numberingRefreshProvider.future));
    }
  }

  /// Gives the posts of drafts that have synced their server ID, so they no
  /// longer need the phone's copy.
  Future<void> _namePosted(CacheContext context, QueuedWriteStore store) async {
    for (final item in await store.all(context.env, context.userId)) {
      final uuid = item.draftUuid;
      if (uuid == null || !item.belongsTo(context)) continue;
      final draft = await ref
          .read(offlineDraftStoreProvider)
          .find(context, uuid);
      final id = int.tryParse(draft?.serverRecordId ?? '');
      if (draft?.status != 'synced' || id == null) continue;
      await store.setPath(
        context.env,
        context.userId,
        item.key,
        queuedPostPath(id),
      );
    }
  }

  /// Whether [item] can be posted now; `null` while its draft still waits to
  /// sync, false when the draft or an edit of it did not reach the server.
  Future<bool?> _postReady(
    CacheContext context,
    QueuedWriteStore store,
    QueuedWrite item,
  ) async {
    if (item.draftUuid case final uuid?) {
      final draft = await ref
          .read(offlineDraftStoreProvider)
          .find(context, uuid);
      const waiting = {'captured', 'pending', 'syncing', 'unconfirmed'};
      return waiting.contains(draft?.status) ? null : false;
    }
    final record = item.path.substring(0, item.path.length - '/post'.length);
    final edits = await store.all(context.env, context.userId);
    return !edits.any(
      (other) =>
          other.operation == WriteOperation.invoiceUpdate.id &&
          other.path == record &&
          other.belongsTo(context),
    );
  }

  Future<void> _send(QueuedWrite item) async {
    final operation = WriteOperation.values.firstWhere(
      (o) => o.id == item.operation,
    );
    final options = writeOptions(operation, item.key)..method = item.method;
    options.extra![queuedReplayExtra] = true;
    await ref
        .read(dioProvider)
        .request<Object?>(
          '${ApiConstants.versionedUrl}${item.path}',
          data: item.body,
          options: options,
        );
  }

  /// What a sent change may show in. Reloading an unused one does nothing.
  void _reload() {
    ref
      ..invalidate(customersProvider)
      ..invalidate(catalogProvider)
      ..invalidate(taxSettingsProvider)
      ..invalidate(terminalRegistryProvider)
      ..invalidate(branchRegistryProvider)
      ..invalidate(companyProfileProvider)
      ..invalidate(invoiceTemplateProvider)
      ..invalidate(staffUsersProvider)
      ..invalidate(accountProfileProvider)
      ..invalidate(setupReadinessProvider)
      ..invalidate(invoiceRegisterProvider)
      ..invalidate(invoiceDetailProvider);
  }
}

final queuedWriteSyncProvider = NotifierProvider<QueuedWriteSync, bool>(
  QueuedWriteSync.new,
);
