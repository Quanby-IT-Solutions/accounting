import 'package:dio/dio.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:share_plus/share_plus.dart';

part 'buyer_link.g.dart';

/// The server answered something that is not a buyer link. Shown as failed;
/// the answer itself is never logged or shown (it may hold a token, P14).
class MalformedBuyerLink implements Exception {
  const MalformedBuyerLink();

  @override
  String toString() => 'MalformedBuyerLink';
}

/// Buyer links do not expire now (owner, 2026-12-17): the server sends a date
/// about a hundred years ahead. Links made before that keep their own date.
bool buyerLinkExpires(DateTime expiresAt) =>
    expiresAt.difference(DateTime.now()).inDays < 50 * 365;

/// A buyer link from `einvoiceFunctional.createBuyerLink` (DLV-1, M13): a
/// bearer link. Held only in memory: never
/// cached, logged, sent to analytics or put in an error.
class BuyerLink {
  const BuyerLink({
    required this.url,
    required this.expiresAt,
    required this.invoiceNo,
    this.qrUrl,
  });

  /// The buyer QR's own link (QR-1): the same invoice under its own token,
  /// so the server can tell a scan from a tap. Null when the server sent
  /// none. Held and treated exactly like [url].
  final String? qrUrl;

  final String url;
  final DateTime expiresAt;
  final String invoiceNo;

  /// Never the link itself (P14).
  @override
  String toString() => 'BuyerLink(expiresAt: $expiresAt)';
}

bool _isBuyerUrl(Uri? uri) =>
    uri != null &&
    (uri.isScheme('https') || uri.isScheme('http')) &&
    uri.userInfo.isEmpty &&
    uri.pathSegments.length >= 2 &&
    uri.pathSegments[uri.pathSegments.length - 2] == 'buyer-invoice' &&
    uri.pathSegments.last.isNotEmpty;

BuyerLink parseBuyerLink(Object? body) {
  if (body is! Map) throw const MalformedBuyerLink();
  final url = body['buyerUrl'];
  final expires = body['expiresAt'];
  final invoiceNo = body['invoiceNo'];
  if (url is! String || expires is! String || invoiceNo is! String) {
    throw const MalformedBuyerLink();
  }
  final uri = Uri.tryParse(url);
  final expiresAt = DateTime.tryParse(expires);
  if (uri == null ||
      !(uri.isScheme('https') || uri.isScheme('http')) ||
      uri.userInfo.isNotEmpty ||
      uri.pathSegments.length < 2 ||
      uri.pathSegments[uri.pathSegments.length - 2] != 'buyer-invoice' ||
      uri.pathSegments.last.isEmpty ||
      expiresAt == null) {
    throw const MalformedBuyerLink();
  }
  final qr = body['buyerQrUrl'];
  return BuyerLink(
    url: url,
    expiresAt: expiresAt,
    invoiceNo: invoiceNo,
    qrUrl: qr is String && _isBuyerUrl(Uri.tryParse(qr)) ? qr : null,
  );
}

/// The server's own rule for a shareable invoice (`buyerInvoiceIsShareable`):
/// issued (posted, paid or partly paid), electronic (not a draft, historical
/// import or paper record) and not awaiting payment confirmation. The server
/// still decides on every request.
bool canShareWithBuyer(InvoiceDetail invoice) =>
    invoice.source == InvoiceSource.electronic &&
    const {'posted', 'paid', 'partially_paid'}.contains(invoice.status) &&
    invoice.paymentStatus != 'unconfirmed';

/// `POST /einvoice/buyer-link`. Sent through the shared Dio (WSP-4 pauses it
/// while access is rechecked) **without** an `Idempotency-Key`: the backend's
/// idempotency receipt would store the answer, and with it the token, in
/// plain text. Not replay-safe, so never resent (write register).
class BuyerLinkRepository {
  BuyerLinkRepository(this._dio);

  final Dio _dio;

  Future<BuyerLink> create(int invoiceId) async {
    final response = await _dio.post<Object?>(
      ApiConstants.buyerLink,
      data: {'id': invoiceId},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseBuyerLink(response.data);
  }

  /// `GET /einvoice/buyer-shares/{invoiceId}/{shareId}` (DLV-5): the active
  /// share the history named, shown again; null when the server has none to
  /// show (expired, revoked, or the invoice can no longer be shared). A
  /// read, but its answer holds the bearer link: `no-store`, never cached,
  /// logged or resent on its own (P14).
  Future<BuyerLink?> reveal(int invoiceId, int shareId) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.buyerShares}/$invoiceId/$shareId',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    final body = response.data;
    if (body == null || body == '') return null;
    return parseBuyerLink(body);
  }

  /// `GET /einvoice/printed-qr/{invoiceId}` (RON-413): the public address
  /// printed on an issued invoice, or null when only signed-in staff may
  /// open it. `no-store`, never cached or logged (P14).
  Future<PrintedInvoiceQr?> printedQr(int invoiceId) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.printedInvoiceQr}/$invoiceId',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parsePrintedInvoiceQr(response.data);
  }
}

/// The public address printed on an issued invoice (RON-413). It holds a
/// signed code, so it is treated like a buyer link: in memory only.
class PrintedInvoiceQr {
  const PrintedInvoiceQr(this.url);

  final String url;

  /// Never the address itself (P14).
  @override
  String toString() => 'PrintedInvoiceQr';
}

PrintedInvoiceQr? parsePrintedInvoiceQr(Object? body) {
  if (body is! Map || !body.containsKey('url')) {
    throw const MalformedBuyerLink();
  }
  final url = body['url'];
  if (url == null) return null;
  if (url is! String || !_isBuyerUrl(Uri.tryParse(url))) {
    throw const MalformedBuyerLink();
  }
  return PrintedInvoiceQr(url);
}

@riverpod
BuyerLinkRepository buyerLinkRepository(Ref ref) =>
    BuyerLinkRepository(ref.watch(dioProvider));

/// Copy and the OS share sheet. Behind a provider so tests use a fake.
class BuyerLinkSharer {
  const BuyerLinkSharer();

  Future<void> copy(String url) => Clipboard.setData(ClipboardData(text: url));

  Future<void> share(String url, {required String subject, Rect? origin}) =>
      SharePlus.instance.share(
        ShareParams(text: url, subject: subject, sharePositionOrigin: origin),
      );
}

@Riverpod(keepAlive: true)
BuyerLinkSharer buyerLinkSharer(Ref ref) => const BuyerLinkSharer();
