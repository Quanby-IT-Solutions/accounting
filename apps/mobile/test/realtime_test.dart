// RON-336: the screens follow the backend's `/realtime` gateway. One socket
// per workspace, only its company's events, nothing in the background or
// while a form holds input. No test here opens a real socket.
import 'dart:async';
import 'dart:io';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/realtime/realtime_host.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/presentation/providers/customers_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/realtime/realtime_socket.dart';

class _Channel implements RealtimeChannel {
  final incoming = StreamController<String>();
  final sent = <String>[];
  bool closed = false;

  @override
  Stream<String> get messages => incoming.stream;

  @override
  void send(String message) => sent.add(message);

  @override
  Future<void> close() async => closed = true;

  void event(String name, String payload) =>
      incoming.add('42/realtime,["$name",$payload]');

  void ready(String companyId) {
    incoming.add('0{"sid":"x","pingInterval":25000,"pingTimeout":20000}');
    incoming.add('40/realtime,{"sid":"y"}');
    event('realtime.ready', '{"companyId":"$companyId","userId":"u1"}');
  }

  void updated(String companyId, [String module = 'workspace-data']) => event(
    'collection.updated',
    '{"companyId":"$companyId","moduleKey":"$module","collectionKey":"*"}',
  );
}

class _Memory implements Storage {
  final _data = <String, String>{};
  @override
  Future<void> init(bool persistSession, bool ignoreExpires) async {}
  @override
  Future<String?> read(String key) async => _data[key];
  @override
  Future<void> write(String key, String value) async => _data[key] = value;
  @override
  Future<void> delete(String key) async => _data.remove(key);
  @override
  Future<void> deleteAll(List<String> keys) async => keys.forEach(_data.remove);
}

class _Current extends Notifier<Workspace?> {
  @override
  Workspace? build() => _workspace('c1', 0);
  void set(Workspace? value) => state = value;
}

final _current = NotifierProvider<_Current, Workspace?>(_Current.new);

Workspace _workspace(String company, int generation) => Workspace(
  userId: 'u1',
  companyId: company,
  companyName: company,
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
  generation: generation,
);

class _Harness {
  final channels = <_Channel>[];
  final urls = <Uri>[];
  final headers = <Map<String, String>>[];
  int loads = 0;
  int accessLoads = 0;
  late ProviderContainer container;

  Future<void> pump(WidgetTester tester) async {
    final jar = PersistCookieJar(storage: _Memory());
    await jar.saveFromResponse(Uri.parse('http://10.0.2.2:3000/api'), [
      Cookie('quanby-accounting.session_token', 'secret')..path = '/',
    ]);
    container = ProviderContainer(
      overrides: [
        cookieJarProvider.overrideWithValue(jar),
        currentWorkspaceProvider.overrideWith((ref) => ref.watch(_current)),
        realtimeConnectProvider.overrideWithValue((url, sent) async {
          urls.add(url);
          headers.add(sent);
          final channel = _Channel();
          channels.add(channel);
          return channel;
        }),
        customersProvider.overrideWith((ref) async {
          loads++;
          return const <Customer>[];
        }),
        accessProvider.overrideWith((ref) async {
          accessLoads++;
          return null;
        }),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          home: RealtimeHost(
            child: Consumer(
              builder: (context, ref, _) {
                ref.watch(customersProvider);
                ref.watch(accessProvider);
                return const SizedBox();
              },
            ),
          ),
        ),
      ),
    );
    await settle(tester);
    // Before the test ends, so no socket timer is left running.
    addTearDown(() => tester.pumpWidget(const SizedBox()));
  }

  static Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 1));
    }
  }

  Future<void> wait(WidgetTester tester, [int seconds = 6]) async {
    await settle(tester);
    await tester.pump(Duration(seconds: seconds));
    await settle(tester);
  }

  Future<void> finish(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(minutes: 2));
  }
}

void main() {
  test('the socket is at the API origin’s /socket.io/', () {
    expect(
      realtimeUrl('https://invoices.ph/api').toString(),
      'wss://invoices.ph/socket.io/?EIO=4&transport=websocket',
    );
    expect(
      realtimeUrl('http://10.0.2.2:3000/api').toString(),
      'ws://10.0.2.2:3000/socket.io/?EIO=4&transport=websocket',
    );
  });

  test('the protocol matches the gateway’s names', () {
    final gateway = File(
      '../backend/src/common/realtime/realtime.gateway.ts',
    ).readAsStringSync();
    for (final name in [
      'namespace: "$realtimeNamespace"',
      '"collection.updated"',
      '"notification.created"',
      '"realtime.ready"',
    ]) {
      expect(gateway, contains(name));
    }
  });

  testWidgets('joins the namespace, answers pings, sends only the cookie', (
    tester,
  ) async {
    final h = _Harness();
    await h.pump(tester);
    expect(h.headers.single, {
      'cookie': 'quanby-accounting.session_token=secret',
    });
    final channel = h.channels.single;
    channel.ready('c1');
    channel.incoming.add('2');
    await _Harness.settle(tester);
    expect(channel.sent, ['40/realtime,', '3']);
    await h.finish(tester);
    expect(channel.closed, isTrue);
  });

  testWidgets('a change in this company reads the screen again, once', (
    tester,
  ) async {
    final h = _Harness();
    await h.pump(tester);
    h.channels.single.ready('c1');
    await h.wait(tester);
    // The first connection reads nothing: the screens just loaded.
    expect(h.loads, 1);
    h.channels.single
      ..updated('c1')
      ..updated('c1')
      ..updated('c1');
    await h.wait(tester);
    expect(h.loads, 2);
    expect(h.accessLoads, 1);
    // A users or setup change also reads the grants again.
    h.channels.single.updated('c1', 'users');
    await h.wait(tester);
    expect(h.accessLoads, 2);
    await h.finish(tester);
  });

  testWidgets('another company’s event is ignored', (tester) async {
    final h = _Harness();
    await h.pump(tester);
    h.channels.single
      ..ready('c1')
      ..updated('c2')
      ..event('notification.created', '{"context":{"companyId":"c2"}}');
    await h.wait(tester);
    expect(h.loads, 1);
    await h.finish(tester);
  });

  testWidgets('a switch closes the old socket and ignores what it had', (
    tester,
  ) async {
    final h = _Harness();
    await h.pump(tester);
    h.channels.single.ready('c1');
    await h.wait(tester);
    h.channels.single.updated('c1');
    await _Harness.settle(tester);
    h.container.read(_current.notifier).set(_workspace('c2', 1));
    await h.wait(tester);
    expect(h.channels, hasLength(2));
    expect(h.channels.first.closed, isTrue);
    expect(h.loads, 1);
    h.channels.first.updated('c1');
    await h.wait(tester);
    expect(h.loads, 1);
    await h.finish(tester);
  });

  testWidgets('sign-out closes and does not reconnect', (tester) async {
    final h = _Harness();
    await h.pump(tester);
    h.channels.single.ready('c1');
    await _Harness.settle(tester);
    h.container.read(_current.notifier).set(null);
    await h.wait(tester, 120);
    expect(h.channels, hasLength(1));
    expect(h.channels.single.closed, isTrue);
    await h.finish(tester);
  });

  testWidgets('closed in the background; back, it reads once', (tester) async {
    final h = _Harness();
    await h.pump(tester);
    h.channels.single.ready('c1');
    await h.wait(tester);
    h.container.read(appForegroundProvider.notifier).set(false);
    await h.wait(tester, 120);
    expect(h.channels.single.closed, isTrue);
    expect(h.channels, hasLength(1));
    h.container.read(appForegroundProvider.notifier).set(true);
    await _Harness.settle(tester);
    expect(h.channels, hasLength(2));
    h.channels.last.ready('c1');
    await h.wait(tester);
    expect(h.loads, 2);
    await h.finish(tester);
  });

  testWidgets('a dropped socket reconnects with a backoff', (tester) async {
    final h = _Harness();
    await h.pump(tester);
    h.channels.single.ready('c1');
    await _Harness.settle(tester);
    unawaited(h.channels.single.incoming.close());
    await h.wait(tester, 3);
    expect(h.channels, hasLength(2));
    h.channels.last.ready('c1');
    await h.wait(tester);
    expect(h.loads, 2);
    expect(h.accessLoads, 1);
    await h.finish(tester);
  });

  testWidgets('a server disconnect reads the account again', (tester) async {
    final h = _Harness();
    await h.pump(tester);
    h.channels.single.ready('c1');
    await _Harness.settle(tester);
    h.channels.single.incoming.add('41/realtime,');
    await h.wait(tester, 3);
    expect(h.accessLoads, 2);
    expect(h.channels, hasLength(2));
    await h.finish(tester);
  });

  testWidgets('a silent socket is dropped and replaced', (tester) async {
    final h = _Harness();
    await h.pump(tester);
    h.channels.single.ready('c1');
    await h.wait(tester, 46);
    await h.wait(tester, 3);
    expect(h.channels, hasLength(2));
    await h.finish(tester);
  });

  testWidgets('nothing is read while a form holds unsaved input', (
    tester,
  ) async {
    final h = _Harness();
    await h.pump(tester);
    h.channels.single.ready('c1');
    final form = Object();
    h.container.read(unsavedChangesProvider.notifier).mark(form);
    h.channels.single.updated('c1');
    await h.wait(tester);
    expect(h.loads, 1);
    h.container.read(unsavedChangesProvider.notifier).clear(form);
    await h.wait(tester);
    expect(h.loads, 2);
    await h.finish(tester);
  });

  testWidgets('while connected, reads once a minute, but not over a form or '
      'in the background', (tester) async {
    final h = _Harness();
    await h.pump(tester);
    h.channels.single.ready('c1');
    // The server pings, so the socket is not dropped as silent.
    Future<void> pass(int seconds) async {
      for (var i = 0; i < seconds; i += 30) {
        h.channels.last.incoming.add('2');
        await h.wait(tester, 30);
      }
    }

    await pass(30);
    expect(h.loads, 1);
    await pass(60);
    expect(h.loads, 2);

    final form = Object();
    h.container.read(unsavedChangesProvider.notifier).mark(form);
    await pass(120);
    expect(h.loads, 2);
    h.container.read(unsavedChangesProvider.notifier).clear(form);
    await h.wait(tester);
    expect(h.loads, 3);

    h.container.read(appForegroundProvider.notifier).set(false);
    await h.wait(tester, 180);
    expect(h.loads, 3);
    await h.finish(tester);
  });

  testWidgets('off unless the app turns it on', (tester) async {
    await tester.pumpWidget(
      const ProviderScope(
        child: MaterialApp(home: RealtimeHost(child: Text('page'))),
      ),
    );
    await tester.pump(const Duration(minutes: 2));
    expect(find.text('page'), findsOneWidget);
  });
}
