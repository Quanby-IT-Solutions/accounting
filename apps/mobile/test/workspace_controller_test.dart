import 'dart:async';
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

/// Answers requests from [handler] and records each one.
class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  Future<ResponseBody> Function(RequestOptions options) handler;
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final answer = handler(options);
    if (cancelFuture == null) return answer;
    return Future.any([
      answer,
      cancelFuture.then<ResponseBody>(
        (_) => throw DioException.requestCancelled(
          requestOptions: options,
          reason: 'cancelled',
        ),
      ),
    ]);
  }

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

Map<String, dynamic> _company(String id, {bool isHome = false}) => {
  'id': id,
  'name': 'Company $id',
  'tradeName': id == 'firm' ? 'The Firm' : null,
  'isHome': isHome,
  'isArchived': false,
  'canEnter': true,
};

Map<String, dynamic> _staffCompanies() => {
  'canSelectClients': false,
  'homeCompanyId': 'home',
  'activeCompanyId': 'home',
  'selectorPolicy': {
    'visible': false,
    'mode': 'hidden',
    'activeClientCount': 0,
  },
  'firm': null,
  'workspaces': [_company('home', isHome: true)],
};

Map<String, dynamic> _firmCompanies() => {
  'canSelectClients': true,
  'homeCompanyId': 'firm',
  'activeCompanyId': null,
  'selectorPolicy': {
    'visible': true,
    'mode': 'firm_admin',
    'activeClientCount': 1,
  },
  'firm': {'id': 'firm', 'name': 'The Firm', 'enabled': true},
  'workspaces': [_company('firm', isHome: true), _company('client')],
};

Map<String, dynamic> _branches(
  String companyId, {
  bool isAdmin = false,
  int? assigned,
  List<int> ids = const [3],
}) => {
  'companyId': companyId,
  'isAdmin': isAdmin,
  'assignedBranchId': assigned,
  'branches': [
    for (final id in ids)
      {
        'id': id,
        'name': 'Branch $id',
        'code': id.toString().padLeft(5, '0'),
        'isHeadOffice': id == ids.first,
      },
  ],
};

const _user = UserModel(id: 'u1', name: 'User', email: 'u@example.test');

void main() {
  late _StubAdapter adapter;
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
    adapter = _StubAdapter((_) async => _json({}, status: 404));
    dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = adapter
      ..interceptors.add(interceptor);
  });

  Future<WorkspaceStep> settle(ProviderContainer c) =>
      c.read(workspaceControllerProvider.future);

  test(
    'staff open their home company and assigned branch, no switch',
    () async {
      adapter.handler = (options) async =>
          options.uri.path.endsWith('/client-workspaces')
          ? _json(_staffCompanies())
          : _json(_branches('home', assigned: 3));
      final c = container();
      final step = await settle(c);
      expect(step, isA<WorkspaceReady>());
      final workspace = (step as WorkspaceReady).workspace;
      expect(workspace.companyId, 'home');
      expect(workspace.branchId, 3);
      expect(workspace.canSwitch, isFalse);
      expect(adapter.requests.map((r) => r.uri.path), [
        '/api/v1/client-workspaces',
        '/api/v1/branch-workspaces',
      ]);
    },
  );

  test('a firm administrator picks the company, then the branch', () async {
    adapter.handler = (options) async {
      final path = options.uri.path;
      if (path.endsWith('/client-workspaces')) return _json(_firmCompanies());
      if (path.endsWith('/switch')) {
        expect(options.data, {'companyId': 'client'});
        return _json({'companyId': 'client', 'redirectTo': '/dashboard'});
      }
      return _json(_branches('client', isAdmin: true, ids: [7, 8]));
    };
    final c = container();
    final first = await settle(c);
    expect(first, isA<ChooseCompany>());
    expect((first as ChooseCompany).companies.map((x) => x.id), [
      'firm',
      'client',
    ]);

    await c.read(workspaceControllerProvider.notifier).chooseCompany('client');
    final branchStep = c.read(workspaceControllerProvider).value;
    expect(branchStep, isA<ChooseBranch>());
    expect((branchStep as ChooseBranch).preselected, 7);
    expect(branchStep.offersAllBranches, isTrue);

    c.read(workspaceControllerProvider.notifier).chooseBranch(8);
    final workspace = c.read(currentWorkspaceProvider)!;
    expect(workspace.companyId, 'client');
    expect(workspace.branchId, 8);
    expect(workspace.canSwitchCompany, isTrue);
  });

  test('a company or branch the server did not offer is ignored', () async {
    adapter.handler = (options) async =>
        options.uri.path.endsWith('/client-workspaces')
        ? _json(_firmCompanies())
        : _json(_branches('firm', isAdmin: true, ids: [7, 8]));
    final c = container();
    await settle(c);
    await c.read(workspaceControllerProvider.notifier).chooseCompany('typed');
    expect(c.read(workspaceControllerProvider).value, isA<ChooseCompany>());
    expect(
      adapter.requests.where((r) => r.uri.path.endsWith('/switch')),
      isEmpty,
    );
  });

  test('a switch answer for another company is unverified', () async {
    adapter.handler = (options) async {
      final path = options.uri.path;
      if (path.endsWith('/client-workspaces')) return _json(_firmCompanies());
      return _json({'companyId': 'firm', 'redirectTo': '/dashboard'});
    };
    final c = container();
    await settle(c);
    await c.read(workspaceControllerProvider.notifier).chooseCompany('client');
    expect(
      c.read(workspaceControllerProvider).error,
      isA<WorkspaceUnverified>(),
    );
    expect(c.read(currentWorkspaceProvider), isNull);
  });

  group('headers (P02)', () {
    test('protected calls carry the resolved workspace only', () async {
      adapter.handler = (options) async =>
          options.uri.path.endsWith('/client-workspaces')
          ? _json(_staffCompanies())
          : _json(_branches('home', assigned: 3));
      final c = container();
      await settle(c);
      // Directory loads ran before any workspace existed.
      expect(
        adapter.requests.first.headers.keys,
        isNot(contains(workspaceCompanyHeader)),
      );

      adapter.handler = (_) async => _json({'ok': true});
      await dio.get<Object?>(
        '/v1/invoices',
        options: Options(
          headers: {
            'X-Workspace-Company-Id': 'typed',
            workspaceBranchHeader: '999',
          },
        ),
      );
      final sent = adapter.requests.last.headers;
      expect(sent[workspaceUserHeader], 'u1');
      expect(sent[workspaceCompanyHeader], 'home');
      expect(sent[workspaceBranchHeader], '3');
      expect(
        sent.keys.where((k) => k.toLowerCase() == 'x-workspace-company-id'),
        [workspaceCompanyHeader],
      );
    });

    test(
      'auth calls carry none; workspace directories carry no branch',
      () async {
        interceptor.bind(
          const WorkspaceHeaders(userId: 'u1', companyId: 'c1', branch: '3'),
        );
        adapter.handler = (_) async => _json({});
        await dio.get<Object?>('/v1/auth/get-session');
        expect(
          adapter.requests.last.headers.keys.where(
            (k) => k.startsWith('x-workspace'),
          ),
          isEmpty,
        );
        await dio.get<Object?>('/v1/branch-workspaces');
        expect(adapter.requests.last.headers[workspaceCompanyHeader], 'c1');
        expect(
          adapter.requests.last.headers.containsKey(workspaceBranchHeader),
          isFalse,
        );
      },
    );
  });

  group('switch and rejection (P03)', () {
    test(
      'a switch cancels in-flight requests and drops the workspace',
      () async {
        adapter.handler = (options) async =>
            options.uri.path.endsWith('/client-workspaces')
            ? _json(_firmCompanies())
            : _json(_branches('firm', isAdmin: true, ids: [7]));
        final c = container();
        await settle(c);
        await c
            .read(workspaceControllerProvider.notifier)
            .chooseCompany('firm');
        expect(c.read(currentWorkspaceProvider)?.branchId, 7);

        final never = Completer<ResponseBody>();
        adapter.handler = (options) => options.uri.path.endsWith('/slow')
            ? never.future
            : (options.uri.path.endsWith('/client-workspaces')
                  ? Future.value(_json(_firmCompanies()))
                  : Future.value(_json(_branches('firm', isAdmin: true))));
        final slow = dio.get<Object?>('/v1/slow');
        // Wait until the request is in flight at the adapter.
        while (!adapter.requests.any((r) => r.uri.path.endsWith('/slow'))) {
          await Future<void>.delayed(Duration.zero);
        }

        c.read(workspaceControllerProvider.notifier).switchWorkspace();
        await expectLater(
          slow,
          throwsA(
            isA<DioException>().having(
              (e) => e.type,
              'type',
              DioExceptionType.cancel,
            ),
          ),
        );
        expect(c.read(currentWorkspaceProvider), isNull);
        expect(interceptor.headers, isNull);
        expect(await settle(c), isA<ChooseCompany>());
      },
    );

    test('a workspace 403 clears it and returns to selection', () async {
      adapter.handler = (options) async =>
          options.uri.path.endsWith('/client-workspaces')
          ? _json(_staffCompanies())
          : _json(_branches('home', assigned: 3));
      final c = container();
      await settle(c);
      expect(c.read(currentWorkspaceProvider), isNotNull);

      adapter.handler = (options) async {
        final path = options.uri.path;
        if (path.endsWith('/client-workspaces')) {
          return _json(_staffCompanies());
        }
        if (path.endsWith('/branch-workspaces')) {
          return _json(_branches('home', assigned: 3));
        }
        return _json({
          'statusCode': 403,
          'message': 'Workspace changed. Reload before continuing.',
        }, status: 403);
      };
      await expectLater(
        dio.get<Object?>('/v1/invoices'),
        throwsA(isA<DioException>()),
      );
      expect(interceptor.headers, isNull);
      expect(c.read(currentWorkspaceProvider), isNull);

      // Back to selection, even with a single choice, with the notice.
      final step = await settle(c);
      expect(step, isA<ChooseBranch>());
      expect((step as ChooseBranch).rejected, isTrue);
      expect(step.preselected, 3);
      c.read(workspaceControllerProvider.notifier).chooseBranch(3);
      expect(c.read(currentWorkspaceProvider)?.branchId, 3);
    });

    test('a page-grant 403 keeps the workspace', () async {
      adapter.handler = (options) async =>
          options.uri.path.endsWith('/client-workspaces')
          ? _json(_staffCompanies())
          : _json(_branches('home', assigned: 3));
      final c = container();
      await settle(c);
      adapter.handler = (_) async =>
          _json({'message': 'Page access is required'}, status: 403);
      await expectLater(
        dio.get<Object?>('/v1/invoices'),
        throwsA(isA<DioException>()),
      );
      expect(c.read(currentWorkspaceProvider)?.branchId, 3);
    });
  });

  group('load failures (P01)', () {
    test('a timeout is a retryable failure, not a denial', () async {
      adapter.handler = (options) async => throw DioException.connectionTimeout(
        timeout: const Duration(seconds: 10),
        requestOptions: options,
      );
      final c = container();
      await expectLater(settle(c), throwsA(anything));
      expect(
        c.read(workspaceControllerProvider).error,
        isNot(isA<WorkspaceUnavailable>()),
      );

      adapter.handler = (options) async =>
          options.uri.path.endsWith('/client-workspaces')
          ? _json(_staffCompanies())
          : _json(_branches('home', assigned: 3));
      c.read(workspaceControllerProvider.notifier).retry();
      expect(await settle(c), isA<WorkspaceReady>());
    });

    test('a 403 on the branch list is unavailable', () async {
      adapter.handler = (options) async =>
          options.uri.path.endsWith('/client-workspaces')
          ? _json(_staffCompanies())
          : _json({'message': 'A company assignment is required'}, status: 403);
      final c = container();
      await expectLater(settle(c), throwsA(isA<WorkspaceUnavailable>()));
    });
  });
}
