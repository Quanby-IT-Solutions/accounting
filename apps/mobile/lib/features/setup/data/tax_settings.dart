import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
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

List<TaxConfiguration> parseTaxSettings(Object? json) {
  if (json is! Map || json['records'] is! List) {
    throw const MalformedTaxSettings();
  }
  return [
    for (final row in json['records'] as List)
      if (row is Map && row['id'] != null)
        TaxConfiguration(Map<String, Object?>.from(row))
      else
        throw const MalformedTaxSettings(),
  ];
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
