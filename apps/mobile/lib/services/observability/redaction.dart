import 'package:mobile/core/constants/redacted_fields.dart';

/// Dart port of the shared redaction functions (MOB-4, P14):
/// `redaction.ts` (`isRedactedKey`, `sanitizeLogUrl`, `redact`),
/// `error-report-scrub.ts` (`sanitizeExportUrl`, `redactPersonalText`,
/// `sanitizeExportText`) and `analytics-scrub.ts` (`scrubEventProperties`).
/// Same names, same rules, so a mobile report carries what a web or backend
/// report would. Pure Dart: no SDK types, so every rule has a plain test.

String _normalizeKey(String key) =>
    key.toLowerCase().replaceAll(RegExp('[-_]'), '');

final Set<String> _deniedKeys = {
  for (final names in kRedactionClasses.values)
    for (final name in names) _normalizeKey(name),
};

final Set<String> _redactedParams = {
  for (final name in kRedactedQueryParams) name.toLowerCase(),
};

final RegExp _pathToken = RegExp(
  '(/(?:${kRedactedPathSegments.join('|')})/)[^/?#]+',
  caseSensitive: false,
);

/// True when [key] belongs to a redaction class (case, `-` and `_` ignored).
bool isRedactedKey(String key) => _deniedKeys.contains(_normalizeKey(key));

String _decodeName(String name) {
  try {
    return Uri.decodeComponent(name).trim().toLowerCase();
  } catch (_) {
    return name.trim().toLowerCase();
  }
}

/// Replaces credential query values and path tokens; untouched parameters
/// keep their exact encoding.
String sanitizeLogUrl(String url) {
  final queryStart = url.indexOf('?');
  final path = (queryStart == -1 ? url : url.substring(0, queryStart))
      .replaceAllMapped(_pathToken, (m) => '${m[1]}$kRedactedValue');
  if (queryStart == -1) return path;
  final query = url
      .substring(queryStart + 1)
      .split('&')
      .map((pair) {
        if (pair.isEmpty) return pair;
        final separator = pair.indexOf('=');
        final name = separator == -1 ? pair : pair.substring(0, separator);
        return _redactedParams.contains(_decodeName(name))
            ? '$name=$kRedactedValue'
            : pair;
      })
      .join('&');
  return '$path?$query';
}

/// A URL with path tokens redacted and any query string replaced.
String sanitizeExportUrl(String url) {
  final sanitized = sanitizeLogUrl(url);
  final queryStart = sanitized.indexOf('?');
  return queryStart == -1
      ? sanitized
      : '${sanitized.substring(0, queryStart)}?$kRedactedValue';
}

final RegExp _urlInText = RegExp(
  r'''(?:https?://[^\s"'<>]+|/[^\s"'<>]*\?[^\s"'<>]+)''',
);

/// A Philippine TIN as people write it: 123-456-789 or 123-456-789-000(00).
final RegExp _tinInText = RegExp(
  r'\b\d{3}[- ]?\d{3}[- ]?\d{3}(?:[- ]?\d{3,5})?\b',
);

final RegExp _emailInText = RegExp(
  r'[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9.-]+\.[A-Za-z]{2,}',
);

/// Text with TIN-shaped numbers and email addresses replaced.
String redactPersonalText(String text) => text
    .replaceAll(_tinInText, kRedactedValue)
    .replaceAll(_emailInText, kRedactedValue);

/// Free text (an error message) with URLs sanitized and SQL bind values,
/// TIN-shaped numbers and emails dropped.
String sanitizeExportText(String text) => redactPersonalText(
  text
      .replaceAll(
        RegExp(r'^params: .*$', multiLine: true),
        'params: $kRedactedValue',
      )
      .replaceAllMapped(_urlInText, (m) => sanitizeExportUrl(m[0]!)),
);

const int _maxDepth = 6;
const String _truncated = '[truncated]';
final RegExp _urlKey = RegExp(
  'url|href|referr?er|location|pathname',
  caseSensitive: false,
);

/// Deep copy with every redaction-class key replaced and URL values
/// sanitized. Past six levels an object becomes `[truncated]`.
Object? redact(Object? value, {int depth = 0, String? key}) {
  if (value is String) {
    return key != null && _urlKey.hasMatch(key) ? sanitizeLogUrl(value) : value;
  }
  if (value is! Map && value is! Iterable) return value;
  if (depth >= _maxDepth) return _truncated;
  if (value is Iterable) {
    return [for (final item in value) redact(item, depth: depth + 1)];
  }
  return <String, Object?>{
    for (final entry in (value as Map).entries)
      '${entry.key}': isRedactedKey('${entry.key}')
          ? kRedactedValue
          : redact(entry.value, depth: depth + 1, key: '${entry.key}'),
  };
}

/// A redacted copy of a string-keyed map.
Map<String, dynamic> redactMap(Map<String, dynamic> value) =>
    (redact(value) as Map<String, Object?>).cast<String, dynamic>();

final RegExp _analyticsDeniedKey = RegExp(
  'amount|total|subtotal|vat|tax|price|balance|discount|invoiceno'
  '|invoicenumber|receiptno|receiptnumber|documentno|documentnumber'
  '|seriesno|ornumber|sinumber',
  caseSensitive: false,
);
final RegExp _urlProperty = RegExp(
  'url|href|referr?er|pathname|location',
  caseSensitive: false,
);

Object? _scrubAnalyticsValue(String key, Object? value) {
  if (_analyticsDeniedKey.hasMatch(key.replaceAll(RegExp(r'[-_$\s]'), ''))) {
    return kRedactedValue;
  }
  if (value is String) {
    return redactPersonalText(
      _urlProperty.hasMatch(key) ? sanitizeLogUrl(value) : value,
    );
  }
  if (value is Iterable) {
    return [for (final item in value) _scrubAnalyticsValue('', item)];
  }
  if (value is Map) {
    return <String, Object?>{
      for (final entry in value.entries)
        '${entry.key}': _scrubAnalyticsValue('${entry.key}', entry.value),
    };
  }
  return value;
}

/// Analytics properties that may leave the device: every redaction-class key
/// replaced, money and document numbers replaced, URLs sanitized, and TINs
/// and emails removed from strings. Returns a copy.
Map<String, Object> scrubAnalyticsProperties(Map<String, Object> properties) {
  final scrubbed =
      _scrubAnalyticsValue('', redact(properties)) as Map<String, Object?>;
  return {
    for (final entry in scrubbed.entries)
      if (entry.value != null) entry.key: entry.value!,
  };
}
