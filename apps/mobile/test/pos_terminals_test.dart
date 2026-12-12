// SET-6: terminal list, view, create, edit, archive and restore (M20, G06, G08).
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/data/pos_terminals.dart';
import 'package:mobile/features/setup/presentation/screens/pos_terminals_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _terminal(
  String id,
  String code, {
  String status = 'Active',
  String branchId = '1',
  String branch = 'Head Office',
}) => {
  'id': id,
  'referenceNo': 'POS-2026-000$id',
  'status': status,
  'terminalCode': code,
  'machineIdentificationNo': 'MIN-$id',
  'serialNo': 'SN-$id',
  'model': 'T1',
  'branch': branch,
  'branchId': branchId,
  'branchStatus': 'Active',
  'permitToUseNo': '',
  'accreditationNo': '',
  'softwareVersion': '1.0.0',
  'sequencePrefix': 'SI',
  'sequenceStart': '1',
  'sequenceEnd': '100',
  'sequenceNext': '5',
  'invoiceSeries': 'SI 000001-000100, next 000005',
  'invoiceSeriesExhausted': false,
  'invoiceSeriesNearlyExhausted': false,
  'seriesId': 3,
  'seriesDocumentTitle': 'Sales Invoice',
  'seriesPrefix': 'SI',
  'seriesNextNo': 5,
  'onlineStatus': 'Offline',
  'trainingMode': 'Enabled',
  'notes': '',
};

Map<String, Object?> _branch(String id, String name, {bool active = true}) => {
  'id': id,
  'code': '0000$id',
  'name': name,
  'address': '$name street',
  'isHeadOffice': id == '1' ? 'Yes' : 'No',
  'status': active ? 'Active' : 'Archived',
};

class _Server implements HttpClientAdapter {
  List<Map<String, Object?>> terminals = [
    _terminal('1', 'POS-01'),
    _terminal('2', 'POS-OLD', status: 'Archived'),
  ];
  List<Map<String, Object?>> branches = [
    _branch('1', 'Head Office'),
    _branch('2', 'Cebu'),
    _branch('3', 'Closed', active: false),
  ];
  final requests = <RequestOptions>[];
  (int, Object?)? saveAnswer;
  bool loseSave = false;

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
    final path = options.uri.path;
    if (path.endsWith('/workspace-data/branches') && options.method == 'GET') {
      return _json({'records': branches});
    }
    if (path.endsWith('/workspace-data/pos-terminals')) {
      if (options.method == 'GET') return _json({'records': terminals});
      if (loseSave) {
        loseSave = false;
        throw DioException.connectionError(
          requestOptions: options,
          reason: 'lost',
        );
      }
      final answer = saveAnswer;
      saveAnswer = null;
      if (answer != null) return _json(answer.$2, status: answer.$1);
      return _json({'ok': true});
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  List<RequestOptions> get saves =>
      requests.where((r) => r.method != 'GET').toList();

  Map<String, Object?> get lastBody =>
      (saves.last.data as Map).cast<String, Object?>();

  @override
  void close({bool force = false}) {}
}

AccessFacts _facts({
  bool readOnly = false,
  bool grant = true,
  bool concrete = true,
}) => AccessFacts(
  allowedRoutes: {if (grant) '/accounting/pos-terminals'},
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: false,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: concrete,
);

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

const _seriesKeys = [
  'sequencePrefix',
  'sequenceStart',
  'sequenceEnd',
  'sequenceNext',
  'seriesId',
  'seriesPrefix',
  'seriesNextNo',
  'seriesAtpNo',
  'seriesPtuNo',
  'invoiceSeries',
];

void main() {
  late _Server server;
  setUp(() => server = _Server());

  Future<void> pump(WidgetTester tester, {AccessFacts? facts}) async {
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
          const Workspace(
            userId: 'u1',
            companyId: 'c1',
            companyName: 'Example',
            branchId: 1,
            branchName: 'Head Office',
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
        child: const MaterialApp(home: Scaffold(body: PosTerminalsScreen())),
      ),
    );
    await tester.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text).last);
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  Future<void> choose(WidgetTester tester, String label, String option) async {
    final menu = find.ancestor(
      of: find.text(label),
      matching: find.byWidgetPredicate((w) => w is DropdownButtonFormField),
    );
    await tester.ensureVisible(menu);
    await tester.tap(menu);
    await tester.pumpAndSettle();
    await tester.tap(find.text(option).last);
    await tester.pumpAndSettle();
  }

  Future<void> fillNew(WidgetTester tester) async {
    await tester.enterText(field('Terminal code'), 'POS-02');
    await tester.enterText(
      field('Machine Identification Number (MIN)'),
      'MIN-NEW',
    );
    await tester.enterText(field('Serial number'), 'SN-NEW');
  }

  group('rules', () {
    final ok = {
      'terminalCode': 'POS-02',
      'machineIdentificationNo': 'M2',
      'serialNo': 'S2',
      'status': 'Active',
      'trainingMode': 'Enabled',
    };

    test('required fields, uniqueness and production details', () {
      expect(validateTerminalDraft(ok, branchId: 1), isEmpty);
      expect(validateTerminalDraft(ok, branchId: null).keys, ['branchId']);
      expect(
        validateTerminalDraft({
          ...ok,
          'terminalCode': '',
          'serialNo': ' ',
        }, branchId: 1).keys,
        ['terminalCode', 'serialNo'],
      );
      final other = Terminal(_terminal('1', 'POS-01'));
      expect(
        validateTerminalDraft(
          {
            ...ok,
            'terminalCode': 'POS-01',
            'machineIdentificationNo': 'MIN-1',
            'serialNo': 'SN-1',
          },
          branchId: 1,
          others: [other],
        ).keys,
        ['terminalCode', 'machineIdentificationNo', 'serialNo'],
      );
      final production = {...ok, 'trainingMode': 'Disabled'};
      expect(validateTerminalDraft(production, branchId: 1).keys, [
        'permitToUseNo',
        'accreditationNo',
        'softwareVersion',
      ]);
      expect(
        validateTerminalDraft({...production, 'status': 'Draft'}, branchId: 1),
        isEmpty,
      );
    });

    test('a save body carries the branch ID, never the series or name', () {
      final body = Terminal(_terminal('1', 'POS-01')).draft({'model': 'T2'});
      expect(body['branchId'], 1);
      expect(body['model'], 'T2');
      expect(body.containsKey('branch'), isFalse);
      for (final key in _seriesKeys) {
        expect(body.containsKey(key), isFalse, reason: key);
      }
    });

    test('a record without a branch ID is not accepted', () {
      final record = _terminal('1', 'POS-01')..remove('branchId');
      expect(
        () => parseTerminals({
          'records': [record],
        }),
        throwsA(isA<MalformedTerminals>()),
      );
    });
  });

  testWidgets('lists terminals, with archived ones behind a filter', (
    tester,
  ) async {
    await pump(tester);
    expect(find.text('POS-01'), findsOneWidget);
    expect(find.textContaining('Head Office'), findsOneWidget);
    expect(find.text('POS-OLD'), findsNothing);
    await tap(tester, 'Show archived');
    expect(find.text('POS-OLD'), findsOneWidget);
  });

  // AC4: a fresh install holds nothing, and opening the app's terminal pages
  // only reads. Nothing about the phone registers it.
  testWidgets('opening the registry and the forms writes nothing', (
    tester,
  ) async {
    server.terminals = [];
    await pump(tester, facts: _facts(concrete: false));
    await tap(tester, 'Add terminal');
    expect(server.saves, isEmpty);
    expect(server.requests.every((r) => r.method == 'GET'), isTrue);
  });

  test('only the terminal screen can send a terminal save (AC4)', () {
    final users = <String>[
      for (final file in Directory(
        'lib',
      ).listSync(recursive: true).whereType<File>())
        if (file.path.endsWith('.dart') &&
            !file.path.endsWith('.g.dart') &&
            RegExp(
              r'workspace-data/pos-terminals|terminalRepositoryProvider',
            ).hasMatch(file.readAsStringSync()))
          file.uri.pathSegments.last,
    ]..sort();
    expect(users, [
      'pos_terminals.dart',
      'pos_terminals_provider.dart',
      'pos_terminals_screen.dart',
    ]);
  });

  testWidgets('adds a draft in training mode, linked by branch ID', (
    tester,
  ) async {
    await pump(tester);
    await tap(tester, 'Add terminal');
    await fillNew(tester);
    await choose(tester, 'Branch', 'Cebu');
    // The title says "Add terminal" too.
    await tester.tap(find.widgetWithText(FilledButton, 'Add terminal'));
    await tester.pumpAndSettle();
    expect(server.saves, hasLength(1));
    expect(server.saves.single.headers['Idempotency-Key'], isNotNull);
    expect(server.lastBody, {
      'terminalCode': 'POS-02',
      'machineIdentificationNo': 'MIN-NEW',
      'serialNo': 'SN-NEW',
      'model': '',
      'softwareVersion': '',
      'permitToUseNo': '',
      'accreditationNo': '',
      'notes': '',
      'trainingMode': 'Enabled',
      'onlineStatus': 'Offline',
      'status': 'Draft',
      'branchId': 2,
      'mode': 'create',
    });
    expect(find.text('Terminal added'), findsOneWidget);
  });

  testWidgets('an inactive branch is not offered for a new terminal', (
    tester,
  ) async {
    await pump(tester);
    await tap(tester, 'Add terminal');
    await tester.tap(
      find.ancestor(
        of: find.text('Branch'),
        matching: find.byWidgetPredicate((w) => w is DropdownButtonFormField),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Cebu'), findsOneWidget);
    expect(find.text('Closed'), findsNothing);
  });

  testWidgets('an edit keeps the branch ID and shows the series read-only', (
    tester,
  ) async {
    // The branch was renamed since; the link is by ID.
    server.branches = [_branch('1', 'Main Office'), _branch('2', 'Cebu')];
    server.terminals = [_terminal('1', 'POS-01', branch: 'Main Office')];
    await pump(tester);
    await tap(tester, 'POS-01');
    expect(find.text('Main Office'), findsOneWidget);
    expect(
      find.text('Sales Invoice: SI 000001-000100, next 000005'),
      findsOneWidget,
    );
    await tester.enterText(field('Model'), 'T2');
    await tester.pump();
    await tap(tester, 'Save terminal');
    final body = server.lastBody;
    expect(body['mode'], 'edit');
    expect(body['id'], '1');
    expect(body['branchId'], 1);
    expect(body['model'], 'T2');
    expect(body.containsKey('branch'), isFalse);
    for (final key in _seriesKeys) {
      expect(body.containsKey(key), isFalse, reason: key);
    }
  });

  testWidgets('archives, and restores to Draft', (tester) async {
    await pump(tester);
    await tap(tester, 'POS-01');
    await tester.enterText(field('Model'), 'unsaved');
    await tap(tester, 'Archive terminal');
    await tap(tester, 'Archive');
    expect(server.lastBody['status'], 'Archived');
    expect(server.lastBody['model'], 'T1', reason: 'only the status changes');

    await tap(tester, 'Show archived');
    await tap(tester, 'POS-OLD');
    await tap(tester, 'Restore as draft');
    expect(server.lastBody['id'], '2');
    expect(server.lastBody['status'], 'Draft');
  });

  testWidgets('a production terminal without details is not sent', (
    tester,
  ) async {
    await pump(tester);
    await tap(tester, 'POS-01');
    await choose(tester, 'Training mode', 'Disabled');
    await tap(tester, 'Save terminal');
    expect(server.saves, isEmpty);
    expect(
      find.textContaining('An active production terminal needs this'),
      findsNWidgets(2),
    );
  });

  testWidgets('shows the server refusal on its field', (tester) async {
    await pump(tester);
    await tap(tester, 'POS-01');
    server.saveAnswer = (
      400,
      {'message': 'Select an active branch.', 'field': 'branchId'},
    );
    await tester.enterText(field('Model'), 'T2');
    await tester.pump();
    await tap(tester, 'Save terminal');
    expect(find.text('Select an active branch.'), findsOneWidget);
    expect(
      find.text('Not saved. Check the highlighted field.'),
      findsOneWidget,
    );
    server.saveAnswer = (
      409,
      {'message': 'Terminal code, MIN, and serial number must each be unique.'},
    );
    await tap(tester, 'Save terminal');
    expect(find.textContaining('must each be unique'), findsOneWidget);
  });

  testWidgets('a lost answer is not resent; the next tap keeps the key', (
    tester,
  ) async {
    await pump(tester);
    await tap(tester, 'POS-01');
    server.loseSave = true;
    await tester.enterText(field('Model'), 'T2');
    await tester.pump();
    await tap(tester, 'Save terminal');
    expect(server.saves, hasLength(1));
    expect(find.textContaining('The answer was lost'), findsOneWidget);
    server.saveAnswer = (
      409,
      {'message': 'This change is already syncing. Retry it.'},
    );
    await tap(tester, 'Save terminal');
    expect(server.saves, hasLength(2));
    expect(
      server.saves[1].headers['Idempotency-Key'],
      server.saves[0].headers['Idempotency-Key'],
    );
    expect(find.textContaining('may have reached the server'), findsOneWidget);
    expect(find.textContaining('Not saved'), findsNothing);
  });

  testWidgets('without the page grant the registry is denied', (tester) async {
    await pump(tester, facts: _facts(grant: false));
    expect(find.text('POS-01'), findsNothing);
    expect(server.requests, isEmpty);
  });

  testWidgets('a read-only workspace views but cannot change (G08)', (
    tester,
  ) async {
    await pump(tester, facts: _facts(readOnly: true));
    expect(find.text('Add terminal'), findsNothing);
    await tap(tester, 'POS-01');
    expect(find.text('Save terminal'), findsNothing);
    expect(find.text('Archive terminal'), findsNothing);
    expect(
      tester.widget<TextFormField>(field('Terminal code')).enabled,
      isFalse,
    );
    expect(server.saves, isEmpty);
  });
}
