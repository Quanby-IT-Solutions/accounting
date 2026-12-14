// STR-7: the store listing text fastlane uploads (android/fastlane/metadata,
// ios/fastlane/metadata). Each file stays within its store's limit and
// carries nothing that must not be published.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

const _play = 'android/fastlane/metadata/android/en-US';
const _apple = 'ios/fastlane/metadata/en-US';

/// Path and character limit (Google Play Console and App Store Connect).
const _limits = {
  '$_play/title.txt': 30,
  '$_play/short_description.txt': 80,
  '$_play/full_description.txt': 4000,
  '$_play/changelogs/default.txt': 500,
  '$_apple/name.txt': 30,
  '$_apple/subtitle.txt': 30,
  '$_apple/promotional_text.txt': 170,
  '$_apple/description.txt': 4000,
  '$_apple/keywords.txt': 100,
  '$_apple/release_notes.txt': 4000,
};

const _urls = [
  '$_apple/support_url.txt',
  '$_apple/marketing_url.txt',
  '$_apple/privacy_url.txt',
];

/// What fastlane sends: the file without its trailing newline.
String _text(String path) => File(path).readAsStringSync().trimRight();

Iterable<File> _metadataFiles() => [
  for (final root in ['android/fastlane/metadata', 'ios/fastlane/metadata'])
    ...Directory(root).listSync(recursive: true).whereType<File>(),
];

void main() {
  for (final MapEntry(key: path, value: limit) in _limits.entries) {
    test('$path is present, not empty and within $limit characters', () {
      final text = _text(path);
      expect(text, isNotEmpty);
      expect(text.runes.length, lessThanOrEqualTo(limit));
    });
  }

  test('the store name is invoices.ph on both stores (BRAND-1)', () {
    expect(_text('$_play/title.txt'), 'invoices.ph');
    expect(_text('$_apple/name.txt'), 'invoices.ph');
  });

  test('both stores show the same description', () {
    expect(
      _text('$_apple/description.txt'),
      _text('$_play/full_description.txt'),
    );
  });

  test('keywords are comma-separated, without empty entries', () {
    final keywords = _text('$_apple/keywords.txt').split(',');
    expect(keywords, everyElement(isNot(isEmpty)));
    expect(keywords, everyElement(predicate<String>((k) => k.trim() == k)));
    // Apple counts bytes.
    expect(
      _text('$_apple/keywords.txt').codeUnits.length,
      lessThanOrEqualTo(100),
    );
  });

  test('every listing URL is one https:// address', () {
    for (final path in _urls) {
      final uri = Uri.parse(_text(path));
      expect(uri.scheme, 'https', reason: path);
      expect(uri.host, isNotEmpty, reason: path);
      expect(_text(path), isNot(contains(RegExp(r'\s'))), reason: path);
    }
  });

  test('the copyright line names the year and the seller', () {
    expect(
      _text('ios/fastlane/metadata/copyright.txt'),
      matches(RegExp(r'^20\d\d \S.+$')),
    );
  });

  test('no file carries a note, a credential or a gated feature', () {
    for (final file in _metadataFiles()) {
      final text = file.readAsStringSync();
      expect(text, isNot(contains('TODO')), reason: file.path);
      // REL-1: the words of gated features never reach a listing either.
      expect(
        text,
        isNot(contains(RegExp('Record payment|Record collection'))),
        reason: file.path,
      );
      expect(
        text.toLowerCase(),
        isNot(contains(RegExp('password|passcode|api key|token'))),
        reason: file.path,
      );
    }
    // The App Review demo account is entered by hand, never committed.
    for (final root in ['android/fastlane', 'ios/fastlane']) {
      expect(
        Directory(root)
            .listSync(recursive: true)
            .where((entry) => entry.path.contains('review_information')),
        isEmpty,
        reason: root,
      );
    }
  });
}
