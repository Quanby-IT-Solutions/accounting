// REL-8: a build below the server's minimum version sees only the update
// screen. REL-7: the app tells the server its version and platform.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/core/app_info/app_version.dart';
import 'package:mobile/core/app_info/mobile_app_info.dart';
import 'package:mobile/core/app_info/update_required.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/services/api/app_version_interceptor.dart';

const _android = InstalledApp(
  version: '1.0.0',
  build: '1',
  platform: 'android',
);
const _ios = InstalledApp(version: '1.0.0', build: '1', platform: 'ios');
const _other = InstalledApp(version: '1.0.0', build: '1', platform: 'other');

Map<String, Object?> _info({String? android, String? ios}) => {
  'softwareName': 'Registered Software',
  'softwareVersion': '1.0.0',
  'softwareVersionLabel': 'Version 1',
  'minVersion': {'android': android, 'ios': ios},
};

Map<String, Object?> _refusal(Object? minimum) => {
  'success': false,
  'error': {
    'code': 'APP_UPDATE_REQUIRED',
    'message': 'This version of the app is no longer supported.',
    'details': {'platform': 'android', 'minimumVersion': minimum},
  },
  'timestamp': '2026-12-13T00:00:00.000Z',
};

/// Answers every request with [status] and [body], or with no connection.
class _Server implements HttpClientAdapter {
  _Server({this.status = 200, this.body, this.offline = false});

  int status;
  Object? body;
  bool offline;
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Dio _dio(_Server server, {AppUpdateGate? gate}) {
  final dio = Dio(BaseOptions(baseUrl: 'https://api.example.test/api'))
    ..httpClientAdapter = server;
  if (gate != null) dio.interceptors.add(AppVersionInterceptor(gate));
  return dio;
}

AppUpdateGate _gate(InstalledApp? installed, {Dio? dio}) {
  final gate = AppUpdateGate();
  if (installed != null) gate.attach(installed: installed, dio: dio);
  return gate;
}

Future<void> _pumpGate(
  WidgetTester tester,
  AppUpdateGate gate, {
  OpenStore? openStore,
  Size size = const Size(390, 844),
  double scale = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(
          context,
        ).copyWith(textScaler: TextScaler.linear(scale)),
        child: UpdateRequiredGate(
          gate: gate,
          openStore: openStore ?? (_) async => true,
          child: child!,
        ),
      ),
      home: const Scaffold(body: Text('the app')),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('version rules (the server\'s)', () {
    test('x.y.z only, with any +build dropped', () {
      expect(parseAppVersion('1.0.0'), [1, 0, 0]);
      expect(parseAppVersion('1.10.3+42'), [1, 10, 3]);
      expect(parseAppVersion(' 2.0.1 '), [2, 0, 1]);
      for (final bad in [
        null,
        '',
        '1.0',
        '1.0.0.0',
        'v1.0.0',
        '1.0.x',
        '1.0.0-beta',
      ]) {
        expect(parseAppVersion(bad), isNull, reason: '$bad');
      }
    });

    test('versions compare as numbers, not as text', () {
      expect(isOlderThan('1.9.0', '1.10.0'), isTrue);
      expect(isOlderThan('1.10.0', '1.9.0'), isFalse);
      expect(isOlderThan('1.0.0', '1.0.1'), isTrue);
      expect(isOlderThan('1.0.1', '1.0.1'), isFalse);
      expect(isOlderThan('2.0.0', '1.9.9'), isFalse);
      expect(isOlderThan('1.0.0+7', '1.0.1'), isTrue);
    });

    test('an unreadable version is older; an unreadable minimum blocks '
        'nothing', () {
      expect(isOlderThan(null, '1.0.0'), isTrue);
      expect(isOlderThan('dev', '1.0.0'), isTrue);
      expect(isOlderThan('1.0.0', null), isFalse);
      expect(isOlderThan('1.0.0', 'soon'), isFalse);
    });

    test('the platform is named as the server names it', () {
      expect(appPlatformName(TargetPlatform.android), 'android');
      expect(appPlatformName(TargetPlatform.iOS), 'ios');
      expect(appPlatformName(TargetPlatform.macOS), 'other');
      expect(appPlatformLabel('android'), 'Android');
      expect(appPlatformLabel('ios'), 'iOS');
      expect(appPlatformLabel('other'), 'Other');
    });

    test('the label is the version and its build', () {
      expect(_android.label, '1.0.0 (1)');
      expect(
        const InstalledApp(version: '1.2.3', build: '', platform: 'ios').label,
        '1.2.3',
      );
    });
  });

  group('the server\'s answer', () {
    test('is read with its minimums', () {
      final info = MobileAppInfo.fromJson(_info(android: '1.0.1'));
      expect(info.softwareName, 'Registered Software');
      expect(info.softwareVersion, '1.0.0');
      expect(info.softwareVersionLabel, 'Version 1');
      expect(info.minimumFor('android'), '1.0.1');
      expect(info.minimumFor('ios'), isNull);
      expect(info.minimumFor('other'), isNull);
    });

    test('anything else is malformed', () {
      final missingName = _info()..remove('softwareName');
      final badMinimum = _info(android: 'soon');
      final noMinimums = _info()..remove('minVersion');
      for (final bad in [
        null,
        'text',
        <Object?>[],
        missingName,
        badMinimum,
        noMinimums,
      ]) {
        expect(
          () => MobileAppInfo.fromJson(bad),
          throwsA(isA<MalformedAppInfo>()),
          reason: '$bad',
        );
      }
    });

    test('is asked for with a GET that is never cached', () async {
      final server = _Server(body: _info(ios: '2.0.0'));
      final info = await fetchMobileAppInfo(_dio(server));
      expect(info.minimumFor('ios'), '2.0.0');
      final request = server.requests.single;
      expect(request.method, 'GET');
      expect(request.uri.toString(), ApiConstants.mobileAppInfo);
      expect(request.uri.path, endsWith('/v1/mobile/app-info'));
      expect(request.headers['Cache-Control'], 'no-store');
      expect(request.data, isNull);
    });
  });

  group('the gate', () {
    test('an older build must update; the same or a newer one need not', () {
      final gate = _gate(_android);
      var changes = 0;
      gate.addListener(() => changes++);
      expect(gate.updateRequired, isFalse);

      gate.require('1.0.0');
      expect(gate.updateRequired, isFalse);
      gate.require('0.9.0');
      expect(gate.updateRequired, isFalse);
      expect(changes, 0);

      gate.require('1.0.1');
      expect(gate.updateRequired, isTrue);
      expect(gate.requiredVersion, '1.0.1');
      expect(changes, 1);
      // The same answer again tells nobody.
      gate.require('1.0.1');
      expect(changes, 1);
    });

    test('an unreadable minimum, an unknown build and another platform '
        'are never blocked', () {
      final gate = _gate(_android)..require('soon');
      expect(gate.updateRequired, isFalse);
      gate.require(null);
      expect(gate.updateRequired, isFalse);

      final unknown = _gate(null)..require('9.0.0');
      expect(unknown.installed, isNull);
      expect(unknown.updateRequired, isFalse);

      final desktop = _gate(_other)..require('9.0.0');
      expect(desktop.updateRequired, isFalse);
    });

    test('the server\'s minimums apply by platform', () {
      final info = MobileAppInfo.fromJson(_info(android: '1.0.1'));
      expect((_gate(_android)..apply(info)).requiredVersion, '1.0.1');
      expect((_gate(_ios)..apply(info)).updateRequired, isFalse);
      expect((_gate(_other)..apply(info)).updateRequired, isFalse);
      expect((_gate(null)..apply(info)).updateRequired, isFalse);
    });

    test('a minimum the server lowers or removes lets the app back in', () {
      final gate = _gate(_android)..require('1.0.1');
      gate.apply(MobileAppInfo.fromJson(_info(android: '1.0.0')));
      expect(gate.updateRequired, isFalse);

      gate.require('1.0.1');
      gate.apply(MobileAppInfo.fromJson(_info()));
      expect(gate.updateRequired, isFalse);
    });

    test('check asks the server and applies its answer', () async {
      final server = _Server(body: _info(android: '1.2.0'));
      final gate = _gate(_android);
      await gate.check(_dio(server));
      expect(gate.requiredVersion, '1.2.0');
      expect(server.requests.single.uri.path, endsWith('/mobile/app-info'));
    });

    test('a server that can\'t be reached, fails or answers nonsense '
        'changes nothing', () async {
      for (final server in [
        _Server(offline: true),
        _Server(status: 500, body: {'error': 'down'}),
        _Server(body: {'unexpected': true}),
        _Server(body: 'not json at all'),
      ]) {
        final open = _gate(_android);
        await open.check(_dio(server));
        expect(open.updateRequired, isFalse);

        // A block already in place stays until the server answers.
        final blocked = _gate(_android)..require('1.0.1');
        await blocked.check(_dio(server));
        expect(blocked.requiredVersion, '1.0.1');
      }
    });

    test('recheck uses the attached client, and does nothing without '
        'one', () async {
      final server = _Server(body: _info(android: '1.0.1'));
      final gate = _gate(_android, dio: _dio(server));
      await gate.recheck();
      expect(gate.updateRequired, isTrue);

      server.body = _info(android: '1.0.0');
      await gate.recheck();
      expect(gate.updateRequired, isFalse);
      expect(server.requests, hasLength(2));

      final detached = _gate(_android);
      await detached.recheck();
      expect(detached.updateRequired, isFalse);
    });

    test('the installed build provider only reads the gate', () {
      // No start-up ran here, so the app's own gate knows no build.
      expect(appUpdateGate.installed, isNull);
      expect(appUpdateGate.updateRequired, isFalse);
    });

    test('the store links', () {
      expect(
        StoreLinks.forPlatform('android').toString(),
        'https://play.google.com/store/apps/details?id=com.quanby.einvoicing',
      );
      // No APP_STORE_URL define in tests: the store search.
      expect(
        StoreLinks.forPlatform('ios').toString(),
        'https://apps.apple.com/ph/search?term=invoices.ph',
      );
      expect(StoreLinks.nameFor('android'), 'Google Play');
      expect(StoreLinks.nameFor('ios'), 'the App Store');
    });
  });

  group('the request headers', () {
    test('Android and iOS builds name their version and platform', () async {
      for (final app in [_android, _ios]) {
        final server = _Server(body: {'ok': true});
        final dio = _dio(server, gate: _gate(app));
        await dio.get<dynamic>('/v1/anything');
        await dio.post<dynamic>('/v1/anything', data: {'a': 1});
        for (final request in server.requests) {
          expect(request.headers['X-App-Version'], '1.0.0');
          expect(request.headers['X-App-Platform'], app.platform);
        }
      }
    });

    test('nothing is sent before the build is known, or on another '
        'platform', () async {
      for (final app in [null, _other]) {
        final server = _Server(body: {'ok': true});
        await _dio(server, gate: _gate(app)).get<dynamic>('/v1/anything');
        final headers = server.requests.single.headers;
        expect(headers.containsKey('X-App-Version'), isFalse);
        expect(headers.containsKey('X-App-Platform'), isFalse);
      }
    });

    test('a write refused with 426 requires the named version, and the '
        'caller still gets the error', () async {
      final gate = _gate(_android);
      final dio = _dio(
        _Server(status: 426, body: _refusal('1.0.1')),
        gate: gate,
      );
      await expectLater(
        dio.post<dynamic>('/v1/anything', data: {'a': 1}),
        throwsA(
          isA<DioException>().having(
            (e) => e.response?.statusCode,
            'status',
            426,
          ),
        ),
      );
      expect(gate.requiredVersion, '1.0.1');
    });

    test('a 426 without a readable minimum, and other errors, require '
        'nothing', () async {
      for (final server in [
        _Server(status: 426, body: _refusal(null)),
        _Server(status: 426, body: _refusal('soon')),
        _Server(status: 426, body: 'Upgrade Required'),
        _Server(status: 403, body: _refusal('1.0.1')),
        _Server(status: 409, body: _refusal('1.0.1')),
        _Server(status: 500, body: _refusal('1.0.1')),
        _Server(offline: true),
      ]) {
        final gate = _gate(_android);
        await expectLater(
          _dio(server, gate: gate).post<dynamic>('/v1/anything'),
          throwsA(isA<DioException>()),
        );
        expect(gate.updateRequired, isFalse, reason: '${server.status}');
      }
    });
  });

  group('the update screen', () {
    testWidgets('the app shows until an update is required, and again once '
        'it no longer is', (tester) async {
      final gate = _gate(_android);
      await _pumpGate(tester, gate);
      expect(find.text('the app'), findsOneWidget);
      expect(find.byType(UpdateRequiredScreen), findsNothing);

      gate.require('1.0.1');
      await tester.pumpAndSettle();
      expect(find.text('the app'), findsNothing);
      expect(find.byType(UpdateRequiredScreen), findsOneWidget);

      gate.require('1.0.0');
      await tester.pumpAndSettle();
      expect(find.text('the app'), findsOneWidget);
    });

    testWidgets('it says what is installed and what is required, under a '
        'heading', (tester) async {
      final semantics = tester.ensureSemantics();
      await _pumpGate(tester, _gate(_android)..require('1.0.1'));
      expect(
        find.descendant(
          of: find.byType(AuthHeading),
          matching: find.text('Update required'),
        ),
        findsOneWidget,
      );
      expect(
        tester.getSemantics(find.text('Update required')),
        isSemantics(isHeader: true),
      );
      expect(find.text('Installed: 1.0.0 (1)'), findsOneWidget);
      expect(find.text('Required: 1.0.1 or later'), findsOneWidget);
      // The registered software name is the server's data, not the app's.
      expect(find.textContaining('Quanby'), findsNothing);
      final button = find.widgetWithText(FilledButton, 'Update');
      expect(tester.getSize(button).height, greaterThanOrEqualTo(48));
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      semantics.dispose();
    });

    testWidgets('Update opens Google Play on Android', (tester) async {
      final opened = <Uri>[];
      await _pumpGate(
        tester,
        _gate(_android)..require('1.0.1'),
        openStore: (uri) async {
          opened.add(uri);
          return true;
        },
      );
      expect(find.textContaining('Google Play'), findsOneWidget);
      await tester.tap(find.text('Update'));
      await tester.pumpAndSettle();
      expect(opened, [StoreLinks.googlePlay]);
      expect(find.textContaining('Could not open'), findsNothing);
    });

    testWidgets('Update opens the App Store on iOS', (tester) async {
      final opened = <Uri>[];
      await _pumpGate(
        tester,
        _gate(_ios)..require('1.0.1'),
        openStore: (uri) async {
          opened.add(uri);
          return true;
        },
      );
      expect(find.textContaining('the App Store'), findsOneWidget);
      await tester.tap(find.text('Update'));
      await tester.pumpAndSettle();
      expect(opened, [StoreLinks.appStore]);
    });

    testWidgets('a store that can\'t be opened is said, and Update can be '
        'tried again', (tester) async {
      // First no launcher answers, then one throws, then it opens.
      var attempt = 0;
      await _pumpGate(
        tester,
        _gate(_android)..require('1.0.1'),
        openStore: (_) async {
          attempt++;
          if (attempt == 2) throw StateError('no launcher');
          return attempt > 2;
        },
      );
      const message =
          'Could not open Google Play. Open it yourself and update '
          'invoices.ph.';
      await tester.tap(find.text('Update'));
      await tester.pumpAndSettle();
      expect(find.text(message), findsOneWidget);

      // A launcher that throws reads the same.
      await tester.tap(find.text('Update'));
      await tester.pumpAndSettle();
      expect(find.text(message), findsOneWidget);

      await tester.tap(find.text('Update'));
      await tester.pumpAndSettle();
      expect(find.text(message), findsNothing);
    });

    testWidgets('on iOS the failure names the App Store', (tester) async {
      await _pumpGate(
        tester,
        _gate(_ios)..require('1.0.1'),
        openStore: (_) async => false,
      );
      await tester.tap(find.text('Update'));
      await tester.pumpAndSettle();
      expect(
        find.text(
          'Could not open the App Store. Open it yourself and update '
          'invoices.ph.',
        ),
        findsOneWidget,
      );
    });

    testWidgets('it fits 360 x 640 at 200 % text, with the failure shown', (
      tester,
    ) async {
      await _pumpGate(
        tester,
        _gate(_android)..require('1.10.12'),
        openStore: (_) async => false,
        size: const Size(360, 640),
        scale: 2,
      );
      expect(tester.takeException(), isNull);
      await tester.ensureVisible(find.text('Update'));
      await tester.tap(find.text('Update'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.textContaining('Could not open'), findsOneWidget);
      expect(
        tester.getSize(find.widgetWithText(FilledButton, 'Update')).height,
        greaterThanOrEqualTo(48),
      );
    });

    testWidgets('coming back to the app asks the server again', (tester) async {
      final server = _Server(body: _info(android: '1.0.1'));
      final gate = _gate(_android, dio: _dio(server));
      await _pumpGate(tester, gate);
      expect(server.requests, isEmpty);

      for (final state in [
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.paused,
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 50)),
      );
      await tester.pumpAndSettle();
      expect(server.requests, hasLength(1));
      expect(find.byType(UpdateRequiredScreen), findsOneWidget);
    });
  });
}
