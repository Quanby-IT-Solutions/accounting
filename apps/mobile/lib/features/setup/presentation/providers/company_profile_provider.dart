import 'package:mobile/features/setup/data/company_profile.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'company_profile_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The saved Company Profile for the current workspace. A switch starts from
/// loading, so another company's values are never shown (P03, RF-2).
@Riverpod(retry: _noRetry)
Future<CompanyProfile> companyProfile(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedCompanyProfile();
  return ref.read(companyProfileRepositoryProvider).load();
}
