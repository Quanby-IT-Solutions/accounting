import 'package:mobile/features/setup/data/staff_users.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'staff_access_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// One of the current company's users, read again each time their access is
/// opened, so an edit never starts from older grants. `null` when the company
/// has no such user.
@Riverpod(retry: _noRetry)
Future<StaffUser?> staffAccessUser(Ref ref, String userId) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedStaffUsers();
  final users = await ref
      .read(staffUserRepositoryProvider)
      .load(companyId: workspace.companyId);
  return users.where((user) => user.id == userId).firstOrNull;
}
