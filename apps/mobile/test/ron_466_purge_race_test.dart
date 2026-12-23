// RON-466, RON-467: a database opened while its user's data is being purged
// must not be left behind on a deleted file. Android deletes an open file, and
// SQLite then reads it but refuses every write, so the phone still said
// "Offline capture is ready" while no draft and no preparation could be saved.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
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

  /// While set, a purge waits here before it touches the files, so that what
  /// else asks for the database does so in the middle of it, every time.
  Future<void>? midPurge;

  WorkspaceCacheStore open() => WorkspaceCacheStore(
    root: () async {
      if (StackTrace.current.toString().contains('.purgeUser') ||
          StackTrace.current.toString().contains('._deleteUser')) {
        await midPurge;
      }
      return root;
    },
    keys: SecureStorageService(),
    currentGeneration: () => 0,
    requireCipher: false,
  );

  setUp(() {
    midPurge = null;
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
    final gate = Completer<void>();
    midPurge = gate.future;
    final purged = purge();
    final read = store.read(_ctx, 'customers').then((_) {}, onError: (_) {});
    // The read finishes in the middle of the purge, unless it has to wait
    // for the purge to end.
    await read.timeout(const Duration(seconds: 2), onTimeout: () {});
    gate.complete();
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

  // RON-467: "Prepare again" wrote nothing, so the old expiry stayed.
  test('after a revoked session purged the user, the phone can still '
      'be prepared again', () async {
    await purgeWhileReading(() => store.purgeUser(_ctx.env, _ctx.userId));

    final snapshots = PreparedSnapshotStore(
      database: (context) => store.databaseFor(context.env, context.userId),
    );
    Future<int> prepare() async {
      final body = {
        'userId': _ctx.userId,
        'companyId': _ctx.companyId,
        'branchId': 1,
        'allowedRoutes': ['/accounting/sales-invoice'],
        'expiresAt': DateTime.now()
            .toUtc()
            .add(const Duration(hours: 24))
            .toIso8601String(),
        'lastInvoiceNumber': 0,
      };
      final saved = await snapshots.save(
        _ctx,
        parseOfflineContext(body),
        jsonEncode(body),
      );
      return saved.revision;
    }

    expect(await prepare(), 1);
    expect(await prepare(), 2);
    await expectStillWritable();
  });
}
