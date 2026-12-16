// Release 2 phone QA R2-F1 / R2-F2 (SET-1, SET-2; U3, U4): field errors land
// on the field to fix, clear on edit, and the banner tells the truth.
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/data/company_profile.dart';
import 'package:mobile/features/setup/presentation/screens/company_profile_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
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

  Map<String, Object?> refusalBody(String field, String message) => {
    'success': false,
    'error': {
      'code': 'BAD_REQUEST',
      'message': message,
      'details': {'field': field},
    },
  };
  String? errorOf(WidgetTester tester, String label) => tester
      .widget<TextField>(
        find.descendant(of: field(label), matching: find.byType(TextField)),
      )
      .decoration
      ?.errorText;

  group('R2-F1 TIN and branch code', () {
    testWidgets(
      'a composed-TIN refusal with a bad suffix shows under Branch code',
      (tester) async {
        await pump(tester);
        await edit(tester, 'TIN', '123-456-701');
        await edit(tester, 'Branch Code', '123'); // RON-399
        server.saveAnswer = (
          400,
          refusalBody('tin', 'TIN must be in the format 000-000-000-00000.'),
        );
        await tapSave(tester);
        expect(errorOf(tester, 'Branch Code'), branchCodeRefusal); // RON-399
        expect(errorOf(tester, 'TIN'), isNull);
        expect(
          find.text('TIN must be in the format 000-000-000-00000.'),
          findsNothing,
        );

        // Fixing the suffix clears the error at once, before Save.
        await edit(tester, 'Branch Code', '00000'); // RON-399
        expect(errorOf(tester, 'Branch Code'), isNull); // RON-399
        expect(find.textContaining('highlighted'), findsNothing);
      },
    );

    testWidgets('editing the paired TIN field also clears the suffix error', (
      tester,
    ) async {
      await pump(tester);
      await edit(tester, 'TIN', '123-456-701');
      await edit(tester, 'Branch Code', '12'); // RON-399
      server.saveAnswer = (
        400,
        refusalBody('tin', 'TIN must be in the format 000-000-000-00000.'),
      );
      await tapSave(tester);
      expect(errorOf(tester, 'Branch Code'), branchCodeRefusal); // RON-399
      await edit(tester, 'TIN', '123-456-702');
      expect(errorOf(tester, 'Branch Code'), isNull); // RON-399
    });

    testWidgets('the TIN hint no longer asks for the suffix', (tester) async {
      await pump(tester);
      expect(find.text('9 digits, for example 123-456-701.'), findsOneWidget);
      expect(
        find.text('000-000-000-00000 (with the five-digit suffix)'),
        findsNothing,
      );
    });
  });

  group('R2-F2 permits and the save banner', () {
    testWidgets(
      'Valid until before the date issued is caught on Valid until, unsent',
      (tester) async {
        await pump(tester);
        await edit(
          tester,
          'Permit to Issue E-Invoice / E-Receipt No. (optional)',
          'EP-1',
        ); // RON-399
        await edit(
          tester,
          'E-invoice permit date issued (optional)',
          '2026-05-01',
        ); // RON-399
        await edit(
          tester,
          'E-invoice permit valid until (optional)',
          '2026-01-01',
        ); // RON-399
        await tapSave(tester);
        expect(server.saves, isEmpty);
        expect(
          errorOf(tester, 'E-invoice permit valid until (optional)'), // RON-399
          "Valid until can't be before the date issued (2026-05-01).",
        );
        expect(
          errorOf(tester, 'E-invoice permit date issued (optional)'),
          isNull,
        ); // RON-399
        // Scrolled to and focused on the field to fix.
        final validUntil = tester.widget<TextField>(
          find.descendant(
            of: field('E-invoice permit valid until (optional)'), // RON-399
            matching: find.byType(TextField),
          ),
        );
        expect(validUntil.focusNode?.hasFocus, isTrue);

        await edit(
          tester,
          'E-invoice permit valid until (optional)',
          '2027-01-01',
        ); // RON-399
        expect(
          errorOf(tester, 'E-invoice permit valid until (optional)'),
          isNull,
        ); // RON-399
        expect(find.textContaining('highlighted'), findsNothing);
      },
    );

    testWidgets('a server permit refusal shows on its permit field', (
      tester,
    ) async {
      await pump(tester);
      await edit(
        tester,
        'E-invoice permit valid until (optional)',
        '2027-01-01',
      ); // RON-399
      server.saveAnswer = (
        400,
        refusalBody(
          'eInvoicePermitIssuedAt',
          'Enter the e-invoice permit date issued with its Valid Until date.',
        ),
      );
      await tapSave(tester);
      expect(
        errorOf(tester, 'E-invoice permit date issued (optional)'), // RON-399
        'Enter the e-invoice permit date issued with its Valid Until date.',
      );
    });

    testWidgets('an unmapped refusal shows its message, never "highlighted"', (
      tester,
    ) async {
      await pump(tester);
      await edit(
        tester,
        'Trade / Registered Business Name',
        'Example Trading Plus',
      ); // RON-399
      server.saveAnswer = (
        400,
        refusalBody('somethingNew', 'This company cannot be saved right now.'),
      );
      await tapSave(tester);
      expect(
        find.text('Not saved: This company cannot be saved right now.'),
        findsOneWidget,
      );
      expect(find.textContaining('highlighted'), findsNothing);
    });

    test('the banner copy counts real field errors', () {
      expect(companySaveBanner(2), 'Not saved. Fix 2 fields marked in red.');
      expect(companySaveBanner(0, unmapped: 'X.'), 'Not saved: X.');
      expect(companySaveBanner(0), isNot(contains('highlighted')));
      expect(
        companyFieldProblems({
          'eInvoicePermitIssuedAt': '2026-05-01',
          'eInvoicePermitValidUntil': '2026-05-01',
        }),
        isEmpty,
      );
    });
  });

  group('R2-F3 a seeded nine-digit TIN saves with its branch code', () {
    Map draftOf(_Server server) =>
        (server.saves.single.data as Map)['draft'] as Map;

    test('composedTin joins only a nine-digit TIN and a five-digit branch', () {
      expect(composedTin('123-456-701', '00000'), '123-456-701-00000');
      expect(composedTin('123456701', '00001'), '123-456-701-00001');
      expect(composedTin('123-456-789-00000', '00000'), '123-456-789-00000');
      expect(composedTin('123-456-701', '123'), '123-456-701');
    });

    testWidgets('TIN 123-456-701 with Branch code 00000 is sent as the full '
        'TIN', (tester) async {
      server.record = {...server.record, 'tin': '123-456-701'};
      await pump(tester);
      expect(
        tester.widget<TextFormField>(field('TIN')).controller!.text,
        '123-456-701',
      );
      await edit(
        tester,
        'Trade / Registered Business Name',
        'Example Trading Plus',
      ); // RON-399
      await tapSave(tester);
      expect(draftOf(server)['tin'], '123-456-701-00000');
      expect(draftOf(server)['branchCode'], '00000');
      expect(find.text('Saved'), findsOneWidget);
    });

    testWidgets('a stored 14-digit TIN is sent unchanged', (tester) async {
      await pump(tester);
      await edit(
        tester,
        'Trade / Registered Business Name',
        'Example Trading Plus',
      ); // RON-399
      await tapSave(tester);
      expect(draftOf(server)['tin'], '123-456-789-00000');
    });

    testWidgets('Branch code 123 is still refused on Branch code', (
      tester,
    ) async {
      server.record = {...server.record, 'tin': '123-456-701'};
      await pump(tester);
      await edit(tester, 'Branch Code', '123'); // RON-399
      server.saveAnswer = (
        400,
        refusalBody('tin', 'TIN must be in the format 000-000-000-00000.'),
      );
      await tapSave(tester);
      expect(draftOf(server)['tin'], '123-456-701');
      expect(errorOf(tester, 'Branch Code'), branchCodeRefusal); // RON-399
      expect(errorOf(tester, 'TIN'), isNull);
    });
  });
}
