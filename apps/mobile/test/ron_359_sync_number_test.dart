// RON-359: a synced draft shows its official number (OFF reference ->
// number) and, when a later sync returned a different number, the fixed line
// "Number changed from X to Y". Phone-side detection only: migration 8 adds
// offline_draft.previous_server_serial.
import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:sqlite3/sqlite3.dart';

const _ctx = CacheContext(
  env: 'test',
  userId: 'u1',
  companyId: 'north',
  branch: '1',
  generation: 0,
);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

OfflineDraft _draft(
  String status, {
  String? record,
  String? serial,
  String? previous,
  String? error,
}) => OfflineDraft(
  id: 1,
  env: 'test',
  userId: 'u1',
  companyId: 'north',
  branchId: '1',
  offReference: 'OFF-20261211-00000001',
  operationUuid: 'uuid-1',
  capturedAtDevice: DateTime.utc(2026, 12, 11, 2, 1).millisecondsSinceEpoch,
  payloadJson:
      '{"customerId":7,"lineItems":[{"description":"Coffee","quantity":"2",'
      '"unitPrice":"150.00"}]}',
  payloadHash: 'hash-1',
  status: status,
  serverRecordId: record,
  serverSerial: serial,
  previousServerSerial: previous,
  lastError: error,
);

Future<void> _pump(
  WidgetTester tester,
  OfflineDraft draft, {
  bool dark = false,
}) async {
  tester.view.physicalSize = const Size(360, 640);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        currentWorkspaceProvider.overrideWithValue(_workspace),
        offlineCustomersProvider.overrideWith((ref) async => const []),
        offlineItemsProvider.overrideWith((ref) async => const []),
        offlineTaxesProvider.overrideWith((ref) async => const OfflineTaxes()),
      ],
      child: MaterialApp(
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: const TextScaler.linear(2)),
          child: child!,
        ),
        home: Scaffold(
          body: SingleChildScrollView(child: OfflineDraftTile(draft: draft)),
        ),
      ),
    ),
  );
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 300));
}

void main() {
  for (final dark in [false, true]) {
    final mode = dark ? 'dark' : 'light';
    group('draft row at 360x640, 200 % text, $mode', () {
      testWidgets('synced: OFF reference -> number, leading zeros kept, no '
          'changed line', (tester) async {
        await _pump(
          tester,
          _draft('synced', record: '41', serial: '0000010'),
          dark: dark,
        );
        expect(find.text('OFF-20261211-00000001 → 0000010'), findsOneWidget);
        expect(find.textContaining('Number changed'), findsNothing);
        expect(tester.takeException(), isNull);
      });

      testWidgets('synced and renumbered: the fixed line names both numbers', (
        tester,
      ) async {
        await _pump(
          tester,
          _draft(
            'synced',
            record: '41',
            serial: '0000011',
            previous: '0000010',
          ),
          dark: dark,
        );
        expect(find.text('OFF-20261211-00000001 → 0000011'), findsOneWidget);
        expect(
          find.text('Number changed from 0000010 to 0000011'),
          findsOneWidget,
        );
        expect(tester.takeException(), isNull);
      });

      testWidgets('not synced: no number and no changed line, even with a '
          'stored previous number', (tester) async {
        for (final status in ['captured', 'pending', 'unconfirmed', 'failed']) {
          await _pump(
            tester,
            _draft(
              status,
              serial: '0000011',
              previous: '0000010',
              error: status == 'failed'
                  ? 'The server refused this draft.'
                  : null,
            ),
            dark: dark,
          );
          expect(find.textContaining('→'), findsNothing, reason: status);
          expect(find.textContaining('Number changed'), findsNothing);
          expect(tester.takeException(), isNull);
        }
      });

      testWidgets('no void or release action', (tester) async {
        await _pump(
          tester,
          _draft(
            'synced',
            record: '41',
            serial: '0000011',
            previous: '0000010',
          ),
          dark: dark,
        );
        for (final word in ['Void', 'Release', 'Cancel number']) {
          expect(find.textContaining(word), findsNothing);
        }
      });
    });
  }

  group('detection on settle', () {
    late LocalDatabase db;
    late OfflineDraftStore store;
    late OfflineDraft draft;

    setUp(() async {
      db = LocalDatabase(NativeDatabase.memory());
      store = OfflineDraftStore(database: (_) async => db);
      draft = await store.capture(
        _ctx,
        operationUuid: 'a1b2c3d4-0000-4000-8000-000000000009',
        offReference: 'OFF-20261211-00000009',
        capturedAt: DateTime.utc(2026, 12, 11, 2),
        payloadJson: '{}',
      );
    });
    tearDown(() => db.close());

    Future<OfflineDraft> row() async =>
        (await store.find(_ctx, draft.operationUuid))!;

    test('the same number again keeps no previous number', () async {
      await store.settle(
        _ctx,
        draft.id,
        'synced',
        serverRecordId: '5',
        serverSerial: '0000010',
      );
      await store.settle(
        _ctx,
        draft.id,
        'synced',
        serverRecordId: '5',
        serverSerial: '0000010',
      );
      final stored = await row();
      expect(stored.serverSerial, '0000010');
      expect(stored.previousServerSerial, isNull);
      expect(stored.numberChangedLine, isNull);
    });

    test(
      'a different number is stored, the old one kept as previous',
      () async {
        await store.settle(
          _ctx,
          draft.id,
          'synced',
          serverRecordId: '5',
          serverSerial: '0000010',
        );
        await store.settle(_ctx, draft.id, 'syncing');
        await store.settle(
          _ctx,
          draft.id,
          'synced',
          serverRecordId: '5',
          serverSerial: '0000011',
        );
        final stored = await row();
        expect(stored.serverSerial, '0000011');
        expect(stored.previousServerSerial, '0000010');
        expect(
          stored.numberChangedLine,
          'Number changed from 0000010 to 0000011',
        );
      },
    );

    test('a first number is not a change', () async {
      await store.settle(
        _ctx,
        draft.id,
        'synced',
        serverRecordId: '5',
        serverSerial: '0000010',
      );
      expect((await row()).previousServerSerial, isNull);
    });
  });

  group('drift migration 8', () {
    test('a released version 7 database upgrades: the column is added empty '
        'and the draft is untouched', () async {
      final dir = await Directory.systemTemp.createTemp('ron359-');
      addTearDown(() => dir.delete(recursive: true));
      final file = File('${dir.path}/cache.db');
      final raw = sqlite3.open(file.path);
      for (final statement in File(
        'test/fixtures/local_db/v7.sql',
      ).readAsStringSync().split(';\n')) {
        final body = statement
            .split('\n')
            .where((l) => !l.startsWith('--'))
            .join('\n')
            .trim();
        if (body.isNotEmpty) raw.execute(body);
      }
      raw.dispose();
      final upgraded = LocalDatabase(NativeDatabase(file));
      addTearDown(upgraded.close);
      final drafts = await upgraded.select(upgraded.offlineDrafts).get();
      expect(drafts, hasLength(1));
      expect(drafts.single.offReference, 'OFF-20261201-REL3');
      expect(drafts.single.previousServerSerial, isNull);
      final version = await upgraded
          .customSelect('PRAGMA user_version')
          .getSingle();
      expect(version.read<int>('user_version'), 8);
    });

    test('the v8 fixture matches the created offline_draft table', () async {
      final db = LocalDatabase(NativeDatabase.memory());
      addTearDown(db.close);
      final created = await db
          .customSelect(
            "SELECT sql FROM sqlite_master WHERE name = 'offline_draft'",
          )
          .getSingle();
      final fixture = File('test/fixtures/local_db/v8.sql').readAsStringSync();
      expect(db.schemaVersion, 8);
      expect(fixture, contains('${created.read<String>('sql')};'));
    });
  });
}
