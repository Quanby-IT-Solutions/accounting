/// Saves made with no network (owner decision,
/// 2026-12-14: queue what the web queues). Kept encrypted on the phone for one
/// user; sent only in the company and branch they were made in. These writes
/// are not replay-safe, so one is sent again on its own only when nothing
/// reached the server; a lost answer waits for the user to check.
library;

import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/account/presentation/providers/account_provider.dart';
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

  bool belongsTo(CacheContext context) =>
      companyId == context.companyId && branch == context.branch;

  QueuedWrite withStatus(QueuedStatus status) => QueuedWrite(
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
  };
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
    QueuedStatus status,
  ) => _change(
    env,
    userId,
    (items) => [
      for (final item in items)
        item.key == key ? item.withStatus(status) : item,
    ],
  );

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
    try {
      for (final item in await store.all(env, user)) {
        if (!item.belongsTo(context)) continue;
        // Left `sending` by a killed app: the answer was never seen.
        if (item.status == QueuedStatus.sending) {
          await store.setStatus(env, user, item.key, QueuedStatus.check);
          continue;
        }
        if (item.status != QueuedStatus.waiting) continue;
        final now = ref.read(currentWorkspaceProvider);
        if (now == null || !item.belongsTo(CacheContext.of(now))) return;
        await store.setStatus(env, user, item.key, QueuedStatus.sending);
        try {
          await _send(item);
          await store.remove(env, user, item.key);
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
                    status != 429
              ? QueuedStatus.failed
              : QueuedStatus.check;
          await store.setStatus(env, user, item.key, next);
          // Nothing else will get through either.
          if (waits) return;
        } catch (_) {
          await store.setStatus(env, user, item.key, QueuedStatus.check);
        }
      }
    } finally {
      state = false;
    }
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
