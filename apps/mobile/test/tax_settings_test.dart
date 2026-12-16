// SET-4: tax settings list, form, field refusals, archive and restore (M18,
// G08).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/data/tax_settings.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _row(
  String id,
  String code,
  String name, {
  String type = 'VATable',
  String rate = '12.0000',
  String status = 'Active',
  String isDefault = 'No',
}) => {
  'id': id,
  'referenceNo': 'TAX-2026-000$id',
  'code': code,
  'name': name,
  'taxType': type,
  'rate': rate,
  'outputVatAccount': '2100 - Output VAT Payable',
  'effectiveFrom': '2026-01-01',
  'effectiveTo': '',
  'isDefault': isDefault,
  'discountVatRule': '',
  'taxNotes': '',
  'birPaymentTaxTypeCode': 'VAT',
  'birPaymentAtc': 'VT010',
  'status': status,
  'isActive': status == 'Active',
};

class _Server implements HttpClientAdapter {
  List<Map<String, Object?>> records = [
    _row('1', 'VAT12', 'VAT 12%', isDefault: 'Yes'),
    _row('2', 'EXEMPT', 'VAT exempt', type: 'VAT Exempt', rate: '0.0000'),
    _row('3', 'OLD', 'Old rule', status: 'Archived'),
  ];
  final requests = <RequestOptions>[];
  (int, Object?)? writeAnswer;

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
    if (options.method == 'GET' && path.endsWith('/setup/module-records')) {
      return _json({'records': records});
    }
    final answer = writeAnswer;
    writeAnswer = null;
    if (answer != null) return _json(answer.$2, status: answer.$1);
    if (options.method == 'POST' && path.endsWith('/setup/save-step')) {
      final draft = ((options.data as Map)['draft'] as Map)
          .cast<String, Object?>();
      records = [
        ...records,
        {...draft, 'id': '${records.length + 1}'},
      ];
      return _json({'ok': true, 'step': 'tax'});
    }
    final status = RegExp(r'/setup/records/tax/(\w+)/status$').firstMatch(path);
    if (options.method == 'PATCH' && status != null) {
      final next = (options.data as Map)['status'];
      records = [
        for (final r in records)
          r['id'] == status.group(1) ? {...r, 'status': next} : r,
      ];
      return _json({'ok': true});
    }
    final edit = RegExp(r'/setup/records/tax/(\w+)$').firstMatch(path);
    if (options.method == 'PATCH' && edit != null) {
      final body = (options.data as Map).cast<String, Object?>();
      records = [
        for (final r in records) r['id'] == edit.group(1) ? {...r, ...body} : r,
      ];
      return _json({'ok': true});
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  @override
  void close({bool force = false}) {}
}

AccessFacts _facts({bool readOnly = false, bool grant = true}) => AccessFacts(
  allowedRoutes: {if (grant) '/accounting/tax-configuration'},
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

Map<String, Object?> _refusal(String message, String field) => {
  'error': {
    'message': message,
    'details': {'field': field},
  },
};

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
        child: const MaterialApp(home: Scaffold(body: TaxSettingsScreen())),
      ),
    );
    await tester.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  Future<void> tapText(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text).last);
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  group('validateTaxDraft', () {
    final ok = {
      'code': 'VAT12',
      'name': 'VAT 12%',
      'rate': '12.0000',
      'effectiveFrom': '2026-01-01',
      'effectiveTo': '',
    };
    test('accepts a complete draft', () {
      expect(validateTaxDraft(ok), isEmpty);
    });
    test('needs code, name, a rate and real dates', () {
      final errors = validateTaxDraft({
        'code': ' ',
        'name': '',
        'rate': '-1',
        'effectiveFrom': '2026-02-30',
        'effectiveTo': 'soon',
      });
      expect(
        errors.keys,
        containsAll(<String>[
          'code',
          'name',
          'rate',
          'effectiveFrom',
          'effectiveTo',
        ]),
      );
    });
    test('the effective-to date must follow effective-from', () {
      expect(validateTaxDraft({...ok, 'effectiveTo': '2026-01-01'}).keys, [
        'effectiveTo',
      ]);
    });
  });

  test('a refusal reads the field from error.details or the body', () {
    DioException refused(int status, Object body) => DioException(
      requestOptions: RequestOptions(),
      response: Response(
        requestOptions: RequestOptions(),
        statusCode: status,
        data: body,
      ),
    );
    final nested = taxSettingRefusalOf(
      refused(400, _refusal('NON-VAT companies cannot…', 'taxType')),
    );
    expect(nested?.field, 'taxType');
    expect(nested?.message, 'NON-VAT companies cannot…');
    final flat = taxSettingRefusalOf(
      refused(409, {'message': 'This code already exists', 'field': 'code'}),
    );
    expect(flat?.field, 'code');
    expect(taxSettingRefusalOf(refused(403, {'message': 'x'})), isNull);
  });

  test('the three tax writes are registered and never resent', () {
    for (final op in [
      WriteOperation.taxCreate,
      WriteOperation.taxUpdate,
      WriteOperation.taxStatus,
    ]) {
      expect(op.replaySafe, isFalse, reason: op.id);
    }
    expect(WriteOperation.taxCreate.id, 'tax.create');
    expect(WriteOperation.taxUpdate.id, 'tax.update');
    expect(WriteOperation.taxStatus.id, 'tax.status');
  });

  testWidgets('lists active codes; archived ones behind the filter', (
    tester,
  ) async {
    await pump(tester);
    expect(find.text('VAT12 · VAT 12%'), findsOneWidget);
    expect(find.text('Default'), findsOneWidget);
    expect(find.text('EXEMPT · VAT exempt'), findsOneWidget);
    expect(find.text('OLD · Old rule'), findsNothing);
    await tester.tap(find.text('Show archived'));
    await tester.pumpAndSettle();
    expect(find.text('OLD · Old rule'), findsOneWidget);
    expect(server.writes, isEmpty);
  });

  testWidgets('adds a code through save-step with a key', (tester) async {
    await pump(tester);
    await tapText(tester, 'Add tax code');
    // RON-409: the treatment fills in the name and the rate.
    await tester.enterText(field('Tax Code'), 'ZR');
    await tester.enterText(field('Effective From'), '2026-02-01');
    await tester.tap(find.text('VATable'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Zero Rated').last);
    await tester.pumpAndSettle();
    final add = find.widgetWithText(FilledButton, 'Add tax code');
    await tester.ensureVisible(add);
    await tester.tap(add);
    await tester.pumpAndSettle();
    final write = server.writes.single;
    expect(write.method, 'POST');
    expect(write.uri.path, endsWith('/setup/save-step'));
    expect(write.headers['Idempotency-Key'], isA<String>());
    final body = write.data as Map;
    expect(body['step'], 'tax');
    expect(body['draft'], containsPair('taxType', 'Zero Rated'));
    expect(body['draft'], containsPair('status', 'Active'));
    expect(body['draft'], containsPair('isDefault', 'No'));
    expect(find.text('Tax code added'), findsOneWidget);
    expect(find.text('ZR · Zero Rated'), findsOneWidget); // RON-409
  });

  testWidgets('a Non-VAT refusal shows on Treatment and keeps the entries', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(find.text('EXEMPT · VAT exempt'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('VAT Exempt'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('VATable').last);
    await tester.pumpAndSettle();
    const message =
        'NON-VAT companies cannot configure VATable or zero-rated sales. '
        'Choose Non-VAT, Exempt sales, or Out of Scope.';
    server.writeAnswer = (400, _refusal(message, 'taxType'));
    await tapText(tester, 'Save tax code');
    expect(find.text(message), findsOneWidget);
    expect(
      find.text('Not saved. Check the highlighted field.'),
      findsOneWidget,
    );
    expect(find.text('VATable'), findsOneWidget);
    expect(find.text('Tax Code'), findsWidgets); // RON-409
    expect(server.records[1]['taxType'], 'VAT Exempt');
  });

  testWidgets('a second default is refused on Default tax code', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(find.text('EXEMPT · VAT exempt'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('No').last);
    await tester.tap(find.text('No').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Yes').last);
    await tester.pumpAndSettle();
    const message =
        'Another active tax code is already the default. Turn off its '
        'Default Tax Code first.';
    server.writeAnswer = (409, _refusal(message, 'isDefault'));
    await tapText(tester, 'Save tax code');
    expect(find.text(message), findsOneWidget);
  });

  testWidgets('an edit keeps hidden mappings and the saved status', (
    tester,
  ) async {
    // RON-409: only a code with its own name shows the name.
    server.records[0] = _row('1', 'VAT12', 'House VAT', isDefault: 'Yes');
    await pump(tester);
    await tester.tap(find.text('VAT12 · House VAT'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Tax Name'), 'VAT twelve');
    await tester.pump();
    await tapText(tester, 'Save tax code');
    final write = server.writes.single;
    expect(write.method, 'PATCH');
    expect(write.uri.path, endsWith('/setup/records/tax/1'));
    final body = write.data as Map;
    expect(body['name'], 'VAT twelve');
    expect(body['outputVatAccount'], '2100 - Output VAT Payable');
    expect(body['birPaymentAtc'], 'VT010');
    expect(body['status'], 'Active');
    expect(body.containsKey('id'), isFalse);
    expect(body.containsKey('referenceNo'), isFalse);
  });

  testWidgets('archive asks first; Cancel sends nothing', (tester) async {
    await pump(tester);
    await tester.tap(find.text('EXEMPT · VAT exempt'));
    await tester.pumpAndSettle();
    await tapText(tester, 'Archive tax code');
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(server.writes, isEmpty);
    await tapText(tester, 'Archive tax code');
    await tester.tap(find.widgetWithText(FilledButton, 'Archive'));
    await tester.pumpAndSettle();
    final write = server.writes.single;
    expect(write.uri.path, endsWith('/setup/records/tax/2/status'));
    expect(write.data, {'status': 'Archived'});
    expect(find.text('Tax code archived'), findsOneWidget);
  });

  testWidgets('a 403 says the server refused, never "administrator denied"', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(find.text('VAT12 · VAT 12%'));
    await tester.pumpAndSettle();
    server.writeAnswer = (403, {'message': 'Forbidden'});
    await tester.enterText(field('Notes'), 'Edited'); // RON-409
    await tester.pump();
    await tapText(tester, 'Save tax code');
    expect(
      find.textContaining('The server did not accept this change'),
      findsOneWidget,
    );
    expect(find.textContaining('administrator'), findsNothing);
  });

  testWidgets('a read-only workspace sees no actions and sends nothing', (
    tester,
  ) async {
    await pump(tester, facts: _facts(readOnly: true));
    expect(find.text('Add tax code'), findsNothing);
    await tester.tap(find.text('VAT12 · VAT 12%'));
    await tester.pumpAndSettle();
    expect(find.text('Save tax code'), findsNothing);
    expect(find.text('Archive tax code'), findsNothing);
    final code = tester.widget<TextFormField>(field('Tax Code')); // RON-409
    expect(code.enabled, isFalse);
    expect(server.writes, isEmpty);
  });

  testWidgets('without the page grant the screen is denied', (tester) async {
    await pump(tester, facts: _facts(grant: false));
    expect(find.text('Add tax code'), findsNothing);
    expect(server.requests, isEmpty);
  });
}
