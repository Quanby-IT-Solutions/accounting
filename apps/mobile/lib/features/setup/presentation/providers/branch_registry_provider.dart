import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'branch_registry_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The current workspace's branches and series, fresh from the server. A
/// switch starts from loading, so another company's branches are never shown
/// (P03).
@Riverpod(retry: _noRetry)
Future<BranchRegistry> branchRegistry(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedBranchRegistry();
  return ref.read(branchRegistryRepositoryProvider).load();
}
