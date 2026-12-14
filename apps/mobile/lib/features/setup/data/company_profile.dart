import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'company_profile.g.dart';

/// The server answered something that is not a company profile.
class MalformedCompanyProfile implements Exception {
  const MalformedCompanyProfile();
}

/// The saved Company Profile (`GET /setup/module-records?module=
/// company-profile`): the company row as the server reads it, and the
/// software/provider facts the platform manages (read-only).
class CompanyProfile {
  const CompanyProfile({required this.record, required this.managed});

  /// Every saved field, by the server's key. A save sends all of them back,
  /// with the edits: a key left out would be saved blank.
  final Map<String, Object?> record;

  /// `softwareName`, `softwareVersion`, `posSupplierAccreditationNo`.
  final Map<String, String> managed;

  /// No company exists yet for this workspace. Loading never creates one.
  bool get empty => record.isEmpty;

  String text(String key) {
    final value = record[key];
    return value is String ? value : '';
  }

  /// The draft a save sends: the saved record with [edits] on top.
  Map<String, Object?> draft(Map<String, String> edits) => {
    for (final entry in record.entries)
      if (entry.key != 'id' && entry.key != 'referenceNo')
        entry.key: entry.value,
    ...edits,
  };
}

CompanyProfile parseCompanyProfile(Object? json) {
  if (json is! Map || json['records'] is! List) {
    throw const MalformedCompanyProfile();
  }
  final records = json['records'] as List;
  final managed = json['managedFields'];
  final first = records.isEmpty ? null : records.first;
  if (first != null && first is! Map) throw const MalformedCompanyProfile();
  return CompanyProfile(
    record: first == null ? const {} : Map<String, Object?>.from(first as Map),
    managed: {
      if (managed is Map)
        for (final entry in managed.entries)
          if (entry.value is String) '${entry.key}': entry.value as String,
    },
  );
}

/// A save the server refused with a reason: `error.details.field` names the
/// field when it is one (SET-1); the message is the server's.
class CompanyProfileRefused implements Exception {
  const CompanyProfileRefused(this.message, {this.field});

  final String message;
  final String? field;
}

/// The server's 400 for a save, read by its body (the field key, never the
/// message text). `null` when [error] is not a validation refusal.
CompanyProfileRefused? companyProfileRefusalOf(DioException error) {
  if (error.response?.statusCode != 400) return null;
  final body = error.response?.data;
  final nested = body is Map ? body['error'] : null;
  final message = nested is Map
      ? nested['message']
      : body is Map
      ? body['message']
      : null;
  final details = nested is Map ? nested['details'] : null;
  final field = details is Map ? details['field'] : null;
  if (message is! String || message.trim().isEmpty) return null;
  return CompanyProfileRefused(
    message.trim(),
    field: field is String ? field : null,
  );
}

/// The shown message for a refusal of the TIN's five-digit suffix.
const tinSuffixRefusal = 'The TIN suffix must be exactly five digits.';

/// The shown message for a branch code (TIN suffix) that is not five digits
/// (Release 2 QA R2-F1).
const branchCodeRefusal =
    'Branch code must have 5 digits. Use 00000 for the head office.';

final _nineDigitTin = RegExp(r'^\d{3}-?\d{3}-?\d{3}$');
final _fiveDigits = RegExp(r'^\d{5}$');

final _tinWithBadSuffix = RegExp(r'^\d{3}-\d{3}-\d{3}-(?:\d{1,4}|\d{6,})$');

/// The field and message to show for [refusal] (SET-1). The server refuses a
/// TIN whose five-digit suffix is wrong on the `tin` key with the whole-format
/// message; when the suffix part of [tin] is what is wrong, the error belongs
/// on the suffix (branch code) field, not the TIN field.
///
/// The phone keeps the suffix in its own field ([branchCode]): when the TIN
/// field holds a valid nine-digit TIN and the branch code is not five
/// digits, the composed-TIN refusal is shown under Branch code (R2-F1).
(String?, String) companyRefusalTarget(
  CompanyProfileRefused refusal, {
  required String tin,
  String? branchCode,
}) {
  if (refusal.field == 'tin' && _tinWithBadSuffix.hasMatch(tin.trim())) {
    return ('branchCode', tinSuffixRefusal);
  }
  if (refusal.field == 'tin' &&
      branchCode != null &&
      _nineDigitTin.hasMatch(tin.trim()) &&
      !_fiveDigits.hasMatch(branchCode.trim())) {
    return ('branchCode', branchCodeRefusal);
  }
  return (refusal.field, refusal.message);
}

class CompanyProfileRepository {
  CompanyProfileRepository(this._dio);

  final Dio _dio;

  Future<CompanyProfile> load() async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}/setup/module-records',
      queryParameters: const {'module': 'company-profile'},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseCompanyProfile(response.data);
  }

  /// `POST /setup/save-step` with the company step: a registered replay-safe
  /// write. [key] is the intent's key, kept by the screen until the server
  /// answers.
  Future<void> save(Map<String, Object?> draft, {required String key}) =>
      sendWrite(WriteOperation.setupSaveCompany, (options) async {
        await _dio.post<Object?>(
          '${ApiConstants.versionedUrl}/setup/save-step',
          data: {'step': 'company', 'draft': draft},
          options: options,
        );
      }, key: key);
}

@riverpod
CompanyProfileRepository companyProfileRepository(Ref ref) =>
    CompanyProfileRepository(ref.watch(dioProvider));

final _isoDate = RegExp(r'^\d{4}-\d{2}-\d{2}$');

/// Problems the phone can see before sending (SET-2, Release 2 QA R2-F2),
/// keyed by field. The server stays the authority for the rest; only a
/// Valid until date before the date issued is caught here, on the field the
/// user has to change.
Map<String, String> companyFieldProblems(Map<String, String> fields) {
  final issued = (fields['eInvoicePermitIssuedAt'] ?? '').trim();
  final valid = (fields['eInvoicePermitValidUntil'] ?? '').trim();
  if (_isoDate.hasMatch(issued) &&
      _isoDate.hasMatch(valid) &&
      valid.compareTo(issued) < 0) {
    return {
      'eInvoicePermitValidUntil':
          "Valid until can't be before the date issued ($issued).",
    };
  }
  return const {};
}

/// The save banner for [mapped] field errors (U3): it only speaks of red
/// fields when at least one field really shows an error.
String companySaveBanner(int mapped, {String? unmapped}) {
  final extra = unmapped == null || unmapped.isEmpty ? '' : ' $unmapped';
  if (mapped <= 0) {
    return unmapped == null || unmapped.isEmpty
        ? "Not saved. This page has a problem we couldn't match to a field. "
              'Review it and try again.'
        : 'Not saved: $unmapped';
  }
  if (mapped == 1) return 'Not saved. Check the highlighted field.$extra';
  return 'Not saved. Fix $mapped fields marked in red.$extra';
}

/// The TIN a save sends (R2-F3). The server expects the full
/// `000-000-000-00000` TIN, but a company can be saved with only the
/// nine-digit part (`123-456-701`), the branch code holding the suffix.
/// When [tin] is nine digits and [branchCode] is five, the two are joined
/// into the full TIN; anything else is sent as typed, so the server still
/// checks it.
String composedTin(String tin, String branchCode) {
  final t = tin.trim();
  final branch = branchCode.trim();
  if (!_fiveDigits.hasMatch(branch)) return t;
  if (_nineDigitTin.hasMatch(t)) {
    final d = t.replaceAll('-', '');
    return '${d.substring(0, 3)}-${d.substring(3, 6)}-${d.substring(6)}-$branch';
  }
  return t;
}
