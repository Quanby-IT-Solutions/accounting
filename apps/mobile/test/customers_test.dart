// SET-7: customers list, form, archive and restore (M21, G06, G08).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/presentation/screens/customers_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _row(
  String id,
  String no,
  String name, {
  String type = 'Company',
  String status = 'Active',
  String protected = 'No',
  String ar = 'Good Standing',
}) => {
  'id': id,
  'referenceNo': 'CUST-2026-000$id',
  'status': status,
  'customerNo': no,
  'type': type,
  'name': name,
  'tin': type == 'Walk-in' ? '' : '123-456-789-00000',
  'email': type == 'Walk-in' ? '' : 'buyer@example.com',
  'phone': type == 'Walk-in' ? '' : '09170000000',
  'address': type == 'Walk-in' ? '' : 'Legazpi City',
  'creditLimit': '1000.00',
  'arStatus': ar,
  'isProtected': protected,
  'notes': '',
};

class _Server implements HttpClientAdapter {
  List<Map<String, Object?>> records = [
    _row(
      '1',
      'WALK-IN',
      'Walk-in Customer',
      type: 'Walk-in',
      protected: 'Yes',
      ar: 'Cash Only',
    ),
    _row('2', 'CUST-1', 'North Buyer'),
    _row('3', 'CUST-OLD', 'Old Buyer', status: 'Archived'),
  ];
  final requests = <RequestOptions>[];
  (int, Object?)? saveAnswer;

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
    if (options.uri.path.endsWith('/workspace-data/customers')) {
      if (options.method == 'GET') return _json({'records': records});
      final answer = saveAnswer;
      saveAnswer = null;
      if (answer != null) return _json(answer.$2, status: answer.$1);
      final body = (options.data as Map).cast<String, Object?>();
      if (body['mode'] == 'edit') {
        records = [
          for (final r in records) r['id'] == body['id'] ? {...r, ...body} : r,
        ];
      } else {
        records = [
          ...records,
          {...body, 'id': '${records.length + 1}'},
        ];
      }
      return _json({'ok': true});
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  List<RequestOptions> get saves =>
      requests.where((r) => r.method == 'POST').toList();

  @override
  void close({bool force = false}) {}
}

AccessFacts _facts({bool readOnly = false, bool grant = true}) => AccessFacts(
  allowedRoutes: {if (grant) '/accounting/customers'},
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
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
    Widget home = const CustomersScreen(),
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
        child: MaterialApp(home: Scaffold(body: home)),
      ),
    );
    await tester.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  test('the form rules match the web form', () {
    final ok = {
      'customerNo': 'C-1',
      'name': 'Buyer',
      'type': 'Company',
      'tin': '1',
      'email': 'a@b.c',
      'phone': '1',
      'address': 'x',
      'creditLimit': '0.00',
    };
    expect(validateCustomerDraft(ok), isEmpty);
    expect(validateCustomerDraft({...ok, 'tin': ''}).keys, ['tin']);
    expect(validateCustomerDraft({...ok, 'creditLimit': '-5'}).keys, [
      'creditLimit',
    ]);
    expect(
      validateCustomerDraft({
        ...ok,
        'type': 'Walk-in',
        'tin': '',
        'email': '',
        'phone': '',
        'address': '',
      }),
      isEmpty,
    );
  });

  test('a malformed list is refused', () {
    expect(
      () => parseCustomers({'nope': 1}),
      throwsA(isA<MalformedCustomers>()),
    );
    expect(
      () => parseCustomers({
        'records': [1],
      }),
      throwsA(isA<MalformedCustomers>()),
    );
  });

  testWidgets(
    'the list is the server\'s; archived ones are behind the filter',
    (tester) async {
      await pump(tester);
      expect(server.requests.first.headers['Cache-Control'], 'no-store');
      // RON-405: the old walk-in record is not listed.
      expect(find.text('Walk-in Customer'), findsNothing);
      expect(find.text('Protected'), findsNothing);
      expect(find.text('North Buyer'), findsOneWidget);
      expect(find.text('Old Buyer'), findsNothing);
      await tester.tap(find.text('Show archived and inactive'));
      await tester.pumpAndSettle();
      expect(find.text('Old Buyer'), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextField, 'Search customers'),
        'north',
      );
      await tester.pumpAndSettle();
      expect(find.text('Old Buyer'), findsNothing);
      expect(find.text('North Buyer'), findsOneWidget);
    },
  );

  testWidgets(
    'add: the web rules stop a bad draft; a good one is one keyed POST',
    (tester) async {
      await pump(tester);
      await tester.tap(find.text('Add customer'));
      await tester.pumpAndSettle();
      await tester.enterText(field('Customer number'), 'CUST-9');
      await tester.enterText(field('Customer name'), 'New Buyer');
      await tester.tap(find.widgetWithText(FilledButton, 'Add customer'));
      await tester.pumpAndSettle();
      expect(find.text('TIN is required.'), findsOneWidget);
      expect(server.saves, isEmpty);
      await tester.enterText(field('TIN'), '111-222-333-00000');
      await tester.enterText(field('Email'), 'new@example.com');
      await tester.enterText(field('Phone'), '0917');
      await tester.enterText(field('Address'), 'Daraga');
      await tester.tap(find.widgetWithText(FilledButton, 'Add customer'));
      await tester.pumpAndSettle();
      expect(server.saves, hasLength(1));
      final sent = server.saves.single;
      expect(sent.headers['Idempotency-Key'], isA<String>());
      expect((sent.data as Map)['mode'], 'create');
      expect((sent.data as Map)['customerNo'], 'CUST-9');
      expect((sent.data as Map)['status'], 'Active');
      expect(find.text('Customer added'), findsOneWidget);
      expect(find.text('New Buyer'), findsOneWidget);
    },
  );

  testWidgets('a server refusal names its field and nothing is lost', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(find.text('North Buyer'));
    await tester.pumpAndSettle();
    server.saveAnswer = (
      409,
      {
        'message':
            'Customer number already exists. Use a different customer number.',
      },
    );
    await tester.enterText(field('Customer number'), 'WALK-IN');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Save customer'));
    await tester.pumpAndSettle();
    expect(
      find.textContaining('Customer number already exists'),
      findsOneWidget,
    );
    server.saveAnswer = (400, {'message': 'TIN is required.', 'field': 'tin'});
    await tester.tap(find.widgetWithText(FilledButton, 'Save customer'));
    await tester.pumpAndSettle();
    expect(
      find.text('Not saved. Check the highlighted field.'),
      findsOneWidget,
    );
    expect(find.text('TIN is required.'), findsOneWidget);
    expect(find.text('WALK-IN'), findsOneWidget);
  });

  testWidgets('the walk-in record: identity locked, no archive', (
    tester,
  ) async {
    // RON-405: not in the list any more, so its form is opened directly.
    await pump(
      tester,
      home: CustomerFormScreen(
        customer: Customer(server.records.first.cast<String, Object?>()),
      ),
    );
    expect(find.textContaining('Protected walk-in record'), findsOneWidget);
    expect(
      tester.widget<TextFormField>(field('Customer number')).enabled,
      isFalse,
    );
    expect(
      tester.widget<TextFormField>(field('Customer name')).enabled,
      isFalse,
    );
    expect(find.text('Archive customer'), findsNothing);
    expect(tester.widget<TextFormField>(field('Notes')).enabled, isTrue);
  });

  testWidgets(
    'archive asks first, then sends the record as Archived; restore sends Active',
    (tester) async {
      await pump(tester);
      await tester.tap(find.text('North Buyer'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Archive customer'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(server.saves, isEmpty);
      await tester.tap(find.text('Archive customer'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Archive'));
      await tester.pumpAndSettle();
      final archived = server.saves.single.data as Map;
      expect(archived['mode'], 'edit');
      expect(archived['id'], '2');
      expect(archived['status'], 'Archived');
      expect(archived['name'], 'North Buyer');
      await tester.tap(find.text('Show archived and inactive'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('North Buyer'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Restore customer'));
      await tester.pumpAndSettle();
      expect((server.saves.last.data as Map)['status'], 'Active');
    },
  );

  testWidgets('a 403 is shown, never retried', (tester) async {
    await pump(tester);
    await tester.tap(find.text('North Buyer'));
    await tester.pumpAndSettle();
    server.saveAnswer = (
      403,
      {'message': 'This client workspace is read-only'},
    );
    await tester.enterText(field('Notes'), 'Edited');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Save customer'));
    await tester.pumpAndSettle();
    expect(find.textContaining('did not accept this change'), findsOneWidget);
    expect(server.saves, hasLength(1));
  });

  testWidgets('no grant: the denied state, nothing loaded', (tester) async {
    await pump(tester, facts: _facts(grant: false));
    expect(find.text('North Buyer'), findsNothing);
    expect(server.requests, isEmpty);
  });

  testWidgets('read-only workspace: no add, fields locked (G08)', (
    tester,
  ) async {
    await pump(tester, facts: _facts(readOnly: true));
    expect(find.text('Add customer'), findsNothing);
    await tester.tap(find.text('North Buyer'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<TextFormField>(field('Customer name')).enabled,
      isFalse,
    );
    expect(find.text('Save customer'), findsNothing);
  });
}
