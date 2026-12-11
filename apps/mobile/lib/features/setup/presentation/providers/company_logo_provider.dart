import 'dart:typed_data';

import 'package:mobile/features/setup/data/company_logo.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'company_logo_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The saved logo's bytes for the current workspace (SET-2). A switch starts
/// from loading, so another company's logo is never shown (P03).
@Riverpod(retry: _noRetry)
Future<Uint8List> companyLogoBytes(Ref ref, String key) {
  ref.watch(currentWorkspaceProvider);
  return ref.read(companyLogoRepositoryProvider).download(key);
}
