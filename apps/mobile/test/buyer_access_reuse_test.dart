// DLV-5: buyer access events in the delivery history, and the active buyer
// link shown again before a new one is made (the web's getBuyerShare reuse).
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/delivery/data/buyer_delivery.dart';
import 'package:mobile/features/delivery/data/buyer_link.dart';
import 'package:mobile/features/delivery/presentation/buyer_link_action.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

const _oldToken = 'Ak3pQ9rT2vW8xY1aB4cD6eF0gH5jK7mN9pR2sT4uV6w';
const _oldQrToken = 'Qk3pQ9rT2vW8xY1aB4cD6eF0gH5jK7mN9pR2sT4uV6w';
const _newToken = 'Nk3pQ9rT2vW8xY1aB4cD6eF0gH5jK7mN9pR2sT4uV6w';
const _oldUrl = 'https://invoices.example.ph/buyer-invoice/$_oldToken';
const _oldQrUrl = 'https://invoices.example.ph/buyer-invoice/$_oldQrToken';
const _newUrl = 'https://invoices.example.ph/buyer-invoice/$_newToken';

final _now = DateTime.utc(2026, 12, 14, 2);

Map<String, Object?> _detail(int id) => {
  'id': id,
  'invoiceNo': '000077000$id',
  'primaryDocumentNo': '000077000$id',
  'receiptNo': 'R-$id',
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-12-11',
  'dueDate': null,
  'status': 'posted',
  'paymentStatus': 'paid',
  'recordOrigin': 'system_issued',
  'manualSerial': null,
  'customerId': 3,
  'sourceCustomerName': null,
  'grossAmount': '560.00',
  'discountAmount': '0.00',
  'outputVatAmount': '60.00',
  'netAmount': '500.00',
  'withholdingTax': '0.00',
  'totalAmountDue': '560.00',
  'amountPaid': '560.00',
  'balanceDue': '0.00',
  'lineItems': [
    {
      'id': 1,
      'lineNo': 1,
      'description': 'Item',
      'quantity': '1.0000',
      'unitPrice': '500.00',
      'netAmount': '500.00',
      'discountAmount': '0.00',
      'grossAmount': '560.00',
      'vatAmount': '60.00',
    },
  ],
};

Map<String, Object?> _email(int id, String status, int attempt) => {
  'id': id,
  'status': status,
  'occurredAt': '2026-12-11T0$id:00:00.000Z',
  'attemptId': attempt,
  'channel': 'smtp',
  'recipient': 'buyer@example.ph',
  'messageId': null,
  'errorCategory': null,
};

Map<String, Object?> _accessed(int id, String channel, {String? format}) => {
  'id': id,
  'status': 'accessed',
  'occurredAt': '2026-12-12T0$id:30:00.000Z',
  'attemptId': null,
  'channel': channel,
  'format': ?format,
  'recipient': null,
  'messageId': null,
  'errorCategory': null,
};

Map<String, Object?> _created(
  int id,
  String channel, {
  String expires = '2026-12-18T02:05:00.000Z',
  bool canReveal = true,
}) => {
  'id': id,
  'status': 'created',
  'occurredAt': '2026-12-11T02:05:00.000Z',
  'attemptId': null,
  'channel': channel,
  'firstOpenedAt': null,
  'expiresAt': expires,
  'canReveal': canReveal,
  'recipient': null,
  'messageId': null,
  'errorCategory': null,
};

BuyerLink _link(
  String url, {
  String? qr,
  String expires = '2026-12-18T02:05:00Z',
}) => BuyerLink(
  url: url,
  qrUrl: qr,
  expiresAt: DateTime.parse(expires),
  invoiceNo: '0000770001',
);

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access() {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', '/accounting/sales-invoice'},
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

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  List<Map<String, Object?>> history = [];

  /// What `getBuyerShare` answers, by share ID (absent: null).
  Map<int, Map<String, Object?>> shares = {};
  int shareStatus = 200;
  int historyStatus = 200;

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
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
    requests.add(options);
    final path = options.uri.path;
    final refused = {
      'success': false,
      'error': {'code': 'FORBIDDEN', 'message': 'anything'},
    };
    if (path.endsWith('/einvoice/buyer-link')) {
      return _json({
        'buyerUrl': _newUrl,
        'buyerQrUrl': _newUrl,
        'expiresAt': '2026-12-21T02:05:00.000Z',
        'invoiceNo': '0000770001',
      });
    }
    if (path.contains('/einvoice/buyer-delivery-history/')) {
      if (historyStatus != 200) return _json(refused, status: historyStatus);
      return _json(history);
    }
    final share = RegExp(
      r'/einvoice/buyer-shares/(\d+)/(\d+)$',
    ).firstMatch(path);
    if (share != null) {
      if (shareStatus != 200) return _json(refused, status: shareStatus);
      return _json(shares[int.parse(share.group(2)!)]);
    }
    if (RegExp(r'/invoices/\d+$').hasMatch(path)) return _json(_detail(1));
    if (path.endsWith('/accounting/documents')) return _json({'documents': []});
    return _json([]);
  }

  @override
  void close({bool force = false}) {}
}

class _Sharer implements BuyerLinkSharer {
  final copied = <String>[];

  @override
  Future<void> copy(String url) async => copied.add(url);

  @override
  Future<void> share(
    String url, {
    required String subject,
    Rect? origin,
  }) async {}
}

void main() {
  group('history (DLV-5)', () {
    test('openings, shares and email attempts are told apart; an older '
        'mixed history no longer fails', () {
      final history = parseBuyerHistory([
        _email(2, 'sent', 1),
        _email(1, 'pending', 1),
        _accessed(5, 'qr', format: 'pdf'),
        _accessed(7, 'email-link', format: 'html'),
        _accessed(6, 'link-or-qr'),
        _created(42, 'link'),
        _created(42, 'qr'),
      ]);
      expect(
        attemptsOf(history.emails).single.status,
        DeliveryStatus.smtpAccepted,
      );
      expect(
        [for (final a in history.accesses) a.label],
        ['Email link accessed', 'Link / QR accessed', 'QR accessed'],
      );
      expect(
        [for (final a in history.accesses) a.formatLabel],
        ['Invoice page', null, 'Invoice PDF'],
      );
      expect([for (final s in history.shares) s.channel], ['link', 'qr']);
      expect(history.shares.first.revealableAt(_now), isTrue);
      expect(
        history.shares.first.revealableAt(DateTime.utc(2026, 12, 19)),
        isFalse,
      );
    });

    test('the web\'s words for each channel; anything else is "Invoice '
        'accessed"', () {
      for (final (channel, label) in [
        ('link', 'Link accessed'),
        ('qr', 'QR accessed'),
        ('email-link', 'Email link accessed'),
        ('link-or-qr', 'Link / QR accessed'),
        ('other', 'Invoice accessed'),
      ]) {
        expect(
          parseBuyerHistory([_accessed(1, channel)]).accesses.single.label,
          label,
        );
      }
    });

    test('a malformed event fails the history', () {
      for (final body in [
        'x',
        [
          {..._accessed(1, 'qr'), 'id': 0},
        ],
        [
          {..._accessed(1, 'qr'), 'occurredAt': 'soon'},
        ],
        [
          {..._created(1, 'qr'), 'channel': 3},
        ],
        [_email(1, 'delivered', 1)],
      ]) {
        expect(
          () => parseBuyerHistory(body),
          throwsA(isA<MalformedDelivery>()),
          reason: '$body',
        );
      }
    });
  });

  group('the active link (DLV-5)', () {
    Future<BuyerLink?> find(
      List<Map<String, Object?>> events,
      Map<int, BuyerLink?> answers, {
      List<int>? asked,
    }) => activeBuyerLink(
      1,
      history: (_) async => parseBuyerHistory(events),
      reveal: (invoice, share) async {
        asked?.add(share);
        return answers[share];
      },
      now: () => _now,
    );

    test('the newest QR share the server can show is used', () async {
      final asked = <int>[];
      final link = await find(
        [_created(43, 'link'), _created(43, 'qr'), _created(42, 'qr')],
        {43: _link(_oldUrl, qr: _oldQrUrl), 42: _link(_newUrl, qr: _newUrl)},
        asked: asked,
      );
      expect(link!.url, _oldUrl);
      expect(asked, [43]);
    });

    test('an expired, unrevealable or link-only share is not asked for; a '
        'share the server no longer has moves to the next', () async {
      final asked = <int>[];
      final link = await find(
        [
          _created(50, 'qr', expires: '2026-12-13T00:00:00.000Z'),
          _created(49, 'qr', canReveal: false),
          _created(48, 'link'),
          _created(47, 'qr'),
          _created(46, 'qr'),
        ],
        {46: _link(_oldUrl, qr: _oldQrUrl)},
        asked: asked,
      );
      expect(asked, [47, 46]);
      expect(link!.url, _oldUrl);
    });

    test(
      'an answer without a QR link, or already expired, is not used',
      () async {
        expect(await find([_created(42, 'qr')], {42: _link(_oldUrl)}), isNull);
        expect(
          await find(
            [_created(42, 'qr')],
            {
              42: _link(
                _oldUrl,
                qr: _oldQrUrl,
                expires: '2026-12-13T00:00:00Z',
              ),
            },
          ),
          isNull,
        );
        expect(await find([], {}), isNull);
      },
    );

    test('getBuyerShare is a fresh GET with no token in its path; null is '
        'no share', () async {
      final server = _Server()
        ..shares = {
          42: {
            'buyerUrl': _oldUrl,
            'buyerQrUrl': _oldQrUrl,
            'expiresAt': '2026-12-18T02:05:00.000Z',
            'invoiceNo': '0000770001',
          },
        };
      final repository = BuyerLinkRepository(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server,
      );
      final link = await repository.reveal(1, 42);
      expect(link!.qrUrl, _oldQrUrl);
      final request = server.requests.single;
      expect(request.method, 'GET');
      expect(request.uri.path, endsWith('/einvoice/buyer-shares/1/42'));
      expect(request.headers['Cache-Control'], 'no-store');
      expect(
        request.headers.keys.map((k) => k.toLowerCase()),
        isNot(contains('idempotency-key')),
      );
      expect(await repository.reveal(1, 7), isNull);
    });
  });

  group('screen', () {
    late _Server server;
    late _Sharer sharer;

    setUp(() {
      server = _Server();
      sharer = _Sharer();
    });

    Future<void> pump(
      WidgetTester tester, {
      Size size = const Size(800, 4000),
      double textScale = 1,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          buyerLinkSharerProvider.overrideWithValue(sharer),
          buyerLinkClockProvider.overrideWithValue(() => _now),
          workspaceCacheStoreProvider.overrideWith(
            (ref) => throw UnsupportedError('no cache'),
          ),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/invoices/1',
        routes: [
          GoRoute(
            path: '/invoices/:id',
            builder: (context, state) => Scaffold(
              body: InvoiceDetailScreen(
                id: int.parse(state.pathParameters['id']!),
              ),
            ),
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp.router(
            routerConfig: router,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: TextScaler.linear(textScale)),
              child: child!,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    Iterable<RequestOptions> creates() => server.requests.where(
      (r) => r.uri.path.endsWith('/einvoice/buyer-link'),
    );

    testWidgets('AC1: the history lists the buyer\'s openings beside the '
        'email attempts', (tester) async {
      server.history = [
        _email(2, 'sent', 1),
        _accessed(5, 'qr', format: 'pdf'),
        _accessed(6, 'link', format: 'html'),
        _accessed(7, 'email-link'),
        _created(42, 'qr'),
      ];
      await pump(tester);
      expect(find.text('SMTP accepted'), findsOneWidget);
      expect(find.text('Buyer access'), findsOneWidget);
      expect(find.text('QR accessed'), findsOneWidget);
      expect(find.text('Link accessed'), findsOneWidget);
      expect(find.text('Email link accessed'), findsOneWidget);
      expect(find.text('Invoice PDF'), findsOneWidget);
      expect(find.text('Invoice page'), findsOneWidget);
      // 07:30 UTC is 3:30 PM in Manila.
      expect(
        find.text('Dec 12, 2026, 3:30 PM, Philippine time'),
        findsOneWidget,
      );
      // A share's creation carries no token and shows none.
      expect(find.textContaining('buyer-invoice'), findsNothing);
    });

    testWidgets('AC1: no openings, no access group', (tester) async {
      server.history = [_email(2, 'sent', 1)];
      await pump(tester);
      expect(find.text('Buyer access'), findsNothing);
    });

    testWidgets('AC1: many openings show 10, then all', (tester) async {
      server.history = [
        for (var i = 1; i <= 9; i++) _accessed(i, 'link'),
        for (var i = 1; i <= 4; i++) {..._accessed(i, 'qr'), 'id': 20 + i},
      ];
      await pump(tester);
      expect(
        find.text('Link accessed').evaluate().length +
            find.text('QR accessed').evaluate().length,
        10,
      );
      await tester.ensureVisible(find.text('Show all 13'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Show all 13'));
      await tester.pumpAndSettle();
      expect(
        find.text('Link accessed').evaluate().length +
            find.text('QR accessed').evaluate().length,
        13,
      );
    });

    testWidgets('AC2: an active link is shown again; no new link is made', (
      tester,
    ) async {
      server
        ..history = [_created(42, 'link'), _created(42, 'qr')]
        ..shares = {
          42: {
            'buyerUrl': _oldUrl,
            'buyerQrUrl': _oldQrUrl,
            'expiresAt': '2026-12-18T02:05:00.000Z',
            'invoiceNo': '0000770001',
          },
        };
      await pump(tester);
      await tester.tap(find.text('Create buyer link'));
      await tester.pumpAndSettle();
      expect(creates(), isEmpty);
      expect(find.text(_oldUrl), findsOneWidget);
      expect(
        find.text('Expires Dec 18, 2026, 10:05 AM, Philippine time'),
        findsOneWidget,
      );
      await tester.tap(find.text('Copy link'));
      await tester.pumpAndSettle();
      expect(sharer.copied, [_oldUrl]);
    });

    testWidgets('AC3: with no active link, one new link is made', (
      tester,
    ) async {
      server.history = [
        _created(42, 'qr', expires: '2026-12-13T00:00:00.000Z'),
      ];
      await pump(tester);
      await tester.tap(find.text('Create buyer link'));
      await tester.pumpAndSettle();
      expect(creates(), hasLength(1));
      expect(
        server.requests.where((r) => r.uri.path.contains('/buyer-shares/')),
        isEmpty,
      );
      expect(find.text(_newUrl), findsOneWidget);
    });

    testWidgets('AC3: the server has nothing to show (null): one new link', (
      tester,
    ) async {
      server.history = [_created(42, 'qr')];
      await pump(tester);
      await tester.tap(find.text('Create buyer link'));
      await tester.pumpAndSettle();
      expect(creates(), hasLength(1));
      expect(find.text(_newUrl), findsOneWidget);
    });

    testWidgets('AC4: a refused reveal (403) is denied and makes no link', (
      tester,
    ) async {
      server
        ..history = [_created(42, 'qr')]
        ..shareStatus = 403;
      await pump(tester);
      await tester.tap(find.text('Create buyer link'));
      await tester.pumpAndSettle();
      expect(creates(), isEmpty);
      expect(find.text(BuyerLinkFailure.denied.message), findsOneWidget);
      expect(find.textContaining('buyer-invoice'), findsNothing);
    });

    testWidgets('320 px wide at 200 % text: the history and the sheet do not '
        'overflow', (tester) async {
      server.history = [
        _email(2, 'sent', 1),
        _accessed(5, 'email-link', format: 'pdf'),
        _created(42, 'qr'),
      ];
      server.shares = {
        42: {
          'buyerUrl': _oldUrl,
          'buyerQrUrl': _oldQrUrl,
          'expiresAt': '2026-12-18T02:05:00.000Z',
          'invoiceNo': '0000770001',
        },
      };
      await pump(tester, size: const Size(320, 8000), textScale: 2);
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Create buyer link'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text(_oldUrl), findsOneWidget);
    });

    testWidgets('an opening is one labelled node', (tester) async {
      final handle = tester.ensureSemantics();
      server.history = [_accessed(5, 'qr', format: 'pdf')];
      await pump(tester);
      expect(
        find.bySemanticsLabel(
          'QR accessed. Invoice PDF. Dec 12, 2026, 1:30 PM, Philippine time',
        ),
        findsOneWidget,
      );
      handle.dispose();
    });
  });
}
