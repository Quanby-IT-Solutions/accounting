import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/constants/redacted_fields.dart';
import 'package:mobile/services/analytics/analytics_service.dart';
import 'package:mobile/services/observability/redaction.dart';

/// The Dart redaction port gives the same answers as `packages/observability`
/// (MOB-4, P14). Expected values were produced by running the TypeScript
/// functions on the same inputs.
void main() {
  group('parity with packages/observability', () {
    final root = Directory('../../packages/observability/src');

    test('the redaction classes match redaction-manifest.json, in order', () {
      final manifest =
          jsonDecode(
                File('${root.path}/redaction-manifest.json').readAsStringSync(),
              )
              as Map<String, dynamic>;
      final classes = (manifest['classes'] as Map<String, dynamic>).map(
        (name, fields) => MapEntry(name, List<String>.from(fields as List)),
      );
      expect(classes.keys.toList(), kRedactionClasses.keys.toList());
      for (final name in classes.keys) {
        expect(kRedactionClasses[name], classes[name], reason: name);
      }
      expect(manifest['replacement'], kRedactedValue);
    });

    List<String> tsArray(String source, String name) {
      final match = RegExp(
        'export const $name = \\[([^\\]]*)\\]',
      ).firstMatch(source);
      expect(match, isNotNull, reason: name);
      return RegExp(
        r'"([^"]+)"',
      ).allMatches(match![1]!).map((m) => m[1]!).toList();
    }

    test('query parameters and path segments match redaction.ts', () {
      final source = File('${root.path}/redaction.ts').readAsStringSync();
      expect(kRedactedQueryParams, tsArray(source, 'REDACTED_QUERY_PARAMS'));
      expect(kRedactedPathSegments, tsArray(source, 'REDACTED_PATH_SEGMENTS'));
    });
  });

  group('same answers as the TypeScript functions', () {
    test('sanitizeLogUrl', () {
      expect(
        sanitizeLogUrl(
          'https://x.test/api/v1/einvoice/buyer/abc123?token=t1&page=2&Email=a%40b.c',
        ),
        'https://x.test/api/v1/einvoice/buyer/[redacted]?token=[redacted]&page=2&Email=[redacted]',
      );
    });

    test('sanitizeExportUrl', () {
      expect(
        sanitizeExportUrl('/buyer-invoice/tok9?x=1'),
        '/buyer-invoice/[redacted]?[redacted]',
      );
    });

    test('redactPersonalText', () {
      expect(
        redactPersonalText('TIN 123-456-789-000 mail juan@example.ph ok 12345'),
        'TIN [redacted] mail [redacted] ok 12345',
      );
    });

    test('sanitizeExportText', () {
      expect(
        sanitizeExportText(
          'failed GET https://h.test/reset-password/zzz?token=a for x@y.co\n'
          'params: 1,secret',
        ),
        'failed GET https://h.test/reset-password/[redacted]?[redacted] for '
        '[redacted]\nparams: [redacted]',
      );
    });

    test('redact', () {
      expect(
        redact({
          'sessionToken': 's',
          'Set_Cookie': 'c',
          'nested': {
            'buyerTin': '1',
            'pdfUrl': 'u',
            'url': '/a?code=1',
            'ok': 1,
          },
          'list': [
            {'email': 'e'},
          ],
        }),
        {
          'sessionToken': '[redacted]',
          'Set_Cookie': '[redacted]',
          'nested': {
            'buyerTin': '[redacted]',
            'pdfUrl': '[redacted]',
            'url': '/a?code=[redacted]',
            'ok': 1,
          },
          'list': [
            {'email': '[redacted]'},
          ],
        },
      );
    });

    test('redact truncates past six levels', () {
      Object nest(int depth) => depth == 0 ? 'leaf' : {'a': nest(depth - 1)};
      final result = redact(nest(8));
      expect(jsonEncode(result), contains('[truncated]'));
      expect(jsonEncode(result), isNot(contains('leaf')));
    });

    test('scrubAnalyticsProperties (scrubEventProperties)', () {
      expect(
        scrubAnalyticsProperties({
          'screen': '/home',
          'totalAmount': '100.00',
          'invoiceNo': 'SI-1',
          'note': 'call 123 456 789',
          r'$current_url': 'https://h/buyer/tok?state=s',
          'nested': {'vatAmount': '12', 'email': 'q'},
        }),
        {
          'screen': '/home',
          'totalAmount': '[redacted]',
          'invoiceNo': '[redacted]',
          'note': 'call [redacted]',
          r'$current_url': 'https://h/buyer/[redacted]?state=[redacted]',
          'nested': {'vatAmount': '[redacted]', 'email': '[redacted]'},
        },
      );
    });

    test('hashAnalyticsId matches the backend and web hash', () {
      expect(hashAnalyticsId('user', 'u1'), 'a302456339c5713f213119e5ca0cfa3f');
    });
  });
}
