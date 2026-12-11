import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';

class _FailingRepository implements AuthRepository {
  int calls = 0;

  @override
  Future<SessionModel?> getSession() async {
    calls++;
    throw const SessionCheckFailed();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A failed launch session check reaches the startup screen's Retry at once
/// (P01). Riverpod 3's automatic retry would keep it loading for about 45
/// seconds of backoff instead.
void main() {
  test('a failed session check is reported at once, not retried', () async {
    final repository = _FailingRepository();
    final container = ProviderContainer(
      overrides: [authRepositoryProvider.overrideWithValue(repository)],
    );
    addTearDown(container.dispose);

    await expectLater(
      container.read(authStateProvider.future),
      throwsA(isA<SessionCheckFailed>()),
    );
    final state = container.read(authStateProvider);
    expect(state.isLoading, isFalse);
    expect(state.error, isA<SessionCheckFailed>());
    expect(sessionAnswered(state), isFalse);

    await Future<void>.delayed(const Duration(milliseconds: 500));
    expect(repository.calls, 1);
  });
}
