// Release 2 QA (F4): editing the tax code clears its duplicate-code error.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

const _dup = 'This code already exists in your company';

class _Server implements HttpClientAdapter {
  int writes = 0;

  ResponseBody _json(Object? body, {int status = 200}) =>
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
    if (options.method == 'GET') return _json({'records': []});
    writes++;
    return _json({
      'error': {
        'message': _dup,
        'details': {'field': 'code'},
      },
    }, status: 409);
  }

  @override
  void close({bool force = false}) {}
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

void main() {
  testWidgets('the duplicate-code error clears once the code is edited', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final server = _Server();
    const facts = AccessFacts(
      allowedRoutes: {'/accounting/tax-configuration'},
      isReadOnlyWorkspace: false,
      isFirmAdmin: false,
      isAdmin: true,
      workspaceRole: null,
      isClientWorkspace: false,
      hasWorkspace: true,
      concreteBranch: true,
    );
    final c = ProviderContainer(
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
    addTearDown(c.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: const MaterialApp(home: Scaffold(body: TaxFormScreen())),
      ),
    );
    await tester.pumpAndSettle();

    // RON-409: the web's label, and the name is filled in.
    final code = find.widgetWithText(TextFormField, 'Tax Code');
    await tester.enterText(code, 'VAT12');
    final save = find.widgetWithText(FilledButton, 'Add tax code');
    await tester.ensureVisible(save);
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(server.writes, 1);
    expect(find.text(_dup), findsOneWidget);

    await tester.enterText(code, 'QAT1');
    // RON-409: the help text fades back in where the error was.
    await tester.pumpAndSettle();
    expect(find.text(_dup), findsNothing);
  });
}
