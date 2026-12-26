import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'public_buyer_invoice.g.dart';

/// A buyer token as the server accepts it (`BuyerTokenSchema`: 20 to 128
/// characters) and as links carry it (URL-safe). Anything else is not a
/// buyer link.
final buyerTokenPattern = RegExp(r'^[A-Za-z0-9_-]{20,128}$');

/// The link is expired, revoked, malformed or for no invoice: the server
/// says only that (404 or 400), and the app shows only that.
class BuyerLinkExpired implements Exception {
  const BuyerLinkExpired();

  @override
  String toString() => 'BuyerLinkExpired';
}

/// The server answered something that is not a buyer invoice.
class MalformedPublicInvoice implements Exception {
  const MalformedPublicInvoice();

  @override
  String toString() => 'MalformedPublicInvoice';
}

/// The bound invoice, as `einvoiceFunctional.publicInvoice` names it. The
/// token is the only authority (guide §2); this is never cached.
class PublicBuyerInvoice {
  const PublicBuyerInvoice({required this.invoiceNo, required this.expiresAt});

  final String invoiceNo;
  final DateTime expiresAt;
}

/// The invoice PDF from `einvoiceFunctional.publicInvoicePdf`.
class PublicBuyerPdf {
  const PublicBuyerPdf({required this.fileName, required this.bytes});

  final String fileName;
  final Uint8List bytes;
}

PublicBuyerInvoice parsePublicBuyerInvoice(Object? body) {
  if (body is! Map) throw const MalformedPublicInvoice();
  final no = body['invoiceNo'];
  final expires = body['expiresAt'];
  final at = expires is String ? DateTime.tryParse(expires) : null;
  if (no is! String || no.isEmpty || at == null) {
    throw const MalformedPublicInvoice();
  }
  return PublicBuyerInvoice(invoiceNo: no, expiresAt: at);
}

PublicBuyerPdf parsePublicBuyerPdf(Object? body) {
  if (body is! Map) throw const MalformedPublicInvoice();
  final name = body['filename'];
  final data = body['pdfBase64'];
  if (name is! String || data is! String) throw const MalformedPublicInvoice();
  final Uint8List bytes;
  try {
    bytes = base64Decode(data);
  } on FormatException {
    throw const MalformedPublicInvoice();
  }
  // A PDF starts with "%PDF-".
  if (bytes.length < 5 ||
      String.fromCharCodes(bytes.sublist(0, 5)) != '%PDF-') {
    throw const MalformedPublicInvoice();
  }
  final safe = name.replaceAll(RegExp(r'[^A-Za-z0-9._-]'), '_');
  return PublicBuyerPdf(
    fileName: safe.toLowerCase().endsWith('.pdf') ? safe : '$safe.pdf',
    bytes: bytes,
  );
}

/// A client for the public buyer endpoints only: no cookie jar, no workspace
/// headers, no idempotency or session interceptors. A signed-in staff
/// session is never sent with a buyer token, and the answer is never tied to
/// a workspace (AC1).
@Riverpod(keepAlive: true)
Dio publicBuyerDio(Ref ref) => Dio(
  BaseOptions(
    baseUrl: ApiConstants.baseUrl,
    connectTimeout: const Duration(seconds: 10),
    receiveTimeout: const Duration(seconds: 20),
    headers: {
      'Accept': 'application/json',
      'Origin': Uri.parse(ApiConstants.baseUrl).origin,
      'Cache-Control': 'no-store',
    },
  ),
);

class PublicBuyerRepository {
  PublicBuyerRepository(this._dio);

  final Dio _dio;

  Future<T> _get<T>(
    String path,
    T Function(Object?) parse, {
    Map<String, Object?>? queryParameters,
  }) async {
    try {
      final response = await _dio.get<Object?>(
        path,
        queryParameters: queryParameters,
      );
      return parse(response.data);
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 400 || status == 404 || status == 410) {
        throw const BuyerLinkExpired();
      }
      rethrow;
    }
  }

  Future<PublicBuyerInvoice> invoice(String token) => _get(
    '${ApiConstants.buyerPublicInvoice}/$token',
    parsePublicBuyerInvoice,
    queryParameters: const {'metadataOnly': true},
  );

  Future<PublicBuyerPdf> pdf(String token) => _get(
    '${ApiConstants.buyerPublicInvoice}/$token/pdf',
    parsePublicBuyerPdf,
  );
}

@riverpod
PublicBuyerRepository publicBuyerRepository(Ref ref) =>
    PublicBuyerRepository(ref.watch(publicBuyerDioProvider));
