import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// MOB-3 release hardening, ported from the template's privacy manifest test
/// and adapted to what accounting collects. These failures are invisible
/// locally and surface only as a store rejection or a VAPT finding.
void main() {
  String read(String p) => File(p).readAsStringSync();

  const manifestPath = 'ios/Runner/PrivacyInfo.xcprivacy';

  /// The `<true/>` or `<false/>` after each collected type's Linked key.
  Map<String, bool> linkedByType(String manifest) => {
    for (final match in RegExp(
      r'<string>(NSPrivacyCollectedDataType[A-Za-z]+)</string>\s*'
      r'<key>NSPrivacyCollectedDataTypeLinked</key>\s*<(true|false)/>',
    ).allMatches(manifest))
      match.group(1)!: match.group(2) == 'true',
  };

  group('iOS privacy manifest', () {
    test('is bundled into the Runner target, not just present on disk', () {
      expect(File(manifestPath).existsSync(), isTrue);
      expect(
        RegExp(
          r'PrivacyInfo\.xcprivacy in Resources',
        ).allMatches(read('ios/Runner.xcodeproj/project.pbxproj')).length,
        2,
        reason:
            'PrivacyInfo.xcprivacy must appear in both PBXBuildFile and the '
            "Runner target's PBXResourcesBuildPhase",
      );
    });

    test('declares no tracking and no tracking domains', () {
      final manifest = read(manifestPath);
      expect(
        manifest,
        contains(RegExp(r'<key>NSPrivacyTracking</key>\s*<false/>')),
      );
      expect(
        manifest,
        contains(RegExp(r'<key>NSPrivacyTrackingDomains</key>\s*<array/>')),
      );
    });

    test('declares exactly the data types the app collects', () {
      // Sign-in sends an email; PostHog gets a hashed user id and usage
      // events; Sentry gets crash and diagnostic data with no user. The Account
      // screen sends the user's own details, photo and signature (ACC-6).
      // Enabling session replay, tracing or a new SDK changes this list and
      // the store questionnaire with it.
      expect(linkedByType(read(manifestPath)).keys.toSet(), {
        'NSPrivacyCollectedDataTypeEmailAddress',
        'NSPrivacyCollectedDataTypeName',
        'NSPrivacyCollectedDataTypePhoneNumber',
        'NSPrivacyCollectedDataTypePhysicalAddress',
        'NSPrivacyCollectedDataTypePhotosorVideos',
        'NSPrivacyCollectedDataTypeOtherDataTypes',
        'NSPrivacyCollectedDataTypeUserID',
        'NSPrivacyCollectedDataTypeCrashData',
        'NSPrivacyCollectedDataTypePerformanceData',
        'NSPrivacyCollectedDataTypeOtherDiagnosticData',
        'NSPrivacyCollectedDataTypeProductInteraction',
        'NSPrivacyCollectedDataTypeOtherUsageData',
      });
    });

    test('links only what reaches a sink with an account identifier', () {
      // Sentry events carry no user (scrubSentryEvent), so crash data is not
      // linked. PostHog identifies with a hashed user id, so usage is linked.
      expect(linkedByType(read(manifestPath)), {
        'NSPrivacyCollectedDataTypeEmailAddress': true,
        'NSPrivacyCollectedDataTypeName': true,
        'NSPrivacyCollectedDataTypePhoneNumber': true,
        'NSPrivacyCollectedDataTypePhysicalAddress': true,
        'NSPrivacyCollectedDataTypePhotosorVideos': true,
        'NSPrivacyCollectedDataTypeOtherDataTypes': true,
        'NSPrivacyCollectedDataTypeUserID': true,
        'NSPrivacyCollectedDataTypeCrashData': false,
        'NSPrivacyCollectedDataTypePerformanceData': false,
        'NSPrivacyCollectedDataTypeOtherDiagnosticData': false,
        'NSPrivacyCollectedDataTypeProductInteraction': true,
        'NSPrivacyCollectedDataTypeOtherUsageData': true,
      });
      final scrub = read('lib/services/observability/sentry_scrub.dart');
      expect(scrub, contains('event.user = null;'));
    });

    test('declares UserDefaults with the app-exclusive reason', () {
      expect(
        read(manifestPath),
        contains(
          RegExp(
            r'<string>NSPrivacyAccessedAPICategoryUserDefaults</string>\s*'
            r'<key>NSPrivacyAccessedAPITypeReasons</key>\s*<array>\s*'
            r'<string>CA92\.1</string>',
          ),
        ),
      );
    });

    test("uses only reason codes from Apple's closed lists", () {
      const allowed = <String, Set<String>>{
        'NSPrivacyAccessedAPICategoryUserDefaults': {
          'CA92.1',
          '1C8F.1',
          'C56D.1',
          'AC6B.1',
        },
        'NSPrivacyAccessedAPICategoryFileTimestamp': {
          'DDA9.1',
          'C617.1',
          '3B52.1',
          '0A2A.1',
        },
        'NSPrivacyAccessedAPICategorySystemBootTime': {
          '35F9.1',
          '8FFB.1',
          '3D61.1',
        },
        'NSPrivacyAccessedAPICategoryDiskSpace': {
          'E174.1',
          '85F4.1',
          '7D9E.1',
          'B728.1',
        },
        'NSPrivacyAccessedAPICategoryActiveKeyboards': {'3EC4.1', '54BD.1'},
      };
      final blocks = RegExp(
        r'<string>(NSPrivacyAccessedAPICategory[A-Za-z]+)</string>\s*'
        r'<key>NSPrivacyAccessedAPITypeReasons</key>\s*<array>(.*?)</array>',
        dotAll: true,
      ).allMatches(read(manifestPath));
      expect(blocks, isNotEmpty);
      for (final block in blocks) {
        final category = block.group(1)!;
        expect(allowed.keys, contains(category));
        for (final code in RegExp(
          r'<string>([^<]+)</string>',
        ).allMatches(block.group(2)!).map((m) => m.group(1)!)) {
          expect(allowed[category], contains(code), reason: category);
        }
      }
    });

    test('stays in step with the privacy-relevant SDK options', () {
      // Each option, once flipped on, collects something the manifest does
      // not admit to: the IP address, screen content or rendered text.
      final main = read('lib/main.dart');
      expect(main, contains('..sendDefaultPii = false'));
      expect(main, contains('..attachScreenshot = false'));
      expect(main, contains('..attachViewHierarchy = false'));
      expect(main, contains('..tracesSampleRate = 0.0'));
      expect(
        read('lib/services/analytics/analytics_service.dart'),
        contains('..sessionReplay = false'),
      );
    });
  });

  group('transport security', () {
    test('iOS allows HTTPS only (no ATS exception)', () {
      final plist = read('ios/Runner/Info.plist');
      expect(plist, isNot(contains('NSAllowsArbitraryLoads')));
      expect(plist, isNot(contains('NSExceptionDomains')));
      expect(plist, isNot(contains('NSAllowsArbitraryLoadsInWebContent')));
    });

    test('Android denies cleartext outside debug builds', () {
      expect(
        read('android/app/src/main/AndroidManifest.xml'),
        contains('android:usesCleartextTraffic="false"'),
      );
      for (final variant in ['profile', 'release']) {
        final file = File('android/app/src/$variant/AndroidManifest.xml');
        if (file.existsSync()) {
          expect(
            file.readAsStringSync(),
            isNot(contains('usesCleartextTraffic="true"')),
            reason: variant,
          );
        }
      }
      expect(Directory('android/app/src/main/res/xml').existsSync(), isFalse);
    });
  });

  group('release build', () {
    test(
      'CI builds an obfuscated APK with split debug info and inspects it',
      () {
        final workflow = read('../../.github/workflows/mobile.yml');
        expect(workflow, contains('flutter build apk --release'));
        expect(workflow, contains('--obfuscate --split-debug-info='));
        expect(workflow, contains('bash scripts/check-apk-assets.sh'));
        expect(workflow, contains('usesCleartextTraffic'));
      },
    );

    test('the APK check rejects env files, key material and symbols', () {
      final script = read('../../scripts/check-apk-assets.sh');
      for (final pattern in [
        r'\.env',
        r'.*\.jks',
        r'key\.properties',
        r'.*\.symbols',
        r'.*\.map\.json',
      ]) {
        expect(script, contains(pattern));
      }
    });

    test('release builds use the store ID; debug builds add .dev', () {
      // MOB-3. The store ID can never change after the first store upload.
      final gradle = read('android/app/build.gradle.kts');
      expect(gradle, contains('applicationId = "com.quanby.einvoicing"'));
      expect(gradle, contains('applicationIdSuffix = ".dev"'));
      // One Runner bundle ID per configuration, in the order Xcode lists
      // them: Profile and Release ship, Debug is the development app.
      final pbxproj = read('ios/Runner.xcodeproj/project.pbxproj');
      final runner = RegExp(
        r'PRODUCT_BUNDLE_IDENTIFIER = (com\.quanby\.einvoicing(?:\.dev)?);'
        r'[\s\S]*?name = (\w+);',
      ).allMatches(pbxproj);
      expect(
        {for (final m in runner) m.group(2): m.group(1)},
        {
          'Profile': 'com.quanby.einvoicing',
          'Debug': 'com.quanby.einvoicing.dev',
          'Release': 'com.quanby.einvoicing',
        },
      );
    });

    test('symbols and obfuscation maps are never committed', () {
      final ignore = read('.gitignore');
      expect(ignore, contains('app.*.symbols'));
      expect(ignore, contains('app.*.map.json'));
      expect(ignore, contains('/build/'));
    });

    test('no .env asset is bundled', () {
      // A comment explains why; no asset entry may name it.
      expect(
        read('pubspec.yaml'),
        isNot(contains(RegExp(r'^\s*-\s*\S*\.env', multiLine: true))),
      );
    });
  });
}
