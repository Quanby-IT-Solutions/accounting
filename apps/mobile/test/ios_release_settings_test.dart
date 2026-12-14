// STR-4: iOS release settings that App Store Connect reads from every build.
//
// D-8 (owner, 2026-12-14): the app uses only HTTPS, the operating system's
// encryption and SQLCipher for its own local database, so it declares no
// non-exempt encryption and uploads skip the export compliance question.
// D-3 (owner, 2026-12-14): iPhone only for the first release, so no iPad
// screenshots or iPad review.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

String _read(String path) => File(path).readAsStringSync();

/// The value of [key] in a plist: the element right after its `<key>`.
String? _plistValue(String plist, String key) {
  final match = RegExp(
    '<key>${RegExp.escape(key)}</key>\\s*(<[^>]+/>|<(\\w+)>[\\s\\S]*?</\\2>)',
  ).firstMatch(plist);
  return match?.group(1);
}

void main() {
  final plist = _read('ios/Runner/Info.plist');
  final project = _read('ios/Runner.xcodeproj/project.pbxproj');

  test('the app declares no non-exempt encryption (D-8)', () {
    expect(_plistValue(plist, 'ITSAppUsesNonExemptEncryption'), '<false/>');
    expect(
      RegExp('<key>ITSAppUsesNonExemptEncryption</key>').allMatches(plist),
      hasLength(1),
    );
  });

  test('the app is for iPhone only (D-3)', () {
    final families = RegExp(
      r'TARGETED_DEVICE_FAMILY = ("?[^;"]*"?);',
    ).allMatches(project).map((match) => match.group(1)).toList();
    // The project's Debug, Release and Profile configurations, which the
    // Runner target inherits.
    expect(families, hasLength(3));
    expect(families, everyElement('1'));
    expect(project, isNot(contains('TARGETED_DEVICE_FAMILY = "1,2"')));
    expect(plist, isNot(contains('UISupportedInterfaceOrientations~ipad')));
  });

  test('the Runner target does not override the device family', () {
    // A per-target value would win over the project's and could bring the
    // iPad back. Every occurrence is one of the three project-level ones.
    final blocks = RegExp(
      r'isa = XCBuildConfiguration;[\s\S]*?name = (\w+);',
    ).allMatches(project).map((match) => match.group(0)!).toList();
    final withFamily = blocks
        .where((block) => block.contains('TARGETED_DEVICE_FAMILY'))
        .toList();
    expect(withFamily, hasLength(3));
    for (final block in withFamily) {
      expect(block, isNot(contains('PRODUCT_BUNDLE_IDENTIFIER')));
    }
  });
}
