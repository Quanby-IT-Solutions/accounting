import 'dart:collection';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/trim_number.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart'
    show nonVatSellerTaxTypes;
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'tax_settings.g.dart';

/// The server answered something that is not a tax configuration list.
class MalformedTaxSettings implements Exception {
  const MalformedTaxSettings();
}

/// The treatments the server accepts, by the labels it lists them with
/// (`taxTypeLabel` / `taxType` in `setup.service.ts`). Which ones a seller
/// may use is the server's decision (Non-VAT sellers, SET-4 AC2).
const taxTreatments = [
  'VATable',
  'VAT Exempt',
  'Zero Rated',
  'Non-VAT',
  'Out of Scope',
];

/// One tax configuration as `GET /setup/module-records?module=
/// tax-configuration` returns it (SET-4, M18). The rate is the server's
/// percentage string (`12.0000`); money and rates are never doubles (P05).
class TaxConfiguration {
  const TaxConfiguration(this.record);

  /// The saved record, by the server's key. An edit sends it back with the
  /// edits on top, so fields this screen does not show (the Output VAT
  /// account and BIR payment mappings) stay as saved.
  final Map<String, Object?> record;

  String text(String key) {
    final value = record[key];
    return value is String ? value : (value == null ? '' : '$value');
  }

  String get id => text('id');
  String get code => text('code');
  String get name => text('name');
  String get taxType => text('taxType');
  String get rate => text('rate');
  String get status => text('status');
  bool get isDefault => text('isDefault') == 'Yes';
  bool get active => status == 'Active';

  /// The body an edit sends: the saved record with [edits] on top. The
  /// status is sent as saved, so an edit never reactivates an archived code.
  Map<String, Object?> draft(Map<String, String> edits) => {
    for (final entry in record.entries)
      if (entry.key != 'id' && entry.key != 'referenceNo')
        entry.key: entry.value,
    ...edits,
  };
}

/// The configurations, with the seller's registration they were read for
/// (`vat`, `non_vat`, `unconfigured`, or empty when the server sent none).
class TaxSettingsList extends UnmodifiableListView<TaxConfiguration> {
  TaxSettingsList(super.source, {this.sellerVatRegistrationType = ''});

  final String sellerVatRegistrationType;
}

/// The treatment labels' server `taxType` values.
const _treatmentTypes = {
  'VATable': 'vatable',
  'VAT Exempt': 'vat_exempt',
  'Zero Rated': 'zero_rated',
  'Non-VAT': 'non_vat',
  'Out of Scope': 'out_of_scope',
};

/// The treatments a seller may configure, by the invoice editor's rule.
List<String> allowedTaxTreatments(String sellerVatRegistrationType) =>
    sellerVatRegistrationType == 'non_vat'
    ? [
        for (final label in taxTreatments)
          if (nonVatSellerTaxTypes.contains(_treatmentTypes[label])) label,
      ]
    : taxTreatments;

TaxSettingsList parseTaxSettings(Object? json) {
  if (json is! Map || json['records'] is! List) {
    throw const MalformedTaxSettings();
  }
  final seller = json['sellerVatRegistrationType'];
  return TaxSettingsList([
    for (final row in json['records'] as List)
      if (row is Map && row['id'] != null)
        TaxConfiguration(Map<String, Object?>.from(row))
      else
        throw const MalformedTaxSettings(),
  ], sellerVatRegistrationType: seller is String ? seller : '');
}

/// One code a tax preset adds (SET-14), as the web previews it
/// (`TAX_PRESET_ROWS`, `NON_VAT_PRESET_ROWS`). The server's preset is what
/// is saved; the saved list is re-read and checked against these codes.
class TaxPresetRow {
  const TaxPresetRow(this.code, this.name, this.detail);

  final String code;
  final String name;
  final String detail;
}

const _exemptSales = 'Exempt sales (no VAT / percentage tax)';

const vatTaxPreset = [
  TaxPresetRow('VAT12', 'VAT 12%', 'VATable · 12%'),
  TaxPresetRow('VATEX', 'VAT Exempt', 'VAT Exempt · 0%'),
  TaxPresetRow('ZERO', 'Zero Rated', 'Zero Rated · 0%'),
  TaxPresetRow('NONVAT', 'Non-VAT', 'Non-VAT · 0%'),
  TaxPresetRow('OOS', 'Out of Scope', 'Out of Scope · 0%'),
];

const nonVatTaxPreset = [
  TaxPresetRow(
    'NONVAT',
    'Non-VAT sales (percentage tax if applicable)',
    'No VAT charged · 0% invoice tax',
  ),
  TaxPresetRow('VATEX', _exemptSales, 'Exempt sales · 0% invoice tax'),
  TaxPresetRow('OOS', 'Out of Scope', 'Outside sales tax scope · 0%'),
];

/// The company's Business Tax Registration as the web reads it from the
/// Company Profile (`useCompanyTaxRegistration`): `vat`, `non_vat` or
/// `unconfigured`.
String taxRegimeOf(Object? businessTaxRegime) {
  final value = (businessTaxRegime is String ? businessTaxRegime : '')
      .trim()
      .toLowerCase();
  if (const ['non-vat', 'non_vat', 'non vat'].contains(value)) return 'non_vat';
  if (const ['vat', 'vat registered', 'vat_registered'].contains(value)) {
    return 'vat';
  }
  return 'unconfigured';
}

/// The preset's codes missing from [saved] (the web's verification after
/// applying).
List<TaxPresetRow> missingPresetCodes(
  List<TaxPresetRow> preset,
  List<TaxConfiguration> saved,
) {
  final codes = {for (final tax in saved) tax.code.trim()};
  return [
    for (final row in preset)
      if (!codes.contains(row.code)) row,
  ];
}

/// The treatments that charge no VAT; their rate is always 0 (RON-409).
bool isZeroTaxTreatment(String treatment) => treatment != 'VATable';

/// A treatment as the web names it: a Non-VAT company's exempt sales have
/// their own words. The value sent stays the server's.
String taxTreatmentLabel(String treatment, {required bool nonVat}) =>
    nonVat && treatment == 'VAT Exempt' ? _exemptSales : treatment;

/// The web's one line about a treatment (`treatmentHint`).
String taxTreatmentHint(String treatment, {required bool nonVat}) =>
    switch (treatment) {
      'VATable' => 'A regular sale with VAT.',
      'VAT Exempt' =>
        nonVat
            ? 'The law exempts this sale, so no VAT or percentage tax applies.'
            : 'The law exempts this sale from VAT, so no VAT is charged.',
      'Zero Rated' =>
        'VAT applies to this sale at 0%, such as a qualified export sale.',
      'Non-VAT' =>
        nonVat
            ? 'The usual choice for a Non-VAT business. No VAT is charged; '
                  'any percentage tax is filed separately.'
            : 'No VAT is charged on this sale.',
      'Out of Scope' => 'This is outside sales tax, so no tax is charged.',
      _ => 'Choose how this sale is taxed.',
    };

final _vatName = RegExp(r'^VAT \d+(\.\d+)?%$');

/// A name the system wrote (`isStandardTaxName`). Anything else was typed by
/// someone and is kept as it is.
bool isStandardTaxName(String name) {
  final text = name.trim();
  return text.isEmpty ||
      _vatName.hasMatch(text) ||
      [...vatTaxPreset, ...nonVatTaxPreset].any((row) => row.name == text);
}

/// The name a code gets from its treatment and rate (`standardTaxName`).
String standardTaxName(String treatment, String rate, {required bool nonVat}) =>
    treatment == 'VATable'
    ? 'VAT ${formatTrimmed(rate.trim())}%'
    : treatment == 'Non-VAT' && nonVat
    ? nonVatTaxPreset.first.name
    : taxTreatmentLabel(treatment, nonVat: nonVat);

/// The `added` count of an apply answer (`{ok, companyId, added}`), or
/// `null` when the answer has none.
int? presetAddedOf(Object? json) {
  final added = json is Map ? json['added'] : null;
  return added is int && added >= 0 ? added : null;
}

/// A save the server refused with a reason (400 or 409): the field it names
/// (`error.details.field`, SET-4), if any, and its message.
class TaxSettingRefused implements Exception {
  const TaxSettingRefused(this.message, {this.field});

  final String message;
  final String? field;
}

TaxSettingRefused? taxSettingRefusalOf(DioException error) {
  final status = error.response?.statusCode;
  if (status != 400 && status != 409) return null;
  final body = error.response?.data;
  final nested = body is Map ? body['error'] : null;
  final message = nested is Map
      ? nested['message']
      : body is Map
      ? body['message']
      : null;
  final details = nested is Map
      ? nested['details']
      : body is Map
      ? body['details']
      : null;
  final field = details is Map
      ? details['field']
      : body is Map
      ? body['field']
      : null;
  if (message is! String || message.trim().isEmpty) return null;
  final text = message.trim();
  return TaxSettingRefused(
    text.length > 300 ? text.substring(0, 300) : text,
    field: field is String ? field : null,
  );
}

class TaxSettingsRepository {
  TaxSettingsRepository(this._dio);

  final Dio _dio;

  Future<List<TaxConfiguration>> load() async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}/setup/module-records',
      queryParameters: const {'module': 'tax-configuration'},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseTaxSettings(response.data);
  }

  /// `POST /setup/save-step` with the tax step: creates one code (the server
  /// refuses an existing code with 409). Never resent automatically.
  Future<void> create(Map<String, Object?> draft, {required String key}) =>
      sendWrite(WriteOperation.taxCreate, (options) async {
        await _dio.post<Object?>(
          '${ApiConstants.versionedUrl}/setup/save-step',
          data: {'step': 'tax', 'draft': draft},
          options: options,
        );
      }, key: key);

  /// `PATCH /setup/records/tax/{id}`: edits one code in this company only.
  Future<void> update(
    String id,
    Map<String, Object?> draft, {
    required String key,
  }) => sendWrite(WriteOperation.taxUpdate, (options) async {
    await _dio.patch<Object?>(
      '${ApiConstants.versionedUrl}/setup/records/tax/${Uri.encodeComponent(id)}',
      data: draft,
      options: options,
    );
  }, key: key);

  /// SET-14: `POST /setup/initialize-records` with `{module: "tax"}`: adds
  /// the company's preset codes that are missing (VAT or Non-VAT, by the
  /// server's reading of the registration). Existing codes, statuses and
  /// mappings stay unchanged. Answers how many codes were added, if said.
  /// Never resent automatically.
  Future<int?> applyPreset({required String key}) =>
      sendWrite(WriteOperation.taxPreset, (options) async {
        final response = await _dio.post<Object?>(
          '${ApiConstants.versionedUrl}/setup/initialize-records',
          data: const {'module': 'tax'},
          options: options,
        );
        return presetAddedOf(response.data);
      }, key: key);

  /// SET-16: `DELETE /setup/records/tax/{id}`, offered only during
  /// onboarding (the web's rule). The server refuses a code that is in use
  /// (409). Never resent automatically.
  Future<void> delete(
    String id, {
    required String key,
  }) => sendWrite(WriteOperation.taxDelete, (options) async {
    await _dio.delete<Object?>(
      '${ApiConstants.versionedUrl}/setup/records/tax/${Uri.encodeComponent(id)}',
      options: options,
    );
  }, key: key);

  /// `PATCH /setup/records/tax/{id}/status` with `Active` or `Archived`.
  /// Only the status changes; the server re-checks a restore against the
  /// seller's registration.
  Future<void> setStatus(
    String id,
    String status, {
    required String key,
  }) => sendWrite(WriteOperation.taxStatus, (options) async {
    await _dio.patch<Object?>(
      '${ApiConstants.versionedUrl}/setup/records/tax/${Uri.encodeComponent(id)}/status',
      data: {'status': status},
      options: options,
    );
  }, key: key);
}

@riverpod
TaxSettingsRepository taxSettingsRepository(Ref ref) =>
    TaxSettingsRepository(ref.watch(dioProvider));
