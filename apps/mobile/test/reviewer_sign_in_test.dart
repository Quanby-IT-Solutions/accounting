// RON-368: a dedicated reviewer who has just signed in. The sign-in answer
// does not name them; the session check does.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';

/// Refuses every call, as the server does for a reviewer's workspace.
class _Refusing implements HttpClientAdapter {
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return ResponseBody.fromString(
      jsonEncode({'message': 'Forbidden'}),
      403,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// The signed-in session, and what the session check [answers].
class _Auth extends AuthState {
  _Auth(this.answers);

  final UserModel? Function() answers;
  int refreshes = 0;

  @override
  Future<SessionModel?> build() async => _session(_signedIn);

  @override
  Future<bool> refreshSession() async {
    refreshes++;
    final user = answers();
    if (user == null) throw const SessionCheckFailed();
    state = AsyncData(_session(user));
    return true;
  }
}

SessionModel _session(UserModel user) => SessionModel(
  session: const SessionData(token: 't'),
  user: user,
);

const _signedIn = UserModel(
  id: 'r1',
  name: 'Sample Reviewer',
  email: 'reviewer@example.test',
);

void main() {
  Future<(_Auth, _Refusing, AsyncValue<WorkspaceStep>)> resolve(
    UserModel? Function() answers,
  ) async {
    final auth = _Auth(answers);
    final server = _Refusing();
    final interceptor = WorkspaceInterceptor();
    final container = ProviderContainer(
      overrides: [
        authStateProvider.overrideWith(() => auth),
        workspaceInterceptorProvider.overrideWithValue(interceptor),
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(interceptor),
        ),
      ],
    );
    addTearDown(container.dispose);
    await container.read(authStateProvider.future);
    container.listen(workspaceControllerProvider, (_, _) {});
    for (var i = 0; i < 20; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 5));
    }
    return (auth, server, container.read(workspaceControllerProvider));
  }

  test('a refused reviewer is recognised without a relaunch', () async {
    final (auth, server, step) = await resolve(
      () => _signedIn.copyWith(isOnboardingAdmin: true),
    );
    expect(step.isLoading, isFalse);
    expect(step.value, isA<NoWorkspace>());
    expect(auth.refreshes, 1);
    expect(
      server.requests.expand((r) => r.headers.keys),
      isNot(contains(startsWith('x-workspace-'))),
    );
  });

  test('anyone else still sees the refusal, checked once', () async {
    final (auth, server, step) = await resolve(() => _signedIn);
    expect(step.isLoading, isFalse);
    expect(step.error, isA<WorkspaceUnavailable>());
    expect(auth.refreshes, 1);
    expect(server.requests, hasLength(1));
  });

  test('no answer from the session check keeps the refusal', () async {
    final (_, _, step) = await resolve(() => null);
    expect(step.error, isA<WorkspaceUnavailable>());
  });
}
