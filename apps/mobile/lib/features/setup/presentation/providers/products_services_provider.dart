import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'products_services_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The current workspace's catalog, fresh from the server. A switch starts
/// from loading, so another company's items are never shown (P03).
@Riverpod(retry: _noRetry)
Future<Catalog> catalog(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedCatalog();
  return ref.read(catalogRepositoryProvider).load();
}
