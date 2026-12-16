// SET-2: permits, tax relief, registered taxes and the company logo (M16 part
// 2, G08).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/data/company_logo.dart';
import 'package:mobile/features/setup/data/registered_tax.dart';
import 'package:mobile/features/setup/presentation/screens/company_profile_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

import 'support/date_field.dart';

const _record = <String, Object?>{
  'id': 'c1',
  'referenceNo': 'CP-2026-0001',
  'legalName': 'Example Trading Corp.',
  'tradeName': 'Example Trading',
  'tin': '123-456-789-00000',
  'branchCode': '00000',
  'taxRelief': 'no',
  'eInvoicePermitNo': '',
  'eInvoicePermitIssuedAt': '',
  'eInvoicePermitValidUntil': '',
  'ptuAccreditationNo': '',
  'registeredTaxTypes': '[]',
  'logoUrl': null,
};

final _png = Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);

class _Server implements HttpClientAdapter {
  Map<String, Object?> record = Map.of(_record);
  final requests = <RequestOptions>[];

  /// A status and body for the next save, preparation or upload.
  (int, Object?)? saveAnswer;
  (int, Object?)? prepareAnswer;
  (int, Object?)? uploadAnswer;
  String uploadedBody = '';

  ResponseBody _json(Object? body, [int status = 200]) =>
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
      return _json({
        'records': [record],
        'managedFields': const <String, Object?>{},
      });
    }
    if (path.endsWith('/setup/save-step')) {
      final answer = saveAnswer;
      saveAnswer = null;
      if (answer != null) return _json(answer.$2, answer.$1);
      return _json({'ok': true, 'companyId': 'c1', 'step': 'company'}, 201);
    }
    if (path.endsWith('/setup/prepare-company-logo-upload')) {
      final answer = prepareAnswer;
      prepareAnswer = null;
      if (answer != null) return _json(answer.$2, answer.$1);
      return _json({'ok': true, 'companyId': 'c1'}, 201);
    }
    if (path.endsWith('/upload/single')) {
      final chunks = await requestStream!.toList();
      uploadedBody = latin1.decode([for (final c in chunks) ...c]);
      final answer = uploadAnswer;
      uploadAnswer = null;
      if (answer != null) return _json(answer.$2, answer.$1);
      return _json({'url': '/upload/file?key=companies%2Fc1%2Fprofile'}, 201);
    }
    return _json({'message': 'not in this test'}, 404);
  }

  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  Map<Object?, Object?> get savedDraft =>
      (writes.lastWhere((r) => r.uri.path.endsWith('/setup/save-step')).data
              as Map)['draft']
          as Map;

  @override
  void close({bool force = false}) {}
}

class _Picker implements LogoPicker {
  Uint8List? file;
  Object? error;

  @override
  Future<Uint8List?> chooseFile() async {
    if (error != null) throw error!;
    return file;
  }

  @override
  Future<Uint8List?> choosePhoto() => chooseFile();
}

AccessFacts _facts({bool readOnly = false}) => AccessFacts(
  allowedRoutes: {'/accounting/company-profile'},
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
  late _Picker picker;
  setUp(() {
    server = _Server();
    picker = _Picker();
  });

  Future<void> pump(WidgetTester tester, {AccessFacts? facts}) async {
    // Tall enough that the lazy list builds every section.
    tester.view.physicalSize = const Size(800, 12000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final f = facts ?? _facts();
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        logoPickerProvider.overrideWithValue(picker),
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
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: const MaterialApp(home: Scaffold(body: CompanyProfileScreen())),
      ),
    );
    await tester.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);
  String? errorOf(WidgetTester tester, String label) => tester
      .widget<TextField>(
        find.descendant(of: field(label), matching: find.byType(TextField)),
      )
      .decoration
      ?.errorText;
  Future<void> enter(WidgetTester tester, String label, String value) async {
    if (await setDate(tester, field(label), value)) return;
    await tester.enterText(field(label), value);
    await tester.pump();
  }

  Future<void> tapText(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text));
    await tester.tap(find.text(text));
    await tester.pumpAndSettle();
  }

  Map<String, Object?> refusal(String field, String message) => {
    'error': {
      'message': message,
      'details': {'field': field},
    },
  };

  group('registered taxes', () {
    test('the saved text is read and written back; bad text is empty', () {
      final rows = parseRegisteredTaxes(
        '[{"id":"a","taxType":"VAT","formType":"2550Q","other":1}]',
      );
      expect(rows.single['taxType'], 'VAT');
      expect(rows.single['filingDueDate'], '');
      expect(jsonDecode(encodeRegisteredTaxes(rows)), [
        {
          'id': 'a',
          'taxType': 'VAT',
          'formType': '2550Q',
          'filingStartDate': '',
          'filingFrequency': '',
          'filingDueDate': '',
        },
      ]);
      expect(parseRegisteredTaxes(''), isEmpty);
      expect(parseRegisteredTaxes('{}'), isEmpty);
      expect(const RegisteredTax(id: 'b').blank, isTrue);
    });

    testWidgets('rows are added, saved with the profile and removed', (
      tester,
    ) async {
      await pump(tester);
      expect(find.text('No registered taxes'), findsOneWidget);
      await tapText(tester, 'Add registered tax');
      await enter(tester, 'Tax type', 'Value-added tax');
      await enter(tester, 'Form type', '2550Q');
      await enter(tester, 'Filing start date', '2026-01-01');
      await enter(tester, 'Filing frequency', 'Quarterly');
      await enter(tester, 'Filing due date', '25 days after the quarter');
      await tapText(tester, 'Save company profile');
      final sent = jsonDecode(
        server.savedDraft['registeredTaxTypes'] as String,
      );
      expect(sent, hasLength(1));
      expect(sent[0]['formType'], '2550Q');
      expect(sent[0]['filingDueDate'], '25 days after the quarter');
      expect(sent[0]['id'], matches(r'^[A-Za-z0-9_-]+$'));
      expect(find.text('Saved'), findsOneWidget);

      await tester.tap(find.byTooltip('Remove registered tax 1'));
      await tester.pumpAndSettle();
      expect(find.text('Unsaved changes'), findsOneWidget);
      await tapText(tester, 'Save company profile');
      expect(server.savedDraft['registeredTaxTypes'], '[]');
    });

    testWidgets('50 is the most that can be added', (tester) async {
      server.record = {
        ..._record,
        'registeredTaxTypes': jsonEncode([
          for (var i = 0; i < maxRegisteredTaxes; i++)
            {'id': 'r$i', 'taxType': 'Tax $i'},
        ]),
      };
      await pump(tester);
      await tester.scrollUntilVisible(
        find.text('The list is full (50 entries).'),
        2000,
        scrollable: find.byType(Scrollable).first,
        maxScrolls: 100,
      );
      final add = tester.widget<OutlinedButton>(
        find.ancestor(
          of: find.text('Add registered tax'),
          matching: find.bySubtype<OutlinedButton>(),
        ),
      );
      expect(add.onPressed, isNull);
    });

    testWidgets('a refused entry is shown on its row and column', (
      tester,
    ) async {
      await pump(tester);
      await tapText(tester, 'Add registered tax');
      await enter(tester, 'Filing start date', '2026-13-01');
      server.saveAnswer = (
        400,
        refusal(
          'registeredTaxTypes.0.filingStartDate',
          'Registered Tax Type row 1 Filing Start Date must be a valid date.',
        ),
      );
      await tapText(tester, 'Save company profile');
      expect(
        errorOf(tester, 'Filing start date'),
        'Registered Tax Type row 1 Filing Start Date must be a valid date.',
      );
      expect(
        find.text('Not saved. Check the highlighted field.'),
        findsOneWidget,
      );
      expect(find.text('Unsaved changes'), findsOneWidget);
    });
  });

  group('permits and tax relief', () {
    testWidgets('are saved; a refused date is shown on its field', (
      tester,
    ) async {
      await pump(tester);
      await enter(
        tester,
        'E-invoice permit valid until (optional)',
        '2027-01-01',
      ); // RON-399
      server.saveAnswer = (
        400,
        refusal('eInvoicePermitNo', 'Enter the permit number first.'),
      );
      await tapText(tester, 'Save company profile');
      expect(
        errorOf(
          tester,
          'Permit to Issue E-Invoice / E-Receipt No. (optional)',
        ), // RON-399
        'Enter the permit number first.',
      );

      await enter(
        tester,
        'Permit to Issue E-Invoice / E-Receipt No. (optional)',
        'EP-1',
      ); // RON-399
      await enter(
        tester,
        'E-invoice permit date issued (optional)',
        '2026-01-01',
      ); // RON-399
      await enter(tester, 'PTU No. (optional)', 'PTU-1'); // RON-399
      await tapText(tester, 'Save company profile');
      final draft = server.savedDraft;
      expect(draft['eInvoicePermitNo'], 'EP-1');
      expect(draft['eInvoicePermitIssuedAt'], '2026-01-01');
      expect(draft['eInvoicePermitValidUntil'], '2027-01-01');
      expect(draft['ptuAccreditationNo'], 'PTU-1');
      expect(draft['taxRelief'], 'no');
      expect(find.text('Saved'), findsOneWidget);
    });

    testWidgets('are read-only until the server database can store them', (
      tester,
    ) async {
      server.record = {
        ..._record,
        'databaseUpdateNotice': 'E-invoice permit needs a database update.',
      };
      await pump(tester);
      expect(
        find.text('E-invoice permit needs a database update.'),
        findsOneWidget,
      );
      expect(
        tester
            .widget<TextFormField>(
              field('Permit to Issue E-Invoice / E-Receipt No. (optional)'),
            )
            .enabled, // RON-399
        isFalse,
      );
      expect(
        tester
            .widget<TextFormField>(field('PTU No. (optional)')) // RON-399
            .enabled,
        isTrue,
      );
    });
  });

  group('logo', () {
    test('only PNG, JPEG and WebP of at most 5 MB pass, by content', () {
      expect(checkLogo(_png).mime, 'image/png');
      expect(
        checkLogo(Uint8List.fromList([0xff, 0xd8, 0xff, 0])).name,
        'company-logo.jpg',
      );
      expect(
        checkLogo(
          Uint8List.fromList(latin1.encode('RIFF0000WEBPxx')),
        ).extension,
        'webp',
      );
      Matcher refused(LogoProblemKind kind) =>
          throwsA(isA<LogoProblem>().having((p) => p.kind, 'kind', kind));
      expect(() => checkLogo(Uint8List(0)), refused(LogoProblemKind.empty));
      expect(
        () => checkLogo(Uint8List.fromList(latin1.encode('GIF89a'))),
        refused(LogoProblemKind.unsupported),
      );
      final exact = Uint8List(logoMaxFileBytes)..setAll(0, _png);
      expect(checkLogo(exact).mime, 'image/png');
      final over = Uint8List(logoMaxFileBytes + 1)..setAll(0, _png);
      expect(() => checkLogo(over), refused(LogoProblemKind.tooBig));
    });

    testWidgets('a refused file sends nothing', (tester) async {
      await pump(tester);
      picker.file = Uint8List.fromList(latin1.encode('<svg></svg>'));
      await tapText(tester, 'Choose logo file');
      expect(find.text('Choose a PNG, JPG or WebP image.'), findsOneWidget);
      picker.file = Uint8List(logoMaxFileBytes + 1)..setAll(0, _png);
      await tapText(tester, 'Choose from photos');
      expect(
        find.text('This image is larger than 5 MB. Choose a smaller one.'),
        findsOneWidget,
      );
      expect(server.writes, isEmpty);
    });

    testWidgets('is prepared, uploaded, then saved with the profile', (
      tester,
    ) async {
      await pump(tester);
      expect(find.text('No logo'), findsOneWidget);
      picker.file = _png;
      await tapText(tester, 'Choose logo file');
      expect(server.writes.map((r) => r.uri.path), [
        endsWith('/setup/prepare-company-logo-upload'),
        endsWith('/upload/single'),
      ]);
      final upload = server.writes.last;
      expect(upload.uri.queryParameters, {'folder': 'profile'});
      expect(upload.headers.containsKey('Idempotency-Key'), isFalse);
      expect(server.uploadedBody, contains('name="file"'));
      expect(server.uploadedBody, contains('filename="company-logo.png"'));
      expect(server.uploadedBody, contains('content-type: image/png'));
      expect(find.text('Unsaved changes'), findsOneWidget);

      await tapText(tester, 'Save company profile');
      expect(
        server.savedDraft['logoUrl'],
        '/upload/file?key=companies%2Fc1%2Fprofile',
      );
      expect(find.text('Saved'), findsOneWidget);

      await tapText(tester, 'Remove logo');
      await tapText(tester, 'Save company profile');
      expect(server.savedDraft['logoUrl'], '');
    });

    testWidgets('a server refusal uploads nothing and changes nothing', (
      tester,
    ) async {
      await pump(tester);
      picker.file = _png;
      server.prepareAnswer = (403, {'message': 'Forbidden'});
      await tapText(tester, 'Choose logo file');
      expect(find.textContaining('did not accept this upload'), findsOneWidget);
      expect(server.writes, hasLength(1));
      expect(find.text('All changes saved'), findsOneWidget);
    });
  });

  testWidgets('G08: a read-only workspace offers no save, add or upload', (
    tester,
  ) async {
    await pump(tester, facts: _facts(readOnly: true));
    expect(find.text('Save company profile'), findsNothing);
    expect(find.text('Add registered tax'), findsNothing);
    expect(find.text('Choose logo file'), findsNothing);
    expect(find.text('Choose from photos'), findsNothing);
    expect(server.writes, isEmpty);
  });
}
