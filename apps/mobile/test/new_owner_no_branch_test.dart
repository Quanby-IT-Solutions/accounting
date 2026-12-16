import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';

/// A new company owner (an approved applicant) has no branch yet. As on the
/// web, they open their company to set it up and create the first branch.
class _Stub implements HttpClientAdapter {
  _Stub(this.handler);

  Future<ResponseBody> Function(RequestOptions options) handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => handler(options);

  @override
  void close({bool force = false}) {}
}

ResponseBody _json(Object? body, {int status = 200}) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

Map<String, dynamic> _ownCompany() => {
  'canSelectClients': false,
  'homeCompanyId': 'home',
  'activeCompanyId': 'home',
  'selectorPolicy': {
    'visible': false,
    'mode': 'hidden',
    'activeClientCount': 0,
  },
  'firm': null,
  'workspaces': [
    {
      'id': 'home',
      'name': 'Sample',
      'tradeName': null,
      'isHome': true,
      'isArchived': false,
      'canEnter': true,
    },
  ],
};

Map<String, dynamic> _noBranches({required bool isAdmin}) => {
  'companyId': 'home',
  'isAdmin': isAdmin,
  'assignedBranchId': null,
  'branches': <Map<String, dynamic>>[],
};

const _user = UserModel(id: 'u1', name: 'Owner', email: 'o@example.test');

void main() {
  late _Stub adapter;
  late WorkspaceInterceptor interceptor;
  late Dio dio;

  ProviderContainer container() {
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(dio),
        workspaceInterceptorProvider.overrideWithValue(interceptor),
        currentUserProvider.overrideWithValue(_user),
      ],
    );
    addTearDown(c.dispose);
    return c;
  }

  setUp(() {
    interceptor = WorkspaceInterceptor();
    adapter = _Stub((_) async => _json({}, status: 404));
    dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = adapter
      ..interceptors.add(interceptor);
  });

  test(
    'an administrator of a company with no branch opens it for setup',
    () async {
      adapter.handler = (options) async =>
          options.uri.path.endsWith('/client-workspaces')
          ? _json(_ownCompany())
          : _json(_noBranches(isAdmin: true));
      final step = await container().read(workspaceControllerProvider.future);
      expect(step, isA<WorkspaceReady>());
      final workspace = (step as WorkspaceReady).workspace;
      expect(workspace.companyId, 'home');
      // No branch to issue from (P04): reporting context only.
      expect(workspace.branchId, isNull);
      expect(workspace.branchName, 'All branches');
      // After creating the first branch they switch to it.
      expect(workspace.canSwitchBranch, isTrue);
    },
  );

  test('staff with no assigned branch still cannot open a workspace', () async {
    adapter.handler = (options) async =>
        options.uri.path.endsWith('/client-workspaces')
        ? _json(_ownCompany())
        : _json(_noBranches(isAdmin: false));
    final c = container();
    await expectLater(
      c.read(workspaceControllerProvider.future),
      throwsA(isA<WorkspaceUnavailable>()),
    );
  });
}
