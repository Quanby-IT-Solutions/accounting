import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/account_deletion/data/account_deletion_repository.dart';
import 'package:mobile/features/account_deletion/data/account_deletion_request.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

final accountDeletionRepositoryProvider = Provider<AccountDeletionRepository>(
  (ref) => AccountDeletionRepository(ref.watch(dioProvider)),
);

final accountDeletionProvider = Provider<AccountDeletion>(AccountDeletion.new);

/// Requests deletion and, only once the server accepted it, empties the phone
/// (ACC-5). Lives outside the screen, so leaving the screen mid-request does
/// not skip the purge.
class AccountDeletion {
  AccountDeletion(this._ref);

  final Ref _ref;

  /// Writes on this phone that the server has not confirmed (PRD D3): saved
  /// operations of [userId] that are `pending` or `unknown`, in every company
  /// and branch. `null` when they could not be read.
  ///
  /// Offline drafts (OFF-2, `offline_draft`) don't exist yet; count them here
  /// when they do.
  Future<int?> unsyncedCount(String userId) async {
    try {
      final store = _ref.read(workspaceCacheStoreProvider);
      final env = cacheEnvironment;
      if (!await (await store.databaseFile(env, userId)).exists()) return 0;
      final db = await store.databaseFor(env, userId);
      final rows =
          await (db.select(db.operationRecords)..where(
                (t) => t.state.isIn([
                  OperationState.pending.name,
                  OperationState.unknown.name,
                ]),
              ))
              .get();
      return rows.length;
    } catch (_) {
      return null;
    }
  }

  bool _sending = false;

  /// Throws [AccountDeletionFailure] and changes nothing on the phone unless
  /// the server accepted the request. A call while one is in flight does
  /// nothing.
  Future<void> request({
    required String userId,
    required AccountDeletionRequest request,
  }) async {
    if (_sending) return;
    _sending = true;
    try {
      await _ref.read(accountDeletionRepositoryProvider).request(request);
      _ref.read(accountDeletionNoticeProvider.notifier).show();
      await _purgeDevice(userId);
    } finally {
      _sending = false;
    }
  }

  /// The sign-out purge without the server call (the server already ended
  /// every session): cached data and drafts, cookie jar, secure storage.
  Future<void> _purgeDevice(String userId) async {
    final purge = _ref.read(workspacePurgeProvider);
    final storage = _ref.read(secureStorageProvider);
    final cookieJar = _ref.read(cookieJarProvider);
    final auth = _ref.read(authStateProvider.notifier);
    try {
      try {
        await purge.purgeUser(userId);
      } catch (_) {
        // Left recorded; finished at the next start.
      }
      await cookieJar.deleteAll();
      // An unfinished purge is recorded in secure storage: keep the record.
      if (!await purge.hasPending) await storage.clearAll();
    } finally {
      // Resets identity and sends the router to sign-in. Does nothing if a
      // 401 already did.
      await auth.handleRevoked();
    }
  }
}

/// Whether the sign-in screen says that a deletion request was received. Kept
/// in memory; dismissed by the user or by the next sign-in.
final accountDeletionNoticeProvider =
    NotifierProvider<AccountDeletionNoticeState, bool>(
      AccountDeletionNoticeState.new,
    );

class AccountDeletionNoticeState extends Notifier<bool> {
  @override
  bool build() {
    ref.listen(authStateProvider, (previous, next) {
      // A new sign-in, not the session that is being ended.
      if (previous?.value == null && next.value != null) state = false;
    });
    return false;
  }

  void show() => state = true;

  void dismiss() => state = false;
}
