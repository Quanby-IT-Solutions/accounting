/// RON-344: what an official invoice printed on the phone shows of the seller,
/// saved while online (the server's invoice face has these from the company
/// profile, the saved invoice layout, the issuing branch and its number
/// series). One encrypted cache entry per user, company and branch (P03), that
/// expires with the offline lease. An invoice already issued keeps its own
/// copy (`offline_issued_invoice.print_json`), so it prints the same later.
library;

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/setup/data/company_profile.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// The cache resource holding [OfflineInvoiceFace].
const offlineInvoiceFaceResource = 'offline.invoiceFace';

/// The registered invoicing software, as the server prints it: data, never
/// changed or hidden (the brand is invoices.ph, the registered name is not).
const offlineSoftwareIdentity = 'Quanby E-Invoicing — Version 1';

/// The seller facts of one branch's invoice, as strings.
class OfflineInvoiceFace {
  const OfflineInvoiceFace(this.data);

  final Map<String, Object?> data;

  String text(String key) {
    final value = data[key];
    return value is String ? value : '';
  }

  /// The number series saved for the branch: `documentType`, `prefix`,
  /// `startNo`, `endNo`, `atpNo`, `ptuNo`.
  List<Map<String, Object?>> get series => [
    if (data['series'] is List)
      for (final row in data['series'] as List)
        if (row is Map) row.map((k, v) => MapEntry('$k', v)),
  ];

  Map<String, Object?> toJson() => data;

  /// `null` when [json] is not a saved face.
  static OfflineInvoiceFace? fromJson(Object? json) {
    if (json is! Map || json['sellerRegisteredName'] is! String) return null;
    return OfflineInvoiceFace(json.map((k, v) => MapEntry('$k', v)));
  }

  /// The printable face: the registered name and a TIN are required, as the
  /// server refuses an invoice without them.
  bool get usable =>
      text('sellerRegisteredName').trim().isNotEmpty &&
      text('sellerTin').trim().isNotEmpty;

  /// The approved series of [documentType] as it prints: `start to end`
  /// padded to [width] digits, or empty when none is saved.
  String approvedSeries(String documentType, int width) {
    final row = series
        .where((s) => s['documentType'] == documentType)
        .firstOrNull;
    if (row == null || row['startNo'] is! int || row['endNo'] is! int) {
      return '';
    }
    String pad(Object? n) => '$n'.padLeft(width < 6 ? 6 : width, '0');
    return '${pad(row['startNo'])} to ${pad(row['endNo'])}';
  }

  String permitOf(String documentType, String key) =>
      '${series.where((s) => s['documentType'] == documentType).firstOrNull?[key] ?? ''}'
          .trim();

  /// Builds the face from the server's own answers. [template] is the saved
  /// invoice layout record, [company] the Company Profile record, [branch]
  /// the issuing branch's directory row and [series] the directory's series
  /// rows.
  static OfflineInvoiceFace build({
    required Map<String, Object?> template,
    required Map<String, Object?> company,
    required Map<String, String> managed,
    required Map<String, Object?>? branch,
    required List<Map<String, Object?>> series,
  }) {
    String text(Map<String, Object?> map, String key) {
      final value = map[key];
      return value is String ? value.trim() : '';
    }

    final headOffice = branch == null || branch['isHeadOffice'] == true;
    final suffix = headOffice
        ? text(company, 'branchCode')
        : text(branch, 'tinBranchSuffix');
    final address = branch == null
        ? text(company, 'businessAddress')
        : text(branch, 'address').isNotEmpty
        ? text(branch, 'address')
        : headOffice
        ? text(company, 'businessAddress')
        : '';
    final tin = registeredSellerTin(
      text(company, 'tin').isNotEmpty
          ? text(company, 'tin')
          : text(template, 'sellerTin'),
      suffix,
    );
    String pos(String key) =>
        text(company, key).isNotEmpty ? text(company, key) : managed[key] ?? '';
    final code = branch == null ? '' : text(branch, 'code');
    return OfflineInvoiceFace({
      'sellerRegisteredName': text(company, 'legalName').isNotEmpty
          ? text(company, 'legalName')
          : text(template, 'sellerRegisteredName'),
      'brandName': text(company, 'tradeName').isNotEmpty
          ? text(company, 'tradeName')
          : text(template, 'brandName'),
      'brandSubtitle': text(template, 'brandSubtitle'),
      'sellerTin': tin,
      'sellerAddress': address.isNotEmpty
          ? address
          : text(template, 'sellerAddress'),
      'sellerVatRegistrationType': text(template, 'sellerVatRegistrationType'),
      'templateType': text(template, 'templateType'),
      'footer': text(template, 'footerHtml'),
      'showVatBreakdown': template['showVatBreakdown'] != false,
      'numberDigits': template['invoiceNumberDigits'] is int
          ? template['invoiceNumberDigits']
          : 6,
      'branchName': branch == null ? '' : text(branch, 'name'),
      'branchCode': code,
      'ptuNo': text(company, 'ptuAccreditationNo'),
      'eInvoicePermitNo': text(company, 'eInvoicePermitNo'),
      'eInvoicePermitIssuedAt': text(company, 'eInvoicePermitIssuedAt'),
      'eInvoicePermitValidUntil': text(company, 'eInvoicePermitValidUntil'),
      'posSupplierName': pos('posSupplierName'),
      'posSupplierTin': pos('posSupplierTin'),
      'posSupplierAddress': pos('posSupplierAddress'),
      'posSupplierAccreditationNo': pos('posSupplierAccreditationNo'),
      'series': [
        for (final row in series)
          if (code.isNotEmpty && '${row['branchCode']}' == code)
            {
              'documentType': '${row['documentType']}',
              'prefix': '${row['prefix'] ?? ''}',
              'startNo': row['startNo'],
              'endNo': row['endNo'],
              'atpNo': '${row['atpNo'] ?? ''}',
              'ptuNo': '${row['ptuNo'] ?? ''}',
            },
      ],
    });
  }
}

/// The server's `registeredSellerTin`: a nine-, twelve- or fourteen-digit TIN
/// with a three-to-five-digit branch suffix prints as `000-000-000-00000`;
/// anything else is kept as saved.
String registeredSellerTin(String tin, String suffix) {
  final source = tin.trim();
  final branch = suffix.trim();
  if (!RegExp(r'^\d{3,5}$').hasMatch(branch) ||
      !RegExp(r'^[\d\s-]+$').hasMatch(source)) {
    return source;
  }
  final digits = source.replaceAll(RegExp(r'\D'), '');
  if (![9, 12, 14].contains(digits.length)) return source;
  final base = digits.substring(0, 9);
  return '${base.substring(0, 3)}-${base.substring(3, 6)}-'
      '${base.substring(6, 9)}-${branch.padLeft(5, '0')}';
}

/// Reads the server's answers for the current workspace's branch and saves
/// the face. Online only; best effort (no answer keeps what is saved).
Future<void> refreshOfflineInvoiceFace(
  Ref ref,
  CacheContext context,
  DateTime expiresAt,
) async {
  final branchId = int.tryParse(context.branch);
  if (branchId == null) return;
  final dio = ref.read(dioProvider);
  Future<Map<String, Object?>> template(String type) async {
    final response = await dio.get<Object?>(
      '${ApiConstants.versionedUrl}/sales-invoice-official-receipt/'
      'receipt-template/${Uri.encodeComponent(context.companyId)}',
      queryParameters: {'templateType': type},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    final body = response.data;
    if (body is! Map || body['companyId'] != context.companyId) {
      throw const FormatException('template');
    }
    return body.map((k, v) => MapEntry('$k', v));
  }

  // `vat_invoice` first, which carries the seller's VAT registration; a
  // non-VAT seller then gets its own layout.
  var seller = await template('vat_invoice');
  if (seller['sellerVatRegistrationType'] == 'non_vat') {
    seller = await template('non_vat_invoice');
  }
  final profile = await CompanyProfileRepository(dio).load();
  Map<String, Object?>? branch;
  var series = <Map<String, Object?>>[];
  try {
    final response = await dio.get<Object?>(
      '${ApiConstants.versionedUrl}/einvoice/branches',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    final body = response.data;
    if (body is Map) {
      for (final row in body['branches'] as List? ?? const []) {
        if (row is Map && row['id'] == branchId) {
          branch = row.map((k, v) => MapEntry('$k', v));
        }
      }
      series = [
        for (final row in body['series'] as List? ?? const [])
          if (row is Map) row.map((k, v) => MapEntry('$k', v)),
      ];
    }
  } on DioException {
    // Without the branch directory the face carries the company's own facts.
  }
  final face = OfflineInvoiceFace.build(
    template: seller,
    company: profile.record,
    managed: profile.managed,
    branch: branch,
    series: series,
  );
  if (!face.usable) return;
  await ref
      .read(workspaceCacheStoreProvider)
      .write(
        context,
        offlineInvoiceFaceResource,
        face.toJson(),
        expiresAt: expiresAt,
      );
  ref.invalidate(offlineInvoiceFaceProvider);
}

/// The saved face of the current workspace, or null.
final offlineInvoiceFaceProvider =
    FutureProvider.autoDispose<OfflineInvoiceFace?>((ref) async {
      final workspace = ref.watch(currentWorkspaceProvider);
      if (workspace == null) return null;
      try {
        return OfflineInvoiceFace.fromJson(
          await ref
              .read(workspaceCacheStoreProvider)
              .read(CacheContext.of(workspace), offlineInvoiceFaceResource),
        );
      } catch (_) {
        return null;
      }
    });
