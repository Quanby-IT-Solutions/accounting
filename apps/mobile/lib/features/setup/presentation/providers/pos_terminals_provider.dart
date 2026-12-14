import 'package:mobile/features/setup/data/pos_terminals.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'pos_terminals_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The current workspace's terminals and branches, fresh from the server. A
/// switch starts from loading, so another company's terminals are never shown
/// (P03).
@Riverpod(retry: _noRetry)
Future<TerminalRegistry> terminalRegistry(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedTerminals();
  return ref.read(terminalRepositoryProvider).load();
}
