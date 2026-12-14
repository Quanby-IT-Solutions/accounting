import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/security/data/security_repository.dart';

/// The server answered that the session is over.
class SessionEnded implements Exception {
  const SessionEnded();
}

/// The current user's session and two-factor state. Invalidate it to re-check
/// the session after a change. No automatic retry: a failed check shows its
/// state with Retry (P01).
final securityOverviewProvider = FutureProvider.autoDispose<SecurityOverview>((
  ref,
) async {
  // A different user never sees the previous one's state (P03).
  ref.watch(currentUserProvider.select((user) => user?.id));
  final overview = await ref.watch(securityRepositoryProvider).loadOverview();
  if (overview == null) throw const SessionEnded();
  return overview;
}, retry: (_, _) => null);
