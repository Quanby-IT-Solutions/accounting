// RON-466, RON-467: the encrypted local databases and the phone's device ID
// and number ledger live in the Application Support directory, which Android
// does not clear when storage is low, unlike the cache directory earlier
// builds used.
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

const _ctx = CacheContext(
  env: 'http://10.0.2.2:3000/api',
  userId: 'u1',
  companyId: 'north',
  branch: '1',
  generation: 0,
);

void main() {
  late Directory base;
  late Directory cache;
  late Directory support;

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    base = Directory.systemTemp.createTempSync('ron466-location-');
    cache = Directory('${base.path}/cache')..createSync();
    support = Directory('${base.path}/support')..createSync();
  });
  tearDown(() {
    if (base.existsSync()) base.deleteSync(recursive: true);
  });

  void write(Directory dir, String relative, String text) {
    final file = File('${dir.path}/$relative');
    file.parent.createSync(recursive: true);
    file.writeAsStringSync(text);
  }

  String read(Directory dir, String relative) =>
      File('${dir.path}/$relative').readAsStringSync();

  test('workspace-cache and offline-numbers move from the cache directory '
      'to Application Support', () async {
    write(cache, 'workspace-cache/abc/cache.db', 'db');
    write(cache, 'workspace-cache/abc/pdf/x/doc.pdf', 'pdf');
    write(cache, 'offline-numbers/device-id', 'dev-old');
    write(cache, 'other/keep.txt', 'keep');

    await moveLocalDataFromCache(cache, support);

    expect(read(support, 'workspace-cache/abc/cache.db'), 'db');
    expect(read(support, 'workspace-cache/abc/pdf/x/doc.pdf'), 'pdf');
    expect(read(support, 'offline-numbers/device-id'), 'dev-old');
    expect(Directory('${cache.path}/workspace-cache').existsSync(), isFalse);
    expect(Directory('${cache.path}/offline-numbers').existsSync(), isFalse);
    // Anything else in the cache directory stays there.
    expect(read(cache, 'other/keep.txt'), 'keep');

    // Running again changes nothing.
    await moveLocalDataFromCache(cache, support);
    expect(read(support, 'offline-numbers/device-id'), 'dev-old');
  });

  test(
    'a folder already in Application Support is never overwritten',
    () async {
      write(cache, 'workspace-cache/abc/cache.db', 'old');
      write(cache, 'offline-numbers/device-id', 'dev-old');
      write(support, 'workspace-cache/abc/cache.db', 'new');

      await moveLocalDataFromCache(cache, support);

      expect(read(support, 'workspace-cache/abc/cache.db'), 'new');
      expect(read(cache, 'workspace-cache/abc/cache.db'), 'old');
      // The folder that is missing in Application Support still moves.
      expect(read(support, 'offline-numbers/device-id'), 'dev-old');
    },
  );

  test('nothing to move is not an error', () async {
    await moveLocalDataFromCache(
      Directory('${base.path}/missing-cache'),
      support,
    );
    await moveLocalDataFromCache(support, support);
    expect(support.listSync(), isEmpty);
  });

  test('after the cache directory is cleared, the database is still '
      'writable and the device ID is unchanged', () async {
    // An earlier build's data in the cache directory.
    final old = WorkspaceCacheStore(
      root: () async => cache,
      keys: SecureStorageService(),
      currentGeneration: () => 0,
      requireCipher: false,
    );
    expect(await old.write(_ctx, 'customers', ['before']), isTrue);
    final oldId = await OfflineNumberLedger(
      directory: old.offlineNumbersDirectory,
    ).deviceId();
    await old.close();

    await moveLocalDataFromCache(cache, support);

    // Android clears the cache directory under storage pressure.
    cache.deleteSync(recursive: true);

    final store = WorkspaceCacheStore(
      root: () async => support,
      keys: SecureStorageService(),
      currentGeneration: () => 0,
      requireCipher: false,
    );
    addTearDown(store.close);
    expect(await store.read(_ctx, 'customers'), ['before']);
    expect(await store.write(_ctx, 'customers', ['after']), isTrue);
    await store.close();

    final reopened = WorkspaceCacheStore(
      root: () async => support,
      keys: SecureStorageService(),
      currentGeneration: () => 0,
      requireCipher: false,
    );
    addTearDown(reopened.close);
    expect(await reopened.read(_ctx, 'customers'), ['after']);
    final id = await OfflineNumberLedger(
      directory: reopened.offlineNumbersDirectory,
      newDeviceId: () => 'dev-should-not-be-created',
    ).deviceId();
    expect(id, oldId);
  });

  test('the local data root is the Application Support directory', () {
    final source = File(
      'lib/services/local_db/workspace_cache.dart',
    ).readAsStringSync();
    final open = source.substring(source.indexOf('_openLocalDataRoot() async'));
    expect(open, contains('await getApplicationSupportDirectory()'));
    expect(
      File('lib/main.dart').readAsStringSync(),
      contains('root: appCacheRoot'),
    );
  });
}
