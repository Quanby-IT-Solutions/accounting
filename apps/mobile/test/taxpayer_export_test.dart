// SET-17: the company's taxpayer data export (web parity). A company
// administrator in All branches downloads the records JSON or the full
// export; the bytes are checked against the server's SHA-256 before they
// are shared, and the file is deleted afterwards.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/data_download_provider.dart';
import 'package:mobile/features/setup/data/taxpayer_export.dart';
import 'package:mobile/features/setup/presentation/screens/taxpayer_export_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

const _all = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: null,
  branchName: 'All branches',
  canSwitchCompany: false,
  canSwitchBranch: true,
);

const _branch = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: true,
);

Access _access({
  bool admin = true,
  bool readOnly = false,
  bool concrete = false,
  Set<String> routes = const {'/dashboard', '/accounting/sales-invoice'},
}) {
  final facts = AccessFacts(
    allowedRoutes: routes,
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: admin,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: concrete,
  );
  return Access(facts, computeCapabilities(facts));
}

class _Share implements JsonSharePlatform {
  final shared = <({String path, String name, Uint8List bytes})>[];

  @override
  Future<bool> share(File file, String fileName, {Rect? origin}) async {
    shared.add((
      path: file.path,
      name: fileName,
      bytes: await file.readAsBytes(),
    ));
    return true;
  }
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int status = 200;
  bool offline = false;
  bool badChecksum = false;
  bool offlineData = false;
  String? mode;
  final body = utf8.encode('{"format":"taxpayer-export","records":[]}\n');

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
    if (status != 200) {
      return ResponseBody.fromString(
        jsonEncode({'message': 'Server words https://example.invalid/s'}),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    }
    final records = options.uri.queryParameters['mode'] == 'records';
    return ResponseBody.fromBytes(
      Uint8List.fromList(body),
      200,
      headers: {
        Headers.contentTypeHeader: ['application/json; charset=utf-8'],
        'content-disposition': [
          'attachment; filename="taxpayer-export-north.json"',
        ],
        'x-export-sha256': [
          badChecksum ? '0' * 64 : sha256.convert(body).toString(),
        ],
        'x-export-mode': [mode ?? (records ? 'records' : 'complete')],
        if (offlineData) 'x-qacctg-offline-data': ['1'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  group('rules', () {
    test('the key follows the server: invoice grant, write, administrator', () {
      expect(_access().can(Capability.setupTaxpayerExport), isTrue);
      expect(
        _access(admin: false).can(Capability.setupTaxpayerExport),
        isFalse,
      );
      expect(
        _access(readOnly: true).can(Capability.setupTaxpayerExport),
        isFalse,
      );
      // The web page grant alone opens nothing on the server.
      expect(
        _access(
          routes: const {'/dashboard', '/accounting/taxpayer-export'},
        ).can(Capability.setupTaxpayerExport),
        isFalse,
      );
    });

    test('the destination sits under Setup, shown with the key', () {
      final d = shellDestinations.firstWhere((d) => d.id == 'taxpayer-export');
      expect(d.group, DestinationGroup.setup);
      expect(d.path, taxpayerExportPath);
      expect(d.visible(_access()), isTrue);
      expect(d.visible(_access(admin: false)), isFalse);
    });

    test('the attachment check is the web one', () {
      Headers headers(Map<String, String> h) => Headers.fromMap({
        for (final e in h.entries) e.key: [e.value],
      });
      final ok = {
        'content-disposition': 'attachment; filename="export.json"',
        'content-type': 'application/json',
        'x-export-mode': 'records',
      };
      expect(
        isLiveExportAttachment(headers(ok), TaxpayerExportMode.records),
        isTrue,
      );
      expect(
        isLiveExportAttachment(
          headers({...ok, 'x-export-mode': 'complete'}),
          TaxpayerExportMode.records,
        ),
        isFalse,
      );
      expect(
        isLiveExportAttachment(
          headers({...ok, 'x-export-mode': 'complete'}),
          TaxpayerExportMode.archive,
        ),
        isTrue,
      );
      expect(
        isLiveExportAttachment(
          headers({...ok, 'x-qacctg-offline-data': '1'}),
          TaxpayerExportMode.records,
        ),
        isFalse,
      );
      expect(
        isLiveExportAttachment(
          headers({
            ...ok,
            'content-disposition': 'attachment; filename="a.pdf"',
          }),
          TaxpayerExportMode.records,
        ),
        isFalse,
      );
    });

    test('the file name is the app\'s, dated in Manila', () {
      expect(
        taxpayerExportFileName(
          TaxpayerExportMode.records,
          DateTime.utc(2026, 12, 13, 17),
        ),
        'taxpayer-records-2026-12-14.json',
      );
    });
  });

  group('exporter', () {
    late Directory dir;
    late _Server server;
    late _Share share;

    setUp(() async {
      dir = await Directory.systemTemp.createTemp('set17');
      server = _Server();
      share = _Share();
    });
    tearDown(() async {
      if (dir.existsSync()) await dir.delete(recursive: true);
    });

    TaxpayerExporter exporter() => TaxpayerExporter(
      dio: Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = server,
      platform: share,
      directory: (_) async => dir,
      clock: () => DateTime.utc(2026, 12, 14, 1),
    );

    Future<TaxpayerExportResult> run(TaxpayerExportMode mode) =>
        exporter().run(workspace: _all, mode: mode, stillCurrent: () => true);

    test('records: verified, shared unchanged, then deleted', () async {
      final result = await run(TaxpayerExportMode.records);
      expect(result.outcome, TaxpayerExportOutcome.shared);
      expect(result.sha256, sha256.convert(server.body).toString());
      final request = server.requests.single;
      expect(request.method, 'POST');
      expect(request.uri.path, endsWith('/taxpayer-export'));
      expect(request.uri.queryParameters, {'mode': 'records'});
      // An export, not a registered write.
      expect(request.headers.containsKey('Idempotency-Key'), isFalse);
      expect(share.shared.single.name, 'taxpayer-records-2026-12-14.json');
      expect(share.shared.single.bytes, server.body);
      expect(dir.listSync(), isEmpty);
    });

    test('archive asks without a mode', () async {
      final result = await run(TaxpayerExportMode.archive);
      expect(result.outcome, TaxpayerExportOutcome.shared);
      expect(server.requests.single.uri.queryParameters, isEmpty);
      expect(share.shared.single.name, 'taxpayer-export-2026-12-14.json');
    });

    test('a checksum mismatch shares nothing', () async {
      server.badChecksum = true;
      final result = await run(TaxpayerExportMode.records);
      expect(result.outcome, TaxpayerExportOutcome.checksum);
      expect(share.shared, isEmpty);
      expect(dir.listSync(), isEmpty);
    });

    test(
      'a records request answered with the complete export is refused',
      () async {
        server.mode = 'complete';
        expect(
          (await run(TaxpayerExportMode.records)).outcome,
          TaxpayerExportOutcome.unsafe,
        );
        server.mode = null;
        server.offlineData = true;
        expect(
          (await run(TaxpayerExportMode.records)).outcome,
          TaxpayerExportOutcome.unsafe,
        );
        expect(share.shared, isEmpty);
      },
    );

    test('refusals map by status only', () async {
      for (final (status, outcome) in [
        (403, TaxpayerExportOutcome.denied),
        (409, TaxpayerExportOutcome.incomplete),
        (503, TaxpayerExportOutcome.unavailable),
        (500, TaxpayerExportOutcome.failed),
      ]) {
        server.status = status;
        expect((await run(TaxpayerExportMode.archive)).outcome, outcome);
      }
      server
        ..status = 200
        ..offline = true;
      expect(
        (await run(TaxpayerExportMode.records)).outcome,
        TaxpayerExportOutcome.offline,
      );
      expect(share.shared, isEmpty);
    });

    test('an answer for an old workspace is dropped', () async {
      final result = await exporter().run(
        workspace: _all,
        mode: TaxpayerExportMode.records,
        stillCurrent: () => false,
      );
      expect(result.outcome, TaxpayerExportOutcome.discarded);
      expect(share.shared, isEmpty);
    });
  });

  group('screen', () {
    late Directory dir;
    late _Server server;
    late _Share share;

    setUp(() async {
      dir = await Directory.systemTemp.createTemp('set17s');
      server = _Server();
      share = _Share();
    });
    tearDown(() async {
      if (dir.existsSync()) await dir.delete(recursive: true);
    });

    Future<void> pump(
      WidgetTester tester, {
      Workspace workspace = _all,
      Access? access,
    }) async {
      tester.view.physicalSize = const Size(800, 2000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => access ?? _access()),
          currentWorkspaceProvider.overrideWithValue(workspace),
          jsonSharePlatformProvider.overrideWithValue(share),
          csvExportDirectoryProvider.overrideWithValue((_) async => dir),
        ],
      );
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: const MaterialApp(
            home: Scaffold(body: TaxpayerExportScreen()),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('All branches: both downloads; records verified and shared', (
      tester,
    ) async {
      await pump(tester);
      expect(find.text('Download invoice records (JSON)'), findsOneWidget);
      expect(find.text('Download with archived PDFs'), findsOneWidget);
      await tester.runAsync(() async {
        await tester.tap(find.text('Download invoice records (JSON)'));
        for (var i = 0; i < 20 && share.shared.isEmpty; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 20));
        }
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pumpAndSettle();
      expect(share.shared, hasLength(1));
      expect(
        find.text('Invoice records JSON downloaded and verified.'),
        findsOneWidget,
      );
      expect(find.text(sha256.convert(server.body).toString()), findsOne);
    });

    testWidgets('a branch offers the switch to All branches, no download', (
      tester,
    ) async {
      await pump(tester, workspace: _branch, access: _access(concrete: true));
      expect(find.text('Switch to All branches'), findsOneWidget);
      expect(find.text('Download invoice records (JSON)'), findsNothing);
      expect(server.requests, isEmpty);
    });

    testWidgets('without the key the screen is denied', (tester) async {
      await pump(tester, access: _access(admin: false));
      expect(
        find.text('Company administrator access is required.'),
        findsOneWidget,
      );
      expect(find.text('Download invoice records (JSON)'), findsNothing);
    });
  });
}
