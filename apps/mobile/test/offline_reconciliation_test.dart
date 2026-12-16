// OFF-6: offline numbers and reconciliation, read-only, in the server's
// branch scope (M26, G04).
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/presentation/offline_reconciliation_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

const _mapping = {
  'id': 41,
  'invoiceNo': null,
  'provisionalNumber': 'OFF-20261210-0007',
  'finalNumber': '000123',
  'offlineCreatedAt': '2026-12-10T01:00:00.000Z',
  'syncedAt': '2026-12-10T02:30:00.000Z',
  'deviceId': 'device-a',
  'status': 'draft',
  'renumberedAt': null,
  'reason': null,
};

const _notice = {
  'id': 5,
  'documentNo': 'OSAN-000005',
  'documentName': 'Offline Sync Adjustment Notice',
  'salesInvoiceId': 41,
  'provisionalNumber': 'OFF-20261210-0007',
  'finalNumber': '000123',
  'offlineCreatedAt': '2026-12-10T01:00:00.000Z',
  'syncedAt': '2026-12-10T02:30:00.000Z',
  'reason': 'Server assigned the final serial',
  'deviceId': 'device-a',
  'userName': 'Branch Staff',
  'outcome': 'renumbered',
};

const _block = {
  'id': 3,
  'deviceId': 'device-a',
  'branchCode': '00001',
  'documentType': 'sales_invoice',
  'startNo': 100,
  'endNo': 149,
  'nextNo': 120,
  'unused': 30,
};

final _pdf = Uint8List.fromList(utf8.encode('%PDF-1.4 notice bytes'));

Workspace _ws({int? branchId = 1}) => Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: branchId,
  branchName: branchId == null ? 'All branches' : 'Branch 1',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access(Set<String> routes, {bool admin = false}) {
  final facts = AccessFacts(
    allowedRoutes: routes,
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: admin,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

final _staff = _access({'/accounting/sales-invoice'});

final _buttons = find.byWidgetPredicate((w) => w is ButtonStyleButton);

List<String> _buttonLabels(WidgetTester tester) => [
  for (final text in tester.widgetList<Text>(
    find.descendant(of: _buttons, matching: find.byType(Text)),
  ))
    text.data ?? '',
];

final _forbidden = RegExp(
  r'reserve|finali[sz]e|renumber|issue|post\b',
  caseSensitive: false,
);

void main() {
  late _Server server;
  late _FakePdf pdf;

  setUp(() {
    server = _Server();
    pdf = _FakePdf();
  });

  Future<void> pump(
    WidgetTester tester, {
    Access? access,
    Workspace? ws,
    String location = reconciliationPath,
    Size size = const Size(800, 2400),
    double textScale = 1,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = server;
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(dio),
        accessProvider.overrideWith((ref) async => access ?? _staff),
        currentWorkspaceProvider.overrideWith((ref) => ws ?? _ws()),
        pdfPlatformProvider.overrideWithValue(pdf),
      ],
    );
    addTearDown(c.dispose);
    final router = GoRouter(
      initialLocation: location,
      routes: [
        GoRoute(
          path: reconciliationPath,
          builder: (context, state) =>
              const Scaffold(body: OfflineReconciliationScreen()),
          routes: [
            GoRoute(
              path: 'notices/:notice',
              builder: (context, state) => Scaffold(
                body: OfflineNoticeScreen(
                  noticeId: int.parse(state.pathParameters['notice']!),
                ),
              ),
            ),
          ],
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp.router(
          routerConfig: router,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  group('AC1: the server decides the branch scope', () {
    testWidgets('staff: both reads fresh, rows shown as the server scoped '
        'them, labelled as their branch only', (tester) async {
      await pump(tester);
      expect(server.paths.toSet(), {
        '/api/v1/einvoice/offline-reconciliation',
        '/api/v1/einvoice/offline-blocks',
        '/api/v1/einvoice/local-archive-checks', // RON-365
      });
      expect(server.noStore, everyElement(isTrue));
      expect(find.textContaining('Your assigned branch only'), findsOneWidget);
      expect(find.text('Offline invoice mappings (1)'), findsOneWidget);
      expect(find.text('Adjustment notices (1)'), findsOneWidget);
    });

    testWidgets('administrator: labelled company-wide', (tester) async {
      await pump(
        tester,
        access: _access({'/accounting/sales-invoice'}, admin: true),
        ws: _ws(branchId: null),
      );
      expect(find.textContaining('Company-wide'), findsOneWidget);
    });

    testWidgets('a failed read shows its state, never earlier rows', (
      tester,
    ) async {
      server.status = 500;
      await pump(tester);
      expect(find.text('Offline invoice mappings (1)'), findsNothing);
      expect(find.text('000123'), findsNothing);
      expect(find.text('Retry'), findsWidgets);
    });

    testWidgets('offline: the offline state, no rows', (tester) async {
      server.offline = true;
      await pump(tester);
      expect(find.text('000123'), findsNothing);
      expect(
        tester
            .widgetList<StateView>(find.byType(StateView))
            .map((view) => view.state),
        contains(ViewState.offline),
      );
    });
  });

  group('AC2: history and mappings, serials unchanged, no actions', () {
    testWidgets('mappings, notices and blocks keep the server strings', (
      tester,
    ) async {
      await pump(tester);
      expect(find.text('OFF-20261210-0007'), findsOneWidget);
      expect(find.text('000123'), findsOneWidget);
      expect(find.text('OSAN-000005'), findsOneWidget);
      expect(find.textContaining('OFF-20261210-0007 → 000123'), findsOneWidget);
      expect(find.text('100–149'), findsOneWidget);
      expect(find.text('00001'), findsOneWidget);
      expect(find.textContaining('10:30 AM'), findsWidgets);
    });

    testWidgets('no reserve, finalize or renumber action on the list or a '
        'notice', (tester) async {
      await pump(tester);
      expect(_buttonLabels(tester).where(_forbidden.hasMatch), isEmpty);
      await tester.tap(find.text('OSAN-000005'));
      await tester.pumpAndSettle();
      expect(server.paths.last, '/api/v1/einvoice/offline-sync-notices/5/pdf');
      expect(_buttonLabels(tester), ['Share or save', 'Print']);
      await tester.tap(find.text('Print'));
      await tester.tap(find.text('Share or save'));
      expect(pdf.printed.single, _pdf);
      expect(pdf.shared.single, _pdf);
      expect(pdf.names, everyElement('OSAN-000005.pdf'));
    });

    testWidgets('another branch\'s notice (404) is not found, nothing shown', (
      tester,
    ) async {
      server.noticeStatus = 404;
      await pump(tester, location: '$reconciliationPath/notices/9');
      expect(find.text('Notice not found'), findsOneWidget);
      expect(pdf.printed, isEmpty);
    });

    testWidgets('bytes that are not a PDF are never shown', (tester) async {
      server.noticeBytes = Uint8List.fromList(utf8.encode('<html>'));
      await pump(tester, location: '$reconciliationPath/notices/5');
      expect(find.text('Print'), findsNothing);
    });
  });

  group('AC3: reservation has no route in the app (REL-1)', () {
    test('no app code calls a reservation; the blocks read is GET only', () {
      final offenders = <String>[];
      for (final file in Directory('lib').listSync(recursive: true)) {
        if (file is! File || !file.path.endsWith('.dart')) continue;
        final text = file.readAsStringSync();
        if (RegExp(
          r'reserveOfflineBlock|\.post\w*\(\s*ApiConstants\.offlineBlocks',
        ).hasMatch(text)) {
          offenders.add(file.path);
        }
      }
      expect(offenders, isEmpty);
      final repository = File(
        'lib/features/offline/data/offline_reconciliation.dart',
      ).readAsStringSync();
      expect(repository.contains('_dio.post'), isFalse);
    });

    test('no destination or action offers a reservation', () {
      for (final destination in shellDestinations) {
        expect(destination.path, isNot(contains('reserv')));
        for (final action in destination.actions) {
          expect(action.label.toLowerCase(), isNot(contains('reserv')));
          expect(action.route ?? '', isNot(contains('reserv')));
        }
      }
    });
  });

  group('AC4: keys follow the server; without them the server refuses', () {
    test('the keys are the server rules', () {
      final invoice = _access({'/accounting/sales-invoice'});
      expect(invoice.can(Capability.downtimeNumbersView), isTrue);
      expect(invoice.can(Capability.downtimeReconciliationView), isTrue);
      final reconciliationOnly = _access({
        '/accounting/offline-reconciliation',
      });
      expect(reconciliationOnly.can(Capability.downtimeNumbersView), isFalse);
      expect(
        reconciliationOnly.can(Capability.downtimeReconciliationView),
        isTrue,
      );
      // The offline-official-numbers grant alone opens nothing on the server.
      final numbersOnly = _access({'/accounting/offline-official-numbers'});
      expect(numbersOnly.can(Capability.downtimeNumbersView), isFalse);
      expect(numbersOnly.can(Capability.downtimeReconciliationView), isFalse);
    });

    testWidgets('only the reconciliation grant: blocks are never asked for', (
      tester,
    ) async {
      await pump(
        tester,
        access: _access({'/accounting/offline-reconciliation'}),
      );
      expect(server.paths, ['/api/v1/einvoice/offline-reconciliation']);
      expect(find.text('Historical reserved number blocks'), findsNothing);
    });

    testWidgets('neither key: the server is asked (403, audited) and only '
        'denied is shown', (tester) async {
      server.status = 403;
      await pump(tester, access: _access(const {}));
      expect(server.paths, ['/api/v1/einvoice/offline-reconciliation']);
      expect(
        find.textContaining('can’t view offline numbers or reconciliation'),
        findsOneWidget,
      );
      expect(find.text('000123'), findsNothing);
    });

    testWidgets('a key the server refuses shows denied, no rows', (
      tester,
    ) async {
      server.status = 403;
      await pump(tester);
      expect(
        find.textContaining('can’t view offline reconciliation here'),
        findsOneWidget,
      );
      expect(find.text('000123'), findsNothing);
    });
  });

  group('accessibility', () {
    testWidgets('no overflow at 320 px with 200 % text', (tester) async {
      await pump(tester, size: const Size(320, 4000), textScale: 2);
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('OSAN-000005'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });

    testWidgets('tap targets, labels and readable facts', (tester) async {
      await pump(tester);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      expect(find.bySemanticsLabel('Server serial, 000123'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Offline reference, OFF-20261210-0007'),
        findsOneWidget,
      );
    });

    testWidgets('keyboard: Tab reaches the notice', (tester) async {
      await pump(tester);
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pumpAndSettle();
      final focused = FocusManager.instance.primaryFocus;
      expect(focused, isNotNull);
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(server.paths.last, '/api/v1/einvoice/offline-sync-notices/5/pdf');
    });
  });
}

class _FakePdf extends PdfPlatform {
  final printed = <Uint8List>[];
  final shared = <Uint8List>[];
  final names = <String>[];

  @override
  Stream<PdfPageImage> pages(Uint8List bytes) => const Stream.empty();

  @override
  Future<void> print(Uint8List bytes, String name) async {
    printed.add(bytes);
    names.add(name);
  }

  @override
  Future<void> share(Uint8List bytes, String filename) async {
    shared.add(bytes);
    names.add(filename);
  }
}

class _Server implements HttpClientAdapter {
  final paths = <String>[];
  final noStore = <bool>[];
  int status = 200;
  int noticeStatus = 200;
  bool offline = false;
  Uint8List noticeBytes = _pdf;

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
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    paths.add(path);
    noStore.add(options.headers['Cache-Control'] == 'no-store');
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    if (path.endsWith('/pdf')) {
      if (noticeStatus != 200) {
        return _json({'message': 'not found'}, status: noticeStatus);
      }
      return _json({
        'filename': 'OSAN-000005.pdf',
        'pdfBase64': base64Encode(noticeBytes),
      });
    }
    if (status != 200) return _json({'message': 'refused'}, status: status);
    if (path.endsWith('/offline-reconciliation')) {
      return _json({
        'invoices': [_mapping],
        'notices': [_notice],
      });
    }
    if (path.endsWith('/offline-blocks')) return _json([_block]);
    return _json({'message': 'unexpected'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
