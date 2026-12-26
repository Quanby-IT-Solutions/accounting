import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_tax.g.dart';

/// INV-9 (M09, guide §6): the tax treatments an invoice line may use. They
/// are the company's active `tax_configurations`, as
/// `GET /workspace-data/products-services` returns them (`taxOptions`, the
/// same list the web editor offers). The phone only offers them; the server
/// prices every line (P05).

/// The server answered something that is not a list of tax treatments.
class MalformedTaxOptions implements Exception {
  const MalformedTaxOptions();
}

/// One active tax configuration: `taxType` is `vatable`, `vat_exempt`,
/// `zero_rated`, `non_vat` or `out_of_scope`; `rate` is the server's decimal
/// string (`0.12`).
class TaxOption {
  const TaxOption({
    required this.id,
    required this.code,
    required this.name,
    required this.taxType,
    required this.rate,
    this.isDefault = false,
  });

  /// The company's default treatment.
  final bool isDefault;

  final String id;
  final String code;
  final String name;
  final String taxType;
  final String rate;
}

const _taxTypes = {
  'vatable',
  'vat_exempt',
  'zero_rated',
  'non_vat',
  'out_of_scope',
};

List<TaxOption> parseTaxOptions(Object? json) {
  if (json is! Map || json['taxOptions'] is! List) {
    throw const MalformedTaxOptions();
  }
  String text(Map row, String key) {
    final value = row[key];
    return value is String ? value : (value == null ? '' : '$value');
  }

  return [
    for (final row in json['taxOptions'] as List)
      if (row is Map &&
          text(row, 'id').isNotEmpty &&
          _taxTypes.contains(text(row, 'taxType')))
        TaxOption(
          id: text(row, 'id'),
          code: text(row, 'code'),
          name: text(row, 'name'),
          taxType: text(row, 'taxType'),
          rate: text(row, 'rate'),
          isDefault: row['isDefault'] == true,
        ),
  ];
}

/// The treatments a non-VAT seller may use: no output VAT, at a zero rate.
const nonVatSellerTaxTypes = {'non_vat', 'vat_exempt', 'out_of_scope'};

/// Whether [rate] is zero, read from its digits (not a money amount).
bool _zeroRate(String rate) => RegExp(r'^0*(\.0*)?$').hasMatch(rate.trim());

/// Whether [rate] is strictly positive, read from its decimal digits (P05).
bool _positiveRate(String rate) {
  final trimmed = rate.trim();
  return trimmed.isNotEmpty &&
      !trimmed.startsWith('-') &&
      !_zeroRate(trimmed) &&
      RegExp(r'[1-9]').hasMatch(trimmed);
}

/// RON-455: the default VAT treatment for a VAT-registered seller's untaxed
/// lines — the company's default VATable code, else its positive-rate VATable
/// code (12% VAT).
String? defaultVatTaxId(List<TaxOption> all) {
  for (final tax in all) {
    if (tax.isDefault && tax.taxType == 'vatable') return tax.id;
  }
  for (final tax in all) {
    if (tax.taxType == 'vatable' && _positiveRate(tax.rate)) return tax.id;
  }
  return null;
}

/// AC1: the treatments a seller with [sellerVatRegistrationType] may pick,
/// as on the web: a non-VAT seller gets only zero-rate Non-VAT, exempt and
/// out-of-scope treatments; any other seller gets every active one.
List<TaxOption> allowedTaxOptions(
  List<TaxOption> all,
  String sellerVatRegistrationType,
) => sellerVatRegistrationType == 'non_vat'
    ? [
        for (final tax in all)
          if (nonVatSellerTaxTypes.contains(tax.taxType) && _zeroRate(tax.rate))
            tax,
      ]
    : List.unmodifiable(all);

/// New items start with VAT on local sales where available for a VAT seller.
/// The remaining choices use the saved company default or usual treatment.
TaxOption? defaultTaxOption(
  List<TaxOption> all,
  String sellerVatRegistrationType,
) {
  final allowed = allowedTaxOptions(all, sellerVatRegistrationType);
  if (defaultVatTaxId(allowed) case final id?) {
    return allowed.firstWhere((tax) => tax.id == id);
  }
  final usual = sellerVatRegistrationType == 'non_vat' ? 'non_vat' : 'vatable';
  for (final tax in allowed) {
    if (tax.isDefault) return tax;
  }
  for (final tax in allowed) {
    if (tax.taxType == usual) return tax;
  }
  return allowed.isEmpty ? null : allowed.first;
}

/// [rate] (`0.12`) as a percentage (`12`), by moving the decimal point.
String ratePercent(String rate) {
  final match = RegExp(r'^(\d*)(?:\.(\d*))?$').firstMatch(rate.trim());
  if (match == null) return rate;
  final whole = match.group(1) ?? '';
  final fraction = (match.group(2) ?? '').padRight(2, '0');
  final shifted = '$whole${fraction.substring(0, 2)}'.replaceFirst(
    RegExp(r'^0+(?=\d)'),
    '',
  );
  final rest = fraction.substring(2).replaceFirst(RegExp(r'0+$'), '');
  return rest.isEmpty ? shifted : '$shifted.$rest';
}

/// A treatment's label, as the web editor words it.
String taxOptionLabel(TaxOption tax, {bool nonVatSeller = false}) {
  if (nonVatSeller && tax.taxType == 'non_vat') {
    return 'Sales Subject to Percentage Tax (SSPT)';
  }
  if (nonVatSeller && tax.taxType == 'vat_exempt') return 'Exempt sales';
  return switch (tax.taxType) {
    'vatable' => 'VATable (${ratePercent(tax.rate)}% VAT)',
    'vat_exempt' => 'VAT Exempt Sales (exempt)',
    'zero_rated' => 'Zero-Rated Sale (0% VAT)',
    'non_vat' => 'Non-VAT',
    _ => 'Out of Scope',
  };
}

/// The label of a server line's `taxType`.
String lineTaxTypeLabel(String taxType) => switch (taxType) {
  'vatable' => 'VATable',
  'vat_exempt' => 'VAT exempt',
  'zero_rated' => 'Zero-rated',
  'non_vat' => 'Non-VAT',
  'out_of_scope' => 'Out of scope',
  _ => 'Review tax treatment',
};

/// RON-419 / RON-455: gives the form's lines the treatments this seller may
/// use, and the default tax for untaxed lines.
({Set<String> allowed, String? nonVatDefault, String? vatDefault}) sellerTaxes(
  List<TaxOption> all,
  String sellerType,
) => (
  allowed: {for (final tax in allowedTaxOptions(all, sellerType)) tax.id},
  nonVatDefault: sellerType == 'non_vat'
      ? defaultTaxOption(all, sellerType)?.id
      : null,
  vatDefault: sellerType == 'non_vat' ? null : defaultVatTaxId(all),
);

/// The treatment an item's saved tax code names (`VAT12 - VAT 12%`), when
/// it is one of [allowed]; otherwise `null` (the user picks one).
String? defaultTaxFor(CatalogItem item, List<TaxOption> allowed) {
  final code = item.text('taxCode').split(' - ').first.trim();
  if (code.isEmpty) return null;
  for (final tax in allowed) {
    if (tax.code == code) return tax.id;
  }
  return null;
}

class InvoiceTaxRepository {
  InvoiceTaxRepository(this._dio);

  final Dio _dio;

  /// `GET /workspace-data/products-services`, read for its `taxOptions`.
  Future<List<TaxOption>> load() async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}/workspace-data/products-services',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseTaxOptions(response.data);
  }
}

@riverpod
InvoiceTaxRepository invoiceTaxRepository(Ref ref) =>
    InvoiceTaxRepository(ref.watch(dioProvider));

Duration? _noRetry(int retryCount, Object error) => null;

/// The current company's tax treatments. A switch starts from loading, so
/// another company's treatments are never offered (P03).
@Riverpod(retry: _noRetry)
Future<List<TaxOption>> invoiceTaxOptions(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedTaxOptions();
  return ref.read(invoiceTaxRepositoryProvider).load();
}
