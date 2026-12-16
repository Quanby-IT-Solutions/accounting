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
  // Kept for the Account screen (RON-381). A check with no answer leaves the
  // state unknown: it may have just been changed.
  final known = ref.read(twoFactorStateProvider.notifier);
  try {
    final overview = await ref.watch(securityRepositoryProvider).loadOverview();
    if (overview == null) throw const SessionEnded();
    if (ref.mounted) known.note(overview.twoFactorEnabled);
    return overview;
  } on Object {
    if (ref.mounted) known.note(null);
    rethrow;
  }
}, retry: (_, _) => null);

/// Whether email two-factor is on, as the server last said it: in the
/// session, then in the Security screen's checks. Null when it is not known.
/// It asks the server nothing itself (RON-381).
final twoFactorStateProvider = NotifierProvider<TwoFactorState, bool?>(
  TwoFactorState.new,
);

class TwoFactorState extends Notifier<bool?> {
  @override
  bool? build() {
    // Another user, or a new session answer, starts over (P03).
    final (_, isOn) = ref.watch(
      currentUserProvider.select((u) => (u?.id, u?.twoFactorEnabled)),
    );
    return isOn;
  }

  void note(bool? isOn) => state = isOn;
}
