import 'package:dio/dio.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/services/api/offline_interceptors.dart';

/// The web's number entry rules (`lib/invoice-numbering.ts`): a number is
/// typed exactly as it prints, at the length chosen in the template.

/// The length used when the template says none.
const defaultInvoiceNumberDigits = 6;

/// The template's invoice number length (6 to 12), as the web reads it.
int normalizeInvoiceNumberDigits(Object? value) =>
    value is int && value >= 6 && value <= 12
    ? value
    : defaultInvoiceNumberDigits;

/// A number as it prints: the company's chosen length, zeros in front.
String formatSerial(int value, [int? digits]) =>
    digits == null ? '$value' : '$value'.padLeft(digits, '0');

/// The guide beside the number fields.
String serialGuide(int digits) =>
    'Your invoice numbers have $digits digits. Type each number exactly as it '
    'prints, with all $digits digits. For example, the first invoice is '
    '${formatSerial(1, digits)}, not 1.';

/// How many digits are typed so far, for the hint under the field.
String serialCount(String value, int digits) =>
    '${value.length} of $digits digits';

final _digitsOnly = RegExp(r'^\d*$');

/// Accepts digits only, up to the chosen length. A longer number already in
/// the field can still be shortened.
String typeSerial(String previous, String next, [int? digits]) {
  if (digits == null) return next;
  final typed = next.trim();
  if (!_digitsOnly.hasMatch(typed)) return previous;
  return typed.length > digits && typed.length >= previous.length
      ? previous
      : typed;
}

/// Why a typed number is not a complete invoice number, or `null`.
String? serialError(String label, String value, int digits) {
  final typed = value.trim();
  final first = formatSerial(1, digits);
  if (typed.isEmpty) {
    return 'Enter the ${label.toLowerCase()} with all $digits digits, for '
        'example $first.';
  }
  if (!_digitsOnly.hasMatch(typed)) {
    return '$label can only have digits, for example $first.';
  }
  final amount = BigInt.parse(typed);
  if (typed.length != digits) {
    final example = typed.length < digits && amount > BigInt.zero
        ? ' To use $amount, type ${'$amount'.padLeft(digits, '0')}.'
        : '';
    return '$label must have exactly $digits digits. You typed '
        '${typed.length}.$example';
  }
  if (amount < BigInt.one) {
    return '$label cannot be $typed. The lowest number is $first.';
  }
  return null;
}

/// [value] after the chosen length changed from [previous]: a complete entry
/// is rewritten, so 000001 becomes 00000001. Anything else stays as typed.
String resizeSerial(String value, int previous, int digits) {
  if (value.length != previous || !RegExp(r'^\d+$').hasMatch(value)) {
    return value;
  }
  final next = '${BigInt.parse(value)}'.padLeft(digits, '0');
  return next.length == digits ? next : value;
}

/// [typeSerial] as a field's input rule.
class SerialInputFormatter extends TextInputFormatter {
  const SerialInputFormatter(this.digits);

  final int digits;

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final kept = typeSerial(oldValue.text, newValue.text, digits);
    if (kept == newValue.text) return newValue;
    if (kept == oldValue.text) return oldValue;
    return TextEditingValue(
      text: kept,
      selection: TextSelection.collapsed(offset: kept.length),
    );
  }
}

/// Whether the workspace has invoice numbers for one document type, as the
/// new-invoice form asks it (RON-414).
sealed class InvoiceNumbering {
  const InvoiceNumbering();

  /// As kept on the phone; `null` when it is not one.
  static InvoiceNumbering? fromJson(Object? json) {
    if (json is! Map) return null;
    if (json['message'] case final String message) {
      return InvoiceNumberingMissing(
        branch: json['branch'] == true,
        message: message,
      );
    }
    final (series, next, end) = (json['series'], json['next'], json['end']);
    return series is String && next is int && end is int
        ? InvoiceNumberingSaved((series: series, next: next, end: end))
        : const InvoiceNumberingSaved();
  }

  Map<String, Object?> toJson();
}

/// A series' next unused and last allowed number. [series] tells a branch's
/// series from the company's.
typedef InvoiceNumberRange = ({String series, int next, int end});

extension InvoiceNumberRangeLeft on InvoiceNumberRange {
  int get left => next > end ? 0 : end - next + 1;
}

/// A range is saved. The number itself is the server's, at posting (P07).
class InvoiceNumberingSaved extends InvoiceNumbering {
  const InvoiceNumberingSaved([this.range]);

  /// `null` when the answer had no usable numbers.
  final InvoiceNumberRange? range;

  @override
  Map<String, Object?> toJson() => {
    'series': range?.series,
    'next': range?.next,
    'end': range?.end,
  };
}

/// No usable range (the server's 404 or 409), with the reason in [message].
/// [branch]: the branch has a series of its own, kept in Branch & Numbering.
class InvoiceNumberingMissing extends InvoiceNumbering {
  const InvoiceNumberingMissing({required this.branch, required this.message});

  final bool branch;
  final String message;

  @override
  Map<String, Object?> toJson() => {'branch': branch, 'message': message};
}

/// `GET /workspace-data/resolve-document-series`: a read; it takes no number.
Future<InvoiceNumbering> loadInvoiceNumbering(
  Dio dio,
  String documentType,
) async {
  try {
    final response = await dio.get<Object?>(
      '${ApiConstants.versionedUrl}/workspace-data/resolve-document-series',
      queryParameters: {'documentType': documentType},
      options: Options(
        headers: {'Cache-Control': 'no-store'},
        // The phone keeps the numbers itself, "used up" included.
        extra: {noKeptAnswerExtra: true},
      ),
    );
    final body = response.data;
    final series = body is Map ? body['series'] : null;
    if (series is! Map) throw const MalformedInvoiceTemplate();
    final (id, next, end) = (series['id'], series['nextNo'], series['endNo']);
    return InvoiceNumberingSaved(
      id != null && next is int && end is int
          ? (
              series: '${series['source'] ?? 'company'}:$id',
              next: next,
              end: end,
            )
          : null,
    );
  } on DioException catch (error) {
    final status = error.response?.statusCode;
    if (status != 404 && status != 409) rethrow;
    final body = error.response?.data;
    final series = body is Map ? body['series'] : null;
    final title = documentTitleForType(documentType);
    return InvoiceNumberingMissing(
      branch:
          (body is Map && body['source'] == 'branch') ||
          (series is Map && series['source'] == 'branch'),
      message:
          footerRefusalOf(error) ??
          (status == 409
              ? 'The $title numbering range is exhausted. Add a new range to '
                    'continue.'
              : 'No numbering range is saved for $title. Configure the series '
                    'for the invoice type your business has registered.'),
    );
  }
}

/// RON-404: what a number length of [digits] means for the saved invoice
/// ranges that still have unused numbers (the web's `numberTooShort` and
/// `numberLengthNote`): a problem that stops the save, or a note.
(String? problem, String? note) numberLengthProblem(
  Iterable<({int next, int end})> ranges,
  int digits,
) {
  var next = 0;
  var end = 0;
  for (final range in ranges) {
    if (range.next > range.end) continue;
    if (range.next > next) next = range.next;
    if (range.end > end) end = range.end;
  }
  final needed = '$next'.length;
  if (needed > digits) {
    return (
      'Your next invoice number is $next, so choose at least $needed digits.',
      null,
    );
  }
  if ('$end'.length > digits) {
    return (
      null,
      'Your saved range ends at $end. With $digits digits, you can issue only '
          'up to ${'9' * digits}.',
    );
  }
  return (null, null);
}
