import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'customers_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The current workspace's customers, fresh from the server. A switch starts
/// from loading, so another company's customers are never shown (P03).
@Riverpod(retry: _noRetry)
Future<List<Customer>> customers(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedCustomers();
  return ref.read(customersRepositoryProvider).load();
}
