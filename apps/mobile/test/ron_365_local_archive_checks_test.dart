// RON-365: the local invoice checks on the Reconciliation screen. Read-only,
// fresh, only for an invoice grant, and never the gated `bir-eis` read.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/offline/data/local_archive_checks.dart';
import 'package:mobile/features/offline/presentation/offline_reconciliation_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

const _path = '/api/v1/einvoice/local-archive-checks';
const _title = 'Local invoice checks';
const _none = 'No discrepancy identified by these checks.';

Map<String, Object?> _row(
  int id, {
  String? number,
  String status = 'posted',
  List<String> issues = const [],
}) => {
  'invoiceId': id,
  'invoiceNo': number,
  'invoiceStatus': status,
  'issues': issues,
};

Map<String, Object?> _page(List<Map<String, Object?>> rows, {int? next}) => {
  'generatedAt': '2026-12-16T01:00:00.000Z',
  'rows': rows,
  'hasMore': next != null,
  'nextAfterInvoiceId': next,
};

const _allIssues = {
  'LOCAL_ARCHIVE_MISSING':
      'Issued local invoice has no retained issuance archive.',
  'LOCAL_ARCHIVE_INCOMPLETE': 'Saved issuance PDF preparation is incomplete.',
  'LOCAL_ARCHIVE_INVALID':
      'Saved archive identity or recorded amount needs review.',
  'LOCAL_ARCHIVE_NUMBER_MISMATCH': 'Local and frozen invoice numbers disagree.',
  'LOCAL_ARCHIVE_AMOUNT_MISMATCH': 'Local and frozen invoice amounts disagree.',
};

Workspace _ws(String company) => Workspace(
  userId: 'u1',
  companyId: company,
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'Branch 1',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access(Set<String> routes) {
  final facts = AccessFacts(
    allowedRoutes: routes,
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

const _invoice = '/accounting/sales-invoice';
const _officialReceipt = '/accounting/sales-invoice-official-receipt';
const _reconciliation = '/accounting/offline-reconciliation';

class _Workspace extends Notifier<Workspace?> {
  @override
  Workspace? build() => _ws('north');

  void select(Workspace value) => state = value;
}

final _workspace = NotifierProvider<_Workspace, Workspace?>(_Workspace.new);

void main() {
  late _Server server;
  late ProviderContainer container;

  setUp(() => server = _Server());

  Future<void> pump(
    WidgetTester tester, {
    Set<String> routes = const {_invoice},
    Size size = const Size(800, 4000),
    double textScale = 1,
    bool dark = false,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = server;
    container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(dio),
        accessProvider.overrideWith((ref) async => _access(routes)),
        currentWorkspaceProvider.overrideWith((ref) => ref.watch(_workspace)),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          theme: dark
              ? FlexThemeConfig.dark(AppColorScheme.brand)
              : FlexThemeConfig.light(AppColorScheme.brand),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
          home: const Scaffold(body: OfflineReconciliationScreen()),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  group('the findings', () {
    testWidgets('each invoice with its number, status and the web\'s words', (
      tester,
    ) async {
      server.pages[null] = _page([
        _row(1, number: '000123', issues: _allIssues.keys.toList()),
        _row(2, number: 'SI-2', status: 'voided'),
        _row(3, issues: ['LOCAL_ARCHIVE_SOMETHING_NEW']),
      ]);
      await pump(tester);
      expect(find.text('000123'), findsOneWidget);
      for (final words in _allIssues.values) {
        expect(find.text(words), findsOneWidget);
      }
      expect(find.text(_none), findsOneWidget);
      // No number: the source id. An unknown finding is still a finding.
      expect(find.text('Source invoice #3'), findsOneWidget);
      expect(find.text('Saved evidence needs review.'), findsOneWidget);
      expect(find.bySemanticsLabel('Invoice, 000123'), findsOneWidget);
    });

    testWidgets('read fresh, and never from bir-eis (REL-1)', (tester) async {
      await pump(tester);
      final request = server.checks.single;
      expect(request.method, 'GET');
      expect(request.headers['Cache-Control'], 'no-store');
      expect(request.uri.queryParameters, {'limit': '25'});
      expect(
        server.requests.where((r) => r.uri.path.contains('bir-eis')),
        isEmpty,
      );
    });

    testWidgets('no invoices: an empty state, not "no discrepancy"', (
      tester,
    ) async {
      server.pages[null] = _page([]);
      await pump(tester);
      expect(
        find.text('No issued invoices to check in this scope.'),
        findsOneWidget,
      );
      expect(find.text(_none), findsNothing);
    });

    test('a malformed answer is refused, never shown as an all-clear', () {
      for (final bad in [
        null,
        <String, Object?>{},
        _page([])..['hasMore'] = true,
        _page([_row(1)..remove('issues')]),
        _page([_row(1)..['invoiceStatus'] = null]),
      ]) {
        expect(() => parseLocalArchiveChecks(bad), throwsFormatException);
      }
    });
  });

  group('pages', () {
    testWidgets('more is loaded from the server\'s cursor, below the rows', (
      tester,
    ) async {
      server.pages[null] = _page([_row(1, number: 'SI-1')], next: 1);
      server.pages[1] = _page([_row(2, number: 'SI-2')]);
      await pump(tester);
      expect(find.text('SI-2'), findsNothing);
      await tester.tap(find.text('Load more checks'));
      await tester.pumpAndSettle();
      expect(find.text('SI-1'), findsOneWidget);
      expect(find.text('SI-2'), findsOneWidget);
      expect(find.text('Load more checks'), findsNothing);
      expect(server.checks.last.uri.queryParameters, {
        'limit': '25',
        'afterInvoiceId': '1',
      });
    });

    testWidgets('a failed next page keeps the rows and can be retried', (
      tester,
    ) async {
      server.pages[null] = _page([_row(1, number: 'SI-1')], next: 1);
      await pump(tester);
      await tester.tap(find.text('Load more checks'));
      await tester.pumpAndSettle();
      expect(find.text('SI-1'), findsOneWidget);
      server.pages[1] = _page([_row(2, number: 'SI-2')]);
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.text('SI-2'), findsOneWidget);
    });

    testWidgets('a workspace switch reads again from the first page (P03)', (
      tester,
    ) async {
      server.pages[null] = _page([_row(1, number: 'SI-1')], next: 1);
      server.pages[1] = _page([_row(2, number: 'SI-2')], next: 2);
      await pump(tester);
      await tester.tap(find.text('Load more checks'));
      await tester.pumpAndSettle();
      server.requests.clear();
      server.pages[null] = _page([_row(9, number: 'OTHER-9')], next: 9);
      container.read(_workspace.notifier).select(_ws('south'));
      await tester.pumpAndSettle();
      expect(find.text('SI-1'), findsNothing);
      expect(find.text('SI-2'), findsNothing);
      expect(find.text('OTHER-9'), findsOneWidget);
      expect(server.checks.map((r) => r.uri.queryParameters), [
        {'limit': '25'},
      ]);
    });
  });

  group('refused and failed reads', () {
    testWidgets('a refusal shows denied for the section only', (tester) async {
      server.status = 403;
      await pump(tester);
      expect(
        find.text('Your account can’t view the local invoice checks here.'),
        findsOneWidget,
      );
      expect(find.text(_none), findsNothing);
      expect(find.text('Offline invoice mappings (0)'), findsOneWidget);
    });

    testWidgets('a failure says no result is available, then Retry works', (
      tester,
    ) async {
      server.status = 500;
      await pump(tester);
      expect(
        find.text(
          'Evidence checks could not be loaded. No reconciliation result is '
          'available.',
        ),
        findsOneWidget,
      );
      server.status = 200;
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.text(_none), findsOneWidget);
    });
  });

  group('who sees it', () {
    test('either invoice grant; never the reconciliation grant alone', () {
      bool can(String route) =>
          _access({route}).can(Capability.downtimeArchiveView);
      expect(can(_invoice), isTrue);
      expect(can(_officialReceipt), isTrue);
      expect(can(_reconciliation), isFalse);
      final destination = shellDestinations.firstWhere(
        (d) => d.path == reconciliationPath,
      );
      expect(destination.visible(_access({_officialReceipt})), isTrue);
      expect(destination.visible(_access(const {})), isFalse);
    });

    testWidgets('only the reconciliation grant: the rest of the screen, and '
        'the checks are never asked for', (tester) async {
      await pump(tester, routes: {_reconciliation});
      expect(find.text('Offline invoice mappings (0)'), findsOneWidget);
      expect(find.text(_title), findsNothing);
      expect(server.checks, isEmpty);
    });

    testWidgets('only the official receipt grant: the checks alone', (
      tester,
    ) async {
      await pump(tester, routes: {_officialReceipt});
      expect(find.text(_title), findsOneWidget);
      expect(server.requests.map((r) => r.uri.path), [_path]);
    });

    testWidgets('no grant: denied only, and the checks are never asked for', (
      tester,
    ) async {
      server.status = 403;
      await pump(tester, routes: const {});
      expect(
        find.textContaining('can’t view offline numbers or reconciliation'),
        findsOneWidget,
      );
      expect(find.text(_title), findsNothing);
      expect(server.checks, isEmpty);
    });
  });

  group('360x640 at 200 % text', () {
    for (final dark in [false, true]) {
      testWidgets('fits and stays readable, ${dark ? 'dark' : 'light'}', (
        tester,
      ) async {
        server.pages[null] = _page([
          _row(
            1,
            number: 'SI-BRANCH-00001-000000000123',
            status: 'partially_paid',
            issues: _allIssues.keys.toList(),
          ),
          _row(2, number: 'SI-2'),
        ], next: 2);
        await pump(
          tester,
          size: const Size(360, 640),
          textScale: 2,
          dark: dark,
        );
        await tester.scrollUntilVisible(
          find.text('Load more checks'),
          300,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      });
    }
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int status = 200;

  /// Answers by `afterInvoiceId`; a missing page fails.
  final pages = <int?, Map<String, Object?>>{
    null: _page([_row(1, number: 'SI-1')]),
  };

  Iterable<RequestOptions> get checks =>
      requests.where((r) => r.uri.path == _path);

  ResponseBody _json(Object? body, [int status = 200]) =>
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
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/offline-reconciliation')) {
      return _json({'invoices': <Object>[], 'notices': <Object>[]});
    }
    if (path.endsWith('/offline-blocks')) return _json(<Object>[]);
    if (status != 200) return _json({'message': 'refused'}, status);
    final after = options.uri.queryParameters['afterInvoiceId'];
    final page = pages[after == null ? null : int.parse(after)];
    return page == null ? _json({'message': 'failed'}, 500) : _json(page);
  }

  @override
  void close({bool force = false}) {}
}
