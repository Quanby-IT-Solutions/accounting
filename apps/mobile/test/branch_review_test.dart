// RON-367: the onboarding team reviews branch requests: the list, one
// request with its documents, and one decision that is sent once (P08, P09).
// Any other account sees denied only, and the server is asked so that the
// refusal is audited (P15).
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/drift.dart' show Value;
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/admin/data/branch_review.dart';
import 'package:mobile/features/admin/presentation/onboarding_review_screens.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart'
    show applicantRecordContext;
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/setup/data/branch_requests.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/operation_records.dart';

import 'support/branch_request_harness.dart';

const _base = '/review';
const _list = '$_base/branches';

final _routes = [
  GoRoute(
    path: _base,
    builder: (_, _) =>
        const Scaffold(body: OnboardingApplicationsScreen(basePath: _base)),
    routes: onboardingReviewRoutes(
      _base,
      wrap: (title, body) => Scaffold(
        appBar: AppBar(title: Text(title)),
        body: body,
      ),
    ),
  ),
];

final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9'
  'awAAAABJRU5ErkJggg==',
);

class _ReviewServer implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  var items = <Map<String, Object?>>[branchRequestJson()];

  /// Answers for the next decisions: a status or a [Lost].
  final answers = <Object>[];

  /// 403 for every read, as for an account that may not review.
  bool refuses = false;

  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  ResponseBody _json(Object? body, [int status = 200]) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  Map<String, Object?> _apply(RequestOptions options) {
    final id = options.uri.pathSegments.reversed.elementAt(1);
    final at = items.indexWhere((item) => item['id'] == id);
    final body = options.data as Map;
    final approve = body['decision'] == 'approve';
    return items[at] = {
      ...items[at],
      'version': (body['version'] as int) + 1,
      'status': approve ? 'approved' : 'changes_requested',
      'corrections': approve ? const <Object?>[] : body['corrections'] ?? [],
      'reviewNote': approve ? null : body['note'],
    };
  }

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    Never drop() => throw DioException.connectionError(
      requestOptions: options,
      reason: 'lost',
    );
    final path = options.uri.path;
    if (refuses) return _json({'message': 'Server words'}, 403);
    if (options.method == 'POST') {
      final next = answers.isEmpty ? 200 : answers.removeAt(0);
      if (next == Lost.beforeSaving) drop();
      if (next is int && next >= 300) {
        return _json({'message': 'Server words'}, next);
      }
      final decided = _apply(options);
      if (next == Lost.afterSaving) drop();
      return _json(decided);
    }
    if (path.contains('/documents/')) return ResponseBody.fromBytes(_png, 200);
    if (path.endsWith('/onboarding/review')) {
      return _json({'items': const <Object?>[], 'nextCursor': null});
    }
    final page = int.parse(options.uri.queryParameters['page']!);
    final search = options.uri.queryParameters['search'];
    final found = [
      for (final item in items)
        if (search == null ||
            ((item['details']! as Map)['name'] as String).contains(search))
          item,
    ];
    return _json({
      'items': found.skip((page - 1) * 10).take(10).toList(),
      'total': found.length,
      'pending': found.length,
    });
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late BranchHarness h;
  late _ReviewServer server;
  setUp(() {
    h = BranchHarness();
    server = _ReviewServer();
  });
  tearDown(() => h.db.close());

  Future<void> pump(
    WidgetTester tester,
    String at, {
    bool reviewer = true,
    bool dedicated = false,
    Size size = const Size(800, 3200),
    double textScale = 1,
    bool dark = false,
  }) => h.pump(
    tester,
    routes: _routes,
    at: at,
    adapter: server,
    access: branchAccess(admin: false, reviewer: reviewer),
    user: UserModel(
      id: 'reviewer-1',
      name: 'Rita Reviewer',
      email: 'rita@example.com',
      isOnboardingAdmin: dedicated,
    ),
    size: size,
    textScale: textScale,
    dark: dark,
  );

  Future<void> tap(WidgetTester tester, String text) =>
      tapBranch(tester, find.text(text).last);

  Future<void> approve(WidgetTester tester) async {
    await tap(tester, 'Approve branch');
    expect(find.text('Approve 002 · Davao?'), findsOneWidget);
    await tapBranch(
      tester,
      find.descendant(
        of: find.byType(AlertDialog),
        matching: find.text('Approve branch'),
      ),
    );
  }

  const approvedText =
      'Branch approved and added. The client will be emailed to set up its '
      'invoice numbers.';

  test('a lost decision is recognised only by its own facts', () {
    BranchRequest saved(Map<String, Object?> json) =>
        BranchRequest.fromJson({...branchRequestJson(), ...json});
    const approve = {'version': 1, 'decision': 'approve'};
    const correct = {
      'version': 1,
      'decision': 'request_changes',
      'note': 'Please fix',
      'corrections': [
        {'item': 'address', 'remark': 'COR'},
      ],
    };
    expect(traceOfDecision(saved({}), approve), DecisionTrace.notRecorded);
    expect(traceOfDecision(null, approve), DecisionTrace.superseded);
    expect(
      traceOfDecision(saved({'version': 2, 'status': 'approved'}), approve),
      DecisionTrace.recorded,
    );
    final returned = {
      'version': 2,
      'status': 'changes_requested',
      'reviewNote': 'Please fix',
      'corrections': correct['corrections'],
    };
    expect(traceOfDecision(saved(returned), correct), DecisionTrace.recorded);
    expect(traceOfDecision(saved(returned), approve), DecisionTrace.superseded);
    // Another reviewer's other words.
    expect(
      traceOfDecision(saved({...returned, 'reviewNote': 'Other'}), correct),
      DecisionTrace.superseded,
    );
    expect(
      traceOfDecision(saved({...returned, 'version': 3}), correct),
      DecisionTrace.superseded,
    );
  });

  group('the list', () {
    testWidgets('opens from the applications and shows each status', (
      tester,
    ) async {
      server.items = [
        branchRequestJson(),
        branchRequestJson(id: 'r2', details: {'name': 'Cebu'}, updated: []),
        branchRequestJson(
          id: 'r3',
          details: {'name': 'Iloilo'},
          status: 'approved',
        ),
      ];
      await pump(tester, _base);
      await tap(tester, 'Branch requests');
      expect(find.text('002 · Davao'), findsOneWidget);
      expect(find.text('For review'), findsOneWidget);
      expect(find.text('Resubmitted, for review'), findsOneWidget);
      expect(find.text('Approved'), findsOneWidget);
    });

    testWidgets('is paged and searched by the server', (tester) async {
      server.items = [
        for (var i = 0; i < 12; i++)
          branchRequestJson(id: 'r$i', details: {'name': 'Branch $i.'}),
      ];
      await pump(tester, _list);
      expect(find.text('Page 1 of 2'), findsOneWidget);
      await tap(tester, 'Next page');
      expect(find.text('002 · Branch 11.'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'Branch 3.');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      expect(server.requests.last.uri.queryParameters, {
        'page': '1',
        'search': 'Branch 3.',
      });
      expect(find.text('002 · Branch 3.'), findsOneWidget);
      expect(find.text('002 · Branch 11.'), findsNothing);
    });

    testWidgets('says when there is nothing', (tester) async {
      server.items = [];
      await pump(tester, _list);
      expect(find.text('No branch requests yet.'), findsOneWidget);
    });
  });

  group('who may review', () {
    for (final at in [_list, '$_list/r1', '$_list/r1/documents/d1']) {
      testWidgets('any other account sees denied only, and is audited: $at', (
        tester,
      ) async {
        server.refuses = true;
        await pump(tester, at, reviewer: false);
        expect(find.textContaining('Davao'), findsNothing);
        expect(find.text('Approve branch'), findsNothing);
        expect(find.byType(TextField), findsNothing);
        // One read, so the server refuses and writes its audit row.
        final asked = server.requests.single;
        expect(asked.method, 'GET');
        expect(asked.uri.path, endsWith('/onboarding/branch-requests'));
      });
    }

    testWidgets('nothing is shown even if the server answers', (tester) async {
      await pump(tester, _list, reviewer: false);
      expect(find.textContaining('Davao'), findsNothing);
    });

    testWidgets('a dedicated reviewer is let in', (tester) async {
      await pump(tester, _list, reviewer: false, dedicated: true);
      expect(find.text('002 · Davao'), findsOneWidget);
    });
  });

  group('one request', () {
    testWidgets('is found on a later page', (tester) async {
      server.items = [
        for (var i = 0; i < 11; i++)
          branchRequestJson(id: 'r$i', details: {'name': 'Branch $i'}),
      ];
      await pump(tester, '$_list/r10');
      expect(find.text('002 · Branch 10'), findsOneWidget);
    });

    testWidgets('a change shows the current value where it differs', (
      tester,
    ) async {
      server.items = [
        branchRequestJson(
          type: 'change',
          branchId: 2,
          current: {
            'code': '002',
            'tinBranchSuffix': '00002',
            'name': 'Old Davao',
            'address': '2 Example Street, Davao City',
            'rdo': '',
          },
        ),
      ];
      await pump(tester, '$_list/r1');
      expect(find.textContaining('Change to an approved branch'), findsOne);
      expect(find.text('Now: Old Davao'), findsOneWidget);
      expect(find.text('Now: blank'), findsOneWidget);
      expect(find.textContaining('Now: '), findsNWidgets(2));
      expect(find.text('Approve change'), findsOneWidget);
    });

    testWidgets('a resubmitted one shows what was and was not corrected', (
      tester,
    ) async {
      server.items = [
        branchRequestJson(
          version: 3,
          updated: ['address'],
          corrections: [
            {'item': 'address', 'remark': 'Match the COR'},
            {'item': 'rdo'},
          ],
          reviewNote: 'Almost there',
        ),
      ];
      await pump(tester, '$_list/r1');
      expect(find.text('Updated: Registered address.'), findsOneWidget);
      expect(find.text('Registered address: Match the COR'), findsOneWidget);
      expect(
        find.text('Revenue District Office (not changed)'),
        findsOneWidget,
      );
      expect(find.text('Almost there'), findsOneWidget);
    });

    testWidgets('a decided one offers no decision', (tester) async {
      server.items = [branchRequestJson(status: 'approved', version: 2)];
      await pump(tester, '$_list/r1');
      expect(find.text('Approve branch'), findsNothing);
      expect(find.text('Request corrections'), findsNothing);
    });

    testWidgets('one that is gone says so', (tester) async {
      await pump(tester, '$_list/other');
      expect(find.text('Request not found'), findsOneWidget);
    });

    testWidgets('a document is read through the reviewer’s route', (
      tester,
    ) async {
      server.items = [
        branchRequestJson(
          documents: [
            {
              'id': 'd1',
              'kind': 'bir-registration',
              'name': 'cor.png',
              'size': 68,
              'mimeType': 'image/png',
            },
          ],
        ),
      ];
      await pump(tester, '$_list/r1');
      await tap(tester, 'cor.png');
      expect(
        server.requests.map((r) => r.uri.path),
        contains(endsWith('/onboarding/branch-requests/r1/documents/d1')),
      );
      expect(find.byType(Image), findsOneWidget);
    });
  });

  group('deciding', () {
    testWidgets('approve: confirmed, recorded, then sent with its UUID', (
      tester,
    ) async {
      await pump(tester, '$_list/r1');
      await approve(tester);
      final write = server.writes.single;
      expect(write.uri.path, endsWith('/branch-requests/r1/decision'));
      expect(write.data, {'version': 1, 'decision': 'approve'});
      final record = (await h.saved()).single;
      expect(record.operationUuid, BranchServer.keyOf(write));
      expect(record.state, OperationState.confirmed.name);
      expect(find.text(approvedText), findsOneWidget);
      expect(find.text('Approved'), findsOneWidget);
      expect(find.text('Approve branch'), findsNothing);
    });

    testWidgets('corrections need an item or a note', (tester) async {
      await pump(tester, '$_list/r1');
      await tap(tester, 'Request corrections');
      await tap(tester, 'Send to the client');
      expect(server.writes, isEmpty);
      await tap(tester, 'Registered address');
      await tester.enterText(
        find.byKey(const ValueKey('remark-address')),
        'Match the COR',
      );
      await tap(tester, 'Branch name');
      await tap(tester, 'Branch name');
      await tester.enterText(
        find.byKey(const ValueKey('corrections-note')),
        'Please send it again',
      );
      await tester.pumpAndSettle();
      await tap(tester, 'Send to the client');
      expect(server.writes.single.data, {
        'version': 1,
        'decision': 'request_changes',
        'note': 'Please send it again',
        'corrections': [
          {'item': 'address', 'remark': 'Match the COR'},
        ],
      });
      expect(
        find.text('Corrections requested. The client will be emailed.'),
        findsOneWidget,
      );
      expect(find.text('Corrections requested'), findsOneWidget);
    });

    testWidgets('a change offers no correction of its code', (tester) async {
      server.items = [branchRequestJson(type: 'change', branchId: 2)];
      await pump(tester, '$_list/r1');
      await tap(tester, 'Request corrections');
      expect(find.text('Branch name'), findsWidgets);
      expect(
        find.widgetWithText(CheckboxListTile, 'Branch code'),
        findsNothing,
      );
    });

    testWidgets('a lost answer is settled by reading the request again', (
      tester,
    ) async {
      server.answers.add(Lost.afterSaving);
      await pump(tester, '$_list/r1');
      await approve(tester);
      expect(server.writes, hasLength(1));
      expect((await h.saved()).single.state, OperationState.confirmed.name);
      expect(find.text(approvedText), findsOneWidget);
    });

    testWidgets('one not recorded is sent again with the same key and body', (
      tester,
    ) async {
      server.answers.add(Lost.beforeSaving);
      await pump(tester, '$_list/r1');
      await approve(tester);
      expect(find.text('We couldn’t confirm your decision'), findsOneWidget);
      expect((await h.saved()).single.state, OperationState.unknown.name);
      // No other decision can be started meanwhile.
      await tap(tester, 'Request corrections');
      expect(find.text('Send to the client'), findsNothing);

      await tap(tester, 'Try again');
      final [first, second] = server.writes;
      expect(BranchServer.keyOf(second), BranchServer.keyOf(first));
      expect(second.data, first.data);
      expect((await h.saved()).single.state, OperationState.confirmed.name);
    });

    testWidgets('another reviewer’s decision is shown, not repeated', (
      tester,
    ) async {
      server.answers.add(409);
      await pump(tester, '$_list/r1');
      server.items = [branchRequestJson(version: 2, status: 'approved')];
      await approve(tester);
      expect(server.writes, hasLength(1));
      expect(find.text(branchDecisionRefusal(409)), findsOneWidget);
      expect(find.text('Approve branch'), findsNothing);
      expect((await h.saved()).single.state, OperationState.refused.name);
    });

    testWidgets('a refusal shows fixed words', (tester) async {
      server.answers.add(403);
      await pump(tester, '$_list/r1');
      await approve(tester);
      expect(find.text(branchDecisionRefusal(403)), findsOneWidget);
      expect(find.textContaining('Server words'), findsNothing);
    });

    for (final (name, ago, offered) in [
      ('a recent', const Duration(seconds: 5), true),
      ('an old', const Duration(minutes: 10), false),
    ]) {
      testWidgets('$name lost decision is settled when the request is opened '
          'again', (tester) async {
        final record = await h.records.begin(
          applicantRecordContext('reviewer-1'),
          operation: WriteOperation.branchRequestDecide,
          payload: {
            'id': 'r1',
            'body': {'version': 1, 'decision': 'approve'},
          },
        );
        await h.db
            .update(h.db.operationRecords)
            .replace(
              record.copyWith(
                state: OperationState.unknown.name,
                lastAttemptAt: Value(DateTime.now().subtract(ago)),
              ),
            );
        await pump(tester, '$_list/r1');
        expect(find.text('Try again'), offered ? findsOneWidget : findsNothing);
        expect(
          find.text('Your last decision was not recorded. Decide again.'),
          offered ? findsNothing : findsOneWidget,
        );
        expect(
          (await h.saved()).single.state,
          (offered ? OperationState.unknown : OperationState.refused).name,
        );
        expect(server.writes, isEmpty);
      });
    }
  });

  for (final dark in [false, true]) {
    for (final (name, at) in [
      ('list', _list),
      ('request', '$_list/r1'),
      ('corrections', '$_list/r1'),
    ]) {
      testWidgets('360x640 at 200 % text, ${dark ? 'dark' : 'light'}: $name', (
        tester,
      ) async {
        server.items = [
          branchRequestJson(
            version: 3,
            type: 'change',
            branchId: 2,
            current: {'name': 'Old Davao', 'rdo': 'RDO 1'},
            updated: ['address'],
            corrections: [
              {'item': 'address', 'remark': 'Match the COR'},
            ],
            reviewNote: 'Almost there',
          ),
          for (var i = 2; i < 13; i++) branchRequestJson(id: 'r$i'),
        ];
        await pump(
          tester,
          at,
          size: const Size(360, 640),
          textScale: 2,
          dark: dark,
        );
        if (name == 'corrections') {
          await tap(tester, 'Request corrections');
          await tap(tester, 'Branch name');
        }
        expect(tester.takeException(), isNull);
        final scroll = find.byType(Scrollable).first;
        for (var i = 0; i < 12; i++) {
          await tester.drag(scroll, const Offset(0, -400), warnIfMissed: false);
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
        }
      });
    }
  }
}
