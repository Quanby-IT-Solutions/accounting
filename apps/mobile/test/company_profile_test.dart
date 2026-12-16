// SET-1: Company Profile identity and registration (M16 part 1, RF-2, G08).
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/setup/data/company_profile.dart';
import 'package:mobile/features/setup/presentation/screens/company_profile_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

import 'support/date_field.dart';

const _record = {
  'id': 'c1',
  'referenceNo': 'CP-2026-0001',
  'legalName': 'Example Trading Corp.',
  'tradeName': 'Example Trading',
  'tin': '123-456-789-00000',
  'branchCode': '00000',
  'tinIssuanceDate': '2020-01-15',
  'registeringOffice': 'head_office',
  'rdoCode': '067',
  'birCertificateOfRegistrationNo': 'COR-1',
  'taxpayerType': 'Corporation',
  'vatTaxpayerClassification': 'small',
  'businessRegistrationDate': '2019-05-01',
  'psicCode': '4711',
  'businessRegistrationCategory': 'Retail',
  'dtiPsicDescriptor': 'Retail sale',
  'businessAddress': '1 Example St',
  'zipCode': '4500',
  'registeredEmail': 'owner@example.com',
  'registeredPhone': '09170000000',
  'businessTaxRegime': 'vat',
  'issuingScope': 'goods_and_services',
  // A SET-2 field: kept as saved.
  'eInvoicePermitNo': 'PERMIT-9',
  'taxRelief': 'no',
};

class _Server implements HttpClientAdapter {
  Map<String, Object?> record = Map.of(_record);
  final requests = <RequestOptions>[];
  Completer<void>? loadGate;

  /// The next save's answer: a status with a body, a thrown error, or null
  /// for success.
  Object? saveAnswer;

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
    if (path.endsWith('/setup/module-records')) {
      if (loadGate != null) await loadGate!.future;
      return _json({
        'records': [record],
        'managedFields': {
          'softwareName': 'Quanby E-Invoicing',
          'softwareVersion': 'Version 1',
          'posSupplierAccreditationNo': 'ACC-1',
        },
      });
    }
    if (path.endsWith('/setup/save-step')) {
      final answer = saveAnswer;
      saveAnswer = null;
      if (answer is Exception) throw answer;
      if (answer is (int, Object?)) return _json(answer.$2, status: answer.$1);
      record = {
        ...record,
        ...((options.data as Map)['draft'] as Map).cast<String, Object?>(),
      };
      return _json({
        'ok': true,
        'companyId': 'c1',
        'step': 'company',
      }, status: 201);
    }
    if (path.endsWith('/setup/state')) {
      return _json({'message': 'not in this test'}, status: 404);
    }
    return _json({'message': 'unexpected $path'}, status: 404);
  }

  List<RequestOptions> get saves =>
      requests.where((r) => r.uri.path.endsWith('/setup/save-step')).toList();

  @override
  void close({bool force = false}) {}
}

AccessFacts _facts({bool readOnly = false, bool grant = true}) => AccessFacts(
  allowedRoutes: {if (grant) '/accounting/company-profile'},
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
    Size size = const Size(800, 4000),
    double textScale = 1,
    bool settle = true,
  }) async {
    tester.view.physicalSize = size;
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
        child: MaterialApp(
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
          home: const Scaffold(body: CompanyProfileScreen()),
        ),
      ),
    );
    if (settle) {
      await tester.pumpAndSettle();
    } else {
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }
    }
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);
  String textOf(WidgetTester tester, String label) =>
      fieldValue(tester, field(label));
  FilledButton saveButton(WidgetTester tester) => tester.widget<FilledButton>(
    find.widgetWithText(FilledButton, 'Save company profile'),
  );

  Future<void> edit(WidgetTester tester, String label, String value) async {
    if (await setDate(tester, field(label), value)) return;
    await tester.enterText(field(label), value);
    await tester.pump();
  }

  Future<void> tapSave(WidgetTester tester) async {
    await tester.ensureVisible(
      find.widgetWithText(FilledButton, 'Save company profile'),
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Save company profile'));
    await tester.pumpAndSettle();
  }

  group('parse', () {
    test(
      'an empty answer is a profile with no company; nothing is created',
      () {
        final profile = parseCompanyProfile({'records': const <Object?>[]});
        expect(profile.empty, isTrue);
        expect(
          () => parseCompanyProfile({'records': 'x'}),
          throwsA(isA<MalformedCompanyProfile>()),
        );
      },
    );

    test('a save sends every saved field back, with the edits', () {
      final profile = parseCompanyProfile({
        'records': [_record],
      });
      final draft = profile.draft({'tradeName': 'New'});
      expect(draft['tradeName'], 'New');
      expect(draft['eInvoicePermitNo'], 'PERMIT-9');
      expect(draft.containsKey('id'), isFalse);
      expect(draft.containsKey('referenceNo'), isFalse);
    });

    test('a refusal is read by its field key, not its text', () {
      final error = DioException(
        requestOptions: RequestOptions(),
        response: Response(
          requestOptions: RequestOptions(),
          statusCode: 400,
          data: {
            'error': {
              'message': 'Branch Code must contain exactly five digits.',
              'details': {'field': 'branchCode'},
            },
          },
        ),
      );
      final refusal = companyProfileRefusalOf(error)!;
      expect(refusal.field, 'branchCode');
      expect(refusal.message, 'Branch Code must contain exactly five digits.');
    });
  });

  testWidgets(
    'AC1: editing waits for the server load; saved values load and nothing is created',
    (tester) async {
      server.loadGate = Completer<void>();
      await pump(tester, settle: false);
      expect(find.byType(TextFormField), findsNothing);
      expect(find.text('Save company profile'), findsNothing);
      server.loadGate!.complete();
      await tester.pumpAndSettle();
      expect(
        textOf(tester, 'Name of Taxpayer'), // RON-399
        'Example Trading Corp.',
      );
      expect(textOf(tester, 'TIN'), '123-456-789-00000');
      expect(find.text('Head office'), findsOneWidget);
      expect(find.text('Goods and Services'), findsOneWidget);
      expect(find.text('All changes saved'), findsOneWidget);
      expect(
        saveButton(tester).onPressed,
        isNull,
        reason: 'nothing to save yet',
      );
      expect(server.requests.where((r) => r.method != 'GET'), isEmpty);
      expect(find.text('Quanby E-Invoicing'), findsOneWidget);
    },
  );

  testWidgets(
    'a save sends the full record with the edits, keyed; then reads Saved',
    (tester) async {
      await pump(tester);
      await edit(
        tester,
        'Trade / Registered Business Name',
        'Example Trading Plus',
      ); // RON-399
      expect(find.text('Unsaved changes'), findsOneWidget);
      await tapSave(tester);
      final save = server.saves.single;
      final body = save.data as Map;
      expect(body['step'], 'company');
      final draft = body['draft'] as Map;
      expect(draft['tradeName'], 'Example Trading Plus');
      expect(draft['eInvoicePermitNo'], 'PERMIT-9');
      expect(draft['registeringOffice'], 'Head office');
      expect(save.headers['Idempotency-Key'], isA<String>());
      expect(find.text('Saved'), findsOneWidget);
    },
  );

  testWidgets(
    'AC2: the server\'s field errors show on the fields, and the entries stay',
    (tester) async {
      await pump(tester);
      await edit(tester, 'Branch Code', '1234'); // RON-399
      server.saveAnswer = (
        400,
        {
          'success': false,
          'error': {
            'code': 'BAD_REQUEST',
            'message': 'Branch Code must contain exactly five digits.',
            'details': {'field': 'branchCode'},
          },
        },
      );
      await tapSave(tester);
      final branch = tester.widget<TextField>(
        find.descendant(
          of: field('Branch Code'), // RON-399
          matching: find.byType(TextField),
        ),
      );
      expect(
        branch.decoration?.errorText,
        'Branch Code must contain exactly five digits.',
      );
      expect(textOf(tester, 'Branch Code'), '1234'); // RON-399
      expect(find.text('Unsaved changes'), findsOneWidget);

      await edit(tester, 'Branch Code', '00000'); // RON-399
      await edit(
        tester,
        'Business Registration Date (COR)',
        '2999-01-01',
      ); // RON-399
      server.saveAnswer = (
        400,
        {
          'error': {
            'message': 'Business Registration Date cannot be in the future.',
            'details': {'field': 'businessRegistrationDate'},
          },
        },
      );
      await tapSave(tester);
      expect(
        find.text('Business Registration Date cannot be in the future.'),
        findsOneWidget,
      );
      expect(
        textOf(tester, 'Business Registration Date (COR)'),
        '2999-01-01',
      ); // RON-399
    },
  );

  testWidgets('after a refusal, correcting the field enables Save again', (
    tester,
  ) async {
    await pump(tester);
    await edit(tester, 'TIN', '123-456-789-00001');
    await edit(tester, 'Branch Code', '1234'); // RON-399
    server.saveAnswer = (
      400,
      {
        'error': {
          'message': 'Branch Code must contain exactly five digits.',
          'details': {'field': 'branchCode'},
        },
      },
    );
    await tapSave(tester);
    expect(
      find.text('Branch Code must contain exactly five digits.'),
      findsOneWidget,
    );
    await edit(tester, 'Branch Code', '00000'); // RON-399
    expect(find.text('Unsaved changes'), findsOneWidget);
    expect(saveButton(tester).onPressed, isNotNull);
    await tapSave(tester);
    expect(server.saves, hasLength(2));
    expect(find.text('Saved'), findsOneWidget);
  });

  testWidgets(
    'AC3: an answer for an earlier workspace is discarded; a server denial keeps entries',
    (tester) async {
      await pump(tester);
      await edit(
        tester,
        'Trade / Registered Business Name',
        'Stale edit',
      ); // RON-399
      server.saveAnswer = DioException(
        requestOptions: RequestOptions(
          path: '/setup/save-step',
          method: 'POST',
        ),
        type: DioExceptionType.cancel,
        error: const StaleContextResponse(unconfirmed: true),
      );
      await tapSave(tester);
      expect(find.text('Saved'), findsNothing);
      expect(find.textContaining('Not saved'), findsNothing);
      expect(
        textOf(tester, 'Trade / Registered Business Name'),
        'Stale edit',
      ); // RON-399

      server.saveAnswer = (403, {'message': 'Your workspace changed'});
      await tapSave(tester);
      expect(find.textContaining('did not accept this change'), findsOneWidget);
      expect(
        textOf(tester, 'Trade / Registered Business Name'),
        'Stale edit',
      ); // RON-399
    },
  );

  testWidgets('AC4: a failed save keeps the entries and claims nothing', (
    tester,
  ) async {
    await pump(tester);
    await edit(
      tester,
      'Trade / Registered Business Name',
      'Will fail',
    ); // RON-399
    server.saveAnswer = (503, {'message': 'down'});
    await tapSave(tester);
    expect(
      find.text('Not saved. Your entries are kept. Try again.'),
      findsOneWidget,
    );
    expect(find.text('Saved'), findsNothing);
    expect(find.text('Unsaved changes'), findsOneWidget);
    expect(
      textOf(tester, 'Trade / Registered Business Name'),
      'Will fail',
    ); // RON-399
  });

  testWidgets('AC5: a read-only workspace renders read-only, with no save', (
    tester,
  ) async {
    await pump(tester, facts: _facts(readOnly: true));
    expect(
      textOf(tester, 'Trade / Registered Business Name'),
      'Example Trading',
    ); // RON-399
    expect(
      tester
          .widget<TextFormField>(field('Trade / Registered Business Name'))
          .enabled,
      isFalse,
    ); // RON-399
    expect(find.text('Save company profile'), findsNothing);
    expect(find.text(readOnlyReason), findsOneWidget);
    expect(server.saves, isEmpty);
  });

  testWidgets('AC5: without the Company Profile grant the screen is denied', (
    tester,
  ) async {
    await pump(tester, facts: _facts(grant: false));
    expect(find.byType(TextFormField), findsNothing);
    expect(server.requests, isEmpty);
  });

  testWidgets('320 px wide at 200% text: no overflow', (tester) async {
    await pump(tester, size: const Size(320, 9000), textScale: 2);
    expect(tester.takeException(), isNull);
    expect(find.text('Company Profile'), findsOneWidget);
  });

  testWidgets('Tab reaches the fields and Save; labels meet guidelines', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await pump(tester);
    await edit(
      tester,
      'Trade / Registered Business Name',
      'Changed',
    ); // RON-399
    var reachedSave = false;
    for (var i = 0; i < 60 && !reachedSave; i++) {
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pump();
      final focused = FocusManager.instance.primaryFocus?.context;
      if (focused == null) continue;
      reachedSave = find
          .descendant(
            of: find.byElementPredicate((e) => e == focused),
            matching: find.text('Save company profile'),
          )
          .evaluate()
          .isNotEmpty;
    }
    expect(reachedSave, isTrue);
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    handle.dispose();
  });
}
