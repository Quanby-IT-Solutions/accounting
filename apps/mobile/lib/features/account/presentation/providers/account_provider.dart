import 'dart:typed_data';

import 'package:mobile/features/account/data/account_image.dart';
import 'package:mobile/features/account/data/account_profile.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'account_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The signed-in user's own profile. Read again for a new workspace; nothing
/// is cached on the device.
@Riverpod(retry: _noRetry)
Future<AccountProfile> accountProfile(Ref ref) {
  ref.watch(currentWorkspaceProvider);
  final user = ref.watch(currentUserProvider)?.id;
  if (user == null) throw const MalformedAccountAnswer();
  return ref.read(accountRepositoryProvider).load(user);
}

/// The signed-in user's own saved signature.
@Riverpod(retry: _noRetry)
Future<String?> accountSignature(Ref ref) {
  ref.watch(currentWorkspaceProvider);
  final user = ref.watch(currentUserProvider)?.id;
  if (user == null) throw const MalformedAccountAnswer();
  return ref.read(accountRepositoryProvider).signature(user);
}

/// The bytes to preview a saved avatar or signature, or `null` for a value
/// the app does not load.
@Riverpod(retry: _noRetry)
Future<Uint8List?> accountImageBytes(Ref ref, String value) async {
  ref.watch(currentWorkspaceProvider);
  final inline = inlineImageBytes(value);
  if (inline != null) return inline;
  final key = uploadedFileKey(value);
  if (key == null) return null;
  return Uint8List.fromList(
    await ref.read(accountRepositoryProvider).file(key),
  );
}
