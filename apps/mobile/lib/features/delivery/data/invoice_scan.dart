import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_scan.g.dart';

/// What a scanned QR is, by the app-link allowlist (DLV-4) only (RF-6).
sealed class ScannedCode {
  const ScannedCode();
}

/// A printed invoice's QR on an approved host: the signed public code
/// (`/buyer-invoice/p1_{id}_{signature}`) or the older staff path
/// (`/accounting/sales-invoice/scan/{id}`). The ID grants nothing: the server
/// decides.
class StaffInvoiceCode extends ScannedCode {
  const StaffInvoiceCode(this.invoiceId);
  final int invoiceId;
}

/// A buyer link: opens the public buyer view (DLV-4), never staff details.
class BuyerLinkCode extends ScannedCode {
  const BuyerLinkCode(this.location);
  final String location;
}

/// Anything else: another host, route, scheme or plain text. Ignored.
class UnsupportedCode extends ScannedCode {
  const UnsupportedCode();
}

/// The signed code the server prints on an issued invoice.
final _printedInvoicePath = RegExp(
  '^${buyerInvoiceLinkPrefix}p1_([1-9][0-9]{0,9})_[A-Za-z0-9_-]{22}\$',
);

ScannedCode classifyScannedCode(String raw, Set<String> hosts) {
  final uri = Uri.tryParse(raw.trim());
  if (uri == null || !isExternalLink(uri)) return const UnsupportedCode();
  final location = appLinkLocation(uri, hosts);
  if (location == null) return const UnsupportedCode();
  if (isScanLinkPath(location)) {
    return StaffInvoiceCode(
      int.parse(location.substring(scanLinkPrefix.length)),
    );
  }
  final printed = _printedInvoicePath.firstMatch(location);
  if (printed != null) return StaffInvoiceCode(int.parse(printed.group(1)!));
  if (location.startsWith(buyerInvoiceLinkPrefix)) {
    return BuyerLinkCode(location);
  }
  return const UnsupportedCode();
}

/// Why a scanned invoice did not open, by status only (never text).
enum ScanRefusal {
  /// 403: the account has no invoice grant here (audited by the server).
  denied,

  /// 400/404: not this company's or branch's invoice, or no such invoice.
  /// Nothing about the invoice is shown.
  unavailable,
}

class ScanRefused implements Exception {
  const ScanRefused(this.reason);
  final ScanRefusal reason;
}

/// `salesInvoices.scanLookup`: whether this account can open [invoiceId] in
/// its current workspace. Fresh every time; the detail is then read with
/// `salesInvoices.get` (INV-2).
class InvoiceScanRepository {
  InvoiceScanRepository(this._dio);

  final Dio _dio;

  Future<int> lookup(int invoiceId) async {
    try {
      final response = await _dio.get<Object?>(
        '${ApiConstants.salesInvoices}/$invoiceId/scan',
        options: Options(headers: {'Cache-Control': 'no-store'}),
      );
      final body = response.data;
      final id = body is Map ? body['id'] : null;
      if (id != invoiceId) {
        throw const ScanRefused(ScanRefusal.unavailable);
      }
      return invoiceId;
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 403) throw const ScanRefused(ScanRefusal.denied);
      if (status == 400 || status == 404) {
        throw const ScanRefused(ScanRefusal.unavailable);
      }
      rethrow;
    }
  }
}

@riverpod
InvoiceScanRepository invoiceScanRepository(Ref ref) =>
    InvoiceScanRepository(ref.watch(dioProvider));
