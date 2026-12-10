import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'ocr_upload.g.dart';

/// INV-12: send one source document (a photo or a file of a paper invoice)
/// to the server's OCR with the ticket protocol the web uses:
/// `POST /ocr/uploads` (name, type, size, SHA-256), then every part, then
/// `POST /ocr/uploads/{id}/process`. A cancel or a failure releases the
/// upload with `DELETE /ocr/uploads/{id}`.
///
/// The client only returns the OCR result. It never touches an invoice
/// draft: reviewing and applying the result is INV-13. OCR uploads are not
/// registered writes (no `Idempotency-Key`, nothing is resent
/// automatically): a part sent again with the same bytes is accepted, and a
/// failed scan is started over by the user.

/// The server's limit for one OCR file (`OCR_UPLOAD_MAX_FILE_BYTES`).
const ocrMaxFileBytes = 5 * 1024 * 1024;

/// Parts sent at the same time, as on the web (`OCR_UPLOAD_CONCURRENCY`).
const ocrUploadConcurrency = 4;

/// How long the phone waits for the OCR answer. The server gives the OCR
/// worker 90 s by default (`PADDLEOCR_TIMEOUT_MS`); the app's usual receive
/// timeout is 10 s.
const ocrProcessTimeout = Duration(seconds: 120);

/// The document type an invoice scan is sent as. The server asks for an
/// invoice entry page for it (INV-12 AC5).
const ocrInvoiceDocumentType = 'invoices';

/// The file types OCR accepts, by their content (never by the name).
enum OcrContentType {
  jpeg('image/jpeg', 'jpg'),
  png('image/png', 'png'),
  tiff('image/tiff', 'tiff'),
  pdf('application/pdf', 'pdf');

  const OcrContentType(this.mime, this.extension);

  final String mime;
  final String extension;
}

/// The extensions the file picker offers. HEIC and HEIF photos are turned
/// into JPEG before upload.
const ocrPickerExtensions = [
  'jpg',
  'jpeg',
  'png',
  'tif',
  'tiff',
  'pdf',
  'heic',
  'heif',
];

/// Why a picked document cannot be sent. Found on the phone, before any
/// upload starts (AC1, AC4).
enum OcrFileProblemKind { empty, tooBig, unsupported, unreadable, multiPage }

class OcrFileProblem implements Exception {
  const OcrFileProblem(this.kind);

  final OcrFileProblemKind kind;

  String get message => switch (kind) {
    OcrFileProblemKind.empty => 'This file is empty. Choose another one.',
    OcrFileProblemKind.tooBig =>
      'This file is larger than 5 MB. Choose a smaller file or take a photo '
          'instead.',
    OcrFileProblemKind.unsupported =>
      'This file type can\u2019t be scanned. Use a JPEG, PNG, TIFF or '
          'single-page PDF.',
    OcrFileProblemKind.unreadable =>
      'This image could not be read. Take the photo again or choose a file.',
    OcrFileProblemKind.multiPage =>
      'Scan one page at a time. Split the PDF or take a photo of one page.',
  };

  @override
  String toString() => 'OcrFileProblem($kind)';
}

/// A document checked and ready to send.
class OcrSourceFile {
  const OcrSourceFile({
    required this.name,
    required this.bytes,
    required this.contentType,
    this.converted = false,
  });

  final String name;
  final Uint8List bytes;
  final OcrContentType contentType;

  /// Whether it was a HEIC or HEIF photo turned into JPEG on the phone.
  final bool converted;

  int get size => bytes.length;

  /// The SHA-256 the server checks the joined parts against.
  String get sha256Hex => sha256.convert(bytes).toString();
}

bool _starts(Uint8List bytes, List<int> prefix, [int offset = 0]) {
  if (bytes.length < offset + prefix.length) return false;
  for (var i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] != prefix[i]) return false;
  }
  return true;
}

/// The OCR type of [bytes] from its signature, the same checks the server
/// makes, or `null` when it is none of them.
OcrContentType? sniffOcrContentType(Uint8List bytes) {
  if (_starts(bytes, const [0xff, 0xd8, 0xff])) return OcrContentType.jpeg;
  if (_starts(bytes, const [137, 80, 78, 71, 13, 10, 26, 10])) {
    return OcrContentType.png;
  }
  if (_starts(bytes, const [0x49, 0x49, 0x2a, 0x00]) ||
      _starts(bytes, const [0x4d, 0x4d, 0x00, 0x2a])) {
    return OcrContentType.tiff;
  }
  if (_starts(bytes, ascii.encode('%PDF-'))) return OcrContentType.pdf;
  return null;
}

const _heicBrands = {
  'heic',
  'heix',
  'heim',
  'heis',
  'hevc',
  'hevx',
  'mif1',
  'msf1',
  'heif',
};

/// Whether [bytes] is a HEIC or HEIF image (an ISO `ftyp` box with a HEIF
/// brand), as Samsung and iPhone cameras can save.
bool isHeic(Uint8List bytes) {
  if (!_starts(bytes, ascii.encode('ftyp'), 4) || bytes.length < 12) {
    return false;
  }
  final major = String.fromCharCodes(bytes.sublist(8, 12));
  if (_heicBrands.contains(major)) return true;
  // The compatible brands follow the minor version, up to the box size.
  final boxSize =
      (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3];
  final end = boxSize.clamp(16, bytes.length);
  for (var i = 16; i + 4 <= end; i += 4) {
    if (_heicBrands.contains(String.fromCharCodes(bytes.sublist(i, i + 4)))) {
      return true;
    }
  }
  return false;
}

/// How many pages a PDF's page dictionaries claim (the server's check).
int _pdfPages(Uint8List bytes) => RegExp(
  r'/Type\s*/Page\b',
).allMatches(latin1.decode(bytes, allowInvalid: true)).length;

/// The file name sent with [type]: the picked name with the extension the
/// content really has, without control characters, at most 255 characters.
String ocrFileName(String picked, OcrContentType type) {
  var name = picked.replaceAll(RegExp(r'[\u0000-\u001f\u007f/\\]'), '').trim();
  final dot = name.lastIndexOf('.');
  if (dot > 0) name = name.substring(0, dot);
  if (name.isEmpty) name = 'invoice-scan';
  final suffix = '.${type.extension}';
  if (name.length + suffix.length > 255) {
    name = name.substring(0, 255 - suffix.length);
  }
  return '$name$suffix';
}

/// Checks [bytes] before upload (AC1): HEIC and HEIF become JPEG through
/// [convertHeic]; then the content must be JPEG, PNG, TIFF or a single-page
/// PDF of at most 5 MB. Throws an [OcrFileProblem] otherwise.
Future<OcrSourceFile> prepareOcrFile({
  required String name,
  required Uint8List bytes,
  required Future<Uint8List> Function(Uint8List heic) convertHeic,
}) async {
  if (bytes.isEmpty) throw const OcrFileProblem(OcrFileProblemKind.empty);
  var data = bytes;
  var converted = false;
  if (isHeic(data)) {
    try {
      data = await convertHeic(data);
    } on Object {
      throw const OcrFileProblem(OcrFileProblemKind.unreadable);
    }
    if (sniffOcrContentType(data) != OcrContentType.jpeg) {
      throw const OcrFileProblem(OcrFileProblemKind.unreadable);
    }
    converted = true;
  }
  final type = sniffOcrContentType(data);
  if (type == null) throw const OcrFileProblem(OcrFileProblemKind.unsupported);
  if (data.length > ocrMaxFileBytes) {
    throw const OcrFileProblem(OcrFileProblemKind.tooBig);
  }
  if (type == OcrContentType.pdf) {
    final text = latin1.decode(data, allowInvalid: true);
    if (RegExp(r'/Encrypt\b|/XFA\b').hasMatch(text)) {
      throw const OcrFileProblem(OcrFileProblemKind.unsupported);
    }
    if (_pdfPages(data) > 1) {
      throw const OcrFileProblem(OcrFileProblemKind.multiPage);
    }
  }
  return OcrSourceFile(
    name: ocrFileName(name, type),
    bytes: data,
    contentType: type,
    converted: converted,
  );
}

/// One field OCR read, with its confidence (0-100) when the worker gave one.
class OcrField {
  const OcrField({required this.value, this.confidence, this.source});

  final String? value;
  final double? confidence;
  final String? source;
}

/// What the OCR read from the document (`SourceDocumentOcrResult`). INV-13
/// reviews it; INV-12 only shows that it arrived.
class OcrResult {
  const OcrResult({
    required this.documentType,
    required this.fields,
    required this.tables,
    required this.extractedText,
    required this.overallConfidence,
    required this.hasHandwriting,
    required this.warnings,
  });

  final String documentType;
  final Map<String, OcrField> fields;

  /// Each table's header row first, then its rows.
  final List<List<List<String>>> tables;
  final String extractedText;
  final double overallConfidence;
  final bool hasHandwriting;
  final List<String> warnings;

  /// Fields that came back with a value.
  int get readFields => fields.values
      .where((f) => f.value != null && f.value!.trim().isNotEmpty)
      .length;
}

/// The server answered something that is not an upload ticket or an OCR
/// result.
class MalformedOcrAnswer implements Exception {
  const MalformedOcrAnswer();
}

OcrResult parseOcrResult(Object? data) {
  if (data is! Map) throw const MalformedOcrAnswer();
  final rawFields = data['fields'];
  final confidence = data['overallConfidence'];
  if (rawFields is! Map || confidence is! num) {
    throw const MalformedOcrAnswer();
  }
  final fields = <String, OcrField>{};
  rawFields.forEach((key, value) {
    if (key is String && value is Map) {
      final v = value['value'];
      final c = value['confidence'];
      final s = value['source'];
      fields[key] = OcrField(
        value: v is String ? v : null,
        confidence: c is num ? c.toDouble() : null,
        source: s is String ? s : null,
      );
    }
  });
  List<String> strings(Object? list) => [
    if (list is List)
      for (final item in list) '${item ?? ''}',
  ];
  final tables = <List<List<String>>>[
    if (data['tables'] is List)
      for (final table in data['tables'] as List)
        if (table is Map)
          [
            strings(table['headers']),
            if (table['rows'] is List)
              for (final row in table['rows'] as List) strings(row),
          ],
  ];
  final type = data['documentType'];
  final text = data['extractedText'];
  return OcrResult(
    documentType: type is String ? type : ocrInvoiceDocumentType,
    fields: fields,
    tables: tables,
    extractedText: text is String ? text : '',
    overallConfidence: confidence.toDouble(),
    hasHandwriting: data['hasHandwriting'] == true,
    warnings: strings(data['warnings']),
  );
}

/// The server's upload ticket.
class OcrUploadTicket {
  const OcrUploadTicket({
    required this.uploadId,
    required this.chunkBytes,
    required this.totalParts,
  });

  final String uploadId;
  final int chunkBytes;
  final int totalParts;
}

OcrUploadTicket parseOcrUploadTicket(Object? data, int size) {
  if (data is! Map) throw const MalformedOcrAnswer();
  final id = data['uploadId'];
  final chunk = data['chunkBytes'];
  final parts = data['totalParts'];
  if (id is! String ||
      id.isEmpty ||
      chunk is! int ||
      chunk <= 0 ||
      parts is! int ||
      parts != (size + chunk - 1) ~/ chunk) {
    throw const MalformedOcrAnswer();
  }
  return OcrUploadTicket(uploadId: id, chunkBytes: chunk, totalParts: parts);
}

/// Why an upload stopped, with the text the sheet shows (AC4).
enum OcrUploadFailureKind {
  denied,
  busy,
  tooBig,
  refused,
  expired,
  offline,
  timeout,
  paused,
  server,
}

class OcrUploadFailure implements Exception {
  const OcrUploadFailure(this.kind, [this.detail]);

  final OcrUploadFailureKind kind;

  /// The server's reason for a refusal, when it gave one.
  final String? detail;

  String get message => switch (kind) {
    OcrUploadFailureKind.denied =>
      'Your account can\u2019t scan invoices in this workspace. Ask your '
          'administrator if you need it.',
    OcrUploadFailureKind.busy =>
      'Too many scans are running. Wait a moment, then try again.',
    OcrUploadFailureKind.tooBig =>
      'This file is larger than 5 MB. Choose a smaller file.',
    OcrUploadFailureKind.refused =>
      detail ?? 'The server could not read this file. Try another one.',
    OcrUploadFailureKind.expired =>
      'The upload expired before it finished. Try again.',
    OcrUploadFailureKind.offline =>
      'The server can\u2019t be reached. Check your connection, then try '
          'again.',
    OcrUploadFailureKind.timeout =>
      'The scan took too long. Try again, or use a clearer photo.',
    OcrUploadFailureKind.paused =>
      'Changes are paused while your access is checked again. Try again in a '
          'moment.',
    OcrUploadFailureKind.server =>
      'The scan could not be finished. Try again later.',
  };

  @override
  String toString() => 'OcrUploadFailure($kind)';
}

/// The user cancelled the scan. The upload was released.
class OcrUploadCancelled implements Exception {
  const OcrUploadCancelled();
}

String? _serverMessage(Object? data) {
  if (data is Map) {
    final message = data['message'];
    if (message is String && message.trim().isNotEmpty) return message;
    if (message is List && message.isNotEmpty && message.first is String) {
      return message.first as String;
    }
  }
  return null;
}

/// The [OcrUploadFailure] for [error].
OcrUploadFailure ocrFailureOf(DioException error) {
  if (error.error is WritesPaused) {
    return const OcrUploadFailure(OcrUploadFailureKind.paused);
  }
  switch (error.type) {
    case DioExceptionType.connectionError:
    case DioExceptionType.connectionTimeout:
      return const OcrUploadFailure(OcrUploadFailureKind.offline);
    case DioExceptionType.receiveTimeout:
    case DioExceptionType.sendTimeout:
      return const OcrUploadFailure(OcrUploadFailureKind.timeout);
    default:
      break;
  }
  final status = error.response?.statusCode;
  return switch (status) {
    403 => const OcrUploadFailure(OcrUploadFailureKind.denied),
    429 => const OcrUploadFailure(OcrUploadFailureKind.busy),
    413 => const OcrUploadFailure(OcrUploadFailureKind.tooBig),
    404 => const OcrUploadFailure(OcrUploadFailureKind.expired),
    400 || 409 || 422 => OcrUploadFailure(
      OcrUploadFailureKind.refused,
      _serverMessage(error.response?.data),
    ),
    504 => const OcrUploadFailure(OcrUploadFailureKind.timeout),
    _ => const OcrUploadFailure(OcrUploadFailureKind.server),
  };
}

/// Stops one scan. [cancel] aborts what is in flight; the client then
/// releases the upload.
class OcrScanCancel {
  final token = CancelToken();

  bool get isCancelled => token.isCancelled;

  void cancel() {
    if (!token.isCancelled) token.cancel('OCR scan cancelled');
  }
}

/// Where a scan is, for the progress shown in the sheet.
enum OcrScanStage { uploading, processing }

class OcrUploadClient {
  OcrUploadClient(this._dio);

  final Dio _dio;

  String get _base => '${ApiConstants.versionedUrl}/ocr/uploads';

  /// Sends [file] and returns what OCR read. [onProgress] gets the stage and
  /// the share of the bytes sent (0 to 1). Throws [OcrUploadCancelled] after
  /// [cancel], or an [OcrUploadFailure]; both release the upload.
  Future<OcrResult> scan(
    OcrSourceFile file, {
    void Function(OcrScanStage stage, double sent)? onProgress,
    OcrScanCancel? cancel,
    String documentType = ocrInvoiceDocumentType,
  }) async {
    final stop = cancel ?? OcrScanCancel();
    // Cancelled by the user's cancel, or by the first part that fails, so
    // no other part keeps going.
    final requests = CancelToken();
    unawaited(stop.token.whenCancel.then((_) => requests.cancel()));
    String? uploadId;
    try {
      onProgress?.call(OcrScanStage.uploading, 0);
      final created = await _dio.post<Object?>(
        _base,
        data: {
          'documentType': documentType,
          'filename': file.name,
          'contentType': file.contentType.mime,
          'size': file.size,
          'sha256': file.sha256Hex,
        },
        cancelToken: requests,
      );
      final ticket = parseOcrUploadTicket(created.data, file.size);
      uploadId = ticket.uploadId;
      await _sendParts(file, ticket, requests, onProgress);
      onProgress?.call(OcrScanStage.processing, 1);
      final processed = await _dio.post<Object?>(
        '$_base/${Uri.encodeComponent(ticket.uploadId)}/process',
        data: const <String, Object?>{},
        cancelToken: requests,
        options: Options(receiveTimeout: ocrProcessTimeout),
      );
      // The server forgets the upload once it has processed it.
      uploadId = null;
      return parseOcrResult(processed.data);
    } on DioException catch (error) {
      if (stop.isCancelled) throw const OcrUploadCancelled();
      throw ocrFailureOf(error);
    } on MalformedOcrAnswer {
      if (stop.isCancelled) throw const OcrUploadCancelled();
      throw const OcrUploadFailure(OcrUploadFailureKind.server);
    } finally {
      final id = uploadId;
      if (id != null) release(id);
    }
  }

  Future<void> _sendParts(
    OcrSourceFile file,
    OcrUploadTicket ticket,
    CancelToken requests,
    void Function(OcrScanStage stage, double sent)? onProgress,
  ) async {
    var next = 0;
    var sent = 0;
    Object? failure;
    Future<void> worker() async {
      while (next < ticket.totalParts && failure == null) {
        if (requests.isCancelled) return;
        final index = next++;
        final start = index * ticket.chunkBytes;
        final end = (start + ticket.chunkBytes).clamp(0, file.size);
        try {
          await _dio.post<Object?>(
            '$_base/${Uri.encodeComponent(ticket.uploadId)}/parts/$index',
            data: {'data': base64Encode(file.bytes.sublist(start, end))},
            cancelToken: requests,
          );
        } on Object catch (error) {
          // The first failure stops the other parts; theirs are only the
          // cancellation it caused.
          failure ??= error;
          requests.cancel('OCR part failed');
          return;
        }
        sent += end - start;
        onProgress?.call(OcrScanStage.uploading, sent / file.size);
      }
    }

    await Future.wait([
      for (var i = 0; i < ocrUploadConcurrency && i < ticket.totalParts; i++)
        worker(),
    ]);
    final error = failure;
    if (error != null) throw error;
    if (requests.isCancelled) {
      throw DioException.requestCancelled(
        requestOptions: RequestOptions(path: _base),
        reason: 'OCR scan cancelled',
      );
    }
  }

  /// `DELETE /ocr/uploads/{id}`: fire and forget, on its own (never on the
  /// cancelled token). A failure is ignored: the server drops the upload
  /// after 5 minutes anyway.
  void release(String uploadId) {
    unawaited(
      _dio
          .delete<Object?>('$_base/${Uri.encodeComponent(uploadId)}')
          .then<void>((_) {}, onError: (Object _) {}),
    );
  }
}

@riverpod
OcrUploadClient ocrUploadClient(Ref ref) =>
    OcrUploadClient(ref.watch(dioProvider));
