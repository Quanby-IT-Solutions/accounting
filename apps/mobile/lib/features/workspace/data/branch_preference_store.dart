import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:shared_preferences/shared_preferences.dart';

part 'branch_preference_store.g.dart';

/// A remembered branch choice: one branch, or "All branches".
sealed class BranchPreference {
  const BranchPreference();
}

class PreferredBranch extends BranchPreference {
  const PreferredBranch(this.branchId);

  final int branchId;
}

class PreferredAllBranches extends BranchPreference {
  const PreferredAllBranches();
}

/// The last branch a user chose in a company (WSP-1), like the web's branch
/// preference. Only a hint: it is used only when the server still lists that
/// branch, and the server checks the branch header on every request (P02).
///
/// Keys are namespaced by server, user and company (P03), and hold only IDs.
class BranchPreferenceStore {
  BranchPreferenceStore(SharedPreferences prefs)
    : _get = prefs.getString,
      _set = prefs.setString;

  /// Kept for this run only: used where no device storage is provided.
  BranchPreferenceStore.memory() : this._map(<String, String>{});

  BranchPreferenceStore._map(Map<String, String> values)
    : _get = ((key) => values[key]),
      _set = ((key, value) async {
        values[key] = value;
        return true;
      });

  final String? Function(String key) _get;
  final Future<bool> Function(String key, String value) _set;

  static const _all = 'all';

  String _key(String userId, String companyId) =>
      'workspace.branch.v1|${ApiConstants.baseUrl}|$userId|$companyId';

  BranchPreference? read(String userId, String companyId) {
    final value = _get(_key(userId, companyId));
    if (value == null) return null;
    if (value == _all) return const PreferredAllBranches();
    final id = int.tryParse(value);
    return id != null && id > 0 ? PreferredBranch(id) : null;
  }

  Future<void> write(String userId, String companyId, int? branchId) =>
      _set(_key(userId, companyId), branchId?.toString() ?? _all);
}

@Riverpod(keepAlive: true)
BranchPreferenceStore branchPreferenceStore(Ref ref) {
  try {
    return BranchPreferenceStore(ref.watch(sharedPreferencesProvider));
  } catch (_) {
    // No device storage in this scope (unit tests): remember for this run.
    return BranchPreferenceStore.memory();
  }
}
