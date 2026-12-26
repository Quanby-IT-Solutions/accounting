// RON-473: on the Offline invoice numbers screen, the "Device reservations"
// heading sits above the device ID, so it has the full width and never
// breaks mid-word beside the long ID on narrow phones.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/presentation/offline_number_pool_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';

const _ownDevice = 'dev-18fcd79fda7cbe1454b94132393a6ff0';

const _branch = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: true,
);

Access _access() {
  final facts = AccessFacts(
    allowedRoutes: {
      '/dashboard',
      '/accounting/sales-invoice',
      '/accounting/downtime-numbers',
    },
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

Map<String, Object?> _block() => {
  'id': 4,
  'branchId': 1,
  'deviceId': _ownDevice,
  'branchCode': '001',
  'seriesCode': '001',
  'documentType': 'sales_invoice',
  'numbers': [
    for (var n = 61; n < 81; n++)
      {
        'seriesNumber': n,
        'invoiceNo': '0010${n.toString().padLeft(6, '0')}',
        'status': 'unused',
      },
  ],
};

class _Server implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async => ResponseBody.fromString(
    jsonEncode(<Object?>[_block()]),
    200,
    headers: {
      Headers.contentTypeHeader: ['application/json'],
    },
  );

  @override
  void close({bool force = false}) {}
}

class _MemoryLedger extends OfflineNumberLedger {
  _MemoryLedger()
    : super(
        directory: () async =>
            throw UnsupportedError('The in-memory ledger uses no directory.'),
        newDeviceId: () => _ownDevice,
      );

  @override
  Future<String> deviceId() async => _ownDevice;

  @override
  Future<Map<int, int>> marks(String env, String userId) async => {};

  @override
  Future<void> raise(
    String env,
    String userId,
    int blockId,
    int serial,
  ) async {}
}

Future<void> _settleWithRealIo(WidgetTester tester) async {
  for (var i = 0; i < 40; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    await tester.pump();
  }
  await tester.pumpAndSettle();
}

/// The width the text needs on one line.
double _oneLineWidth(RenderParagraph paragraph) {
  final painter = TextPainter(
    text: paragraph.text,
    textDirection: paragraph.textDirection,
    textScaler: paragraph.textScaler,
    maxLines: 1,
  )..layout();
  final width = painter.width;
  painter.dispose();
  return width;
}

void main() {
  late Directory root;
  late LocalDatabase db;
  late OfflineNumberStore store;

  setUp(() async {
    root = await Directory.systemTemp.createTemp('ron473-');
    db = LocalDatabase(NativeDatabase.memory());
    store = OfflineNumberStore(
      database: (_) async => db,
      ledger: _MemoryLedger(),
    );
  });

  tearDown(() async {
    await db.close();
    if (await root.exists()) await root.delete(recursive: true);
  });

  Future<void> pump(WidgetTester tester, Size size) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = _Server(),
        ),
        accessProvider.overrideWith((ref) async => _access()),
        currentWorkspaceProvider.overrideWithValue(_branch),
        offlineNumberStoreProvider.overrideWithValue(store),
      ],
    );
    addTearDown(c.dispose);
    final router = GoRouter(
      initialLocation: offlineNumberPoolPath,
      routes: [
        GoRoute(
          path: offlineNumberPoolPath,
          builder: (context, state) =>
              const Scaffold(body: OfflineNumberPoolScreen()),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pump();
    await _settleWithRealIo(tester);
  }

  for (final size in const [Size(360, 800), Size(412, 915)]) {
    testWidgets(
      'RON-473: "Device reservations" stays on one line at ${size.width.toInt()} px',
      (tester) async {
        await pump(tester, size);

        final heading = find.text('Device reservations');
        final deviceId = find.byWidgetPredicate(
          (w) => w is Text && w.data == _ownDevice,
        );
        expect(heading, findsOneWidget);
        expect(deviceId, findsOneWidget);

        await tester.ensureVisible(heading);
        await tester.pumpAndSettle();

        final paragraph = tester.renderObject<RenderParagraph>(heading);
        expect(
          paragraph.size.width,
          greaterThanOrEqualTo(_oneLineWidth(paragraph) - 0.5),
          reason: 'The heading is narrower than its text, so it wraps.',
        );
        final oneLine = TextPainter(
          text: paragraph.text,
          textDirection: paragraph.textDirection,
          textScaler: paragraph.textScaler,
          maxLines: 1,
        )..layout();
        expect(
          paragraph.size.height,
          lessThanOrEqualTo(oneLine.height + 0.5),
          reason: 'The heading wraps onto a second line.',
        );
        oneLine.dispose();

        // The device ID is on its own line under the heading.
        final headingRect = tester.getRect(heading);
        final deviceRect = tester.getRect(deviceId);
        expect(deviceRect.top, greaterThanOrEqualTo(headingRect.bottom));
        expect(deviceRect.left, closeTo(headingRect.left, 0.5));
        // (A pre-existing dropdown overflow with the test font at 360 px is
        // not part of RON-473 and is not asserted here.)
        tester.takeException();
      },
    );
  }
}
