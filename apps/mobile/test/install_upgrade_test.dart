// REL-3 (guide §11, M20): upgrades keep drafts and caches; a reinstall or a
// new phone reads nothing of an earlier install and creates nothing.
import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/install_guard.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqlite3/sqlite3.dart';

const _ctx = CacheContext(
  env: 'http://10.0.2.2:3000/api',
  userId: 'u-rel3',
  companyId: 'c1',
  branch: '3',
  generation: 0,
);

/// A database file exactly as the released schema [version] left it.
Future<File> _released(int version) async {
  final dir = await Directory.systemTemp.createTemp('rel3-');
  addTearDown(() => dir.delete(recursive: true));
  final file = File('${dir.path}/cache.db');
  final sql = File('test/fixtures/local_db/v$version.sql').readAsStringSync();
  final raw = sqlite3.open(file.path);
  for (final statement in sql.split(';\n')) {
    final body = statement
        .split('\n')
        .where((line) => !line.startsWith('--'))
        .join('\n')
        .trim();
    if (body.isNotEmpty) raw.execute(body);
  }
  raw.dispose();
  return file;
}

Future<SharedPreferences> _preferences(Map<String, Object> values) async {
  SharedPreferences.setMockInitialValues(values);
  return SharedPreferences.getInstance();
}

Future<Directory> _emptyRoot() async {
  final dir = await Directory.systemTemp.createTemp('rel3-root-');
  addTearDown(() => dir.delete(recursive: true));
  return dir;
}

Map<String, String> _leftover() => {
  'auth_cookie': 'quanby-accounting.session_token=old-user',
  'local_db_key.abc': 'f' * 64,
  'workspace_purge.pending': '{}',
};

void main() {
  group('AC1: an upgrade keeps drafts and caches', () {
    test('a fixture exists for the schema version this build writes', () {
      final version = LocalDatabase(NativeDatabase.memory()).schemaVersion;
      expect(
        File('test/fixtures/local_db/v$version.sql').existsSync(),
        isTrue,
        reason:
            'a new schema version adds its fixture, so the next build can '
            'prove it upgrades from this one',
      );
    });

    test(
      'the released version 4 database opens on this build: migrations '
      'run, and the draft, cache, operation and snapshot rows are intact',
      () async {
        final file = await _released(4);
        final db = LocalDatabase(NativeDatabase(file));
        addTearDown(db.close);

        final drafts = await OfflineDraftStore(
          database: (_) async => db,
        ).toSync(_ctx);
        expect(drafts.single.offReference, 'OFF-20261201-REL3');
        expect(
          drafts.single.payloadHash,
          OperationRecordStore.hashOf(drafts.single.payloadJson),
          reason: 'the stored payload is byte for byte the captured one',
        );
        expect(await db.select(db.cacheEntries).get(), hasLength(1));
        final record = await OperationRecordStore(
          database: (_) async => db,
        ).find(_ctx, 'a1b2c3d4-0000-4000-8000-000000000001');
        expect(record?.state, 'pending');
        expect(await db.select(db.preparedSnapshots).get(), hasLength(1));
        final version = await db
            .customSelect('PRAGMA user_version')
            .getSingle();
        expect(version.read<int>('user_version'), db.schemaVersion);
      },
    );

    test('the install guard leaves an upgrade alone: no marker yet, but '
        'local data, so the session, keys and drafts stay', () async {
      FlutterSecureStorage.setMockInitialValues(_leftover());
      final storage = SecureStorageService();
      final root = await _emptyRoot();
      final db = File('${root.path}/workspace-cache/abc/cache.db')
        ..createSync(recursive: true);
      final start = await InstallGuard(
        preferences: await _preferences({}),
        clearSecureStorage: storage.clearAll,
        cacheRoot: () async => root,
      ).run();
      expect(start, InstallStart.upgraded);
      expect(await storage.readValue('local_db_key.abc'), 'f' * 64);
      expect(await storage.getCookie(), isNotNull);
      expect(db.existsSync(), isTrue);
    });
  });

  group('AC2: a reinstall reads nothing of the earlier install', () {
    test('a fresh install wipes what an uninstalled copy left in the '
        'Keychain (session, database keys), then marks the install', () async {
      FlutterSecureStorage.setMockInitialValues(_leftover());
      final storage = SecureStorageService();
      final preferences = await _preferences({});
      final guard = InstallGuard(
        preferences: preferences,
        clearSecureStorage: storage.clearAll,
        cacheRoot: _emptyRoot,
      );
      expect(await guard.run(), InstallStart.fresh);
      expect(await storage.getCookie(), isNull);
      expect(await storage.readValue('local_db_key.abc'), isNull);
      expect(preferences.getBool(InstallGuard.marker), isTrue);

      // Later launches keep what the user then stores.
      await storage.setCookie('quanby-accounting.session_token=new-user');
      expect(await guard.run(), InstallStart.known);
      expect(await storage.getCookie(), isNotNull);
    });

    test('Android backs up and transfers nothing: allowBackup off and every '
        'domain excluded from cloud backup and device transfer', () {
      final manifest = File(
        'android/app/src/main/AndroidManifest.xml',
      ).readAsStringSync();
      expect(manifest, contains('android:allowBackup="false"'));
      expect(manifest, contains('android:fullBackupContent="false"'));
      expect(
        manifest,
        contains('android:dataExtractionRules="@xml/data_extraction_rules"'),
      );
      final rules = File(
        'android/app/src/main/res-backup/xml/data_extraction_rules.xml',
      ).readAsStringSync();
      const domains = [
        'root',
        'file',
        'database',
        'sharedpref',
        'external',
        'device_root',
        'device_file',
        'device_database',
        'device_sharedpref',
      ];
      for (final section in ['cloud-backup', 'device-transfer']) {
        final body = RegExp(
          '<$section>(.*?)</$section>',
          dotAll: true,
        ).firstMatch(rules)!.group(1)!;
        for (final domain in domains) {
          expect(
            body,
            contains('<exclude domain="$domain" path="."/>'),
            reason: '$section excludes $domain',
          );
        }
        expect(body, isNot(contains('<include')));
      }
      // The backup folder holds only these rules: never a network security
      // config, which could allow cleartext (privacy_manifest_test).
      final files = Directory('android/app/src/main')
          .listSync(recursive: true)
          .whereType<File>()
          .map((f) => f.path.replaceAll(r'\', '/'))
          .toList();
      expect(
        files.where((p) => p.contains('network_security_config')),
        isEmpty,
      );
      expect(files.where((p) => p.contains('/res-backup/')), [
        'android/app/src/main/res-backup/xml/data_extraction_rules.xml',
      ]);
      expect(
        File('android/app/build.gradle.kts').readAsStringSync(),
        contains('"src/main/res-backup"'),
      );
    });

    test('nothing on the start-up path creates a terminal or a series: '
        'only the setup screens write them (M20)', () {
      const writers = {
        'lib/features/setup/data/pos_terminals.dart',
        'lib/features/setup/data/branch_registry.dart',
      };
      const startup = [
        'lib/main.dart',
        'lib/app.dart',
        'lib/core/widgets/startup_screen.dart',
        'lib/core/lifecycle/resume_revalidation.dart',
        'lib/features/auth/presentation/providers/auth_provider.dart',
        'lib/features/workspace/presentation/providers/workspace_provider.dart',
        'lib/services/storage/install_guard.dart',
      ];
      for (final path in startup) {
        final source = File(path).readAsStringSync();
        for (final writer in writers) {
          expect(
            source,
            isNot(contains(writer.split('/').last)),
            reason: '$path must not reach $writer',
          );
        }
        expect(source, isNot(contains('terminalSave')));
        expect(source, isNot(contains('branchSeriesSave')));
      }
    });
  });

  group('AC3: a new phone', () {
    test('starts empty: no session, no keys, no drafts; the user signs in '
        'and reads their data from the server', () async {
      FlutterSecureStorage.setMockInitialValues({});
      final storage = SecureStorageService();
      final root = await _emptyRoot();
      final start = await InstallGuard(
        preferences: await _preferences({}),
        clearSecureStorage: storage.clearAll,
        cacheRoot: () async => root,
      ).run();
      expect(start, InstallStart.fresh);
      expect(await storage.getCookie(), isNull);
      expect(Directory('${root.path}/workspace-cache').existsSync(), isFalse);
    });
  });
}
