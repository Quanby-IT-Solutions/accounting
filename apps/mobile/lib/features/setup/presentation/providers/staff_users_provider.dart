import 'package:mobile/features/setup/data/staff_users.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/data/workspace_repository.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'staff_users_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The current company's users, fresh from the server. A switch starts from
/// loading, so another company's staff are never shown (P03).
@Riverpod(retry: _noRetry)
Future<List<StaffUser>> staffUsers(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedStaffUsers();
  return ref
      .read(staffUserRepositoryProvider)
      .load(companyId: workspace.companyId);
}

/// The company's active branches, to assign a staff member to one.
@Riverpod(retry: _noRetry)
Future<List<BranchWorkspace>> staffBranches(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedStaffUsers();
  final directory = await ref.read(workspaceRepositoryProvider).loadBranches();
  return directory.branches;
}
