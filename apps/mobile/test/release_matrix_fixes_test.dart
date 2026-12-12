// REL-4: the two defects the release matrix found, fixed at the source.
import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/data/workspace_rules.dart';

/// The Nest error envelope `FreshActorGuard` answers with.
Map<String, Object?> _nest(String message) => {
  'success': false,
  'error': {'code': 'FORBIDDEN', 'message': message},
  'timestamp': '2026-12-12T08:31:21.603Z',
};

class _SlowSignOut implements AuthRepository {
  final release = Completer<void>();
  int signOuts = 0;

  @override
  Future<SessionModel?> getSession() async => null;

  @override
  Future<void> signOut() async {
    signOuts++;
    await release.future;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  group('Access / revoked assignment: a guard refusal re-resolves the '
      'workspace', () {
    test('the message nested in the Nest envelope is read', () {
      for (final message in [
        'This account is limited to its assigned branch.',
        'Workspace changed. Reload before continuing.',
        'Select a valid branch workspace.',
      ]) {
        expect(
          isWorkspaceRejection(403, _nest(message)),
          isTrue,
          reason: message,
        );
      }
    });

    test('other nested 403s keep the workspace', () {
      expect(
        isWorkspaceRejection(
          403,
          _nest(
            'This action\'s workspace page is not enabled for your account',
          ),
        ),
        isFalse,
      );
      expect(
        isWorkspaceRejection(409, _nest('Workspace changed. Reload.')),
        isFalse,
      );
      expect(
        isWorkspaceRejection(403, {'error': 'Workspace changed'}),
        isFalse,
      );
    });
  });

  group(
    'Session / logout: signing out survives the provider being disposed',
    () {
      test('the backend sign-out still runs, and nothing is set on a disposed '
          'provider', () async {
        final repository = _SlowSignOut();
        final container = ProviderContainer(
          overrides: [authRepositoryProvider.overrideWithValue(repository)],
        );
        final subscription = container.listen(authStateProvider, (_, _) {});
        await container.read(authStateProvider.future);
        final signingOut = container.read(authStateProvider.notifier).signOut();
        await Future<void>.delayed(Duration.zero);
        expect(repository.signOuts, 1);

        subscription.close();
        container.dispose();
        repository.release.complete();
        await expectLater(signingOut, completes);
      });
    },
  );
}
