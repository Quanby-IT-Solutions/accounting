// RON-360: the administrator-only audit trail: read-only, fresh, server
// paged, no void / retire / release / edit action.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/offline/data/offline_audit_trail.dart';
import 'package:mobile/features/offline/presentation/audit_trail_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

Map<String, Object?> _row(
  int id,
  String kind, {
  String? reference = 'OFF-20261210-0007',
  String? oldNumber,
  String? newNumber,
  String? reason,
  String? actor = 'Admin One',
  String? deviceTime = '2026-12-10T01:00:00.000Z',
}) => {
  'id': id,
  'kind': kind,
  'occurredAt': '2026-12-10T02:30:00.000Z',
  'deviceTime': deviceTime,
  'actorUserId': 'u1',
  'actorName': actor,
  'branchId': 1,
  'reference': reference,
  'oldNumber': oldNumber,
  'newNumber': newNumber,
  'reason': reason,
  'activity': 'server words that are never shown',
};

final _rows = [
  _row(
    3,
    'number_change',
    reference: 'OFF-20261210-0008',
    oldNumber: '0000010',
    newNumber: '0000011',
    reason: 'created_later',
  ),
  _row(2, 'draft_captured'),
  _row(1, 'refused', actor: null, deviceTime: null),
];

Workspace _ws() => const Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'Branch 1',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access({bool admin = true}) {
  final facts = AccessFacts(
    allowedRoutes: const {
      '/accounting/offline-reconciliation',
      '/accounting/sales-invoice',
    },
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

final _forbidden = RegExp(
  r'void|retire|release|edit|delete|remove|reserve|renumber',
  caseSensitive: false,
);

void main() {
  late _Server server;

  setUp(() => server = _Server());

  Future<ProviderContainer> pump(
    WidgetTester tester, {
    Access? access,
    Size size = const Size(360, 640),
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
        accessProvider.overrideWith((ref) async => access ?? _access()),
        currentWorkspaceProvider.overrideWith((ref) => _ws()),
        auditTrailClockProvider.overrideWithValue(
          () => DateTime.utc(2026, 12, 14, 4),
        ),
      ],
    );
    addTearDown(c.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp(
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
          home: const Scaffold(body: AuditTrailScreen()),
        ),
      ),
    );
    await tester.pumpAndSettle();
    return c;
  }

  group('parsing', () {
    test('rows keep the server strings, leading zeros included', () {
      final page = parseAuditTrail({
        'rows': _rows,
        'total': 3,
        'limit': 50,
        'offset': 0,
      });
      expect(page.rows, hasLength(3));
      expect(page.rows.first.oldNumber, '0000010');
      expect(page.rows.first.numberChangeText, '0000010 → 0000011');
      expect(page.rows.last.deviceTime, isNull);
      expect(page.rows.last.actorName, isNull);
      expect(page.total, 3);
    });

    test('an unknown kind is "Other activity"; a bad shape throws', () {
      final page = parseAuditTrail({
        'rows': [_row(9, 'something_new')],
        'total': 1,
        'limit': 50,
        'offset': 0,
      });
      expect(page.rows.single.label, 'Other activity');
      expect(() => parseAuditTrail(<String>[]), throwsFormatException);
      expect(() => parseAuditTrail({'rows': 1}), throwsFormatException);
    });

    test('reasons are fixed words; unknown reasons are not shown', () {
      expect(
        numberChangeReasonWords('created_later'),
        'Another invoice was created earlier',
      );
      expect(
        numberChangeReasonWords('posted_kept'),
        'The other invoice was already posted',
      );
      expect(
        numberChangeReasonWords('clock_skew_ignored'),
        'Phone clock was ignored',
      );
      expect(numberChangeReasonWords('free text'), isNull);
    });
  });

  group('filters', () {
    test('query keys follow the contract', () {
      final filters = AuditTrailFilters(
        BusinessDate.tryParse('2026-12-08')!,
        BusinessDate.tryParse('2026-12-14')!,
        kind: AuditTrailKind.numberChange,
        search: ' OFF-1 ',
      );
      expect(filters.query(50), {
        'from': '2026-12-08',
        'to': '2026-12-14',
        'kind': 'number_change',
        'search': 'OFF-1',
        'limit': 50,
        'offset': 50,
      });
    });

    test('a period or search that cannot be asked for is refused', () {
      final from = BusinessDate.tryParse('2026-12-14')!;
      final to = BusinessDate.tryParse('2026-12-08')!;
      expect(AuditTrailFilters(from, to).error, isNotNull);
      expect(AuditTrailFilters(to, from).error, isNull);
      expect(AuditTrailFilters(to, from, search: 'x' * 101).error, isNotNull);
    });
  });

  group('capability and navigation', () {
    test('administrators with the grant only', () {
      expect(_access().can(Capability.auditTrailView), isTrue);
      expect(_access(admin: false).can(Capability.auditTrailView), isFalse);
    });

    test('the destination is hidden from non-administrators', () {
      final entry = shellDestinations.firstWhere((d) => d.id == 'audit-trail');
      expect(entry.path, '/more/audit-trail');
      expect(entry.visible(_access()), isTrue);
      expect(entry.visible(_access(admin: false)), isFalse);
      expect(entry.actions, isEmpty);
    });
  });

  group('states', () {
    testWidgets('loaded: fresh read for the last 7 Manila days', (
      tester,
    ) async {
      await pump(tester);
      expect(server.paths, ['/api/v1/offline-audit-trail']);
      expect(server.noStore, [true]);
      expect(server.queries.single['from'], '2026-12-08');
      expect(server.queries.single['to'], '2026-12-14');
      expect(server.queries.single['limit'], '50');
      expect(find.text('Invoice number changed'), findsOneWidget);
      expect(find.text('Offline draft captured'), findsOneWidget);
      expect(find.text('Offline issue refused'), findsOneWidget);
      expect(find.text('server words that are never shown'), findsNothing);
    });

    testWidgets('a number change reads old → new with its reason', (
      tester,
    ) async {
      await pump(tester);
      expect(find.text('0000010 → 0000011'), findsOneWidget);
      expect(find.text('Another invoice was created earlier'), findsOneWidget);
      expect(find.text('Dec 10, 2026, 10:30 AM (Manila)'), findsWidgets);
      expect(find.text('Device time (unverified)'), findsWidgets);
      expect(find.text('Admin One'), findsWidgets);
    });

    testWidgets('empty: its own state', (tester) async {
      server.rows = [];
      await pump(tester);
      expect(find.textContaining('No audit trail entries'), findsOneWidget);
    });

    testWidgets('a failed read shows its state, never earlier rows', (
      tester,
    ) async {
      server.status = 500;
      await pump(tester);
      expect(find.text('0000010 → 0000011'), findsNothing);
      expect(find.text('Retry'), findsWidgets);
    });

    testWidgets('a refused read shows only denied', (tester) async {
      server.status = 403;
      await pump(tester);
      expect(find.text('0000010 → 0000011'), findsNothing);
      expect(
        tester
            .widgetList<StateView>(find.byType(StateView))
            .map((view) => view.state),
        contains(ViewState.denied),
      );
    });

    testWidgets('without the key the server is still asked; only denied', (
      tester,
    ) async {
      server.status = 403;
      await pump(tester, access: _access(admin: false));
      expect(server.paths, ['/api/v1/offline-audit-trail']);
      expect(find.textContaining('can’t view the audit trail'), findsOneWidget);
      expect(find.text('0000010 → 0000011'), findsNothing);
    });

    testWidgets('server paging: load more appends the next offset', (
      tester,
    ) async {
      server.total = 4;
      await pump(tester);
      await tester.scrollUntilVisible(
        find.text('Load more'),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Load more'));
      await tester.pumpAndSettle();
      expect(server.queries.last['offset'], '3');
    });

    testWidgets('an invalid period is never sent', (tester) async {
      final c = await pump(tester);
      final state =
          tester.state<State>(find.byType(AuditTrailScreen)) as dynamic;
      final filters = c.read(auditTrailFilterStateProvider);
      state.applyFilters(AuditTrailFilters(filters.to, filters.from));
      await tester.pumpAndSettle();
      expect(find.textContaining('before the start date'), findsOneWidget);
      expect(server.paths, hasLength(1));
    });
  });

  group('read-only', () {
    testWidgets('no void, retire, release or edit action anywhere', (
      tester,
    ) async {
      await pump(tester);
      final labels = [
        for (final text in tester.widgetList<Text>(
          find.descendant(
            of: find.byWidgetPredicate((w) => w is ButtonStyleButton),
            matching: find.byType(Text),
          ),
        ))
          text.data ?? '',
      ];
      expect(labels.where(_forbidden.hasMatch), isEmpty);
      expect(find.byType(IconButton), findsNothing);
    });

    testWidgets('only GET is used', (tester) async {
      await pump(tester);
      expect(server.methods.toSet(), {'GET'});
    });
  });

  testWidgets('360x640 at 200 % text: no overflow', (tester) async {
    await pump(tester, textScale: 2);
    expect(tester.takeException(), isNull);
    await tester.drag(find.byType(ListView), const Offset(0, -1500));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('dark theme: no overflow', (tester) async {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await pump(tester, textScale: 2);
    expect(tester.takeException(), isNull);
  });
}

class _Server implements HttpClientAdapter {
  final paths = <String>[];
  final methods = <String>[];
  final noStore = <bool>[];
  final queries = <Map<String, String>>[];
  int status = 200;
  int? total;
  List<Map<String, Object?>>? rows;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    paths.add(options.uri.path);
    methods.add(options.method);
    noStore.add(options.headers['Cache-Control'] == 'no-store');
    queries.add(options.uri.queryParameters);
    Object body = {'message': 'refused'};
    if (status == 200) {
      final list = rows ?? _rows;
      body = {
        'rows': list,
        'total': total ?? list.length,
        'limit': 50,
        'offset': int.parse(options.uri.queryParameters['offset'] ?? '0'),
      };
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
