// Shared setup for the admin screen tests (RON-320, RON-321, RON-322): a
// fake server, the session's admin flags and a screen pump.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

const adminWorkspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

Access adminAccess({
  bool platform = false,
  bool firm = false,
  bool reviewer = false,
}) {
  final facts = AccessFacts(
    allowedRoutes: const {'/dashboard'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: firm,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
    isPlatformAdmin: platform,
    canReviewOnboarding: reviewer,
  );
  return Access(facts, computeCapabilities(facts));
}

class AdminServer implements HttpClientAdapter {
  AdminServer(this.answer);

  /// The JSON (or bytes) for a request; `null` for a 404.
  final Object? Function(RequestOptions options) answer;

  final requests = <RequestOptions>[];

  /// The next writes' statuses; `null` is a lost answer. Empty means 200.
  final writeAnswers = <int?>[];

  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    var status = 200;
    if (options.method != 'GET' && writeAnswers.isNotEmpty) {
      final next = writeAnswers.removeAt(0);
      if (next == null) {
        throw DioException.connectionError(
          requestOptions: options,
          reason: 'lost',
        );
      }
      status = next;
    }
    final data = status >= 300
        ? {'message': 'Server words https://example.invalid/x'}
        : answer(options);
    if (data == null) status = 404;
    if (data is Uint8List) {
      return ResponseBody.fromBytes(
        data,
        status,
        headers: {
          Headers.contentTypeHeader: ['application/octet-stream'],
        },
      );
    }
    return ResponseBody.fromString(
      jsonEncode(data),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Future<ProviderContainer> pumpAdmin(
  WidgetTester tester,
  AdminServer server,
  Widget screen, {
  required Access access,
  Size size = const Size(800, 2400),
  double textScale = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server
          ..interceptors.add(IdempotencyInterceptor()),
      ),
      accessProvider.overrideWith((ref) async => access),
      currentWorkspaceProvider.overrideWithValue(adminWorkspace),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(home: Scaffold(body: screen)),
    ),
  );
  await settleAdmin(tester);
  return container;
}

/// Lets the fake server answer and the screen catch up.
Future<void> settleAdmin(WidgetTester tester) async {
  for (var i = 0; i < 2; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 30)),
    );
    await tester.pumpAndSettle();
  }
}

/// Scrolls to [finder], taps it and waits for the answers.
Future<void> tapAdmin(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pump();
  await settleAdmin(tester);
}
