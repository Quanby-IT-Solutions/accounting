// INV-12: the OCR upload client (M10): checks before upload, the ticket
// protocol, cancel and failure release.
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/ocr_upload.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';

Uint8List _jpeg(int size) {
  final bytes = Uint8List(size);
  bytes.setAll(0, const [0xff, 0xd8, 0xff, 0xe0]);
  for (var i = 4; i < size; i++) {
    bytes[i] = i % 251;
  }
  return bytes;
}

Uint8List _heic() {
  final bytes = Uint8List(64);
  bytes.setAll(0, const [0, 0, 0, 24]);
  bytes.setAll(4, ascii.encode('ftypheic'));
  bytes.setAll(12, const [0, 0, 0, 0]);
  bytes.setAll(16, ascii.encode('mif1heic'));
  return bytes;
}

Uint8List _pdf(String body) => Uint8List.fromList(latin1.encode(body));

Map<String, Object?> _resultJson() => {
  'documentType': 'invoices',
  'extractionMethod': 'paddleocr',
  'sourceFile': {
    'name': 'scan.jpg',
    'contentType': 'image/jpeg',
    'size': 10,
    'key': 'k',
  },
  'fields': {
    'invoiceNumber': {'value': 'SI-0001', 'confidence': 91.5, 'source': 'text'},
    'totalAmount': {'value': '1,120.00', 'confidence': 88, 'source': 'text'},
    'buyerName': {'value': null, 'confidence': null, 'source': 'text'},
  },
  'tables': [
    {
      'headers': ['Item', 'Qty'],
      'rows': [
        ['Rice', '2'],
      ],
    },
  ],
  'extractedText': 'SALES INVOICE',
  'overallConfidence': 89.2,
  'hasHandwriting': false,
  'warnings': ['Low contrast'],
};

class _Ocr implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  final parts = <int, String>{};
  int inFlightParts = 0;
  int maxInFlightParts = 0;
  int chunk = 3072;

  /// Overrides the answer for a request: return a (status, body) record, a
  /// DioException to throw, or null for the default answer.
  Object? Function(RequestOptions options)? answer;

  /// When set, parts wait for it.
  Completer<void>? holdParts;

  /// When set, process waits for it.
  Completer<void>? holdProcess;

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
    if (custom is DioException) throw custom;
    if (custom != null) {
      final (status, body) = custom as (int, Object?);
      return _json(body, status);
    }
    final path = options.uri.path;
    if (options.method == 'DELETE') return _json({'released': true}, 200);
    if (path.endsWith('/ocr/uploads')) {
      final size = (options.data as Map)['size'] as int;
      return _json({
        'uploadId': 'up-1',
        'chunkBytes': chunk,
        'totalParts': (size + chunk - 1) ~/ chunk,
        'expiresAt': '2026-12-11T00:05:00.000Z',
      }, 201);
    }
    final part = RegExp(r'/parts/(\d+)$').firstMatch(path);
    if (part != null) {
      inFlightParts++;
      if (inFlightParts > maxInFlightParts) maxInFlightParts = inFlightParts;
      try {
        final hold = holdParts;
        if (hold != null) {
          await Future.any([
            hold.future,
            if (cancelFuture != null) cancelFuture,
          ]);
        } else {
          await Future<void>.delayed(Duration.zero);
        }
        if (options.cancelToken?.isCancelled ?? false) {
          throw DioException.requestCancelled(
            requestOptions: options,
            reason: 'cancelled',
          );
        }
        parts[int.parse(part.group(1)!)] =
            (options.data as Map)['data'] as String;
        return _json({'received': true}, 201);
      } finally {
        inFlightParts--;
      }
    }
    if (path.endsWith('/process')) {
      final hold = holdProcess;
      if (hold != null) {
        await Future.any([hold.future, if (cancelFuture != null) cancelFuture]);
        if (options.cancelToken?.isCancelled ?? false) {
          throw DioException.requestCancelled(
            requestOptions: options,
            reason: 'cancelled',
          );
        }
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

DioException _status(RequestOptions options, int status, [Object? body]) =>
    DioException(
      requestOptions: options,
      type: DioExceptionType.badResponse,
      response: Response(
        requestOptions: options,
        statusCode: status,
        data: body,
      ),
    );

Future<Uint8List> _noHeic(Uint8List _) async => throw StateError('no HEIC');

void main() {
  group('checks before upload (AC1)', () {
    test('signatures: JPEG, PNG, TIFF and PDF by content', () {
      expect(sniffOcrContentType(_jpeg(8)), OcrContentType.jpeg);
      expect(
        sniffOcrContentType(
          Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, 0]),
        ),
        OcrContentType.png,
      );
      expect(
        sniffOcrContentType(Uint8List.fromList([0x49, 0x49, 0x2a, 0, 8])),
        OcrContentType.tiff,
      );
      expect(
        sniffOcrContentType(Uint8List.fromList([0x4d, 0x4d, 0, 0x2a, 0])),
        OcrContentType.tiff,
      );
      expect(sniffOcrContentType(_pdf('%PDF-1.7')), OcrContentType.pdf);
      expect(sniffOcrContentType(_pdf('GIF89a')), isNull);
      expect(sniffOcrContentType(_heic()), isNull);
      expect(isHeic(_heic()), isTrue);
      expect(isHeic(_jpeg(64)), isFalse);
    });

    test('a JPEG named .png is sent as the JPEG it is', () async {
      final file = await prepareOcrFile(
        name: 'invoice.png',
        bytes: _jpeg(100),
        convertHeic: _noHeic,
      );
      expect(file.contentType, OcrContentType.jpeg);
      expect(file.name, 'invoice.jpg');
      expect(file.converted, isFalse);
    });

    test('HEIC is turned into JPEG before upload', () async {
      Uint8List? given;
      final file = await prepareOcrFile(
        name: 'IMG_0001.HEIC',
        bytes: _heic(),
        convertHeic: (heic) async {
          given = heic;
          return _jpeg(500);
        },
      );
      expect(given, _heic());
      expect(file.contentType, OcrContentType.jpeg);
      expect(file.name, 'IMG_0001.jpg');
      expect(file.size, 500);
      expect(file.converted, isTrue);
    });

    test('a HEIC that cannot be converted is unreadable', () async {
      await expectLater(
        prepareOcrFile(name: 'a.heic', bytes: _heic(), convertHeic: _noHeic),
        throwsA(
          isA<OcrFileProblem>().having(
            (p) => p.kind,
            'kind',
            OcrFileProblemKind.unreadable,
          ),
        ),
      );
      // A conversion that gives something other than JPEG is refused too.
      await expectLater(
        prepareOcrFile(
          name: 'a.heic',
          bytes: _heic(),
          convertHeic: (_) async => _pdf('nope'),
        ),
        throwsA(
          isA<OcrFileProblem>().having(
            (p) => p.kind,
            'kind',
            OcrFileProblemKind.unreadable,
          ),
        ),
      );
    });

    test('over 5 MB is refused; exactly 5 MB is allowed', () async {
      final ok = await prepareOcrFile(
        name: 'big.jpg',
        bytes: _jpeg(ocrMaxFileBytes),
        convertHeic: _noHeic,
      );
      expect(ok.size, 5242880);
      await expectLater(
        prepareOcrFile(
          name: 'big.jpg',
          bytes: _jpeg(ocrMaxFileBytes + 1),
          convertHeic: _noHeic,
        ),
        throwsA(
          isA<OcrFileProblem>()
              .having((p) => p.kind, 'kind', OcrFileProblemKind.tooBig)
              .having((p) => p.message, 'message', contains('5 MB')),
        ),
      );
      // A HEIC that is still too big once converted is refused as well.
      await expectLater(
        prepareOcrFile(
          name: 'a.heic',
          bytes: _heic(),
          convertHeic: (_) async => _jpeg(ocrMaxFileBytes + 1),
        ),
        throwsA(
          isA<OcrFileProblem>().having(
            (p) => p.kind,
            'kind',
            OcrFileProblemKind.tooBig,
          ),
        ),
      );
    });

    test('unsupported, empty, multi-page and protected files', () async {
      Future<OcrFileProblemKind?> kindOf(Uint8List bytes) async {
        try {
          await prepareOcrFile(name: 'x', bytes: bytes, convertHeic: _noHeic);
          return null;
        } on OcrFileProblem catch (p) {
          return p.kind;
        }
      }

      expect(await kindOf(_pdf('GIF89a....')), OcrFileProblemKind.unsupported);
      expect(await kindOf(Uint8List(0)), OcrFileProblemKind.empty);
      expect(
        await kindOf(_pdf('%PDF-1.4 /Type /Page x /Type /Page y')),
        OcrFileProblemKind.multiPage,
      );
      expect(await kindOf(_pdf('%PDF-1.4 /Type /Pages /Type /Page')), isNull);
      expect(
        await kindOf(_pdf('%PDF-1.4 /Encrypt 5 0 R /Type /Page')),
        OcrFileProblemKind.unsupported,
      );
    });

    test('each problem has its own message', () {
      final messages = {
        for (final kind in OcrFileProblemKind.values)
          OcrFileProblem(kind).message,
      };
      expect(messages, hasLength(OcrFileProblemKind.values.length));
    });

    test('file names: real extension, no control characters, 255 max', () {
      expect(ocrFileName('a\u0000b\n.pdf', OcrContentType.pdf), 'ab.pdf');
      expect(ocrFileName('../x/y.jpeg', OcrContentType.jpeg), '..xy.jpg');
      expect(ocrFileName('   ', OcrContentType.png), 'invoice-scan.png');
      expect(ocrFileName('${'n' * 300}.tif', OcrContentType.tiff).length, 255);
    });
  });

  group('the upload (AC2)', () {
    late _Ocr server;
    late Dio dio;
    late OcrUploadClient client;
    setUp(() {
      server = _Ocr();
      dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000'))
        ..httpClientAdapter = server;
      client = OcrUploadClient(dio);
    });

    OcrSourceFile file(int size) => OcrSourceFile(
      name: 'scan.jpg',
      bytes: _jpeg(size),
      contentType: OcrContentType.jpeg,
    );

    test('create with the hash and size, every part, then process', () async {
      final f = file(3072 * 9 + 100);
      final progress = <(OcrScanStage, double)>[];
      final result = await client.scan(
        f,
        onProgress: (stage, sent) => progress.add((stage, sent)),
      );
      final create = server.requests.first;
      expect(create.method, 'POST');
      expect(create.uri.path, endsWith('/api/v1/ocr/uploads'));
      expect(create.data, {
        'documentType': 'invoices',
        'filename': 'scan.jpg',
        'contentType': 'image/jpeg',
        'size': 3072 * 9 + 100,
        'sha256': sha256.convert(f.bytes).toString(),
      });
      expect(create.headers.containsKey('Idempotency-Key'), isFalse);
      // 10 parts, each the base64 of its 3072-byte slice.
      expect(server.parts.keys.toSet(), {for (var i = 0; i < 10; i++) i});
      final joined = [
        for (var i = 0; i < 10; i++) ...base64Decode(server.parts[i]!),
      ];
      expect(joined, f.bytes);
      expect(base64Decode(server.parts[9]!), hasLength(100));
      expect(server.maxInFlightParts, lessThanOrEqualTo(ocrUploadConcurrency));
      expect(server.maxInFlightParts, greaterThan(1));
      final process = server.requests.last;
      expect(process.uri.path, endsWith('/api/v1/ocr/uploads/up-1/process'));
      expect(process.data, isEmpty);
      expect(process.receiveTimeout, ocrProcessTimeout);
      // Processed uploads are not released again.
      expect(server.calls.where((c) => c.startsWith('DELETE')), isEmpty);
      // Progress only goes up, ends at 1, then reading starts.
      final sent = [
        for (final p in progress)
          if (p.$1 == OcrScanStage.uploading) p.$2,
      ];
      expect(sent.first, 0);
      expect(sent.last, 1);
      for (var i = 1; i < sent.length; i++) {
        expect(sent[i], greaterThanOrEqualTo(sent[i - 1]));
      }
      expect(progress.last, (OcrScanStage.processing, 1.0));
      expect(result.fields['invoiceNumber']!.value, 'SI-0001');
      expect(result.fields['invoiceNumber']!.confidence, 91.5);
      expect(result.readFields, 2);
      expect(result.overallConfidence, 89.2);
      expect(result.tables.single, [
        ['Item', 'Qty'],
        ['Rice', '2'],
      ]);
      expect(result.warnings, ['Low contrast']);
      expect(result.hasHandwriting, isFalse);
    });

    test('a ticket that does not match the file is not used', () async {
      server.answer = (o) => o.uri.path.endsWith('/ocr/uploads')
          ? (201, {'uploadId': 'up-1', 'chunkBytes': 3072, 'totalParts': 7})
          : null;
      await expectLater(
        client.scan(file(100)),
        throwsA(
          isA<OcrUploadFailure>().having(
            (f) => f.kind,
            'kind',
            OcrUploadFailureKind.server,
          ),
        ),
      );
      expect(server.calls.where((c) => c.contains('/parts/')), isEmpty);
    });
  });

  group('cancel and failure release the upload (AC3, AC4)', () {
    late _Ocr server;
    late OcrUploadClient client;
    setUp(() {
      server = _Ocr();
      client = OcrUploadClient(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000'))
          ..httpClientAdapter = server,
      );
    });

    OcrSourceFile file(int size) => OcrSourceFile(
      name: 'scan.jpg',
      bytes: _jpeg(size),
      contentType: OcrContentType.jpeg,
    );

    Future<void> settle() async {
      for (var i = 0; i < 20; i++) {
        await Future<void>.delayed(Duration.zero);
      }
    }

    test('cancel during the parts sends DELETE once', () async {
      server.holdParts = Completer<void>();
      final cancel = OcrScanCancel();
      final scan = client.scan(file(3072 * 8), cancel: cancel);
      await settle();
      expect(server.inFlightParts, ocrUploadConcurrency);
      cancel.cancel();
      await expectLater(scan, throwsA(isA<OcrUploadCancelled>()));
      await settle();
      final deletes = server.requests.where((r) => r.method == 'DELETE');
      expect(deletes, hasLength(1));
      expect(deletes.single.uri.path, endsWith('/api/v1/ocr/uploads/up-1'));
      // The release is not sent on the cancelled token.
      expect(deletes.single.cancelToken?.isCancelled ?? false, isFalse);
      expect(server.calls.where((c) => c.endsWith('/process')), isEmpty);
    });

    test('cancel while reading sends DELETE', () async {
      server.holdProcess = Completer<void>();
      final cancel = OcrScanCancel();
      final scan = client.scan(file(100), cancel: cancel);
      await settle();
      expect(server.calls.last, endsWith('/process'));
      cancel.cancel();
      await expectLater(scan, throwsA(isA<OcrUploadCancelled>()));
      await settle();
      expect(server.calls.where((c) => c.startsWith('DELETE')), hasLength(1));
    });

    test('a failed part stops the others and sends DELETE', () async {
      server.answer = (o) => o.uri.path.endsWith('/parts/2')
          ? _status(o, 400, {'message': 'Invalid OCR upload part encoding.'})
          : null;
      await expectLater(
        client.scan(file(3072 * 12)),
        throwsA(
          isA<OcrUploadFailure>()
              .having((f) => f.kind, 'kind', OcrUploadFailureKind.refused)
              .having(
                (f) => f.message,
                'message',
                'Invalid OCR upload part encoding.',
              ),
        ),
      );
      await settle();
      expect(server.calls.where((c) => c.startsWith('DELETE')), hasLength(1));
      expect(server.calls.where((c) => c.endsWith('/process')), isEmpty);
      expect(server.parts.length, lessThan(12));
    });

    test('a failed process sends DELETE', () async {
      server.answer = (o) => o.uri.path.endsWith('/process')
          ? _status(o, 502, {'message': 'worker down'})
          : null;
      await expectLater(
        client.scan(file(100)),
        throwsA(
          isA<OcrUploadFailure>().having(
            (f) => f.kind,
            'kind',
            OcrUploadFailureKind.server,
          ),
        ),
      );
      await settle();
      expect(server.calls.where((c) => c.startsWith('DELETE')), hasLength(1));
    });

    test('a refused create has nothing to release', () async {
      server.answer = (o) => o.uri.path.endsWith('/ocr/uploads')
          ? _status(o, 403, {'message': 'Forbidden'})
          : null;
      await expectLater(
        client.scan(file(100)),
        throwsA(
          isA<OcrUploadFailure>().having(
            (f) => f.kind,
            'kind',
            OcrUploadFailureKind.denied,
          ),
        ),
      );
      await settle();
      expect(server.calls, ['POST /api/v1/ocr/uploads']);
    });

    test('a failed release is ignored', () async {
      server.answer = (o) => switch (o.method) {
        'DELETE' => _status(o, 404),
        _ when o.uri.path.endsWith('/process') => _status(o, 500),
        _ => null,
      };
      await expectLater(
        client.scan(file(100)),
        throwsA(isA<OcrUploadFailure>()),
      );
      await settle();
    });

    test('every failure has its own message', () {
      RequestOptions o() => RequestOptions(path: '/ocr/uploads');
      OcrUploadFailureKind kindOf(DioException e) => ocrFailureOf(e).kind;
      expect(kindOf(_status(o(), 403)), OcrUploadFailureKind.denied);
      expect(kindOf(_status(o(), 429)), OcrUploadFailureKind.busy);
      expect(kindOf(_status(o(), 413)), OcrUploadFailureKind.tooBig);
      expect(kindOf(_status(o(), 404)), OcrUploadFailureKind.expired);
      expect(kindOf(_status(o(), 400)), OcrUploadFailureKind.refused);
      expect(kindOf(_status(o(), 504)), OcrUploadFailureKind.timeout);
      expect(kindOf(_status(o(), 500)), OcrUploadFailureKind.server);
      expect(
        kindOf(
          DioException(
            requestOptions: o(),
            type: DioExceptionType.connectionError,
          ),
        ),
        OcrUploadFailureKind.offline,
      );
      expect(
        kindOf(
          DioException(
            requestOptions: o(),
            type: DioExceptionType.receiveTimeout,
          ),
        ),
        OcrUploadFailureKind.timeout,
      );
      expect(
        kindOf(
          DioException(
            requestOptions: o(),
            type: DioExceptionType.cancel,
            error: const WritesPaused(),
          ),
        ),
        OcrUploadFailureKind.paused,
      );
      final messages = {
        for (final kind in OcrUploadFailureKind.values)
          OcrUploadFailure(kind).message,
      };
      expect(messages, hasLength(OcrUploadFailureKind.values.length));
    });
  });
}
