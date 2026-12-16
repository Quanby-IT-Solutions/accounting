// RON-396: an applicant opens, saves and shares the files they uploaded, as on
// the web (`DocumentFiles` in `marketing-onboarding-documents.tsx`).
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/presentation/admin_share.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_document_viewer.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart'
    show PdfPages;

import 'support/applicant_harness.dart';

/// A 1x1 transparent PNG.
final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGA'
  'WjR9awAAAABJRU5ErkJggg==',
);
final _pdf = Uint8List.fromList(ascii.encode('%PDF-1.7\nsample'));

final _documents = [
  applicantDocumentJson(
    'cor',
    'bir-registration',
    size: (1.2 * 1024 * 1024).round(),
  ),
  applicantDocumentJson(
    'id',
    'representative-id',
    name: 'id/front.png',
    size: 70,
    mimeType: 'image/png',
  ),
  applicantDocumentJson(
    'permit',
    'business-permit',
    name: 'permit.jpg',
    size: 20480,
    mimeType: 'image/jpeg',
  ),
];

class _Pdf extends PdfPlatform {
  @override
  Stream<PdfPageImage> pages(Uint8List bytes) async* {
    final recorder = ui.PictureRecorder();
    Canvas(recorder);
    yield PdfPageImage(
      recorder.endRecording().toImageSync(2, 3),
      width: 2,
      height: 3,
    );
  }
}

/// Notes what was in the file at the time of the share.
class _Share extends AdminSharePlatform {
  File? file;
  List<int>? bytes;
  String? mimeType;
  Object? error;

  @override
  Future<void> share(File file, String name, String mimeType) async {
    this.file = file;
    this.mimeType = mimeType;
    bytes = file.readAsBytesSync();
    if (error case final error?) throw error;
  }
}

class _Files extends FakeApplicantRepository {
  _Files(super.json);

  final opened = <String>[];
  Object? fileError;

  @override
  Future<Uint8List> document(String userId, String documentId) async {
    opened.add('$userId/$documentId');
    if (fileError case final error?) throw error;
    return documentId == 'cor' ? _pdf : _png;
  }
}

class _Bytes implements HttpClientAdapter {
  _Bytes(this.bytes);

  final List<int> bytes;
  RequestOptions? request;

  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    request = options;
    return ResponseBody.fromBytes(bytes, 200);
  }
}

ApplicantDocument _document(int size, [String mimeType = 'application/pdf']) =>
    ApplicantApplication.fromJson(
      applicantJson(
        documents: [
          applicantDocumentJson(
            'a',
            'bir-registration',
            size: size,
            mimeType: mimeType,
          ),
        ],
      ),
    )!.documents.single;

Finder _tile(String name) => find.ancestor(
  of: find.text(name),
  matching: find.byType(ApplicantDocumentTile),
);

void main() {
  late Directory temporary;
  late _Share share;
  late List<Override> overrides;

  setUp(() {
    temporary = Directory.systemTemp.createTempSync('ron396-');
    share = _Share();
    overrides = [
      pdfPlatformProvider.overrideWithValue(_Pdf()),
      adminSharePlatformProvider.overrideWithValue(share),
      applicantShareDirectoryProvider.overrideWithValue(() async => temporary),
    ];
  });
  tearDown(() => temporary.deleteSync(recursive: true));

  test('type and size read as on the web', () {
    expect(applicantFileDetails(_document(1)), 'PDF · 1 KB');
    expect(applicantFileDetails(_document(1536, 'image/jpeg')), 'JPG · 2 KB');
    expect(
      applicantFileDetails(_document(1258291, 'image/png')),
      'PNG · 1.2 MB',
    );
  });

  test('the file comes from the private route, uncached and with no '
      'workspace', () async {
    final adapter = _Bytes(_pdf);
    final dio = Dio()..httpClientAdapter = adapter;
    final bytes = await ApplicantOnboardingRepository(
      dio,
    ).document('u 1', 'cor');
    expect(bytes, _pdf);
    final request = adapter.request!;
    expect(request.method, 'GET');
    expect(
      request.uri.path,
      endsWith('/onboarding/applications/u%201/documents/cor'),
    );
    expect(request.headers['Cache-Control'], 'no-store');
    expect(
      request.headers.keys.where((key) => key.startsWith('x-workspace')),
      isEmpty,
    );
    // An empty answer is not a file.
    final empty = Dio()..httpClientAdapter = _Bytes(const []);
    await expectLater(
      ApplicantOnboardingRepository(empty).document('u1', 'cor'),
      throwsFormatException,
    );
  });

  testWidgets('Documents: each file has its details, opens, and can be '
      'removed', (tester) async {
    final handle = tester.ensureSemantics();
    final repository = _Files(applicantJson(documents: _documents));
    await pumpApplicant(tester, repository, overrides: overrides);
    await toApplicantDocuments(tester);
    expect(find.text('PDF · 1.2 MB · View'), findsOneWidget);
    expect(find.text('PNG · 1 KB · View'), findsOneWidget);
    expect(find.text('JPG · 20 KB · View'), findsOneWidget);
    expect(find.byTooltip('Remove cor.pdf'), findsOneWidget);
    expect(
      find.semantics.byLabel('View cor.pdf, PDF · 1.2 MB'),
      findsOneWidget,
    );
    expect(tester.getSize(_tile('cor.pdf')).height, greaterThanOrEqualTo(48));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

    await tapApplicant(tester, _tile('cor.pdf'));
    expect(repository.opened, ['u1/cor']);
    expect(find.byType(PdfPages), findsOneWidget);
    expect(
      find.text(
        '${ApplicantDocumentKind.birRegistration.title} · PDF · 1.2 MB',
      ),
      findsOneWidget,
    );
    await tester.tap(find.byTooltip('Close'));
    await tester.pumpAndSettle();

    for (final name in ['id/front.png', 'permit.jpg']) {
      await tapApplicant(tester, _tile(name));
      expect(find.byType(Image), findsOneWidget);
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
    }
    // Nothing is kept: opening again asks the server again.
    await tapApplicant(tester, _tile('cor.pdf'));
    expect(repository.opened, ['u1/cor', 'u1/id', 'u1/permit', 'u1/cor']);
    handle.dispose();
  });

  testWidgets('Review: files open and cannot be removed', (tester) async {
    final repository = _Files(applicantJson(documents: _documents));
    await pumpApplicant(tester, repository, overrides: overrides);
    await toApplicantReview(tester);
    expect(find.byTooltip('Remove cor.pdf'), findsNothing);
    await tapApplicant(tester, _tile('cor.pdf'));
    expect(find.byType(PdfPages), findsOneWidget);
  });

  for (final status in ['submitted', 'approved']) {
    testWidgets('$status: files open and cannot be removed', (tester) async {
      final repository = _Files(
        applicantJson(status: status, documents: _documents),
      );
      await pumpApplicant(tester, repository, overrides: overrides);
      await tester.tap(find.byType(ExpansionTile));
      await tester.pumpAndSettle();
      expect(find.byTooltip('Remove cor.pdf'), findsNothing);
      await tester.ensureVisible(_tile('cor.pdf'));
      await tester.tap(_tile('cor.pdf'));
      await tester.pumpAndSettle();
      expect(find.byType(PdfPages), findsOneWidget);
    });
  }

  testWidgets('a failure says so, and Try again opens the file', (
    tester,
  ) async {
    final repository = _Files(applicantJson(documents: _documents))
      ..fileError = DioException(requestOptions: RequestOptions());
    await pumpApplicant(tester, repository, overrides: overrides);
    await toApplicantDocuments(tester);
    await tapApplicant(tester, _tile('cor.pdf'));
    expect(find.text(applicantDocumentFailed), findsOneWidget);
    expect(find.text('Share or save'), findsNothing);
    repository.fileError = null;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text(applicantDocumentFailed), findsNothing);
    expect(find.byType(PdfPages), findsOneWidget);
  });

  for (final failing in [false, true]) {
    testWidgets('sharing uses a temporary copy and deletes it'
        '${failing ? ', also when it fails' : ''}', (tester) async {
      if (failing) share.error = StateError('closed');
      await pumpApplicant(
        tester,
        _Files(applicantJson(documents: _documents)),
        overrides: overrides,
      );
      await toApplicantDocuments(tester);
      await tapApplicant(tester, _tile('id/front.png'));
      await tester.runAsync(() async {
        await tester.tap(find.text('Share or save'));
        for (var i = 0; i < 100; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          if (share.file != null && temporary.listSync().isEmpty) break;
        }
      });
      await tester.pumpAndSettle();
      expect(share.bytes, _png);
      expect(share.mimeType, 'image/png');
      // The name is kept, without the characters a path cannot have.
      expect(share.file!.path, endsWith('/id_front.png'));
      expect(temporary.listSync(), isEmpty);
      expect(
        find.text('This file couldn’t be shared. Try again.'),
        failing ? findsOneWidget : findsNothing,
      );
    });
  }

  for (final dark in [false, true]) {
    testWidgets('fits 360x640 at 200 % text, ${dark ? 'dark' : 'light'}', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpApplicant(
        tester,
        _Files(applicantJson(documents: _documents)),
        size: applicantSmallPhone,
        scale: 2,
        dark: dark,
        overrides: overrides,
      );
      await toApplicantDocuments(tester);
      await tapApplicant(tester, _tile('cor.pdf'));
      expect(tester.takeException(), isNull);
      expect(find.text('Share or save').hitTestable(), findsOneWidget);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      handle.dispose();
    });
  }
}
