// RON-410: an administrator edits a branch request that waits for review, as
// on the web. The status stays `submitted`, so a lost answer is traced by
// the version, and a change is never sent twice (P08, P09).
import 'package:dio/dio.dart';
import 'package:drift/drift.dart' show Value;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/setup/data/branch_requests.dart';
import 'package:mobile/features/setup/presentation/providers/branch_requests_provider.dart';
import 'package:mobile/features/setup/presentation/screens/branch_numbering_screen.dart';
import 'package:mobile/features/setup/presentation/screens/branch_request_screen.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/operation_records.dart';

import 'support/branch_request_harness.dart';

const _list = '/more/branch-numbering';
const _edit = '$_list/request?id=r1';

final _routes = [
  GoRoute(
    path: _list,
    builder: (_, _) => const Scaffold(body: BranchNumberingScreen()),
    routes: [
      GoRoute(
        path: 'request',
        builder: (_, state) => Scaffold(
          body: BranchRequestScreen(requestId: state.uri.queryParameters['id']),
        ),
      ),
    ],
  ),
];

/// A waiting request that was corrected before: its old notes are still in
/// the answer.
Map<String, Object?> _waiting({int version = 3, String? address}) =>
    branchRequestJson(
      version: version,
      details: {'address': ?address},
      corrections: [
        {'item': 'address', 'remark': 'Use the COR address'},
        {'item': 'bir-registration', 'remark': 'Too blurred to read'},
      ],
      reviewNote: 'Almost there',
    );

const _changed =
    'This request changed while you were editing it, so your changes were '
    'not saved. Its latest details are below.';

void main() {
  late BranchHarness h;
  setUp(() => h = BranchHarness());
  tearDown(() => h.db.close());

  Future<void> pump(WidgetTester tester, [String at = _edit]) =>
      h.pump(tester, routes: _routes, at: at);
  Finder input(String name) => find.byKey(ValueKey('branch-$name'));
  String valueOf(WidgetTester tester, String name) =>
      tester.widget<TextField>(input(name)).controller!.text;
  Future<void> tap(WidgetTester tester, String text) =>
      tapBranch(tester, find.text(text).last);
  Future<void> change(WidgetTester tester) async {
    await tester.enterText(input('address'), '3 Edited Street');
    await tap(tester, 'Save changes');
  }

  test('a later version alone does not prove that an edit arrived', () {
    final details = branchRequestJson()['details'];
    bool sent(int version, {String status = 'submitted'}) =>
        isSentBranchRequest(
          BranchRequest.fromJson(
            branchRequestJson(version: version, status: status),
          ),
          {'id': 'r1', 'version': 3, 'details': details},
        );
    expect(sent(3), isFalse);
    expect(sent(4), isTrue);
    // Returned straight after version 3: the reviewer moved it, not the edit.
    expect(sent(4, status: 'changes_requested'), isFalse);
    expect(sent(5, status: 'changes_requested'), isTrue);
  });

  testWidgets('a waiting request offers Edit request, a returned one its own', (
    tester,
  ) async {
    h.server.open.addAll([
      _waiting(),
      branchRequestJson(id: 'r2', status: 'changes_requested'),
    ]);
    await pump(tester, _list);
    expect(find.text('Edit request'), findsOneWidget);
    expect(find.text('Correct and send again'), findsOneWidget);
    expect(find.text('What to correct'), findsNothing);
  });

  testWidgets('it opens with what was saved, and the save keeps the document', (
    tester,
  ) async {
    h.server.open.add(_waiting());
    await pump(tester, _list);
    await tap(tester, 'Edit request');
    expect(find.text('Edit your branch request'), findsOneWidget);
    expect(valueOf(tester, 'name'), 'Davao');
    expect(valueOf(tester, 'rdo'), 'RDO 113A');
    expect(find.text('cor.pdf'), findsOneWidget);
    // The old corrections were already answered.
    expect(find.textContaining('Needs correction'), findsNothing);
    expect(find.text('Note from our team'), findsNothing);
    expect(find.text('Almost there'), findsNothing);

    await change(tester);
    final write = h.server.writes.single;
    expect(
      BranchServer.requestOf(write),
      allOf(
        containsPair('id', 'r1'),
        containsPair('version', 3),
        containsPair('keep', ['bir-registration']),
        containsPair('details', containsPair('address', '3 Edited Street')),
      ),
    );
    final record = (await h.saved()).single;
    expect(record.operationUuid, BranchServer.keyOf(write));
    expect(record.state, OperationState.confirmed.name);
    expect(find.text('Branch request changes saved'), findsOneWidget);
    expect(find.text('3 Edited Street'), findsOneWidget);
  });

  testWidgets('a returned request keeps its title, notes and button', (
    tester,
  ) async {
    h.server.open.add({..._waiting(), 'status': 'changes_requested'});
    await pump(tester);
    expect(find.text('Correct your branch request'), findsOneWidget);
    expect(find.text('Almost there'), findsOneWidget);
    expect(find.text('Send again'), findsOneWidget);
  });

  testWidgets('the BIR certificate is still required', (tester) async {
    h.server.open.add(_waiting());
    await pump(tester);
    await tapBranch(tester, find.byTooltip('Remove cor.pdf'));
    await tap(tester, 'Save changes');
    expect(h.server.writes, isEmpty);
    expect(find.text('Upload this document to continue.'), findsOneWidget);
    expect(find.textContaining('Not saved. Check:'), findsOneWidget);
  });

  testWidgets('decided meanwhile: it says so and nothing is left to send', (
    tester,
  ) async {
    h.server.open.add(_waiting());
    await pump(tester, _list);
    await tap(tester, 'Edit request');
    h.server.open.clear();
    h.server.answers.add(409);
    await change(tester);
    expect(
      find.text('This request was already decided or cancelled.'),
      findsOneWidget,
    );
    expect((await h.saved()).single.state, OperationState.refused.name);
    await tap(tester, 'Back to branches');
    expect(find.text('Edit request'), findsNothing);
    expect(find.text('For review'), findsNothing);
  });

  testWidgets('returned meanwhile: the latest request is loaded', (
    tester,
  ) async {
    h.server.open.add(_waiting());
    await pump(tester);
    h.server.open[0] = {..._waiting(version: 4), 'status': 'changes_requested'};
    h.server.answers.add(409);
    await change(tester);
    expect(find.text(_changed), findsOneWidget);
    expect(find.text('Correct your branch request'), findsOneWidget);
    expect(valueOf(tester, 'address'), '2 Example Street, Davao City');
    await tap(tester, 'Send again');
    expect(
      BranchServer.requestOf(h.server.writes.last),
      containsPair('version', 4),
    );
  });

  testWidgets('a code that is taken stays on its field', (tester) async {
    h.server.open.add(_waiting());
    await pump(tester);
    h.server.answers.add((
      409,
      {
        'error': {
          'details': {'field': 'code'},
        },
      },
    ));
    await change(tester);
    expect(find.text(_changed), findsNothing);
    expect(valueOf(tester, 'address'), '3 Edited Street');
    expect(
      tester.widget<TextField>(input('code')).decoration!.errorText,
      branchFieldRefusal('code', 409),
    );
  });

  group('a lost answer', () {
    setUp(() => h.server.open.add(_waiting()));

    testWidgets('saved: the later version settles it, nothing is sent again', (
      tester,
    ) async {
      h.server.answers.add(Lost.afterSaving);
      await pump(tester, _list);
      await tap(tester, 'Edit request');
      await change(tester);
      expect(h.server.writes, hasLength(1));
      expect((await h.saved()).single.state, OperationState.confirmed.name);
      expect(find.text('Branch request changes saved'), findsOneWidget);
    });

    testWidgets('not saved: still waiting at the same version, so it is not '
        'taken for saved', (tester) async {
      h.server.answers.add(Lost.beforeSaving);
      await pump(tester);
      // Nothing typed: the details alone could not tell them apart.
      await tap(tester, 'Save changes');
      expect((await h.saved()).single.state, OperationState.unknown.name);
      expect(
        find.text('We couldn’t confirm that your changes were saved'),
        findsOneWidget,
      );
      await tap(tester, 'Try again');
      final [first, second] = h.server.writes;
      expect(BranchServer.keyOf(second), BranchServer.keyOf(first));
      expect(BranchServer.requestOf(second), BranchServer.requestOf(first));
      expect(h.server.open.single['version'], 4);
      expect((await h.saved()).single.state, OperationState.confirmed.name);
    });

    testWidgets('moved on meanwhile: not offered to send again', (
      tester,
    ) async {
      h.server.answers.add(Lost.beforeSaving);
      await pump(tester);
      h.server.open[0] = {
        ..._waiting(version: 4),
        'status': 'changes_requested',
      };
      await change(tester);
      expect(find.text('Try again'), findsNothing);
      expect(find.text(_changed), findsOneWidget);
      expect(h.server.writes, hasLength(1));
      expect((await h.saved()).single.state, OperationState.refused.name);
    });
  });

  group('opening the edit again after a lost answer', () {
    Future<void> earlier(Duration ago) async {
      final record = await h.records.begin(
        branchRequestContext(branchWorkspace),
        operation: WriteOperation.branchRequestSubmit,
        payload: {
          'request': {
            'id': 'r1',
            'version': 3,
            'details': _waiting(address: '3 Edited Street')['details'],
            'keep': ['bir-registration'],
          },
          'files': <Object?>[],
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
    }

    testWidgets('saved: the form says so and opens with the latest', (
      tester,
    ) async {
      await earlier(const Duration(seconds: 5));
      h.server.open.add(_waiting(version: 4, address: '3 Edited Street'));
      await pump(tester);
      expect(find.text('Your last changes were saved.'), findsOneWidget);
      expect(valueOf(tester, 'address'), '3 Edited Street');
      expect((await h.saved()).single.state, OperationState.confirmed.name);
    });

    testWidgets('still on its way: the form waits', (tester) async {
      await earlier(const Duration(seconds: 5));
      h.server.open.add(_waiting());
      await pump(tester);
      expect(find.textContaining('may still be on their way'), findsOneWidget);
      expect(find.text('Save changes'), findsNothing);
    });

    testWidgets('not saved: the changes are offered again', (tester) async {
      await earlier(const Duration(minutes: 10));
      h.server.open.add(_waiting());
      await pump(tester);
      expect(
        find.textContaining('Your last changes didn’t reach us'),
        findsOneWidget,
      );
      expect(valueOf(tester, 'address'), '3 Edited Street');
      expect((await h.saved()).single.state, OperationState.refused.name);
    });
  });

  testWidgets('offline while reloading keeps the reason for later', (
    tester,
  ) async {
    h.server.open.add(_waiting());
    final lost = _DropReads(h.server);
    await h.pump(tester, routes: _routes, at: _edit, adapter: lost);
    h.server.open[0] = _waiting(version: 4, address: '9 Other Street');
    h.server.answers.add(409);
    lost.drop = true;
    await change(tester);
    expect(find.text(_changed), findsNothing);
    lost.drop = false;
    await tap(tester, 'Retry');
    expect(find.text(_changed), findsOneWidget);
    expect(valueOf(tester, 'address'), '9 Other Street');
  });

  for (final dark in [false, true]) {
    testWidgets('360x640 at 200 % text, ${dark ? 'dark' : 'light'}', (
      tester,
    ) async {
      h.server.open.add(_waiting());
      await h.pump(
        tester,
        routes: _routes,
        at: _list,
        size: const Size(360, 640),
        textScale: 2,
        dark: dark,
      );
      expect(tester.takeException(), isNull);
      await tap(tester, 'Edit request');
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

/// The server, with its reads out of reach while [drop] is set.
class _DropReads implements HttpClientAdapter {
  _DropReads(this.server);

  final BranchServer server;
  bool drop = false;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => drop && options.method == 'GET'
      ? throw DioException.connectionError(
          requestOptions: options,
          reason: 'offline',
        )
      : server.fetch(options, null, cancelFuture);

  @override
  void close({bool force = false}) {}
}
