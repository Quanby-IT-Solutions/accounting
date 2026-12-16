// SET-3: invoice setup and template editor (M17, G08).
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/presentation/providers/invoice_template_provider.dart';
import 'package:mobile/features/setup/presentation/screens/invoice_setup_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _template(String type, String registration) => {
  'id': 7,
  'companyId': 'c1',
  'templateType': type,
  'invoiceNumberDigits': 6,
  'brandName': 'Example Trading',
  'brandSubtitle': 'Example Trading Corp.',
  'logoUrl': '',
  'logoAlt': '',
  'sellerRegisteredName': 'Example Trading Corp.',
  'sellerTin': '123-456-789',
  'sellerVatRegistrationType': registration,
  'sellerAddress': '1 Example St',
  'documentTitle': 'Sales Invoice',
  'accentColor': '#000000',
  'footerHtml': 'Thank you.',
  'showVatBreakdown': type == 'vat_invoice',
  'showDraftBadge': true,
  'createdAt': null,
  'updatedAt': null,
};

class _Server implements HttpClientAdapter {
  String registration = 'vat';
  String sellerCompany = 'c1';
  final requests = <RequestOptions>[];
  Completer<void>? sellerGate;
  final saved = <String, Map<String, Object?>>{};

  /// The next save's answer: a status with a body, or null for success.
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
    final path = options.uri.path;
    if (path.endsWith('/workspace-data/issuing-scope')) {
      if (sellerGate != null) await sellerGate!.future;
      return _json({
        'companyId': sellerCompany,
        'companyName': 'Example Trading Corp.',
        'issuingScope': 'goods_only',
      });
    }
    if (path.contains('/receipt-template/')) {
      if (options.method == 'PUT') {
        final answer = saveAnswer;
        saveAnswer = null;
        if (answer != null) return _json(answer.$2, status: answer.$1);
        final body = Map<String, Object?>.from(options.data as Map);
        final type = body['templateType']! as String;
        saved[type] = {..._template(type, registration), ...body};
        return _json(saved[type]);
      }
      final type = options.uri.queryParameters['templateType']!;
      return _json(saved[type] ?? _template(type, registration));
    }
    if (path.endsWith('/einvoice/branches')) {
      return _json({
        'ready': true,
        'canWrite': true,
        'actorBranchId': 1,
        'branches': [
          {'id': 1, 'code': '000', 'name': 'Head Office'},
          {'id': 2, 'code': '001', 'name': 'Annex'},
        ],
        'series': [
          for (final (code, next) in [('000', 42), ('001', 900)])
            {
              'id': next,
              'branchCode': code,
              'branchName': code,
              'documentType': 'sales_invoice',
              'prefix': '',
              'startNo': 1,
              'nextNo': next,
              'endNo': 999999,
              'lastIssued': next - 1,
              'atpNo': null,
              'ptuNo': null,
              'source': 'branch',
            },
        ],
      });
    }
    if (path.endsWith('/upload/single')) {
      return _json({
        'key': 'companies/c1/receipt-template-logos/a.png',
        'url': '/upload/file?key=a.png',
      }, status: 201);
    }
    if (path.endsWith('/accounting/invoice-pdf')) {
      return ResponseBody.fromBytes(
        utf8.encode('%PDF-1.4 preview'),
        201,
        headers: {
          Headers.contentTypeHeader: ['application/pdf'],
        },
      );
    }
    return _json({'message': 'unexpected $path'}, status: 404);
  }

  List<RequestOptions> of(String method, String suffix) => requests
      .where((r) => r.method == method && r.uri.path.contains(suffix))
      .toList();

  List<RequestOptions> get saves => of('PUT', '/receipt-template/');

  @override
  void close({bool force = false}) {}
}

class _Platform implements PdfPlatform {
  @override
  Stream<PdfPageImage> pages(Uint8List bytes) async* {
    final recorder = ui.PictureRecorder();
    Canvas(recorder).drawRect(
      const Rect.fromLTWH(0, 0, 60, 84),
      Paint()..color = const Color(0xFFFFFFFF),
    );
    final image = await recorder.endRecording().toImage(60, 84);
    yield PdfPageImage(image, width: 60, height: 84);
  }

  @override
  Future<void> share(Uint8List bytes, String filename) async {}

  @override
  Future<void> print(Uint8List bytes, String name) async {}
}

class _Picker implements LogoPicker {
  List<int> bytes = [137, 80, 78, 71, 13, 10, 26, 10, 1];

  @override
  Future<({String name, List<int> bytes})?> pick() async =>
      (name: 'brand.png', bytes: bytes);
}

AccessFacts _facts({
  bool readOnly = false,
  Set<String> routes = const {
    '/accounting/invoice-setup',
    '/accounting/receipt-template',
  },
}) => AccessFacts(
  allowedRoutes: routes,
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: false,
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
  late ProviderContainer container;
  setUp(() {
    server = _Server();
    picker = _Picker();
  });

  Future<void> pump(
    WidgetTester tester, {
    AccessFacts? facts,
    bool settle = true,
    bool accessPending = false,
    Size size = const Size(800, 3000),
    double textScale = 1,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final f = facts ?? _facts();
    container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        accessProvider.overrideWith(
          (ref) => accessPending
              ? Completer<Access>().future
              : Future.value(Access(f, computeCapabilities(f))),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        pdfPlatformProvider.overrideWithValue(_Platform()),
        logoPickerProvider.overrideWithValue(picker),
        currentWorkspaceProvider.overrideWithValue(
          const Workspace(
            userId: 'u1',
            companyId: 'c1',
            companyName: 'Example Trading Corp.',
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
        child: MaterialApp(
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
          home: const Scaffold(body: InvoiceSetupScreen()),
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
      tester.widget<TextFormField>(field(label)).controller!.text;
  ButtonStyleButton button(WidgetTester tester, String label) =>
      tester.widget<ButtonStyleButton>(
        find.ancestor(
          of: find.text(label),
          matching: find.byWidgetPredicate((w) => w is ButtonStyleButton),
        ),
      );

  Future<void> tap(WidgetTester tester, String label) async {
    await tester.ensureVisible(find.text(label).last);
    await tester.tap(find.text(label).last);
    await tester.pumpAndSettle();
  }

  testWidgets(
    'shows the company, branch, this branch’s series and the template',
    (tester) async {
      await pump(tester);
      expect(find.text('Example Trading Corp.'), findsWidgets);
      expect(find.text('Head Office'), findsOneWidget);
      expect(find.text('Next unused number: 000042'), findsOneWidget);
      expect(find.textContaining('000900'), findsNothing);
      expect(textOf(tester, 'Brand Name'), 'Example Trading');
      expect(textOf(tester, 'VAT REG TIN'), '123-456-789');
      expect(find.text('All changes saved'), findsOneWidget);
      expect(button(tester, 'Save Template').onPressed, isNull);
      // SET-12 (owner decision 2026-12-14): every seller picks from the
      // web's five layouts.
      expect(find.text('Invoice Format'), findsOneWidget); // RON-404
    },
  );

  testWidgets('AC1: nothing is editable until the seller is verified', (
    tester,
  ) async {
    server.sellerGate = Completer<void>();
    await pump(tester, settle: false);
    expect(find.byType(TextFormField), findsNothing);
    expect(find.text('Preview PDF'), findsNothing);
    expect(find.text('Save Template'), findsNothing);
    expect(find.textContaining('Checking the seller'), findsOneWidget);
    server.sellerGate!.complete();
    await tester.pumpAndSettle();
    expect(field('Brand Name'), findsOneWidget);
  });

  testWidgets('AC1: another company’s seller is never shown or editable', (
    tester,
  ) async {
    server.sellerCompany = 'c2';
    await pump(tester);
    expect(find.byType(TextFormField), findsNothing);
    expect(find.text('Save Template'), findsNothing);
    expect(server.of('GET', '/receipt-template/'), isEmpty);
  });

  testWidgets('AC1: a Non-VAT company opens on its Non-VAT layout', (
    tester,
  ) async {
    server.registration = 'non_vat';
    await pump(tester);
    expect(find.text('Non-VAT Invoice'), findsOneWidget);
    expect(textOf(tester, 'NON-VAT REG TIN'), '123-456-789');
    await tap(tester, 'Preview PDF');
    final receipt =
        (server.of('POST', '/accounting/invoice-pdf').single.data
                as Map)['receipt']
            as Map;
    expect(receipt['nonVatSales'], 1600);
    expect(receipt['outputVat'], 0);
  });

  testWidgets('AC4: loading is never shown as denied', (tester) async {
    await pump(tester, accessPending: true, settle: false);
    expect(find.textContaining('administrator'), findsNothing);
    expect(find.textContaining('access'), findsNothing);
    expect(find.byType(TextFormField), findsNothing);
  });

  testWidgets('AC2: Save Template confirms, then saves once with a key', (
    tester,
  ) async {
    await pump(tester);
    await tester.enterText(field('Registered Name'), 'New Name Corp.');
    await tester.pumpAndSettle();
    expect(find.text('Unsaved changes'), findsOneWidget);
    expect(container.read(unsavedChangesProvider), isNotEmpty);

    await tap(tester, 'Save Template');
    expect(server.saves, isEmpty);
    await tap(tester, 'Cancel');
    expect(server.saves, isEmpty);

    await tap(tester, 'Save Template');
    await tap(tester, 'Save');
    final save = server.saves.single;
    expect(save.uri.path, endsWith('/receipt-template/c1'));
    expect(save.headers['Idempotency-Key'], isNotNull);
    final body = save.data as Map;
    expect(body['sellerRegisteredName'], 'New Name Corp.');
    expect(body['templateType'], 'vat_invoice');
    expect(body['invoiceNumberDigits'], 6);
    // Fields the phone doesn't edit are saved as loaded.
    expect(body['brandSubtitle'], 'Example Trading Corp.');
    expect(body['footerHtml'], 'Thank you.');
    expect(body['showVatBreakdown'], true);
    // No series is written.
    expect(
      server.requests.where(
        (r) => r.method != 'GET' && !r.uri.path.contains('/receipt-template/'),
      ),
      isEmpty,
    );
    expect(find.text('Saved'), findsNWidgets(2)); // RON-404: the badge too
    expect(textOf(tester, 'Registered Name'), 'New Name Corp.');
    expect(container.read(unsavedChangesProvider), isEmpty);
  });

  testWidgets('AC3: Discard brings back the loaded settings', (tester) async {
    await pump(tester);
    await tester.enterText(field('Brand Name'), 'Changed');
    await tester.enterText(field('Registered Address'), 'Elsewhere');
    await tester.pumpAndSettle();
    await tap(tester, 'Discard');
    expect(textOf(tester, 'Brand Name'), 'Example Trading');
    expect(textOf(tester, 'Registered Address'), '1 Example St');
    expect(find.text('All changes saved'), findsOneWidget);
    expect(server.saves, isEmpty);
  });

  testWidgets('number digits are saved and shown in the series overview', (
    tester,
  ) async {
    await pump(tester, size: const Size(800, 4400)); // RON-404: longer form
    await tap(tester, '6 digits (000001)'); // RON-404
    await tap(tester, '8 digits (00000001)'); // RON-404
    await tap(tester, 'Save Template');
    await tap(tester, 'Save');
    expect((server.saves.single.data as Map)['invoiceNumberDigits'], 8);
    expect(find.text('Next unused number: 00000042'), findsOneWidget);
  });

  testWidgets('a logo is uploaded, then saved with the template', (
    tester,
  ) async {
    await pump(tester);
    await tap(tester, 'Choose logo');
    final upload = server.of('POST', '/upload/single').single;
    expect(upload.uri.queryParameters['folder'], 'receipt-template-logos');
    expect(upload.headers['Idempotency-Key'], isNull);
    expect(server.saves, isEmpty);
    await tap(tester, 'Save Template');
    await tap(tester, 'Save');
    final body = server.saves.single.data as Map;
    expect(body['logoUrl'], '/upload/file?key=a.png');
    expect(body['logoAlt'], 'brand');
  });

  testWidgets('a file that is not a picture is not uploaded', (tester) async {
    picker.bytes = utf8.encode('%PDF-1.4');
    await pump(tester);
    await tap(tester, 'Choose logo');
    expect(server.of('POST', '/upload/single'), isEmpty);
    expect(find.textContaining('PNG, JPEG or WebP'), findsOneWidget);
  });

  testWidgets('the preview is the server’s draft PDF and saves nothing', (
    tester,
  ) async {
    await pump(tester);
    await tap(tester, 'Preview PDF');
    final request = server.of('POST', '/accounting/invoice-pdf').single;
    final receipt = (request.data as Map)['receipt'] as Map;
    expect(receipt['companyId'], 'c1');
    expect(receipt['branchId'], '1');
    expect(receipt['documentNo'], '000001');
    expect(receipt['isDraft'], true);
    expect(find.text('Template preview'), findsOneWidget);
    expect(server.saves, isEmpty);
  });

  testWidgets('AC5: a refused save says so and keeps the entries', (
    tester,
  ) async {
    await pump(tester);
    await tester.enterText(field('Brand Name'), 'Changed');
    await tester.pumpAndSettle();
    server.saveAnswer = (403, {'message': 'Forbidden'});
    await tap(tester, 'Save Template');
    await tap(tester, 'Save');
    expect(find.textContaining('did not accept this change'), findsOneWidget);
    expect(textOf(tester, 'Brand Name'), 'Changed');
    expect(server.saves, hasLength(1));
  });

  testWidgets('a cancelled layout switch keeps the edits', (tester) async {
    server.registration = 'non_vat';
    await pump(tester);
    await tester.enterText(field('Brand Name'), 'Changed');
    await tester.pumpAndSettle();
    await tap(tester, 'Non-VAT Invoice');
    await tap(tester, 'Non-VAT Invoice - Mixed Sales Transaction'); // RON-404
    await tap(tester, 'Cancel');
    expect(find.text('Non-VAT Invoice'), findsOneWidget);
    expect(textOf(tester, 'Brand Name'), 'Changed');

    await tap(tester, 'Non-VAT Invoice');
    await tap(tester, 'Non-VAT Invoice - Mixed Sales Transaction'); // RON-404
    await tap(tester, 'Discard');
    expect(textOf(tester, 'Brand Name'), 'Example Trading');
    expect(container.read(unsavedChangesProvider), isEmpty);
  });

  testWidgets('an empty brand name is not sent', (tester) async {
    await pump(tester);
    await tester.enterText(field('Brand Name'), '  ');
    await tester.pumpAndSettle();
    await tap(tester, 'Save Template');
    expect(find.text('Enter the company or brand name.'), findsOneWidget);
    expect(server.saves, isEmpty);
  });

  testWidgets('G08: a read-only workspace can neither edit nor save', (
    tester,
  ) async {
    await pump(tester, facts: _facts(readOnly: true));
    expect(tester.widget<TextFormField>(field('Brand Name')).enabled, isFalse);
    expect(find.text('Save Template'), findsNothing);
    expect(button(tester, 'Preview PDF').onPressed, isNull);
  });

  testWidgets('without the template grant the template is read only', (
    tester,
  ) async {
    await pump(tester, facts: _facts(routes: {'/accounting/invoice-setup'}));
    expect(tester.widget<TextFormField>(field('Brand Name')).enabled, isFalse);
    expect(find.text('Save Template'), findsNothing);
  });

  testWidgets('without any invoice setup grant the screen is denied', (
    tester,
  ) async {
    await pump(tester, facts: _facts(routes: {'/dashboard'}));
    expect(find.byType(TextFormField), findsNothing);
    expect(server.requests, isEmpty);
  });

  testWidgets('fits a small phone with large text', (tester) async {
    server.registration = 'non_vat';
    await pump(tester, size: const Size(320, 640), textScale: 2);
    expect(tester.takeException(), isNull);
  });

  test('a picture is recognised by its content', () {
    expect(LogoFile.subtypeOf([0xff, 0xd8, 0xff, 0]), 'jpeg');
    expect(LogoFile.subtypeOf(utf8.encode('RIFF0000WEBPxx')), 'webp');
    expect(LogoFile.subtypeOf(utf8.encode('<svg/>')), isNull);
  });

  test('the save is not resent automatically', () {
    expect(WriteOperation.setupSaveTemplate.replaySafe, isFalse);
  });
}
