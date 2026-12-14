// SET-5: branch directory, branch form and series form (M19, P03, P04, G08).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/setup/presentation/screens/branch_forms.dart';
import 'package:mobile/features/setup/presentation/screens/branch_numbering_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _branch(int id, String code, String name, String suffix) =>
    {
      'id': id,
      'code': code,
      'name': name,
      'address': '$name street',
      'tinBranchSuffix': suffix,
      'isHeadOffice': code == '000',
      'isActive': true,
    };

Map<String, Object?> _seriesRow(
  int id,
  String branchCode,
  String source, {
  String prefix = '',
  int next = 11,
  int end = 500,
}) => {
  'id': id,
  'branchCode': branchCode,
  'branchName': branchCode,
  'documentType': 'sales_invoice',
  'prefix': prefix,
  'startNo': 1,
  'nextNo': next,
  'endNo': end,
  'lastIssued': next - 1,
  'atpNo': 'ATP-$id',
  'ptuNo': null,
  'source': source,
};

class _Server implements HttpClientAdapter {
  final branches = [
    _branch(1, '000', 'Head Office', '00000'),
    _branch(2, '001', 'Cebu', '00007'),
  ];
  final series = [
    _seriesRow(5, '000', 'company'),
    _seriesRow(6, '001', 'branch', prefix: 'CEB-'),
  ];
  final requests = <RequestOptions>[];
  (int, Object?)? saveAnswer;
  int? actorBranchId;

  /// Loses the answer to the next save.
  bool dropNextSave = false;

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
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    if (options.method == 'POST') {
      if (dropNextSave) {
        dropNextSave = false;
        throw DioException.connectionError(
          requestOptions: options,
          reason: 'lost',
        );
      }
      final answer = saveAnswer;
      saveAnswer = null;
      if (answer != null) return _json(answer.$2, status: answer.$1);
      return _json({'id': 9});
    }
    if (options.uri.path.endsWith('/einvoice/branches')) {
      return _json({
        'ready': true,
        'canWrite': true,
        'actorBranchId': actorBranchId,
        'branches': branches,
        'series': series,
      });
    }
    if (options.uri.path.endsWith('/einvoice/branch-series')) {
      return _json(series);
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  List<RequestOptions> get saves =>
      requests.where((r) => r.method == 'POST').toList();

  @override
  void close({bool force = false}) {}
}

AccessFacts _facts({
  bool readOnly = false,
  bool admin = true,
  Set<String> routes = const {'/accounting/company-profile'},
  bool concreteBranch = true,
}) => AccessFacts(
  allowedRoutes: routes,
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: admin,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: concreteBranch,
);

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

void main() {
  late _Server server;
  setUp(() => server = _Server());

  Future<void> pump(
    WidgetTester tester, {
    AccessFacts? facts,
    int? branchId = 1,
  }) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final f = facts ?? _facts();
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        accessProvider.overrideWith(
          (ref) async => Access(f, computeCapabilities(f)),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentWorkspaceProvider.overrideWithValue(
          Workspace(
            userId: 'u1',
            companyId: 'c1',
            companyName: 'Example',
            branchId: branchId,
            branchName: branchId == null ? 'All branches' : 'Head Office',
            canSwitchCompany: false,
            canSwitchBranch: false,
          ),
        ),
      ],
    );
    addTearDown(c.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: const MaterialApp(home: Scaffold(body: BranchNumberingScreen())),
      ),
    );
    await tester.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);
  String valueOf(WidgetTester tester, String label) => tester
      .widget<EditableText>(
        find.descendant(of: field(label), matching: find.byType(EditableText)),
      )
      .controller
      .text;
  Finder inBranch(int id, Finder finder) =>
      find.descendant(of: find.byKey(ValueKey('branch-$id')), matching: finder);

  test('the form rules', () {
    final branch = {
      'code': '002',
      'name': 'Davao',
      'address': 'Street',
      'tinBranchSuffix': '',
    };
    expect(validateBranchDraft(branch, suffixRequired: false), isEmpty);
    expect(validateBranchDraft(branch, suffixRequired: true).keys, [
      'tinBranchSuffix',
    ]);
    expect(
      validateBranchDraft({...branch, 'code': '2'}, suffixRequired: false).keys,
      ['code'],
    );
    final series = {'startNo': '1', 'nextNo': '101', 'endNo': '100'};
    expect(validateSeriesDraft(series), isEmpty);
    expect(validateSeriesDraft({...series, 'nextNo': '102'}).keys, ['nextNo']);
    expect(validateSeriesDraft({...series, 'startNo': '200'}).keys, ['endNo']);
    expect(validateSeriesDraft({...series, 'endNo': '1000000000000'}).keys, [
      'endNo',
    ]);
  });

  test('a malformed registry is refused', () {
    expect(
      () => parseBranchRegistry({'branches': []}, {'not': 'a list'}),
      throwsA(isA<MalformedBranchRegistry>()),
    );
  });

  testWidgets('AC1: both reads, with series code and TIN suffix apart', (
    tester,
  ) async {
    await pump(tester);
    expect(
      server.requests.map((r) => r.uri.path.split('/v1').last),
      unorderedEquals(['/einvoice/branches', '/einvoice/branch-series']),
    );
    expect(inBranch(2, find.text('Series code: 001')), findsOneWidget);
    expect(inBranch(2, find.text('TIN branch suffix: 00007')), findsOneWidget);
    expect(inBranch(1, find.text('Head office · Active')), findsOneWidget);
    expect(inBranch(2, find.textContaining('Prefix: CEB-')), findsOneWidget);
    expect(inBranch(2, find.textContaining('Last issued: 10')), findsOneWidget);
    // The head office's company series is shown, not edited.
    expect(inBranch(1, find.text('Add series')), findsNothing);
    expect(inBranch(1, find.byIcon(Icons.edit)), findsNothing);
  });

  testWidgets('AC4: All branches only reads; no branch is created', (
    tester,
  ) async {
    await pump(tester, facts: _facts(concreteBranch: false), branchId: null);
    expect(find.text('Cebu'), findsOneWidget);
    expect(server.requests.map((r) => r.method).toSet(), {'GET'});
  });

  testWidgets('AC2: a refused series keeps the entries and shows the reason', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(inBranch(2, find.byIcon(Icons.edit)));
    await tester.pumpAndSettle();
    await tester.enterText(field('Next number'), '5');
    server.saveAnswer = (
      400,
      {'message': 'The next branch number cannot go backwards.'},
    );
    await tester.pump();
    await tester.tap(find.text('Save series'));
    await tester.pumpAndSettle();

    expect(
      find.text('Not saved: The next branch number cannot go backwards.'),
      findsOneWidget,
    );
    expect(valueOf(tester, 'Next number'), '5');
    expect(valueOf(tester, 'Prefix (optional)'), 'CEB-');
    expect(
      find.text('On the server now: next 11, last issued 10.'),
      findsOneWidget,
    );
    final sent = server.saves.single;
    expect(sent.uri.path, endsWith('/einvoice/branch-series'));
    expect(sent.data, {
      'branchCode': '001',
      'documentType': 'sales_invoice',
      'prefix': 'CEB-',
      'startNo': 1,
      'nextNo': 5,
      'endNo': 500,
      'atpNo': 'ATP-6',
      'ptuNo': '',
    });
    expect(sent.headers['Idempotency-Key'], isNotNull);
  });

  testWidgets('AC3: a branch edit sends no series or counter', (tester) async {
    await pump(tester);
    await tester.tap(inBranch(2, find.text('Edit branch')));
    await tester.pumpAndSettle();
    await tester.enterText(field('Branch name'), 'Cebu City');
    await tester.pump();
    await tester.tap(find.text('Save branch'));
    await tester.pumpAndSettle();

    final sent = server.saves.single;
    expect(sent.uri.path, endsWith('/einvoice/branches'));
    expect(sent.data, {
      'id': 2,
      'code': '001',
      'name': 'Cebu City',
      'address': 'Cebu street',
      'tinBranchSuffix': '00007',
    });
    expect(find.text('Branch saved'), findsOneWidget);
  });

  testWidgets('a lost answer is not resent, and saving again reuses the key', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(find.text('Add branch'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Series code'), '002');
    await tester.enterText(field('Branch name'), 'Davao');
    await tester.enterText(field('Address'), 'Davao street');
    server.dropNextSave = true;
    await tester.tap(find.text('Save branch'));
    await tester.pumpAndSettle();
    // Sent once only; the entries stay.
    expect(server.saves, hasLength(1));
    expect(valueOf(tester, 'Branch name'), 'Davao');
    expect(find.textContaining('The answer was lost'), findsOneWidget);

    await tester.tap(find.text('Save branch'));
    await tester.pumpAndSettle();
    expect(server.saves, hasLength(2));
    expect(
      server.saves[1].headers['Idempotency-Key'],
      server.saves[0].headers['Idempotency-Key'],
    );
    expect(WriteOperation.branchSave.replaySafe, isFalse);
    expect(WriteOperation.branchSeriesSave.replaySafe, isFalse);
  });

  testWidgets('a new series takes a type without one; adjustments send no '
      'prefix', (tester) async {
    await pump(tester);
    await tester.tap(inBranch(2, find.text('Add series')));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    expect(find.text('Sales invoice'), findsNothing);
    await tester.tap(find.text('Credit memo').last);
    await tester.pumpAndSettle();
    expect(field('Prefix (optional)'), findsNothing);
    await tester.enterText(field('Range end'), '99');
    await tester.pump();
    await tester.tap(find.text('Save series'));
    await tester.pumpAndSettle();
    expect((server.saves.single.data as Map).containsKey('prefix'), isFalse);
  });

  testWidgets('AC5: a read-only workspace is offered no save', (tester) async {
    await pump(tester, facts: _facts(readOnly: true));
    expect(find.text('Cebu'), findsOneWidget);
    expect(find.text('Add branch'), findsNothing);
    expect(find.text('Edit branch'), findsNothing);
    expect(find.text('Add series'), findsNothing);
  });

  testWidgets('AC5: without administrator authority nothing can be saved', (
    tester,
  ) async {
    await pump(tester, facts: _facts(admin: false));
    expect(find.text('Edit branch'), findsNothing);
    expect(server.saves, isEmpty);
  });

  testWidgets('no reading grant, no read', (tester) async {
    await pump(tester, facts: _facts(routes: const {}));
    expect(find.text('Cebu'), findsNothing);
    expect(server.requests, isEmpty);
  });
}
