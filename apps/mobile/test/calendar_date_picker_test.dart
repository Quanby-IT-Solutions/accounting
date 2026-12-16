// Calendar date pickers on every typed YYYY-MM-DD field: a pick fills the
// field like typing does (dirty guard, cleared errors), and typing still works.
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/features/setup/data/registered_tax.dart';
import 'package:mobile/features/setup/presentation/screens/company_profile_screen.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/features/setup/presentation/widgets/registered_taxes_section.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';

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

  String? errorOf(WidgetTester tester, String label) => tester
      .widget<TextField>(
        find.descendant(of: field(label), matching: find.byType(TextField)),
      )
      .decoration
      ?.errorText;

  Finder calendarOf(String label) => find.byTooltip('Pick $label');

  IconButton calendarButton(WidgetTester tester, String label) =>
      tester.widget<IconButton>(
        find.ancestor(of: calendarOf(label), matching: find.byType(IconButton)),
      );

  /// Opens [label]'s calendar, taps [day] and confirms.
  Future<void> pickDay(WidgetTester tester, String label, String day) async {
    await tester.ensureVisible(calendarOf(label));
    await tester.tap(calendarOf(label));
    await tester.pumpAndSettle();
    expect(find.byType(DatePickerDialog), findsOneWidget);
    await tester.tap(find.text(day));
    await tester.pump();
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    expect(find.byType(DatePickerDialog), findsNothing);
  }

  String textIn(WidgetTester tester, String label) =>
      fieldValue(tester, field(label));

  Future<bool> askedToDiscard(WidgetTester tester) async {
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    return find.text(discardChangesTitle).evaluate().isNotEmpty;
  }

  group('Company Profile calendar pickers', () {
    for (final (label, typed, day, picked) in const [
      ('TIN Issuance Date', '2020-01-15', '20', '2020-01-20'), // RON-399
      (
        'Business Registration Date (COR)',
        '2019-05-01',
        '9',
        '2019-05-09',
      ), // RON-399
      (
        'E-invoice permit date issued (optional)',
        '2026-03-10',
        '25',
        '2026-03-25',
      ), // RON-399
      (
        'E-invoice permit valid until (optional)',
        '2027-12-01',
        '31',
        '2027-12-31',
      ), // RON-399
    ]) {
      testWidgets('$label: a picked day fills the field as YYYY-MM-DD', (
        tester,
      ) async {
        await pump(tester);
        await edit(tester, label, typed);
        await pickDay(tester, label, day);
        expect(textIn(tester, label), picked);
      });
    }

    testWidgets('the calendar opens on the typed date', (tester) async {
      await pump(tester);
      await edit(
        tester,
        'E-invoice permit date issued (optional)',
        '2026-03-10',
      ); // RON-399
      await tester.tap(
        calendarOf('E-invoice permit date issued (optional)'),
      ); // RON-399
      await tester.pumpAndSettle();
      expect(find.text('March 2026'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(
        textIn(tester, 'E-invoice permit date issued (optional)'),
        '2026-03-10',
      ); // RON-399
    });

    testWidgets('closing the calendar changes nothing and stays clean', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(
        calendarOf('E-invoice permit date issued (optional)'),
      ); // RON-399
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(await askedToDiscard(tester), isFalse);
    });

    testWidgets('a pick marks the form dirty: Back asks to discard', (
      tester,
    ) async {
      await pump(tester);
      await pickDay(tester, 'TIN Issuance Date', '20'); // RON-399
      expect(await askedToDiscard(tester), isTrue);
    });

    testWidgets('a pick clears the stale permit date error', (tester) async {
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
      expect(
        errorOf(tester, 'E-invoice permit valid until (optional)'),
        isNotNull,
      ); // RON-399

      await pickDay(
        tester,
        'E-invoice permit valid until (optional)',
        '20',
      ); // RON-399
      expect(
        textIn(tester, 'E-invoice permit valid until (optional)'),
        '2026-01-20',
      ); // RON-399
      expect(
        errorOf(tester, 'E-invoice permit valid until (optional)'),
        isNull,
      ); // RON-399
    });

    testWidgets('the field is not typed into; a later pick replaces it', (
      tester,
    ) async {
      await pump(tester);
      await edit(
        tester,
        'E-invoice permit date issued (optional)',
        '2026-03-10',
      ); // RON-399
      expect(find.text('Mar 10, 2026'), findsOneWidget);
      await pickDay(
        tester,
        'E-invoice permit date issued (optional)',
        '11',
      ); // RON-399
      expect(
        textIn(tester, 'E-invoice permit date issued (optional)'),
        '2026-03-11',
      ); // RON-399
      expect(find.text('Mar 11, 2026'), findsOneWidget);
    });

    testWidgets('clear empties an optional date and counts as an edit', (
      tester,
    ) async {
      await pump(tester);
      expect(textIn(tester, 'TIN Issuance Date'), '2020-01-15'); // RON-399
      await tester.tap(find.byTooltip('Clear TIN Issuance Date')); // RON-399
      await tester.pumpAndSettle();
      expect(textIn(tester, 'TIN Issuance Date'), isEmpty); // RON-399
      expect(
        find.byTooltip('Clear TIN Issuance Date'),
        findsNothing,
      ); // RON-399
      expect(await askedToDiscard(tester), isTrue);
    });

    testWidgets('a read-only user gets no enabled calendar buttons', (
      tester,
    ) async {
      await pump(tester, facts: _facts(readOnly: true));
      for (final label in const [
        'TIN Issuance Date', // RON-399
        'Business Registration Date (COR)', // RON-399
        'E-invoice permit date issued (optional)', // RON-399
        'E-invoice permit valid until (optional)', // RON-399
      ]) {
        final button = calendarButton(tester, label);
        expect(button.onPressed, isNull, reason: label);
      }
    });

    testWidgets('every date field has an enabled, labelled calendar button', (
      tester,
    ) async {
      await pump(tester);
      for (final label in const [
        'TIN Issuance Date', // RON-399
        'Business Registration Date (COR)', // RON-399
        'E-invoice permit date issued (optional)', // RON-399
        'E-invoice permit valid until (optional)', // RON-399
      ]) {
        final button = calendarButton(tester, label);
        expect(button.onPressed, isNotNull, reason: label);
      }
    });
  });

  group('Registered taxes filing start date', () {
    testWidgets('a pick fills the row through onChanged', (tester) async {
      var rows = const [
        RegisteredTax(id: 'a', values: {'filingStartDate': '2026-01-10'}),
      ];
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: RegisteredTaxesSection(
                rows: rows,
                errors: const {},
                enabled: true,
                canChange: true,
                onAdd: () {},
                onChanged: (next) => rows = next,
              ),
            ),
          ),
        ),
      );
      await pickDay(tester, 'Filing start date', '15');
      expect(rows.single['filingStartDate'], '2026-01-15');
    });
  });

  group('Tax code dates', () {
    Future<void> pumpTax(WidgetTester tester) async {
      tester.view.physicalSize = const Size(800, 4000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      const facts = AccessFacts(
        allowedRoutes: {'/accounting/tax-configuration'},
        isReadOnlyWorkspace: false,
        isFirmAdmin: false,
        isAdmin: true,
        workspaceRole: null,
        isClientWorkspace: false,
        hasWorkspace: true,
        concreteBranch: true,
      );
      final container = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith(
            (ref) async => Access(facts, computeCapabilities(facts)),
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
      addTearDown(container.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: const MaterialApp(home: TaxFormScreen()),
        ),
      );
      await tester.pumpAndSettle();
    }

    const from = 'Effective From'; // RON-409
    const to = 'Effective To (expiry)'; // RON-409

    testWidgets('a pick replaces a bad date and clears its error', (
      tester,
    ) async {
      await pumpTax(tester);
      await setDate(tester, field(from), '2026-02-30');
      final add = find.widgetWithText(FilledButton, 'Add tax code');
      await tester.ensureVisible(add);
      await tester.tap(add);
      await tester.pumpAndSettle();
      expect(find.text('Pick the effective-from date.'), findsOneWidget);

      // The calendar opens on today when the typed date is not real.
      await tester.tap(calendarOf(from));
      await tester.pumpAndSettle();
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();
      expect(find.text('Pick the effective-from date.'), findsNothing);
      expect(
        RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(textIn(tester, from)),
        isTrue,
      );
    });

    testWidgets('effective-to can be picked and cleared', (tester) async {
      await pumpTax(tester);
      await setDate(tester, field(to), '2031-07-04');
      await pickDay(tester, to, '18');
      expect(textIn(tester, to), '2031-07-18');
      await tester.tap(find.byTooltip('Clear $to'));
      await tester.pump();
      expect(textIn(tester, to), isEmpty);
    });
  });

  group('CalendarDateField', () {
    Future<TextEditingController> pumpField(
      WidgetTester tester, {
      String text = '',
      bool enabled = true,
      bool readOnly = false,
      DateTime? lastDate,
      List<String>? changes,
    }) async {
      final controller = TextEditingController(text: text);
      addTearDown(controller.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: CalendarDateField(
              label: 'Due',
              controller: controller,
              enabled: enabled,
              readOnly: readOnly,
              clearable: true,
              lastDate: lastDate,
              onChanged: changes?.add,
            ),
          ),
        ),
      );
      return controller;
    }

    testWidgets('a pick writes zero-padded text and calls onChanged', (
      tester,
    ) async {
      final changes = <String>[];
      final controller = await pumpField(
        tester,
        text: '2026-03-10',
        changes: changes,
      );
      await pickDay(tester, 'Due', '5');
      expect(controller.text, '2026-03-05');
      expect(changes, ['2026-03-05']);
    });

    testWidgets('a date outside 1900 to 2100 opens at the nearest bound', (
      tester,
    ) async {
      final controller = await pumpField(tester, text: '1800-01-01');
      await tester.tap(calendarOf('Due'));
      await tester.pumpAndSettle();
      expect(find.text('January 1900'), findsOneWidget);
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();
      expect(controller.text, '1900-01-01');
    });

    testWidgets('a disabled field disables the calendar and clear', (
      tester,
    ) async {
      await pumpField(tester, text: '2026-03-10', enabled: false);
      expect(calendarButton(tester, 'Due').onPressed, isNull);
      expect(find.byTooltip('Clear Due'), findsNothing);
    });

    testWidgets('a read-only field shows the date but cannot be changed', (
      tester,
    ) async {
      await pumpField(tester, text: '2026-03-10', readOnly: true);
      expect(calendarButton(tester, 'Due').onPressed, isNull);
      expect(find.byTooltip('Clear Due'), findsNothing);
    });

    testWidgets('lastDate stops the calendar at that day', (tester) async {
      final controller = await pumpField(
        tester,
        text: '2999-01-01',
        lastDate: DateTime(2026, 6, 15),
      );
      await tester.tap(calendarOf('Due'));
      await tester.pumpAndSettle();
      expect(find.text('June 2026'), findsOneWidget);
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();
      expect(controller.text, '2026-06-15');
    });

    testWidgets('without a controller it keeps its own text', (tester) async {
      String? last;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: CalendarDateField(
              label: 'Due',
              initialValue: '2026-03-10',
              onChanged: (value) => last = value,
            ),
          ),
        ),
      );
      await pickDay(tester, 'Due', '12');
      expect(find.text('Mar 12, 2026'), findsOneWidget);
      expect(last, '2026-03-12');
    });
  });
}
