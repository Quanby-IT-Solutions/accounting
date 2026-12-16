// RON-366: branch requests from Branch & Numbering: a new branch, a change,
// a returned request sent again and a cancellation, each sent once (P08,
// P09), with fixed words for a refusal.
import 'package:dio/dio.dart';
import 'package:drift/drift.dart' show Value;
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
const _form = '$_list/request';

final _routes = [
  GoRoute(
    path: _list,
    builder: (_, _) => const Scaffold(body: BranchNumberingScreen()),
    routes: [
      GoRoute(
        path: 'request',
        builder: (_, state) => Scaffold(
          body: BranchRequestScreen(
            requestId: state.uri.queryParameters['id'],
            branchId: int.tryParse(state.uri.queryParameters['branch'] ?? ''),
          ),
        ),
      ),
    ],
  ),
];

void main() {
  late BranchHarness h;
  setUp(() => h = BranchHarness());
  tearDown(() => h.db.close());

  Future<void> pump(WidgetTester tester, String at) =>
      h.pump(tester, routes: _routes, at: at);

  Finder input(String name) => find.byKey(ValueKey('branch-$name'));
  String valueOf(WidgetTester tester, String name) =>
      tester.widget<TextField>(input(name)).controller!.text;
  Future<void> tap(WidgetTester tester, String text) =>
      tapBranch(tester, find.text(text).last);

  Future<void> choose(WidgetTester tester, String kind) async {
    await tapBranch(
      tester,
      find.descendant(of: input(kind), matching: find.text('Add a file')),
    );
    await tap(tester, 'Choose file (PDF, JPG or PNG)');
  }

  Future<void> fill(WidgetTester tester) async {
    await tester.enterText(input('code'), '002');
    await tester.enterText(input('name'), 'Davao');
    await tester.enterText(input('address'), '2 Example Street');
    await tester.enterText(input('rdo'), 'RDO 113A');
    await tester.pumpAndSettle();
    await choose(tester, 'bir-registration');
  }

  test('the detail rules are the contract’s', () {
    final good = {
      BranchDetail.code: '002',
      BranchDetail.tinBranchSuffix: '00002',
      BranchDetail.name: 'Davao',
      BranchDetail.address: 'Street',
      BranchDetail.rdo: 'RDO 1',
    };
    expect(branchDetailProblems(good), isEmpty);
    for (final code in ['2', '000']) {
      expect(branchDetailProblems({...good, BranchDetail.code: code}).keys, [
        'code',
      ]);
    }
    expect(branchDetailProblems(const {}).keys, [
      'code',
      'tinBranchSuffix',
      'name',
      'address',
      'rdo',
    ]);
  });

  test('a malformed request is refused', () {
    expect(
      () => BranchRequest.fromJson({...branchRequestJson(), 'status': 'x'}),
      throwsA(isA<MalformedBranchRequest>()),
    );
  });

  test('a sent request is recognised only by its own facts', () {
    final saved = BranchRequest.fromJson(branchRequestJson(version: 3));
    final details = {
      for (final e in saved.details.entries) e.key.name: e.value,
    };
    bool sent(Map<String, Object?> target, [Map<String, Object?>? other]) =>
        isSentBranchRequest(saved, {...target, 'details': other ?? details});
    expect(sent({}), isTrue);
    expect(sent({}, {...details, 'rdo': 'Other'}), isFalse);
    expect(sent({'branchId': 2}), isFalse);
    expect(sent({'id': 'r1', 'version': 2}), isTrue);
    expect(sent({'id': 'r1', 'version': 3}), isFalse);
  });

  group('the branch list', () {
    testWidgets('without approval, branches are still edited directly', (
      tester,
    ) async {
      h.server.approvalRequired = false;
      await pump(tester, _list);
      expect(find.text('Add branch'), findsOneWidget);
      expect(find.text('Edit branch'), findsNWidgets(2));
      expect(find.text('Request a new branch'), findsNothing);
      expect(
        h.server.requests.any((r) => r.path.endsWith('/branch-requests')),
        isFalse,
      );
    });

    testWidgets('with approval, only the head office is edited directly', (
      tester,
    ) async {
      await pump(tester, _list);
      expect(find.text('Request a new branch'), findsOneWidget);
      expect(find.text('Add branch'), findsNothing);
      expect(find.text('Edit branch'), findsOneWidget);
      expect(find.text('Request a change'), findsOneWidget);
    });

    testWidgets('each open request shows its status and its corrections', (
      tester,
    ) async {
      h.server.open.addAll([
        branchRequestJson(),
        branchRequestJson(
          id: 'r2',
          type: 'change',
          branchId: 2,
          status: 'changes_requested',
          details: {'code': '001', 'name': 'Cebu City'},
          corrections: [
            {'item': 'address', 'remark': 'Use the COR address'},
          ],
          reviewNote: 'Almost there',
        ),
      ]);
      await pump(tester, _list);
      expect(find.text('For review'), findsOneWidget);
      // On the request and on its branch.
      expect(find.text('Corrections needed'), findsNWidgets(2));
      expect(
        find.text('Registered address: Use the COR address'),
        findsOneWidget,
      );
      expect(find.text('Note from our team: Almost there'), findsOneWidget);
      expect(find.text('Correct and send again'), findsOneWidget);
      expect(find.text('Request a change'), findsNothing);
    });

    testWidgets('a request list that fails leaves the branches in place', (
      tester,
    ) async {
      h.server.open.add({...branchRequestJson(), 'status': 'x'});
      await pump(tester, _list);
      expect(find.text('Branch requests could not be loaded'), findsOneWidget);
      expect(find.text('Cebu'), findsWidgets);
    });
  });

  group('sending', () {
    testWidgets('a new branch: the record is saved and its UUID is the key', (
      tester,
    ) async {
      await pump(tester, _list);
      await tap(tester, 'Request a new branch');
      await fill(tester);
      expect(valueOf(tester, 'tinBranchSuffix'), '00002');
      await tap(tester, 'Send for approval');

      final write = h.server.writes.single;
      expect(BranchServer.requestOf(write), {
        'details': {
          'code': '002',
          'tinBranchSuffix': '00002',
          'name': 'Davao',
          'address': '2 Example Street',
          'rdo': 'RDO 113A',
        },
        'keep': <Object?>[],
      });
      final file = (write.data as FormData).files.single;
      expect(file.key, 'bir-registration');
      expect(file.value.filename, 'cor-new.pdf');
      final record = (await h.saved()).single;
      expect(record.operationUuid, BranchServer.keyOf(write));
      expect(record.state, OperationState.confirmed.name);
      expect(record.payloadJson, isNot(contains('%PDF')));
      // Back on the list, with the new request.
      expect(find.text('Branch request sent for approval'), findsOneWidget);
      expect(find.text('For review'), findsOneWidget);
    });

    testWidgets('nothing is sent until the details and certificate are there', (
      tester,
    ) async {
      await pump(tester, _form);
      await tap(tester, 'Send for approval');
      expect(h.server.writes, isEmpty);
      expect(await h.saved(), isEmpty);
      expect(find.text('Use a three-digit branch code.'), findsOneWidget);
      expect(find.text('Upload this document to continue.'), findsOneWidget);
    });

    testWidgets('a change keeps the code and names the branch', (tester) async {
      await pump(tester, '$_form?branch=2');
      expect(tester.widget<TextField>(input('code')).readOnly, isTrue);
      expect(valueOf(tester, 'code'), '001');
      expect(valueOf(tester, 'tinBranchSuffix'), '00001');
      expect(valueOf(tester, 'rdo'), isEmpty);
      await tester.enterText(input('rdo'), 'RDO 81');
      await choose(tester, 'bir-registration');
      await tap(tester, 'Send for approval');
      expect(
        BranchServer.requestOf(h.server.writes.single),
        containsPair('branchId', 2),
      );
    });

    testWidgets('a returned request is corrected and sent again', (
      tester,
    ) async {
      h.server.open.add(
        branchRequestJson(
          status: 'changes_requested',
          version: 4,
          corrections: [
            {'item': 'address', 'remark': 'Use the COR address'},
          ],
          reviewNote: 'Almost there',
        ),
      );
      await pump(tester, _list);
      await tap(tester, 'Correct and send again');
      expect(
        find.text('Needs correction. Use the COR address'),
        findsOneWidget,
      );
      expect(find.text('Almost there'), findsOneWidget);
      await tester.enterText(input('address'), '3 Corrected Street');
      await tap(tester, 'Send again');
      final sent = BranchServer.requestOf(h.server.writes.single);
      expect(sent, containsPair('id', 'r1'));
      expect(sent, containsPair('version', 4));
      expect(sent, containsPair('keep', ['bir-registration']));
      expect((h.server.writes.single.data as FormData).files, isEmpty);
      expect(find.text('For review'), findsOneWidget);
    });

    testWidgets('a lost answer is checked first and never sent twice', (
      tester,
    ) async {
      h.server.answers.add(Lost.afterSaving);
      await pump(tester, _list);
      await tap(tester, 'Request a new branch');
      await fill(tester);
      await tap(tester, 'Send for approval');
      expect(h.server.writes, hasLength(1));
      expect(h.server.open, hasLength(1));
      expect((await h.saved()).single.state, OperationState.confirmed.name);
      expect(find.text('Branch request sent for approval'), findsOneWidget);
    });

    testWidgets('one the server never had is sent again as it was', (
      tester,
    ) async {
      h.server.answers.add(Lost.beforeSaving);
      await pump(tester, _list);
      await tap(tester, 'Request a new branch');
      await fill(tester);
      await tap(tester, 'Send for approval');
      expect(
        find.text('We couldn’t confirm that your request was sent'),
        findsOneWidget,
      );
      expect((await h.saved()).single.state, OperationState.unknown.name);
      expect(tester.widget<TextField>(input('name')).enabled, isFalse);

      await tap(tester, 'Try again');
      final [first, second] = h.server.writes;
      expect(BranchServer.keyOf(second), BranchServer.keyOf(first));
      expect(BranchServer.requestOf(second), BranchServer.requestOf(first));
      expect(h.server.open, hasLength(1));
      expect((await h.saved()).single.state, OperationState.confirmed.name);
    });

    testWidgets('a resend answered 409 stays unknown until the list shows it', (
      tester,
    ) async {
      h.server.answers.addAll([Lost.beforeSaving, 409]);
      await pump(tester, _form);
      await fill(tester);
      await tap(tester, 'Send for approval');
      await tap(tester, 'Try again');
      expect((await h.saved()).single.state, OperationState.unknown.name);
      expect(
        find.text('We couldn’t confirm that your request was sent'),
        findsOneWidget,
      );
    });

    testWidgets('a refusal shows on the field the server names', (
      tester,
    ) async {
      h.server.answers.add((
        409,
        {
          'error': {
            'message': 'Server words',
            'details': {'field': 'code'},
          },
        },
      ));
      await pump(tester, _form);
      await fill(tester);
      await tap(tester, 'Send for approval');
      expect(
        tester.widget<TextField>(input('code')).decoration!.errorText,
        branchFieldRefusal('code', 409),
      );
      expect(find.textContaining('Server words'), findsNothing);
      // Refused, so a corrected one is a new intent with a new key.
      await tester.enterText(input('code'), '003');
      await tap(tester, 'Send for approval');
      final [first, second] = h.server.writes;
      expect(BranchServer.keyOf(second), isNot(BranchServer.keyOf(first)));
    });

    testWidgets('a refusal without a field shows its fixed sentence', (
      tester,
    ) async {
      h.server.answers.add(403);
      await pump(tester, _form);
      await fill(tester);
      await tap(tester, 'Send for approval');
      expect(find.text(branchRequestRefusal(403)), findsOneWidget);
      expect(find.textContaining('Server words'), findsNothing);
    });
  });

  group('opening the form again after a lost answer', () {
    Future<void> earlier({required Duration ago}) async {
      final record = await h.records.begin(
        branchRequestContext(branchWorkspace),
        operation: WriteOperation.branchRequestSubmit,
        payload: {
          'request': {
            'details': branchRequestJson()['details'],
            'keep': <String>[],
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

    testWidgets('it arrived: the form does not offer a second one', (
      tester,
    ) async {
      await earlier(ago: const Duration(seconds: 5));
      h.server.open.add(branchRequestJson());
      await pump(tester, _form);
      expect(
        find.textContaining('Your last request for Davao was received'),
        findsOneWidget,
      );
      expect((await h.saved()).single.state, OperationState.confirmed.name);
    });

    testWidgets('it may still be on its way: the form waits', (tester) async {
      await earlier(ago: const Duration(seconds: 5));
      await pump(tester, _form);
      expect(find.textContaining('may still be on its way'), findsOneWidget);
      expect(find.text('Check again'), findsOneWidget);
      expect(find.text('Send for approval'), findsNothing);
      expect((await h.saved()).single.state, OperationState.unknown.name);
    });

    testWidgets('it never arrived: its details are offered again', (
      tester,
    ) async {
      await earlier(ago: const Duration(minutes: 10));
      await pump(tester, _form);
      expect(
        find.textContaining('Your last request didn’t reach us'),
        findsOneWidget,
      );
      expect(valueOf(tester, 'name'), 'Davao');
      expect((await h.saved()).single.state, OperationState.refused.name);
    });
  });

  group('the form is not offered', () {
    // RON-410: a waiting request can be edited, so only one that is no
    // longer open is refused.
    testWidgets('for a request already decided or cancelled', (tester) async {
      await pump(tester, '$_form?id=r1');
      expect(
        find.text('This request was already decided or cancelled.'),
        findsOneWidget,
      );
      await tap(tester, 'Back to branches');
      expect(find.text('Request a new branch'), findsOneWidget);
    });

    testWidgets('for the head office or an unknown branch', (tester) async {
      await pump(tester, '$_form?branch=1');
      expect(
        find.text('That branch was not found in this company.'),
        findsOneWidget,
      );
    });

    testWidgets('to an account without the grant', (tester) async {
      await h.pump(
        tester,
        routes: _routes,
        at: _form,
        access: branchAccess(admin: false),
      );
      expect(
        find.text('Only a company administrator can request a branch.'),
        findsOneWidget,
      );
      expect(h.server.requests, isEmpty);
    });
  });

  group('cancelling', () {
    setUp(() => h.server.open.add(branchRequestJson(version: 2)));

    Future<void> cancel(WidgetTester tester) async {
      await tap(tester, 'Cancel request');
      expect(find.text('Cancel this branch request?'), findsOneWidget);
      await tapBranch(
        tester,
        find.widgetWithText(FilledButton, 'Cancel request'),
      );
    }

    testWidgets('asks first, then sends the version that was read', (
      tester,
    ) async {
      await pump(tester, _list);
      await tap(tester, 'Cancel request');
      await tap(tester, 'Keep request');
      expect(h.server.writes, isEmpty);
      await cancel(tester);
      final write = h.server.writes.single;
      expect(write.uri.path, endsWith('/branch-requests/r1/cancel'));
      expect(write.data, {'version': 2});
      final record = (await h.saved()).single;
      expect(record.operationUuid, BranchServer.keyOf(write));
      expect(record.state, OperationState.confirmed.name);
      expect(find.text('For review'), findsNothing);
    });

    testWidgets('a lost answer is settled by the list', (tester) async {
      h.server.answers.add(Lost.afterSaving);
      await pump(tester, _list);
      await cancel(tester);
      expect(h.server.writes, hasLength(1));
      expect((await h.saved()).single.state, OperationState.confirmed.name);
      expect(find.text('For review'), findsNothing);
    });

    testWidgets('one not received is sent again with the same key', (
      tester,
    ) async {
      h.server.answers.add(Lost.beforeSaving);
      await pump(tester, _list);
      await cancel(tester);
      expect(find.text('We couldn’t confirm the cancellation'), findsOneWidget);
      await tap(tester, 'Try again');
      final [first, second] = h.server.writes;
      expect(BranchServer.keyOf(second), BranchServer.keyOf(first));
      expect(second.data, first.data);
      expect((await h.saved()).single.state, OperationState.confirmed.name);
    });

    testWidgets('a request already decided says so', (tester) async {
      h.server.answers.add(409);
      await pump(tester, _list);
      await cancel(tester);
      expect(find.text(branchCancelRefusal(409)), findsOneWidget);
      expect((await h.saved()).single.state, OperationState.refused.name);
    });
  });

  for (final dark in [false, true]) {
    for (final (name, at) in [
      ('list', _list),
      ('form', '$_form?id=r1'),
      ('blocked form', '$_form?branch=1'),
    ]) {
      testWidgets('360x640 at 200 % text, ${dark ? 'dark' : 'light'}: $name', (
        tester,
      ) async {
        h.server.open.add(
          branchRequestJson(
            status: 'changes_requested',
            corrections: [
              {'item': 'address', 'remark': 'Use the COR address'},
              {'item': 'bir-registration', 'remark': 'Too blurred to read'},
            ],
            reviewNote: 'Almost there',
          ),
        );
        await h.pump(
          tester,
          routes: _routes,
          at: at,
          size: const Size(360, 640),
          textScale: 2,
          dark: dark,
        );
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
