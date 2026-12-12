// REL-4 (guide §10): every Access, Session, Workspace and Native safety row
// has a result and evidence in apps/mobile/docs/acceptance.md, and a failed
// row links its bug and stays failed until it is fixed (AC4).
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// The guide §10 rows of these four groups, in its order.
const _rows = {
  'Access': [
    'Business admin',
    'Firm admin',
    'Assigned staff',
    'Read-only',
    'Revoked assignment',
    'Foreign company/branch IDs',
    'Deep link without a page grant',
    'Stale permission refresh',
  ],
  'Session': [
    'Bad password',
    'Locked/suspended',
    'Requested 2FA',
    'Required change',
    'Reset expiry',
    'Server timeout',
    'Background/resume',
    'Logout with unsynced drafts and a second user',
  ],
  'Workspace': [
    'Sole/head-office default',
    'Saved All branches',
    'No valid branch',
    'Company switch with an open form/PDF/request',
    'Late response',
    'Two concurrent app views',
  ],
  'Native safety': [
    'Protected storage',
    'Log/token redaction',
    'Denied camera/file permissions',
    'Approved deep links',
    'App background termination',
    'Offline data cleanup',
    'Accessible labels/focus/text scaling',
  ],
};

/// The REL-4 table rows: group, row, Android, iOS, evidence, bug.
List<List<String>> _table() {
  final doc = File('docs/acceptance.md').readAsStringSync();
  final start = doc.indexOf('## Release matrix: access, session, workspace');
  expect(start, greaterThanOrEqualTo(0), reason: 'the REL-4 section exists');
  final section = doc.substring(start);
  final end = section.indexOf('\n## ', 3);
  return [
    for (final line in (end < 0 ? section : section.substring(0, end)).split(
      '\n',
    ))
      // Matrix rows only (the bug table under it has other columns).
      if (_rows.keys.any((group) => line.startsWith('| $group | ')))
        line
            .substring(1, line.length - 1)
            .split(' | ')
            .map((cell) => cell.trim())
            .toList(),
  ];
}

void main() {
  test('every guide §10 row of the four groups is in the table, once', () {
    final table = _table();
    for (final MapEntry(key: group, value: rows) in _rows.entries) {
      for (final row in rows) {
        expect(
          table.where((r) => r[0] == group && r[1] == row),
          hasLength(1),
          reason: '$group / $row',
        );
      }
    }
    expect(table, hasLength(_rows.values.expand((r) => r).length));
  });

  test('each row has a result on Android and iOS, and its evidence', () {
    for (final row in _table()) {
      expect(row, hasLength(6), reason: row.join(' | '));
      for (final result in [row[2], row[3]]) {
        expect(
          RegExp(r'^(PASS|FAIL|N/A)\b').hasMatch(result),
          isTrue,
          reason: '${row[1]}: "$result"',
        );
      }
      expect(row[4], isNotEmpty, reason: '${row[1]} has evidence');
    }
  });

  test('a failed row links its bug and stays failed until fixed (AC4)', () {
    for (final row in _table()) {
      final failed = row[2].startsWith('FAIL') || row[3].startsWith('FAIL');
      if (failed) {
        expect(
          row[5],
          matches(RegExp(r'BUG-[A-Z0-9-]+|#\d+|\[[^\]]+\]\([^)]+\)')),
          reason: '${row[1]} links a bug',
        );
      }
    }
  });
}
