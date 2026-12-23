// RON-344: issue and print an official invoice on the phone with no
// connection, with a number reserved for it (RON-343), then sync it
// (RON-342's `POST /einvoice/offline-issued-invoices`).
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_estimate.dart';
import 'package:mobile/features/offline/data/offline_invoice_face.dart';
import 'package:mobile/features/offline/data/offline_issue.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_invoice_pdf.dart';
import 'package:mobile/features/offline/presentation/offline_issue_actions.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:sqlite3/sqlite3.dart';

const _env = 'http://10.0.2.2:3000/api';

const _ctx = CacheContext(
  env: _env,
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

// 17:30 UTC on the 15th is 01:30 on the 16th in Manila: the printed date is
// the Manila date of the device clock.
final _clock = DateTime.utc(2026, 12, 15, 17, 30);

const _taxes = OfflineTaxes(
  sellerType: 'vat',
  options: [
    TaxOption(
      id: '5',
      code: 'VAT12',
      name: 'VAT 12%',
      taxType: 'vatable',
      rate: '0.12',
      isDefault: true,
    ),
  ],
);

Access _access({bool post = true}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', if (post) '/accounting/sales-invoice'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Staff', 'email': 's@x.test'},
  });
}

Map<String, Object?> _block({int id = 7, int start = 41, int count = 20}) => {
  'id': id,
  'branchId': 1,
  'deviceId': 'dev-test-0001',
  'branchCode': '001',
  'seriesCode': '001',
  'documentType': 'sales_invoice',
  'numbers': [
    for (var n = start; n < start + count; n++)
      {
        'seriesNumber': n,
        'invoiceNo': '0010${n.toString().padLeft(6, '0')}',
        'status': 'unused',
      },
  ],
};

OfflineInvoiceFace _face() => OfflineInvoiceFace.build(
  template: {
    'sellerRegisteredName': 'North Trading Corp',
    'sellerTin': '123-456-789',
    'sellerAddress': 'Template address',
    'brandName': 'North Trading',
    'sellerVatRegistrationType': 'vat',
    'templateType': 'vat_invoice',
    'footerHtml': 'Thank you for your business.',
    'showVatBreakdown': true,
    'invoiceNumberDigits': 10,
  },
  company: {
    'legalName': 'North Trading Corporation',
    'tradeName': 'North Trading',
    'tin': '123-456-789',
    'businessAddress': '1 Main St, Manila',
    'branchCode': '00000',
    'ptuAccreditationNo': 'PTU-1',
    'eInvoicePermitNo': 'EIP-9',
  },
  managed: const {},
  branch: {
    'id': 1,
    'code': '001',
    'name': 'North Branch',
    'address': '9 Branch Rd, Cebu',
    'tinBranchSuffix': '00123',
    'isHeadOffice': false,
  },
  series: [
    {
      'branchCode': '001',
      'documentType': 'sales_invoice',
      'prefix': '',
      'startNo': 1,
      'endNo': 1000,
      'atpNo': 'ATP-7',
      'ptuNo': 'PTU-2',
    },
  ],
);

String _payload({String quantity = '1', int? tax = 5}) => canonicalJson(
  offlinePayload(
    companyId: 'north',
    branchId: 1,
    customerId: 7,
    capturedAt: DateTime.utc(2026, 12, 15, 2),
    lines: [
      OfflineLine(
        description: 'Coffee',
        quantity: quantity,
        unitPrice: '100.00',
        taxConfigId: tax,
      ),
    ],
  ),
);

class _Server implements HttpClientAdapter {
  final posts = <RequestOptions>[];
  bool offline = false;

  /// Per operation: an HTTP status (200 gives the recorded invoice), or -1
  /// for a timeout.
  final answers = <String, int>{};
  final reasons = <String, String>{};
  final differing = <String>{};
  var nextId = 900;

  ResponseBody _json(Object? body, int status) => ResponseBody.fromString(
    jsonEncode(body),
    status,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (!options.uri.path.endsWith('/einvoice/offline-issued-invoices')) {
      return _json({'records': []}, 200);
    }
    if (offline) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
      );
    }
    posts.add(options);
    final body = options.data as Map;
    final id = body['operationId'] as String;
    final answer = answers[id] ?? 200;
    if (answer == -1) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.receiveTimeout,
      );
    }
    if (answer != 200) {
      final reason = reasons[id];
      return _json({
        'success': false,
        'error': {
          'code': 'REFUSED',
          'message': 'server text that is never shown',
          'details': ?(reason == null ? null : {'reason': reason}),
        },
      }, answer);
    }
    final printed = body['printedTotals'] as Map;
    final off = differing.contains(id);
    return _json({
      'operationId': id,
      'invoiceId': nextId++,
      'invoiceNo': body['invoiceNo'],
      'reservationId': body['reservationId'],
      'seriesNumber': body['seriesNumber'],
      'issuedDate': body['issuedDate'],
      'status': off ? 'draft' : 'posted',
      'issued': !off,
      'totalsMatch': !off,
      'mismatches': off
          ? [
              {
                'field': 'netAmount',
                'lineNo': null,
                'printed': printed['netAmount'],
                'server': '99.00',
              },
            ]
          : [],
      'serverTotals': printed,
      'reviewRequired': off,
      'reviewReasons': off ? ['totals_mismatch', 'posting_failed'] : [],
      'postingError': off ? 'server error text never shown' : null,
      'receivedAt': '2026-12-16T00:00:00.000Z',
      'replayed': false,
    }, 200);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late Directory root;
  late LocalDatabase db;
  late OfflineDraftStore drafts;
  late OfflineNumberStore numbers;
  late OfflineIssuedInvoiceStore issued;
  late _Server server;
  var captures = 0;

  setUp(() async {
    root = await Directory.systemTemp.createTemp('ron344-');
    db = LocalDatabase(NativeDatabase.memory());
    drafts = OfflineDraftStore(database: (_) async => db);
    numbers = OfflineNumberStore(
      database: (_) async => db,
      ledger: OfflineNumberLedger(
        directory: () async =>
            Directory('${root.path}/offline-numbers')..createSync(),
        newDeviceId: () => 'dev-test-0001',
      ),
      clock: () => _clock,
    );
    issued = OfflineIssuedInvoiceStore(
      database: (_) async => db,
      numbers: numbers,
      clock: () => _clock,
    );
    server = _Server();
    captures = 0;
    await numbers.merge(_ctx, [ReservedBlock.parse(_block())]);
  });

  tearDown(() async {
    await db.close();
    if (await root.exists()) await root.delete(recursive: true);
  });

  Future<OfflineDraft> capture({String? payload}) {
    final at = DateTime.utc(2026, 12, 15, 2, captures++);
    final uuid = newOperationUuid();
    final createdAt = canonicalInstant(at);
    return drafts.capture(
      _ctx,
      operationUuid: uuid,
      offReference: formatOfflineReference(createdAt, uuid),
      capturedAt: DateTime.parse(createdAt),
      payloadJson: payload ?? _payload(),
    );
  }

  OfflineTotalsResult price(OfflineDraft draft, String date) =>
      estimateOfflineTotals(
        jsonDecode(draft.payloadJson) as Map,
        _taxes,
        const [],
        transactionDate: date,
      );

  Future<OfflineIssuedInvoice> issue(OfflineDraft draft) => issued.issue(
    _ctx,
    draft: draft,
    compute: (date) => price(draft, date),
    buildPrint: (totals, number, date, at) => issuedPrintOf(
      draft: draft,
      payload: jsonDecode(draft.payloadJson) as Map,
      totals: totals,
      face: _face(),
      buyer: {'name': 'Ana Buyer', 'tin': '000-111-222', 'address': 'Pasig'},
      invoiceNo: number.invoiceNo,
      issuedDate: date,
      issuedAt: at,
    ),
  );

  Future<List<String>> columns(String table) async =>
      (await db.customSelect('PRAGMA table_info($table)').get())
          .map((r) => r.read<String>('name'))
          .toList();

  group('offline_issued_invoice (drift migration 7)', () {
    test('has exactly the DOMAIN-MODEL columns, and the v7 fixture says what '
        'the table is', () async {
      final model = File('../../docs/DOMAIN-MODEL.md').readAsStringSync();
      final row = model
          .split('\n')
          .firstWhere((l) => l.startsWith('| `offline_issued_invoice` |'));
      final documented = RegExp(
        r'`([a-z_]+)\??`',
      ).allMatches(row.split('|')[2]).map((m) => m.group(1)!).toList();
      expect(await columns('offline_issued_invoice'), documented);
      expect(db.schemaVersion, 8); // RON-359 (migration 8)
      final created = await db
          .customSelect(
            "SELECT sql FROM sqlite_master WHERE name = "
            "'offline_issued_invoice'",
          )
          .getSingle();
      final fixture = File('test/fixtures/local_db/v7.sql').readAsStringSync();
      expect(fixture, contains('${created.read<String>('sql')};'));
    });

    test('a released version 6 database upgrades: the table is added and '
        'the numbers and drafts are untouched', () async {
      final file = File('${root.path}/cache.db');
      final raw = sqlite3.open(file.path);
      for (final statement in File(
        'test/fixtures/local_db/v6.sql',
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
      expect(await upgraded.select(upgraded.offlineIssuedInvoices).get(), []);
      expect(
        await upgraded.select(upgraded.offlineNumbers).get(),
        hasLength(1),
      );
      expect(await upgraded.select(upgraded.offlineDrafts).get(), hasLength(1));
      final version = await upgraded
          .customSelect('PRAGMA user_version')
          .getSingle();
      expect(version.read<int>('user_version'), 8); // RON-359 (migration 8)
    });
  });

  group('issuing', () {
    test(
      'one transaction takes the number, locks the draft and keeps the '
      'exact printed figures and the Manila date of the device clock',
      () async {
        final draft = await capture();
        final row = await issue(draft);
        expect(row.invoiceNo, '0010000041');
        expect(row.seriesNumber, 41);
        expect(row.blockId, 7);
        expect(row.deviceId, 'dev-test-0001');
        // 17:30 UTC is already the next day in Manila.
        expect(row.issuedDate, '2026-12-16');
        expect(row.issuedAtDevice, _clock.millisecondsSinceEpoch);
        expect(row.state, 'issued');
        final totals = price(draft, '2026-12-16') as OfflineTotals;
        expect(jsonDecode(row.printedTotalsJson), printedTotalsOf(totals));
        expect(totals.netAmount, '100.00');
        expect(totals.outputVatAmount, '10.71');
        final stored = (await drafts.find(_ctx, draft.operationUuid))!;
        expect(stored.status, 'issued');
        expect(stored.payloadJson, draft.payloadJson);
        final held = (await numbers.takenBy(_ctx, draft.operationUuid))!;
        expect(held.invoiceNo, '0010000041');
        final stock = await numbers.stock(_ctx);
        expect([stock.available, stock.taken], [19, 1]);
        final printed = row.printed;
        expect(printed['documentNo'], '0010000041');
        expect((printed['seller'] as Map)['sellerTin'], '123-456-789-00123');
      },
    );

    test('an issued invoice is locked: it is not a draft to send, remove or '
        'edit', () async {
      final draft = await capture();
      await issue(draft);
      expect(await drafts.toSync(_ctx), isEmpty);
      expect(await drafts.remove(_ctx, draft.id), isFalse);
      expect(canRemoveOfflineDraft('issued'), isFalse);
      expect(offlineStatusLabel('issued'), 'Issued on this phone');
      // It cannot be issued twice, or take another number.
      await expectLater(issue(draft), throwsA(isA<OfflineIssueRefused>()));
      expect((await numbers.stock(_ctx)).taken, 1);
      expect(await issued.list(_ctx), hasLength(1));
    });

    test(
      'totals that cannot be worked out refuse before a number is taken',
      () async {
        final draft = await capture();
        await expectLater(
          issued.issue(
            _ctx,
            draft: draft,
            compute: (_) => const OfflineTotalsRefused('No tax treatment.'),
            buildPrint: (_, _, _, _) => {},
          ),
          throwsA(isA<OfflineIssueRefused>()),
        );
        expect((await numbers.stock(_ctx)).taken, 0);
        expect(
          (await drafts.find(_ctx, draft.operationUuid))!.status,
          'captured',
        );
      },
    );

    test(
      'a failure after the number was taken rolls everything back',
      () async {
        final draft = await capture();
        await expectLater(
          issued.issue(
            _ctx,
            draft: draft,
            compute: (date) => price(draft, date),
            buildPrint: (_, _, _, _) => throw StateError('disk full'),
          ),
          throwsA(isA<StateError>()),
        );
        final stock = await numbers.stock(_ctx);
        expect([stock.available, stock.taken], [20, 0]);
        expect(
          (await drafts.find(_ctx, draft.operationUuid))!.status,
          'captured',
        );
        expect(await issued.list(_ctx), isEmpty);
      },
    );

    test(
      'with no number left nothing is written and it stays a draft',
      () async {
        final fresh = LocalDatabase(NativeDatabase.memory());
        addTearDown(fresh.close);
        final empty = OfflineIssuedInvoiceStore(
          database: (_) async => fresh,
          numbers: OfflineNumberStore(
            database: (_) async => fresh,
            ledger: OfflineNumberLedger(
              directory: () async =>
                  Directory('${root.path}/other')..createSync(),
              newDeviceId: () => 'dev-test-0001',
            ),
          ),
          clock: () => _clock,
        );
        final draft = await OfflineDraftStore(database: (_) async => fresh)
            .capture(
              _ctx,
              operationUuid: newOperationUuid(),
              offReference: 'OFF-1',
              capturedAt: _clock,
              payloadJson: _payload(),
            );
        await expectLater(
          empty.issue(
            _ctx,
            draft: draft,
            compute: (date) => price(draft, date),
            buildPrint: (_, _, _, _) => {},
          ),
          throwsA(isA<OfflineNumbersExhausted>()),
        );
        expect(await empty.list(_ctx), isEmpty);
      },
    );

    test('the gate: grant, branch, number, saved seller details, a draft', () {
      const stock = OfflineNumberStock(available: 3, taken: 0, used: 0);
      OfflineIssueBlock? block({
        Access? access,
        bool concrete = true,
        OfflineNumberStock? stock_ = stock,
        OfflineInvoiceFace? face,
        String status = 'captured',
      }) => offlineIssueBlock(
        access: access ?? _access(),
        concreteBranch: concrete,
        stock: stock_,
        face: face ?? _face(),
        draftStatus: status,
      );
      expect(block(), isNull);
      expect(block(concrete: false), OfflineIssueBlock.allBranches);
      expect(block(access: _access(post: false)), OfflineIssueBlock.noGrant);
      expect(
        block(
          stock_: const OfflineNumberStock(available: 0, taken: 20, used: 0),
        ),
        OfflineIssueBlock.noNumber,
      );
      expect(
        block(face: const OfflineInvoiceFace({})),
        OfflineIssueBlock.noFace,
      );
      expect(block(status: 'failed'), OfflineIssueBlock.notDraft);
      expect(block(status: 'issued'), OfflineIssueBlock.notDraft);
    });
  });

  group('the seller face', () {
    test(
      'the TIN carries the branch suffix, the series the approved range',
      () {
        final face = _face();
        expect(face.text('sellerTin'), '123-456-789-00123');
        expect(face.text('sellerAddress'), '9 Branch Rd, Cebu');
        expect(
          face.approvedSeries('sales_invoice', 10),
          '0000000001 to 0000001000',
        );
        expect(face.permitOf('sales_invoice', 'atpNo'), 'ATP-7');
        expect(face.usable, isTrue);
        expect(const OfflineInvoiceFace({}).usable, isFalse);
        expect(registeredSellerTin('123456789', '012'), '123-456-789-00012');
        expect(registeredSellerTin('not a tin', '12'), 'not a tin');
      },
    );
  });

  group('the invoice PDF', () {
    test('is built with no network from the stored face', () async {
      final draft = await capture();
      final row = await issue(draft);
      final bytes = await offlineInvoicePdf(row.printed);
      expect(String.fromCharCodes(bytes.take(5)), '%PDF-');
      expect(offlineInvoiceFileName(row), 'invoice-0010000041');
      expect(printedInvoiceDate('2026-12-16'), '12/16/2026');
      expect(
        sellerRegistrationLine(row.printed['seller'] as Map<String, Object?>),
        'VAT REG TIN 123-456-789-00123',
      );
      final rows = invoiceTotalRows(
        Map<String, Object?>.from(row.printed['totals'] as Map),
      );
      expect(rows.first, ('Gross amount', '100.00'));
      expect(rows.map((r) => r.$1), contains('Add: VAT'));
    });
  });

  group('syncing issued invoices', () {
    ProviderContainer container({Workspace? workspace}) {
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: _env))
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith((ref) async => _access()),
          currentWorkspaceProvider.overrideWithValue(workspace ?? _workspace),
          authStateProvider.overrideWith(_Auth.new),
          offlineDraftStoreProvider.overrideWithValue(drafts),
          offlineNumberStoreProvider.overrideWithValue(numbers),
          offlineIssuedInvoiceStoreProvider.overrideWithValue(issued),
        ],
      );
      addTearDown(c.dispose);
      return c;
    }

    Future<OfflineSyncState> run(ProviderContainer c) async {
      await c.read(authStateProvider.future);
      final keep = c.listen(offlineSyncProvider, (_, _) {});
      await c.read(offlineSyncProvider.notifier).run();
      final state = c.read(offlineSyncProvider);
      keep.close();
      return state;
    }

    test(
      'sends the printed number, date and exact figures keyed by the '
      'operation, in issue order, and marks it synced and the number used',
      () async {
        final a = await issue(await capture());
        final b = await issue(await capture());
        final state = await run(container());
        expect(server.posts, hasLength(2));
        for (final (i, row) in [a, b].indexed) {
          final body = server.posts[i].data as Map;
          expect(body['operationId'], row.operationUuid);
          expect(server.posts[i].headers['Idempotency-Key'], row.operationUuid);
          expect(body['deviceId'], 'dev-test-0001');
          expect(body['reservationId'], 7);
          expect(body['seriesNumber'], row.seriesNumber);
          expect(body['invoiceNo'], row.invoiceNo);
          expect(body['issuedDate'], '2026-12-16');
          expect(body['deviceIssuedAt'], '2026-12-15T17:30:00.000Z');
          expect(body['printedTotals'], jsonDecode(row.printedTotalsJson));
          for (final key in (body['printedTotals'] as Map).keys.where(
            (k) => k != 'lines',
          )) {
            expect(
              RegExp(
                r'^\d{1,14}(?:\.\d{1,2})?$',
              ).hasMatch('${(body['printedTotals'] as Map)[key]}'),
              isTrue,
            );
          }
          expect(body['payload'], isNot(contains('offlineBuyer')));
        }
        expect((server.posts.first.data as Map)['invoiceNo'], '0010000041');
        expect((server.posts.last.data as Map)['invoiceNo'], '0010000042');
        final rows = await issued.list(_ctx);
        expect(rows.map((r) => r.state), ['synced', 'synced']);
        expect(rows.first.serverInvoiceId, isNotNull);
        final stock = await numbers.stock(_ctx);
        expect([stock.taken, stock.used], [0, 2]);
        final draft = (await drafts.find(_ctx, a.operationUuid))!;
        expect([draft.status, draft.serverRecordId], ['synced', '900']);
        expect(draft.serverSerial, '0010000041');
        expect(state.lastRun!.synced, 2);
        // Nothing is sent twice.
        await run(container());
        expect(server.posts, hasLength(2));
      },
    );

    test('drafts are sent first, then the invoices', () async {
      final issuedRow = await issue(await capture());
      final plain = await capture();
      await run(container());
      expect(server.posts, hasLength(1));
      expect(
        (await drafts.find(_ctx, plain.operationUuid))!.status,
        isNot('captured'),
      );
      expect(
        (await issued.find(_ctx, issuedRow.operationUuid))!.state,
        'synced',
      );
    });

    test('a total that differs, a review reason or a posting error is shown '
        'as needing review, and the printed number and figures stay', () async {
      final row = await issue(await capture());
      server.differing.add(row.operationUuid);
      await run(container());
      final after = (await issued.find(_ctx, row.operationUuid))!;
      expect(after.state, 'synced');
      expect(after.needsReview, isTrue);
      expect(after.invoiceNo, row.invoiceNo);
      expect(after.printedTotalsJson, row.printedTotalsJson);
      expect(after.result!.mismatches.single.server, '99.00');
      expect(issuedStatusOf(after).word, 'Needs review');
      expect(issuedStatusOf(after).tone.name, isNot('danger'));
      final lines = reviewLinesOf(after);
      expect(lines.join(' '), contains('differ from the figures printed'));
      expect(lines.join(' '), contains('printed 100.00, server 99.00'));
      // The server's own error text is not kept or shown.
      expect(after.resultJson, isNot(contains('never shown')));
      expect(lines.join(' '), isNot(contains('never shown')));
      expect((await numbers.stock(_ctx)).used, 1);
    });

    for (final (reason, status, failure) in [
      ('NUMBER_ALREADY_USED', 409, OfflineIssueFailure.alreadyUsed),
      ('NUMBER_NOT_IN_RESERVATION', 409, OfflineIssueFailure.notInReservation),
      (
        'NUMBER_BOUND_TO_OTHER_OPERATION',
        409,
        OfflineIssueFailure.boundElsewhere,
      ),
      ('WRONG_DOCUMENT_TYPE', 409, OfflineIssueFailure.wrongType),
      ('OPERATION_REUSED', 409, OfflineIssueFailure.reused),
      ('OTHER_BRANCH', 409, OfflineIssueFailure.otherBranch),
      ('NOT_YOUR_RESERVATION', 403, OfflineIssueFailure.notYours),
    ]) {
      test('$status $reason stops that invoice with a clear reason, keeps it '
          'visible and never resends it', () async {
        final first = await issue(await capture());
        final second = await issue(await capture());
        server.answers[first.operationUuid] = status;
        server.reasons[first.operationUuid] = reason;
        await run(container());
        final refused = (await issued.find(_ctx, first.operationUuid))!;
        expect(refused.state, 'refused');
        expect(refused.lastError, failure.message);
        expect(refused.lastError, isNot(contains('server text')));
        expect(issuedStatusOf(refused).word, 'Refused');
        // The number stays taken, the draft stays locked and the next
        // invoice still goes.
        expect(
          (await numbers.takenBy(_ctx, first.operationUuid))!.status,
          'taken',
        );
        expect(
          (await drafts.find(_ctx, first.operationUuid))!.status,
          'issued',
        );
        expect(
          (await issued.find(_ctx, second.operationUuid))!.state,
          'synced',
        );
        await run(container());
        expect(
          server.posts.where(
            (p) => (p.data as Map)['operationId'] == first.operationUuid,
          ),
          hasLength(1),
        );
        expect(await issued.toSync(_ctx), isEmpty);
      });
    }

    test('a 409 with no reason means the server flag is off: the invoice '
        'waits and the run stops', () async {
      final first = await issue(await capture());
      final second = await issue(await capture());
      server.answers[first.operationUuid] = 409;
      await run(container());
      final waiting = (await issued.find(_ctx, first.operationUuid))!;
      expect(waiting.state, 'issued');
      expect(waiting.lastError, OfflineIssueFailure.off.message);
      expect(server.posts, hasLength(1));
      expect((await issued.find(_ctx, second.operationUuid))!.state, 'issued');
      // Later, with the server on, the same operation goes.
      server.answers.clear();
      await run(container());
      expect((await issued.find(_ctx, first.operationUuid))!.state, 'synced');
    });

    test('a lost answer is unknown and sent again with the same operation '
        'and facts', () async {
      final row = await issue(await capture());
      server.answers[row.operationUuid] = -1;
      await run(container());
      final lost = (await issued.find(_ctx, row.operationUuid))!;
      expect(lost.state, 'unconfirmed');
      expect(lost.lastError, OfflineIssueFailure.unconfirmed.message);
      // The write was resent once at once with the same key.
      expect(server.posts, hasLength(2));
      expect(server.posts.map((p) => p.headers['Idempotency-Key']).toSet(), {
        row.operationUuid,
      });
      server.answers.clear();
      await run(container());
      expect(server.posts, hasLength(3));
      expect(
        jsonEncode((server.posts.last.data as Map)['printedTotals']),
        jsonEncode((server.posts.first.data as Map)['printedTotals']),
      );
      expect((await issued.find(_ctx, row.operationUuid))!.state, 'synced');
    });

    test(
      'no connection leaves everything as it was and stops the run',
      () async {
        final row = await issue(await capture());
        server.offline = true;
        await run(container());
        expect((await issued.find(_ctx, row.operationUuid))!.state, 'issued');
        expect(
          (await numbers.takenBy(_ctx, row.operationUuid))!.status,
          'taken',
        );
        expect(server.posts, isEmpty);
      },
    );

    test(
      'All branches sends no issued invoice (the server needs one branch)',
      () async {
        await issue(await capture());
        await run(
          container(
            workspace: const Workspace(
              userId: 'u1',
              companyId: 'north',
              companyName: 'North Trading Demo',
              branchId: null,
              branchName: 'All branches',
              canSwitchCompany: false,
              canSwitchBranch: true,
            ),
          ),
        );
        expect(server.posts, isEmpty);
      },
    );
  });

  group('sign-out and clearing the device never lose an issued invoice', () {
    late WorkspaceCacheStore cache;
    late LocalDatabase real;

    setUp(() async {
      FlutterSecureStorage.setMockInitialValues({});
      cache = WorkspaceCacheStore(
        root: () async => root,
        keys: SecureStorageService(),
        currentGeneration: () => 0,
        requireCipher: false,
      );
      real = await cache.databaseFor(_env, 'u1');
    });

    tearDown(() async => cache.close());

    Future<(OfflineIssuedInvoice, OfflineIssuedInvoiceStore)>
    issueReal() async {
      final ledger = OfflineNumberLedger(
        directory: () async =>
            Directory('${root.path}/real-numbers')..createSync(),
        newDeviceId: () => 'dev-test-0001',
      );
      final store = OfflineNumberStore(
        database: (_) async => real,
        ledger: ledger,
        clock: () => _clock,
      );
      await store.merge(_ctx, [ReservedBlock.parse(_block())]);
      final issuedStore = OfflineIssuedInvoiceStore(
        database: (_) async => real,
        numbers: store,
        clock: () => _clock,
      );
      final draftStore = OfflineDraftStore(database: (_) async => real);
      final uuid = newOperationUuid();
      final draft = await draftStore.capture(
        _ctx,
        operationUuid: uuid,
        offReference: 'OFF-1',
        capturedAt: _clock,
        payloadJson: _payload(),
      );
      final row = await issuedStore.issue(
        _ctx,
        draft: draft,
        compute: (date) => price(draft, date),
        buildPrint: (_, _, _, _) => {'v': 1},
      );
      return (row, issuedStore);
    }

    test('it counts once with the unsynced work: the issued draft already '
        'accounts for its taken number', () async {
      await issueReal();
      expect(await cache.unsyncedDrafts(_env, 'u1'), 1);
      expect(await cache.unsyncedIssued(_env, 'u1'), 1);
    });

    test(
      'a discard keeps it, with its number, and drops other drafts',
      () async {
        final (row, _) = await issueReal();
        final plain = await OfflineDraftStore(database: (_) async => real)
            .capture(
              _ctx,
              operationUuid: newOperationUuid(),
              offReference: 'OFF-2',
              capturedAt: _clock,
              payloadJson: _payload(),
            );
        await cache.purgeUserDiscardingDrafts(_env, 'u1');
        final after = await cache.databaseFor(_env, 'u1');
        expect(
          (await after.select(after.offlineIssuedInvoices).get())
              .single
              .operationUuid,
          row.operationUuid,
        );
        final draftRows = await after.select(after.offlineDrafts).get();
        expect(draftRows.map((d) => d.operationUuid), [row.operationUuid]);
        expect(
          draftRows.map((d) => d.operationUuid),
          isNot(contains(plain.operationUuid)),
        );
        expect(
          (await after.select(after.offlineNumbers).get()).where(
            (n) => n.status == 'taken',
          ),
          hasLength(1),
        );
      },
    );

    test('once it has synced a discard removes everything', () async {
      final (row, issuedStore) = await issueReal();
      await issuedStore.settle(
        _ctx,
        row.operationUuid,
        'synced',
        serverInvoiceId: '900',
      );
      expect(await cache.unsyncedIssued(_env, 'u1'), 0);
      final file = await cache.databaseFile(_env, 'u1');
      await cache.purgeUserDiscardingDrafts(_env, 'u1');
      expect(file.existsSync(), isFalse);
    });

    test('keeping drafts at sign-out leaves an issued invoice that was '
        'syncing as unconfirmed', () async {
      final (row, issuedStore) = await issueReal();
      await issuedStore.settle(_ctx, row.operationUuid, 'syncing');
      await cache.purgeUserKeepingDrafts(_env, 'u1');
      final after = await cache.databaseFor(_env, 'u1');
      expect(
        (await after.select(after.offlineIssuedInvoices).get()).single.state,
        'unconfirmed',
      );
    });
  });
}
