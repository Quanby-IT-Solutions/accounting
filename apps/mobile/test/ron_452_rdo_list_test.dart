import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/setup/presentation/screens/company_profile_screen.dart';

// RON-452: the RDO dropdown mirrors the web's `RDO_OFFICES` (web f12b34ac).
void main() {
  test('the RDO list equals the web file entry for entry', () {
    final web = File(
      '../web/app/(site)/(workspace)/accounting/company-profile/page.tsx',
    );
    if (!web.existsSync()) {
      markTestSkipped('web source is not beside the mobile app');
      return;
    }
    final source = web.readAsStringSync();
    final start = source.indexOf('const RDO_OFFICES');
    final end = source.indexOf('}', start);
    final block = source.substring(source.indexOf('{', start), end);
    final entry = RegExp(r'"([0-9A-Z]{3,4})":\s*"([^"]*)"');
    final expected = <String, String>{
      for (final m in entry.allMatches(block)) m.group(1)!: m.group(2)!,
    };
    expect(expected.length, greaterThan(100));
    expect(rdoOffices, expected);
    expect(rdoOffices.keys.toList(), expected.keys.toList());
  });

  test('the dropdown shows "code – office"', () {
    final (value, label) = rdoChoices.first;
    expect(value, '001');
    expect(label, '001 \u2013 Laoag City, Ilocos Norte');
  });
}
