// SET-9: the temporary password and the idempotency key.
import 'dart:convert';
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/presentation/screens/staff_user_form_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// Loses the answer to every write.
class _Server implements HttpClientAdapter {
  final writes = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (options.method != 'GET') {
      writes.add(options);
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'lost',
      );
    }
    return ResponseBody.fromString(
      jsonEncode({
        'companyId': 'c1',
        'isAdmin': true,
        'assignedBranchId': null,
        'branches': [
          {'id': 1, 'name': 'Head Office', 'code': 'HO', 'isHeadOffice': true},
        ],
      }),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

String _password() => 'Aa1!-${Random.secure().nextInt(1 << 32)}-temporary';

void main() {
  testWidgets('the same password reuses the key; a new one does not', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final server = _Server();
    final facts = AccessFacts(
      allowedRoutes: {'/accounting/user-management'},
      isReadOnlyWorkspace: false,
      isFirmAdmin: false,
      isAdmin: true,
      workspaceRole: null,
      isClientWorkspace: false,
      hasWorkspace: true,
      concreteBranch: true,
    );
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        accessProvider.overrideWith(
          (ref) async => Access(facts, computeCapabilities(facts)),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentWorkspaceProvider.overrideWithValue(
          const Workspace(
            userId: 'u1',
            companyId: 'c1',
            companyName: 'Example',
            branchId: 1,
            branchName: 'Head Office',
            canSwitchCompany: false,
            canSwitchBranch: false,
          ),
        ),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: const MaterialApp(home: StaffUserFormScreen()),
      ),
    );
    await tester.pumpAndSettle();

    Finder field(String key) => find.byKey(ValueKey(key));
    Future<void> tap(Finder finder) async {
      await tester.ensureVisible(finder);
      await tester.tap(finder);
      await tester.pumpAndSettle();
    }

    await tester.enterText(field('email'), 'new@example.com');
    await tester.enterText(field('name'), 'New Person');
    await tester.enterText(field('password'), _password());
    await tap(field('branch'));
    await tap(find.text('HO · Head Office').last);
    await tap(find.text('Create user'));
    await tap(find.text('Create user'));
    await tester.enterText(field('password'), _password());
    await tap(find.text('Create user'));

    final keys = [
      for (final write in server.writes) write.headers['Idempotency-Key'],
    ];
    expect(keys, hasLength(3));
    expect(keys[1], keys[0]);
    expect(keys[2], isNot(keys[1]));
  });
}
