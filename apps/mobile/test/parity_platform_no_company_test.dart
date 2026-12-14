// A platform administrator with no company reaches the web's account-level
// screens with no workspace and no workspace headers; nobody else changes.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/workspace/data/platform_account.dart';
import 'package:mobile/features/workspace/data/workspace_repository.dart';

class _Session implements HttpClientAdapter {
  _Session(this.user, {this.status = 200});

  final Map<String, Object?> user;
  final int status;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async => ResponseBody.fromString(
    jsonEncode({'user': user}),
    status,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );

  @override
  void close({bool force = false}) {}
}

Future<PlatformAccount?> _load(Map<String, Object?> user, {int status = 200}) =>
    PlatformAccountRepository(
      Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = _Session(user, status: status),
    ).load();

String? _to(String location, {bool platformOnly = true, bool ready = false}) =>
    appRedirect(
      location: location,
      sessionChecked: true,
      authenticated: true,
      workspaceReady: ready,
      platformOnly: platformOnly,
    );

void main() {
  test('only the server flag makes a platform account; a bad network is '
      'retryable', () async {
    expect(await _load({'isAdmin': true, 'role': 'super_administrator'}), null);
    expect(await _load({'isPlatformAdmin': true}), (
      canReviewOnboarding: false,
    ));
    await expectLater(
      _load({}, status: 503),
      throwsA(isA<WorkspaceLoadFailed>()),
    );
  });

  test('the router keeps that account on the platform screens', () {
    for (final location in [
      AppRoutes.startup,
      AppRoutes.login,
      AppRoutes.workspace,
      AppRoutes.home,
      '/invoices',
      '/more/client-workspaces',
    ]) {
      expect(_to(location), AppRoutes.platform, reason: location);
    }
    expect(_to(AppRoutes.platform), null);
    expect(_to('${AppRoutes.platform}/release-log'), null);
  });

  test('everyone else is sent on from the platform screens', () {
    expect(_to(AppRoutes.platform, platformOnly: false, ready: true), '/');
    expect(
      _to('${AppRoutes.platform}/release-log', platformOnly: false),
      AppRoutes.workspace,
    );
    expect(_to('/invoices', platformOnly: false, ready: true), null);
  });
}
