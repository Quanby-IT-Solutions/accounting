// FND-5. The server-produced calculation golden fixtures
// (packages/contracts/fixtures/calculation/, written by
// `pnpm --filter @repo/backend fixtures:calculation`). The app shows server
// results and never calculates authoritative amounts (P05); these tests prove
// that its decimal display reproduces every amount exactly as the web shows
// it, and that every guide §6 category is covered.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/format/money.dart';

/// The guide §6 categories (docs/mobile-app-implementation-handoff.md §6).
const guideCategories = {
  'vat_inclusive',
  'vat_exclusive',
  'vat_exempt_zero_rated',
  'non_vat_split',
  'mixed_treatment',
  'ordinary_discounts',
  'statutory_benefits',
  'cwt',
  'partial_collections',
  'returns_price_credits',
  'refund_settlements',
  'zero_rounding_edges',
  'rejected_legacy_facts',
};

final _money = RegExp(r'^-?\d+\.\d{2}$');
final _notMoney = RegExp(r'(^quantity|Quantity$|Rate$|^rate$)');

Directory get fixtureDir {
  // `flutter test` runs from apps/mobile; the fixtures live in the shared
  // contracts package.
  final dir = Directory('../../packages/contracts/fixtures/calculation');
  if (!dir.existsSync()) {
    fail('Calculation fixtures not found at ${dir.absolute.path}');
  }
  return dir;
}

Map<String, Object?> readJson(String name) =>
    jsonDecode(File('${fixtureDir.path}/$name').readAsStringSync())
        as Map<String, Object?>;

/// Every money string under [value], by the generator's path syntax
/// (`invoice.netAmount`, `lines[0].vatAmount`).
Map<String, String> moneyPaths(Object? value, [String prefix = '']) {
  final out = <String, String>{};
  if (value is List) {
    for (var i = 0; i < value.length; i++) {
      out.addAll(moneyPaths(value[i], '$prefix[$i]'));
    }
  } else if (value is Map) {
    for (final entry in value.entries) {
      final key = entry.key as String;
      final at = prefix.isEmpty ? key : '$prefix.$key';
      final item = entry.value;
      if (item is String && _money.hasMatch(item) && !_notMoney.hasMatch(key)) {
        out[at] = item;
      } else {
        out.addAll(moneyPaths(item, at));
      }
    }
  }
  return out;
}

/// Every number in the server output must have arrived as a string: a JSON
/// number for money would already have lost exactness (P05).
List<String> numericMoney(Object? value, [String prefix = '']) {
  final out = <String>[];
  if (value is List) {
    for (var i = 0; i < value.length; i++) {
      out.addAll(numericMoney(value[i], '$prefix[$i]'));
    }
  } else if (value is Map) {
    for (final entry in value.entries) {
      final at = prefix.isEmpty ? '${entry.key}' : '$prefix.${entry.key}';
      if (entry.value is double) out.add(at);
      out.addAll(numericMoney(entry.value, at));
    }
  }
  return out;
}

void main() {
  final manifest = readJson('manifest.json');
  final categories = (manifest['categories'] as List)
      .cast<Map<String, Object?>>();
  final files = {
    for (final category in categories)
      category['id'] as String: readJson(category['file'] as String),
  };
  final cases = [
    for (final file in files.values)
      ...(file['cases'] as List).cast<Map<String, Object?>>(),
  ];

  group('coverage (AC4)', () {
    test('every guide §6 category is in the manifest, and nothing else', () {
      expect(files.keys.toSet(), guideCategories);
    });

    test('every category has at least one server-produced case', () {
      for (final category in categories) {
        final id = category['id'] as String;
        final own = (files[id]!['cases'] as List);
        expect(own, isNotEmpty, reason: id);
        expect(category['cases'], own.length, reason: id);
      }
    });

    test('only partial collections is pending, owned by COL-1 (PRD D1)', () {
      final pending = categories.where((c) => c['status'] == 'pending');
      expect(pending.map((c) => c['id']), ['partial_collections']);
      final detail = pending.single['pending'] as Map;
      expect(detail['owner'], 'COL-1');
      expect(detail['gate'], 'PRD D1');
      for (final category in categories.where(
        (c) => c['status'] != 'pending',
      )) {
        expect(category['status'], 'covered', reason: '${category['id']}');
      }
    });

    test('rejected ambiguous legacy facts are all error cases', () {
      final legacy = (files['rejected_legacy_facts']!['cases'] as List)
          .cast<Map<String, Object?>>();
      expect(legacy.length, greaterThanOrEqualTo(3));
      expect(legacy.every((c) => c['error'] == true), isTrue);
    });

    test('case ids are unique', () {
      final ids = cases.map((c) => c['id']).toList();
      expect(ids.toSet().length, ids.length);
    });
  });

  group('display parity (AC2)', () {
    for (final item in cases.where((c) => c['error'] != true)) {
      final id = item['id'] as String;
      test('$id: formatMoney reproduces every expected display string', () {
        final expected = item['expected'];
        final display = (item['display'] as Map).cast<String, String>();
        final amounts = moneyPaths(expected);
        expect(amounts, isNotEmpty);
        // Every amount has a display string, and every display string is
        // backed by an amount.
        expect(display.keys.toSet(), amounts.keys.toSet());
        for (final entry in amounts.entries) {
          expect(isDecimalString(entry.value), isTrue, reason: entry.key);
          expect(
            formatMoney(entry.value),
            display[entry.key],
            reason: '$id ${entry.key}',
          );
        }
        expect(numericMoney(expected), isEmpty);
      });
    }
  });

  group('refusals', () {
    for (final item in cases.where((c) => c['error'] == true)) {
      final id = item['id'] as String;
      test('$id: refused by the server with a message, and no amounts', () {
        final error = item['refused'] as Map;
        expect(error['status'], inInclusiveRange(400, 499));
        expect(error['message'], isA<String>());
        expect((error['message'] as String).trim(), isNotEmpty);
        expect(item.containsKey('expected'), isFalse);
        expect(item.containsKey('display'), isFalse);
      });
    }
  });
}
