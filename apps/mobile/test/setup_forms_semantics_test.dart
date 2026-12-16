// Release 2 UI/UX U5: setup form fields expose their label, helper and
// error text to screen readers.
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

  testWidgets('Company Profile fields are labelled text fields', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await pump(tester);
    for (final label in [
      'Name of Taxpayer', // RON-399
      'TIN',
      'Branch Code', // RON-399
    ]) {
      final node = tester.getSemantics(
        find.descendant(of: field(label), matching: find.byType(EditableText)),
      );
      final data = node.getSemanticsData();
      expect(data.flagsCollection.isTextField, isTrue, reason: label);
      expect(
        '${data.label} ${data.hint}'.contains(label),
        isTrue,
        reason: '$label: "${data.label}" / "${data.hint}"',
      );
    }
    semantics.dispose();
  });

  testWidgets('a field error is announced with the field', (tester) async {
    final semantics = tester.ensureSemantics();
    await pump(tester);
    await edit(tester, 'TIN', '123-456-701');
    await edit(tester, 'Branch Code', '123'); // RON-399
    server.saveAnswer = (
      400,
      {
        'error': {
          'message': 'TIN must be in the format 000-000-000-00000.',
          'details': {'field': 'tin'},
        },
      },
    );
    await tapSave(tester);
    expect(find.bySemanticsLabel(RegExp(branchCodeRefusal)), findsWidgets);
    semantics.dispose();
  });
}
