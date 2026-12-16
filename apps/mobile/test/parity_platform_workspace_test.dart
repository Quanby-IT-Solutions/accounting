// The workspace step and the Client Workspaces screen for a platform
// administrator with no company.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/presentation/client_workspaces_screen.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';

class _Server implements HttpClientAdapter {
  _Server({this.platform = true});

  final bool platform;
  final requests = <RequestOptions>[];
  String? active;

  ResponseBody _json(Object? body, [int status = 200]) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/get-session')) {
      return _json({
        'user': {'isPlatformAdmin': platform, 'canReviewOnboarding': true},
      });
    }
    if (path.endsWith('/client-workspaces/switch')) {
      active = (options.data as Map)['companyId'] as String;
      return _json({'companyId': active});
    }
    if (path.endsWith('/client-workspaces')) {
      return _json({
        'homeCompanyId': null,
        'activeCompanyId': active,
        'canManage': false,
        'canCreate': platform,
        'workspaces': [
          {
            'id': 'client-a',
            'name': 'Client A',
            'tradeName': null,
            'tin': '',
            'isHome': false,
            'isArchived': false,
            'onboardingFinished': false,
            'canEnter': true,
            'canManage': false,
            'canDelete': false,
          },
        ],
        'staff': <Object>[],
      });
    }
    // A new client has no branch yet.
    return _json({'message': 'A company assignment is required'}, 403);
  }

  @override
  void close({bool force = false}) {}
}

ProviderContainer _container(_Server server) {
  final interceptor = WorkspaceInterceptor();
  final c = ProviderContainer(
    overrides: [
      currentUserProvider.overrideWithValue(
        const UserModel(id: 'u1', name: 'Ana', email: 'ana@example.invalid'),
      ),
      workspaceInterceptorProvider.overrideWithValue(interceptor),
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server
          ..interceptors.add(interceptor),
      ),
    ],
  );
  addTearDown(c.dispose);
  return c;
}

void main() {
  test('resolves to no company, with no branch read and no workspace header; '
      'a client with no branch keeps the platform screens', () async {
    final server = _Server();
    final c = _container(server);
    addTearDown(c.listen(workspaceControllerProvider, (_, _) {}).close);
    final step = await c.read(workspaceControllerProvider.future) as NoCompany;
    expect(step.canReviewOnboarding, isTrue);
    expect(step.clientWithoutBranch, isFalse);
    expect(step.facts.isPlatformAdmin, isTrue);
    expect(c.read(currentWorkspaceProvider), isNull);
    expect(
      server.requests.where((r) => r.uri.path.endsWith('/branch-workspaces')),
      isEmpty,
    );

    await c
        .read(workspaceControllerProvider.notifier)
        .openClientWorkspace('client-a');
    final after = await c.read(workspaceControllerProvider.future) as NoCompany;
    expect(after.clientWithoutBranch, isTrue);
    expect(
      server.requests
          .expand((r) => r.headers.keys)
          .where((h) => h.toLowerCase().startsWith('x-workspace')),
      isEmpty,
    );
  });

  test('any other account with no company is refused as before', () async {
    final c = _container(_Server(platform: false));
    addTearDown(c.listen(workspaceControllerProvider, (_, _) {}).close);
    await expectLater(
      c.read(workspaceControllerProvider.future),
      throwsA(anything),
    );
    expect(c.read(noCompanyProvider), isNull);
  });

  testWidgets('Client Workspaces shows the list, with Add and Open', (
    tester,
  ) async {
    final server = _Server();
    tester.view.physicalSize = const Size(800, 2000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: _container(server),
        child: const MaterialApp(
          home: Scaffold(body: ClientWorkspacesScreen()),
        ),
      ),
    );
    for (var i = 0; i < 3; i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 30)),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
    }
    expect(find.text('Client A'), findsOneWidget);
    expect(find.text('Add client workspace'), findsOneWidget);
    expect(find.text('Open workspace'), findsOneWidget);
  });
}
