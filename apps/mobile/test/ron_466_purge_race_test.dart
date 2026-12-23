// RON-466: a database opened while its user's data is being purged
// must not be left behind on a deleted file. Android deletes an open file, and
// SQLite then reads it but refuses every write, so the phone still said
// "Offline capture is ready" while no draft and no preparation could be saved.
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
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
  TestWidgetsFlutterBinding.ensureInitialized();

  late Directory root;
  late WorkspaceCacheStore store;

  WorkspaceCacheStore open() => WorkspaceCacheStore(
    root: () async => root,
    keys: SecureStorageService(),
    currentGeneration: () => 0,
    requireCipher: false,
  );

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    root = Directory.systemTemp.createTempSync('ron466-');
    store = open();
  });
  tearDown(() async {
    await store.close();
    if (root.existsSync()) root.deleteSync(recursive: true);
  });

  /// What a revoked session does: the user is purged while another part of
  /// the app (the workspace leaving, a late answer) asks for the database.
  Future<void> purgeWhileReading(Future<void> Function() purge) async {
    await store.write(_ctx, 'customers', ['before']);
    final purged = purge();
    final read = store.read(_ctx, 'customers').then((_) {}, onError: (_) {});
    await Future.wait([purged, read]);
  }

  Future<void> expectStillWritable() async {
    expect(await store.write(_ctx, 'customers', ['after']), isTrue);
    await store.close();
    store = open();
    expect(await store.read(_ctx, 'customers'), ['after']);
  }

  test('purging a user while their database is asked for leaves a database '
      'that can still save an offline draft', () async {
    await purgeWhileReading(() => store.purgeUser(_ctx.env, _ctx.userId));
    await expectStillWritable();

    final drafts = OfflineDraftStore(
      database: (context) => store.databaseFor(context.env, context.userId),
    );
    final uuid = newOperationUuid();
    final saved = await drafts.capture(
      _ctx,
      operationUuid: uuid,
      offReference: formatOfflineReference('2026-12-23T02:00:00.000Z', uuid),
      capturedAt: DateTime.utc(2026, 12, 23, 2),
      payloadJson: '{}',
    );
    expect(saved.status, 'captured');
  });
}
