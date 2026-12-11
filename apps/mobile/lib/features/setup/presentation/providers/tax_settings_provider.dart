import 'package:mobile/features/setup/data/tax_settings.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'tax_settings_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The current workspace's tax configurations, fresh from the server. A
/// switch starts from loading, so another company's codes are never shown
/// (P03).
@Riverpod(retry: _noRetry)
Future<List<TaxConfiguration>> taxSettings(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedTaxSettings();
  return ref.read(taxSettingsRepositoryProvider).load();
}
