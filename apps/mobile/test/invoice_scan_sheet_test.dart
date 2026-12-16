// INV-12: the editor's Scan document sheet (M10, RF-2): camera, photos and
// files, specific errors, cancel, and a result that never changes the draft.
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_numbering_section.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/ocr_capture.dart';
import 'package:mobile/features/invoices/data/ocr_upload.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_scan_sheet.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

Uint8List _jpeg(int size) {
  final bytes = Uint8List(size);
  bytes.setAll(0, const [0xff, 0xd8, 0xff, 0xe0]);
  return bytes;
}

Uint8List _heic() {
  final bytes = Uint8List(32);
  bytes.setAll(0, const [0, 0, 0, 24]);
  bytes.setAll(4, ascii.encode('ftypheic'));
  return bytes;
}

Map<String, Object?> _resultJson() => {
  'documentType': 'invoices',
  'fields': {
    'invoiceNumber': {'value': 'SI-0001', 'confidence': 91, 'source': 'text'},
    'totalAmount': {'value': '120.00', 'confidence': 88, 'source': 'text'},
  },
  'tables': <Object?>[],
  'extractedText': 'SALES INVOICE',
  'overallConfidence': 89.6,
  'hasHandwriting': false,
  'warnings': <Object?>[],
};

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];

  /// When set, process waits for it (or for the cancel).
  Completer<void>? holdProcess;

  /// Overrides an answer: a (status, body) record, or null for the default.
  (int, Object?)? Function(RequestOptions options)? answer;

  ResponseBody _json(Object? body, int status) => ResponseBody.fromString(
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
    final custom = answer?.call(options);
    if (custom != null) return _json(custom.$2, custom.$1);
    final path = options.uri.path;
    if (options.method == 'DELETE') return _json({'released': true}, 200);
    if (path.endsWith('/ocr/uploads')) {
      final size = (options.data as Map)['size'] as int;
      return _json({
        'uploadId': 'up-1',
        'chunkBytes': 3072,
        'totalParts': (size + 3071) ~/ 3072,
        'expiresAt': '2026-12-11T00:05:00.000Z',
      }, 201);
    }
    if (path.contains('/parts/')) return _json({'received': true}, 201);
    if (path.endsWith('/process')) {
      final hold = holdProcess;
      if (hold != null) {
        await Future.any([hold.future, if (cancelFuture != null) cancelFuture]);
      }
      return _json(_resultJson(), 200);
    }
    return _json({'message': 'unexpected'}, 404);
  }

  Iterable<String> get calls =>
      requests.map((r) => '${r.method} ${r.uri.path}');

  @override
  void close({bool force = false}) {}
}

class _Picker implements OcrSourcePicker {
  Future<PickedOcrSource?> Function()? photo;
  Future<PickedOcrSource?> Function()? gallery;
  Future<PickedOcrSource?> Function()? file;
  final converted = <Uint8List>[];
  bool failHeic = false;

  @override
  Future<PickedOcrSource?> takePhoto() =>
      photo?.call() ?? Future<PickedOcrSource?>.value();

  @override
  Future<PickedOcrSource?> choosePhoto() =>
      gallery?.call() ?? Future<PickedOcrSource?>.value();

  @override
  Future<PickedOcrSource?> chooseFile() =>
      file?.call() ?? Future<PickedOcrSource?>.value();

  @override
  Future<Uint8List> convertHeic(Uint8List heic) async {
    if (failHeic) throw StateError('cannot decode');
    converted.add(heic);
    return _jpeg(400);
  }
}

Workspace _workspace({String company = 'c1'}) => Workspace(
  userId: 'u1',
  companyId: company,
  companyName: company == 'c1' ? 'North' : 'South',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

class _Ws extends Notifier<Workspace> {
  @override
  Workspace build() => _workspace();

  void set(Workspace next) => state = next;
}

final _workspaceState = NotifierProvider<_Ws, Workspace>(_Ws.new);

AccessFacts _facts() => AccessFacts(
  allowedRoutes: {GrantRoutes.salesInvoice},
  isReadOnlyWorkspace: false,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

void main() {
  late _Server server;
  late _Picker picker;
  late ProviderContainer container;

  setUp(() {
    server = _Server();
    picker = _Picker();
  });

  Future<void> pump(WidgetTester tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final facts = _facts();
    container = ProviderContainer(
      overrides: [
        // RON-414: this seller has a number range.
        invoiceNumberingProvider.overrideWith(
          (ref, _) async => const InvoiceNumberingSaved(),
        ),
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith(
          (ref) async => Access(facts, computeCapabilities(facts)),
        ),
        currentWorkspaceProvider.overrideWith(
          (ref) => ref.watch(_workspaceState),
        ),
        ocrSourcePickerProvider.overrideWithValue(picker),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: const MaterialApp(home: Scaffold(body: InvoiceDraftScreen())),
      ),
    );
    await tester.pumpAndSettle();
  }

  TextField buyerField(WidgetTester tester) =>
      tester.widget<TextField>(find.widgetWithText(TextField, 'Buyer name'));

  Future<void> typeBuyer(WidgetTester tester) async {
    await tester.enterText(
      find.widgetWithText(TextField, 'Buyer name'),
      'Acme Corp',
    );
    await tester.pumpAndSettle();
  }

  Future<void> openSheet(WidgetTester tester) async {
    await tester.tap(find.byKey(const ValueKey('invoice-scan')));
    await tester.pumpAndSettle();
    expect(find.byType(InvoiceScanSheet), findsOneWidget);
  }

  String errorText(WidgetTester tester) =>
      tester.widget<Text>(find.byKey(const ValueKey('ocr-scan-error'))).data!;

  void expectFileUploadAvailable(WidgetTester tester) {
    final button = tester.widget<ButtonStyleButton>(
      find.ancestor(
        of: find.text(chooseFileLabel),
        matching: find.bySubtype<ButtonStyleButton>(),
      ),
    );
    expect(button.onPressed, isNotNull);
  }

  testWidgets('opening the editor and the sheet sends nothing', (tester) async {
    await pump(tester);
    expect(find.text(scanDocumentLabel), findsOneWidget);
    await openSheet(tester);
    expect(find.text(takePhotoLabel), findsOneWidget);
    expect(find.text(choosePhotoLabel), findsOneWidget);
    expect(find.text(chooseFileLabel), findsOneWidget);
    expect(find.text(scanRulesText), findsOneWidget);
    expect(server.requests, isEmpty);
  });

  testWidgets('AC1, AC2: a photo is uploaded with progress, and the result '
      'comes back without changing the draft', (tester) async {
    await pump(tester);
    await typeBuyer(tester);
    picker.photo = () async =>
        PickedOcrSource(name: 'scan.jpg', bytes: _jpeg(3072 * 3));
    server.holdProcess = Completer<void>();
    await openSheet(tester);
    await tester.tap(find.text(takePhotoLabel));
    await tester.pump();
    await tester.pump();
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 10));
    }
    expect(find.text(scanReadingText), findsOneWidget);
    expect(find.byKey(const ValueKey('ocr-scan-progress')), findsOneWidget);
    expect(find.text(cancelScanLabel), findsOneWidget);
    server.holdProcess!.complete();
    await tester.pumpAndSettle();
    expect(find.byType(InvoiceScanSheet), findsNothing);
    expect(server.calls, [
      'POST /api/v1/ocr/uploads',
      'POST /api/v1/ocr/uploads/up-1/parts/0',
      'POST /api/v1/ocr/uploads/up-1/parts/1',
      'POST /api/v1/ocr/uploads/up-1/parts/2',
      'POST /api/v1/ocr/uploads/up-1/process',
    ]);
    expect(
      tester
          .widget<Text>(find.byKey(const ValueKey('invoice-scan-summary')))
          .data,
      'Scan read: 2 fields, 90% confidence. Your invoice was not changed.',
    );
    // The draft is untouched: same buyer, no line, nothing else sent.
    expect(buyerField(tester).controller!.text, 'Acme Corp');
    expect(find.text('Rice 5kg'), findsNothing);
  });

  testWidgets('AC1: a HEIC photo is sent as JPEG', (tester) async {
    await pump(tester);
    picker.gallery = () async =>
        PickedOcrSource(name: 'IMG_1.HEIC', bytes: _heic());
    await openSheet(tester);
    await tester.tap(find.text(choosePhotoLabel));
    await tester.pumpAndSettle();
    expect(picker.converted, hasLength(1));
    final create = server.requests.first.data as Map;
    expect(create['contentType'], 'image/jpeg');
    expect(create['filename'], 'IMG_1.jpg');
    expect(create['size'], 400);
    expect(find.byKey(const ValueKey('invoice-scan-summary')), findsOneWidget);
  });

  testWidgets('AC1: over 5 MB and unsupported files are refused before '
      'upload', (tester) async {
    await pump(tester);
    await openSheet(tester);
    picker.file = () async =>
        PickedOcrSource(name: 'big.jpg', bytes: _jpeg(ocrMaxFileBytes + 1));
    await tester.tap(find.text(chooseFileLabel));
    await tester.pumpAndSettle();
    expect(
      errorText(tester),
      const OcrFileProblem(OcrFileProblemKind.tooBig).message,
    );
    picker.file = () async => PickedOcrSource(
      name: 'notes.docx',
      bytes: Uint8List.fromList(ascii.encode('PK\u0003\u0004 doc')),
    );
    await tester.tap(find.text(chooseFileLabel));
    await tester.pumpAndSettle();
    expect(
      errorText(tester),
      const OcrFileProblem(OcrFileProblemKind.unsupported).message,
    );
    // The picker's own size check (before reading) shows the same text.
    picker.file = () async =>
        throw const OcrFileProblem(OcrFileProblemKind.tooBig);
    await tester.tap(find.text(chooseFileLabel));
    await tester.pumpAndSettle();
    expect(
      errorText(tester),
      const OcrFileProblem(OcrFileProblemKind.tooBig).message,
    );
    expect(server.requests, isEmpty);
    expectFileUploadAvailable(tester);
  });

  testWidgets('AC4: camera denied or an unreadable photo keeps file upload '
      'available, with a specific error', (tester) async {
    await pump(tester);
    await typeBuyer(tester);
    await openSheet(tester);
    picker.photo = () async =>
        throw captureProblemOf(PlatformException(code: 'camera_access_denied'));
    await tester.tap(find.text(takePhotoLabel));
    await tester.pumpAndSettle();
    expect(errorText(tester), contains('Camera access is off'));
    expect(errorText(tester), contains('choose a file'));
    expectFileUploadAvailable(tester);
    picker.photo = () async =>
        throw captureProblemOf(PlatformException(code: 'no_available_camera'));
    await tester.tap(find.text(takePhotoLabel));
    await tester.pumpAndSettle();
    expect(errorText(tester), contains('No camera'));
    picker.photo = () async =>
        PickedOcrSource(name: 'broken.heic', bytes: _heic());
    // A HEIC the phone cannot convert is unreadable.
    picker.failHeic = true;
    await tester.tap(find.text(takePhotoLabel));
    await tester.pumpAndSettle();
    expect(
      errorText(tester),
      const OcrFileProblem(OcrFileProblemKind.unreadable).message,
    );
    expectFileUploadAvailable(tester);
    expect(server.requests, isEmpty);
    await tester.tapAt(const Offset(400, 20));
    await tester.pumpAndSettle();
    expect(buyerField(tester).controller!.text, 'Acme Corp');
    expect(find.byKey(const ValueKey('invoice-scan-summary')), findsNothing);
  });

  testWidgets('AC4: an upload failure says why, releases the upload and '
      'keeps file upload available', (tester) async {
    await pump(tester);
    await typeBuyer(tester);
    server.answer = (o) => o.uri.path.endsWith('/process')
        ? (502, {'message': 'worker down'})
        : null;
    picker.file = () async =>
        PickedOcrSource(name: 'scan.pdf', bytes: _pdfOnePage());
    await openSheet(tester);
    await tester.tap(find.text(chooseFileLabel));
    await tester.pumpAndSettle();
    expect(
      errorText(tester),
      '${const OcrUploadFailure(OcrUploadFailureKind.server).message} '
      '$scanFailedSuffix',
    );
    expect(server.calls.where((c) => c.startsWith('DELETE')), hasLength(1));
    expectFileUploadAvailable(tester);
    expect(buyerField(tester).controller!.text, 'Acme Corp');
  });

  testWidgets('AC4: a busy server (429) has its own text', (tester) async {
    await pump(tester);
    server.answer = (o) =>
        o.uri.path.endsWith('/ocr/uploads') ? (429, {'message': 'busy'}) : null;
    picker.file = () async => PickedOcrSource(name: 'scan.png', bytes: _png());
    await openSheet(tester);
    await tester.tap(find.text(chooseFileLabel));
    await tester.pumpAndSettle();
    expect(errorText(tester), contains('Too many scans are running'));
    expect(server.calls, ['POST /api/v1/ocr/uploads']);
  });

  testWidgets('AC3: Cancel sends DELETE and leaves the draft untouched', (
    tester,
  ) async {
    await pump(tester);
    await typeBuyer(tester);
    server.holdProcess = Completer<void>();
    picker.photo = () async =>
        PickedOcrSource(name: 'scan.jpg', bytes: _jpeg(5000));
    await openSheet(tester);
    await tester.tap(find.text(takePhotoLabel));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 10));
    }
    expect(find.text(scanReadingText), findsOneWidget);
    await tester.tap(find.text(cancelScanLabel));
    await tester.pumpAndSettle();
    expect(
      tester.widget<Text>(find.byKey(const ValueKey('ocr-scan-notice'))).data,
      scanCancelledText,
    );
    final deletes = server.requests.where((r) => r.method == 'DELETE');
    expect(deletes, hasLength(1));
    expect(deletes.single.uri.path, '/api/v1/ocr/uploads/up-1');
    expectFileUploadAvailable(tester);
    // Closing the sheet: the draft is as it was, no scan was kept.
    await tester.tapAt(const Offset(400, 20));
    await tester.pumpAndSettle();
    expect(find.byType(InvoiceScanSheet), findsNothing);
    expect(buyerField(tester).controller!.text, 'Acme Corp');
    expect(find.byKey(const ValueKey('invoice-scan-summary')), findsNothing);
  });

  testWidgets('RF-2: a workspace switch closes the sheet, releases the '
      'upload and drops the late result', (tester) async {
    await pump(tester);
    server.holdProcess = Completer<void>();
    picker.photo = () async =>
        PickedOcrSource(name: 'scan.jpg', bytes: _jpeg(5000));
    await openSheet(tester);
    await tester.tap(find.text(takePhotoLabel));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 10));
    }
    expect(find.text(scanReadingText), findsOneWidget);
    container.read(_workspaceState.notifier).set(_workspace(company: 'c2'));
    await tester.pumpAndSettle();
    expect(find.byType(InvoiceScanSheet), findsNothing);
    expect(server.calls.where((c) => c.startsWith('DELETE')), hasLength(1));
    server.holdProcess!.complete();
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('invoice-scan-summary')), findsNothing);
  });

  testWidgets('a scan kept for one workspace is dropped on a switch', (
    tester,
  ) async {
    await pump(tester);
    picker.file = () async => PickedOcrSource(name: 'scan.png', bytes: _png());
    await openSheet(tester);
    await tester.tap(find.text(chooseFileLabel));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('invoice-scan-summary')), findsOneWidget);
    container.read(_workspaceState.notifier).set(_workspace(company: 'c2'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('invoice-scan-summary')), findsNothing);
  });

  test('the summary counts fields, confidence and warnings', () {
    final result = parseOcrResult({
      ..._resultJson(),
      'overallConfidence': 72.4,
      'warnings': ['Blurred'],
    });
    expect(
      scanSummary(result),
      'Scan read: 2 fields, 72% confidence, 1 warning. Your invoice was not '
      'changed.',
    );
  });

  test('image_picker codes map to specific problems', () {
    expect(
      captureProblemOf(PlatformException(code: 'camera_access_denied')).kind,
      OcrCaptureProblemKind.cameraDenied,
    );
    expect(
      captureProblemOf(PlatformException(code: 'photo_access_denied')).kind,
      OcrCaptureProblemKind.photosDenied,
    );
    expect(
      captureProblemOf(PlatformException(code: 'no_available_camera')).kind,
      OcrCaptureProblemKind.noCamera,
    );
    expect(
      captureProblemOf(PlatformException(code: 'other')).kind,
      OcrCaptureProblemKind.unreadable,
    );
    final messages = {
      for (final kind in OcrCaptureProblemKind.values)
        OcrCaptureProblem(kind).message,
    };
    expect(messages, hasLength(OcrCaptureProblemKind.values.length));
  });
}

Uint8List _png() => Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]);

Uint8List _pdfOnePage() =>
    Uint8List.fromList(latin1.encode('%PDF-1.4 /Type /Page endobj'));
