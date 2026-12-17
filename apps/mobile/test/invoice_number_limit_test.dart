// Owner, 2026-12-17: invoices use the numbers from the next unused one to the
// last allowed one. With none left, nothing new is created or posted, online
// or offline, until a new range is added.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_draft_post.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_numbering_section.dart';
import 'package:mobile/features/offline/data/number_limit.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_post.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

final _now = DateTime.utc(2026, 12, 17, 2);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North Trading',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

const _template = InvoiceTemplate(
  companyId: 'c1',
  templateType: 'vat_invoice',
  sellerVatRegistrationType: 'vat',
  brandName: 'North Trading',
  documentTitle: 'Sales Invoice',
  sellerRegisteredName: 'North Trading Incorporated',
  sellerTin: '111-222-333-00000',
  sellerAddress: 'Somewhere',
);

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {'/accounting/sales-invoice'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Staff', 'email': 'staff@x.test'},
  });
}

InvoiceNumberingSaved _range(int next, int end, {String series = 'branch:1'}) =>
    InvoiceNumberingSaved((series: series, next: next, end: end));

QueuedWrite _post(
  int id, {
  String? type = 'sales_invoice',
  QueuedStatus status = QueuedStatus.waiting,
}) => QueuedWrite(
  key: '$id',
  operation: 'invoice.post',
  label: 'l',
  title: 't',
  method: 'POST',
  path: queuedPostPath(id),
  body: const {},
  companyId: 'c1',
  branch: '1',
  status: status,
  documentType: type,
);

/// Answers the series reads by invoice type; no answer when offline.
class _Server implements HttpClientAdapter {
  bool offline = false;
  final answers = <String, (int, Object?)>{};
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    if (offline) {
      throw DioException.connectionError(requestOptions: options, reason: '');
    }
    final (status, body) =
        answers[options.queryParameters['documentType']] ?? (404, const {});
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// The cache's rows, as JSON.
class _Cache implements WorkspaceCacheStore {
  final rows = <String, String>{};

  @override
  Future<bool> write(
    CacheContext context,
    String resource,
    Object? payload, {
    DateTime? expiresAt,
  }) async {
    rows[resource] = jsonEncode(payload);
    return true;
  }

  @override
  Future<Object?> read(CacheContext context, String resource) async =>
      jsonDecode(rows[resource] ?? 'null');

  @override
  Object? noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

(int, Object?) _series(int next, int end) => (
  200,
  {
    'series': {'id': 7, 'source': 'branch', 'nextNo': next, 'endNo': end},
  },
);

void main() {
  NumberLimit limit(
    InvoiceNumbering? numbering, {
    Map<String, InvoiceNumbering> kept = const {},
    List<QueuedWrite> queued = const [],
    String? except,
  }) => numberLimitOf(
    'sales_invoice',
    numbering: numbering,
    kept: kept,
    queued: queued,
    except: except,
  );

  group('numbers left', () {
    test('run from the next unused to the last allowed number', () {
      expect(limit(_range(111, 2000)).left, 1890);
      expect(limit(_range(2000, 2000)).left, 1);
      expect(limit(_range(2000, 2000)).blocked, isNull);
      expect(limit(_range(2001, 2000)).blocked, numbersUsedUpText);
    });

    test('five left and five posts waiting: the sixth is stopped', () {
      final five = [for (var i = 1; i <= 5; i++) _post(i)];
      final range = _range(1996, 2000);
      expect(limit(range, queued: five.sublist(1)).left, 1);
      expect(limit(range, queued: five).blocked, numbersWaitingText);
      // One of them asks about itself; a refused one took no number.
      expect(limit(range, queued: five, except: five.first.path).left, 1);
      expect(
        limit(
          range,
          queued: [
            ...five.sublist(1),
            _post(9, status: QueuedStatus.failed),
          ],
        ).left,
        1,
      );
    });

    test('count another type only when it uses the same series', () {
      final service = [_post(1, type: 'service_invoice')];
      final range = _range(10, 10);
      int left(InvoiceNumbering other) =>
          limit(range, kept: {'service_invoice': other}, queued: service).left!;
      expect(left(_range(10, 10)), 0);
      expect(left(_range(1, 9, series: 'branch:2')), 1);
      // Not known: counted, to be safe.
      expect(limit(range, queued: [_post(1, type: null)]).left, 0);
    });

    test('warn from 50 left, and stop nothing while not known', () {
      expect(limit(_range(1, 51)).warning, isNull);
      expect(limit(_range(1, 50)).warning, lowNumbersText(50));
      expect(lowNumbersText(1), startsWith('Only 1 invoice number left.'));
      expect(limit(null).blocked, isNull);
      expect(limit(const InvoiceNumberingSaved()).blocked, isNull);
      expect(
        limit(
          const InvoiceNumberingMissing(branch: true, message: 'None.'),
        ).blocked,
        'None.',
      );
    });
  });

  test('the numbers are read online, kept, and used offline until a new '
      'range is read', () async {
    final server = _Server()
      ..answers['sales_invoice'] = _series(5, 5)
      ..answers['commercial_invoice'] = (409, {'message': 'Used up.'});
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(Dio()..httpClientAdapter = server),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        workspaceCacheStoreProvider.overrideWithValue(_Cache()),
      ],
    );
    addTearDown(container.dispose);
    container.listen(keptNumberingProvider, (_, _) {});
    Future<Map<String, InvoiceNumbering>> refresh() async {
      container.invalidate(numberingRefreshProvider);
      await container.read(numberingRefreshProvider.future);
      return container.read(keptNumberingProvider.future);
    }

    var kept = await refresh();
    expect(limit(kept['sales_invoice']).left, 1);
    expect(limit(kept['commercial_invoice']).blocked, 'Used up.');

    // The last one was used: the refusal replaces what was kept.
    server.answers['sales_invoice'] = (409, {'message': 'Exhausted.'});
    kept = await refresh();
    expect(limit(kept['sales_invoice']).blocked, 'Exhausted.');

    server.offline = true;
    kept = await refresh();
    expect(limit(kept['sales_invoice']).blocked, 'Exhausted.');

    server
      ..offline = false
      ..answers['sales_invoice'] = _series(2001, 3000);
    kept = await refresh();
    expect(limit(kept['sales_invoice']).left, 1000);
  });

  group('on screen', () {
    late LocalDatabase db;
    late _Server server;

    setUp(() async {
      db = LocalDatabase(NativeDatabase.memory());
      server = _Server();
      final lease = {
        'userId': 'u1',
        'companyId': 'c1',
        'branchId': 1,
        'name': 'Staff',
        'allowedRoutes': ['/accounting/sales-invoice'],
        'expiresAt': DateTime.utc(2026, 12, 18, 2).toIso8601String(),
        'lastInvoiceNumber': 41,
      };
      await PreparedSnapshotStore(
        database: (_) async => db,
        clock: () => _now,
      ).save(
        CacheContext.of(_workspace),
        parseOfflineContext(lease),
        jsonEncode(lease),
      );
    });
    tearDown(() => db.close());

    Future<void> pump(
      WidgetTester tester,
      Widget screen, {
      required InvoiceNumbering numbering,
      List<QueuedWrite> queued = const [],
      Size size = const Size(800, 6000),
      double textScale = 1,
      Brightness brightness = Brightness.light,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      addTearDown(() => tester.pumpWidget(const SizedBox()));
      await tester.pumpWidget(
        ProviderScope(
          key: UniqueKey(),
          overrides: [
            invoiceNumberingProvider.overrideWith((ref, _) async => numbering),
            keptNumberingProvider.overrideWith(
              (ref) async => {'sales_invoice': numbering},
            ),
            queuedWritesProvider.overrideWith((ref) async => queued),
            dioProvider.overrideWithValue(Dio()..httpClientAdapter = server),
            accessProvider.overrideWith((ref) async => _access()),
            resumeRevalidationProvider.overrideWith(_Idle.new),
            authStateProvider.overrideWith(_Auth.new),
            currentWorkspaceProvider.overrideWithValue(_workspace),
            operationRecordStoreProvider.overrideWith(
              (ref) => OperationRecordStore(database: (_) async => db),
            ),
            offlineClockProvider.overrideWithValue(() => _now),
            preparedSnapshotStoreProvider.overrideWith(
              (ref) => PreparedSnapshotStore(
                database: (_) async => db,
                clock: () => _now,
              ),
            ),
            offlineDraftStoreProvider.overrideWith(
              (ref) => OfflineDraftStore(database: (_) async => db),
            ),
            offlineCustomersProvider.overrideWith((ref) async => const []),
            offlineItemsProvider.overrideWith((ref) async => const []),
            offlineTaxesProvider.overrideWith(
              (ref) async => const OfflineTaxes(),
            ),
          ],
          child: MaterialApp(
            theme: brightness == Brightness.dark
                ? FlexThemeConfig.dark(AppColorScheme.brand)
                : FlexThemeConfig.light(AppColorScheme.brand),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: TextScaler.linear(textScale)),
              child: child!,
            ),
            home: Scaffold(body: screen),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    const online = InvoiceDraftScreen(template: _template);
    const offline = OfflineDraftScreen();
    final post = OfflinePostAction(
      path: queuedPostPath(41),
      title: 'Post draft 41',
      documentType: 'sales_invoice',
    );
    const invoice = InvoiceDetail(
      id: 41,
      number: '',
      documentLabel: 'Sales Invoice',
      date: null,
      dueDate: null,
      status: 'draft',
      paymentStatus: 'unpaid',
      source: InvoiceSource.draft,
      buyer: null,
      lines: [],
      gross: '1.00',
      discount: '0.00',
      vat: '0.00',
      net: '1.00',
      withholding: '0.00',
      totalDue: '1.00',
      paid: '0.00',
      balance: '1.00',
      postAllowed: true,
    );
    const postButton = InvoiceDraftPostButton(invoice: invoice);

    for (final (name, screen, save) in [
      ('online', online, 'invoice-save-as-draft'),
      ('offline', offline, 'offline-save'),
    ]) {
      testWidgets('$name: a new invoice is stopped after the last number', (
        tester,
      ) async {
        await pump(tester, screen, numbering: _range(2001, 2000));
        expect(
          find.descendant(
            of: find.byKey(const ValueKey('number-limit')),
            matching: find.text(numbersUsedUpText),
          ),
          findsOneWidget,
        );
        await tester.tap(find.byKey(ValueKey(save)));
        await tester.pumpAndSettle();
        // Said again by the press, and nothing is saved.
        expect(find.text(numbersUsedUpText), findsAtLeast(2));
        expect(server.requests.where((r) => r.method == 'POST'), isEmpty);
        expect(
          await tester.runAsync(() => db.select(db.offlineDrafts).get()),
          isEmpty,
        );
      });

      testWidgets('$name: warns when few are left, quiet otherwise', (
        tester,
      ) async {
        await pump(tester, screen, numbering: _range(1996, 2000));
        expect(find.text(lowNumbersText(5)), findsOneWidget);
        await pump(tester, screen, numbering: _range(111, 2000));
        expect(find.byKey(const ValueKey('number-limit')), findsNothing);
      });

      for (final brightness in Brightness.values) {
        testWidgets('$name: fits 360x640 at 200 % text, ${brightness.name}', (
          tester,
        ) async {
          await pump(
            tester,
            screen,
            numbering: _range(2001, 2000),
            size: const Size(360, 640),
            textScale: 2,
            brightness: brightness,
          );
          expect(find.text(numbersUsedUpText), findsWidgets);
          expect(tester.takeException(), isNull);
        });
      }
    }

    for (final (name, action, button) in [
      ('offline', post, 'offline-post'),
      ('online', postButton, 'invoice-post-draft-button'),
    ]) {
      testWidgets('$name: Post stops when the waiting posts take the rest', (
        tester,
      ) async {
        bool enabled() =>
            tester
                .widget<ButtonStyleButton>(find.byKey(ValueKey(button)))
                .onPressed !=
            null;
        await pump(
          tester,
          SingleChildScrollView(child: action),
          numbering: _range(2000, 2000),
          size: const Size(360, 640),
          textScale: 2,
          queued: [_post(1)],
        );
        expect(enabled(), isFalse);
        expect(find.text(numbersWaitingText), findsOneWidget);
        expect(tester.takeException(), isNull);

        await pump(tester, action, numbering: _range(2000, 2000));
        expect(enabled(), isTrue);
        expect(find.text(numbersWaitingText), findsNothing);
      });
    }
  });
}
