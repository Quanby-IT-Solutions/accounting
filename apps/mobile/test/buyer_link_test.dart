// DLV-1: create and share a buyer link.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/delivery/data/buyer_link.dart';
import 'package:mobile/features/delivery/presentation/buyer_link_action.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/observability/redaction.dart';
import 'package:mobile/services/observability/sentry_scrub.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

const _token = 'Zk3pQ9rT2vW8xY1aB4cD6eF0gH5jK7mN9pR2sT4uV6w';
const _url = 'https://invoices.example.ph/buyer-invoice/$_token';
const _expires = '2026-12-18T02:05:00.000Z';

Map<String, Object?> _detail(
  int id, {
  String status = 'posted',
  String origin = 'system_issued',
  String? manual,
  String payment = 'paid',
}) => {
  'id': id,
  'invoiceNo': '000077000$id',
  'primaryDocumentNo': '000077000$id',
  'receiptNo': 'R-$id',
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-12-11',
  'dueDate': null,
  'status': status,
  'paymentStatus': payment,
  'recordOrigin': origin,
  'manualSerial': manual,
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

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access({bool readOnly = false, bool invoices = true}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', if (invoices) '/accounting/sales-invoice'},
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

InvoiceDetail _parsed(Map<String, Object?> json) => parseInvoiceDetail(json);

void main() {
  group('eligibility (AC3)', () {
    test('only an issued, confirmed electronic invoice can be shared', () {
      expect(canShareWithBuyer(_parsed(_detail(1))), isTrue);
      expect(
        canShareWithBuyer(_parsed(_detail(1, status: 'partially_paid'))),
        isTrue,
      );
      expect(canShareWithBuyer(_parsed(_detail(2, status: 'draft'))), isFalse);
      expect(
        canShareWithBuyer(_parsed(_detail(3, origin: 'historical'))),
        isFalse,
      );
      expect(
        canShareWithBuyer(_parsed(_detail(4, manual: 'BKLT-0001'))),
        isFalse,
      );
      expect(
        canShareWithBuyer(_parsed(_detail(5, payment: 'unconfirmed'))),
        isFalse,
      );
      expect(
        canShareWithBuyer(_parsed(_detail(6, status: 'cancelled'))),
        isFalse,
      );
    });
  });

  group('parsing (AC1)', () {
    test('the link and its expiry; anything else is refused, and the link '
        'never appears in toString', () {
      final link = parseBuyerLink({
        'buyerUrl': _url,
        'expiresAt': _expires,
        'invoiceNo': '0000770001',
      });
      expect(link.url, _url);
      expect(link.expiresAt, DateTime.parse(_expires));
      expect('$link', isNot(contains(_token)));
      for (final bad in [
        {
          'buyerUrl': 'javascript:alert(1)',
          'expiresAt': _expires,
          'invoiceNo': 'x',
        },
        {
          'buyerUrl': 'https://x.ph/other/abc',
          'expiresAt': _expires,
          'invoiceNo': 'x',
        },
        {'buyerUrl': _url, 'expiresAt': 'soon', 'invoiceNo': 'x'},
        {
          'buyerUrl': 'https://u:p@x.ph/buyer-invoice/abc',
          'expiresAt': _expires,
          'invoiceNo': 'x',
        },
      ]) {
        expect(
          () => parseBuyerLink(bad),
          throwsA(isA<MalformedBuyerLink>()),
          reason: '$bad',
        );
      }
    });
  });

  group('scrubbers (AC2, P14)', () {
    test('a buyer link never leaves the device in a crash report, breadcrumb '
        'or analytics property', () {
      final event = SentryEvent(
        message: SentryMessage('Opening $_url failed'),
        exceptions: [
          SentryException(type: 'StateError', value: 'Bad link $_url'),
        ],
        breadcrumbs: [
          Breadcrumb(message: 'share $_url', data: {'buyerUrl': _url}),
          Breadcrumb.http(url: Uri.parse(_url), method: 'GET'),
        ],
        // ignore: deprecated_member_use
        extra: {'buyerUrl': _url, 'buyerLinkUrl': _url},
        request: SentryRequest(url: _url),
      );
      final scrubbed = scrubSentryEvent(event)!;
      final crumbs = [
        for (final crumb in scrubbed.breadcrumbs ?? const <Breadcrumb>[])
          if (scrubBreadcrumb(crumb) case final kept?) kept,
      ];
      final sent = jsonEncode({
        'event': scrubbed.toJson(),
        'crumbs': [for (final c in crumbs) c.toJson()],
      });
      expect(sent, isNot(contains(_token)));

      final analytics = scrubAnalyticsProperties({
        'buyerUrl': _url,
        'buyerLinkUrl': _url,
        'href': _url,
      });
      expect(jsonEncode(analytics), isNot(contains(_token)));
      expect(sanitizeLogUrl(_url), isNot(contains(_token)));
      expect(sanitizeExportText('failed: $_url'), isNot(contains(_token)));
    });

    test('no failure message carries the link', () {
      for (final failure in BuyerLinkFailure.values) {
        expect(failure.message, isNot(contains('buyer-invoice')));
      }
      expect('${const MalformedBuyerLink()}', isNot(contains(_token)));
    });
  });

  group('screen', () {
    late _Server server;
    late _FakeSharer sharer;

    setUp(() {
      server = _Server();
      sharer = _FakeSharer();
    });

    Future<void> pump(
      WidgetTester tester, {
      int id = 1,
      Access? access,
      Size size = const Size(800, 3000),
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
          accessProvider.overrideWith((ref) async => access ?? _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          buyerLinkSharerProvider.overrideWithValue(sharer),
          workspaceCacheStoreProvider.overrideWith(
            (ref) => throw UnsupportedError('no cache'),
          ),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/invoices/$id',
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

    testWidgets('AC1: "Create buyer link" calls createBuyerLink once, without '
        'an idempotency key, and shows the link and its expiry', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.text('Create buyer link'));
      await tester.pumpAndSettle();
      final request = creates().single;
      expect(request.method, 'POST');
      expect(request.data, {'id': 1});
      expect(
        request.headers.keys.map((k) => k.toLowerCase()),
        isNot(contains('idempotency-key')),
      );
      expect(find.text('Buyer link for invoice 0000770001'), findsOneWidget);
      expect(find.text(_url), findsOneWidget);
      // 02:05 UTC is 10:05 AM in Manila.
      expect(
        find.text('Expires Dec 18, 2026, 10:05 AM, Philippine time'),
        findsOneWidget,
      );
      expect(
        find.textContaining('does not give permanent access'),
        findsOneWidget,
      );
    });

    testWidgets('AC2: Copy and Share hand over exactly the link (OS share '
        'sheet)', (tester) async {
      await pump(tester);
      await tester.tap(find.text('Create buyer link'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Copy link'));
      await tester.pumpAndSettle();
      expect(sharer.copied, [_url]);
      expect(find.text('Link copied'), findsOneWidget);
      await tester.tap(find.text('Share link'));
      await tester.pumpAndSettle();
      expect(sharer.shared, [_url]);
      expect(sharer.subjects, ['Invoice 0000770001']);
    });

    for (final (name, json) in [
      ('a draft', _detail(2, status: 'draft')),
      ('a historical record', _detail(3, origin: 'historical')),
      ('a paper record', _detail(4, manual: 'BKLT-0001')),
    ]) {
      testWidgets('AC3: $name has no buyer link action', (tester) async {
        server.details[json['id']! as int] = json;
        await pump(tester, id: json['id']! as int);
        // RON-418: a draft is named by its record, never by a number.
        expect(
          find.textContaining(
            json['status'] == 'draft' ? 'Invoice draft 2' : 'Invoice 000077000',
          ),
          findsWidgets,
        );
        expect(find.text('Create buyer link'), findsNothing);
      });
    }

    testWidgets('AC4: without invoice.delivery.send the action is absent; a '
        'read-only workspace shows it disabled with the reason', (
      tester,
    ) async {
      await pump(tester, access: _access(readOnly: true));
      final button = tester.widget<OutlinedButton>(
        find.ancestor(
          of: find.text('Create buyer link'),
          matching: find.byType(OutlinedButton),
        ),
      );
      expect(button.onPressed, isNull);
      expect(find.text(readOnlyReason), findsOneWidget);
      expect(creates(), isEmpty);
    });

    testWidgets('AC4: a server refusal (403) shows it and no link', (
      tester,
    ) async {
      server.linkStatus = 403;
      await pump(tester);
      await tester.tap(find.text('Create buyer link'));
      await tester.pumpAndSettle();
      expect(find.text(BuyerLinkFailure.denied.message), findsOneWidget);
      expect(find.textContaining('buyer-invoice'), findsNothing);
    });

    testWidgets('a lost answer is "not confirmed" and is never resent; a '
        'second tap while creating sends nothing', (tester) async {
      server.offline = true;
      await pump(tester);
      await tester.tap(find.text('Create buyer link'));
      await tester.pump();
      // Taps while it is on its way do nothing.
      expect(find.text('Creating link…'), findsOneWidget);
      await tester.tap(find.text('Creating link…'), warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(creates(), hasLength(1));
      expect(find.text(BuyerLinkFailure.unconfirmed.message), findsOneWidget);
      expect(find.text('Buyer link for invoice 0000770001'), findsNothing);
    });

    testWidgets('after a link is shared, another invoice opens normally', (
      tester,
    ) async {
      server.details[2] = _detail(2, status: 'draft');
      await pump(tester);
      await tester.tap(find.text('Create buyer link'));
      await tester.pumpAndSettle();
      Navigator.of(tester.element(find.text('Share link'))).pop();
      await tester.pumpAndSettle();
      GoRouter.of(
        tester.element(find.text('Create buyer link')),
      ).go('/invoices/2');
      await tester.pumpAndSettle();
      expect(find.text('Invoice draft 2'), findsOneWidget); // RON-418
    });

    testWidgets('320 px wide at 200% text: the invoice and the link sheet do '
        'not overflow', (tester) async {
      await pump(tester, size: const Size(320, 6000), textScale: 2);
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Create buyer link'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Share link'), findsOneWidget);
    });

    Future<bool> tabReaches(WidgetTester tester, Finder target) async {
      for (var i = 0; i < 40; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        if (focused == null) continue;
        final node = find.byElementPredicate((e) => e == focused);
        if (find.descendant(of: node, matching: target).evaluate().isNotEmpty ||
            find.ancestor(of: node, matching: target).evaluate().isNotEmpty) {
          return true;
        }
      }
      return false;
    }

    testWidgets('Tab reaches Create, then Copy and Share in the sheet; the '
        'link and expiry are labelled', (tester) async {
      final handle = tester.ensureSemantics();
      await pump(tester);
      expect(await tabReaches(tester, find.text('Create buyer link')), isTrue);
      await tester.tap(find.text('Create buyer link'));
      await tester.pumpAndSettle();
      expect(await tabReaches(tester, find.text('Copy link')), isTrue);
      expect(await tabReaches(tester, find.text('Share link')), isTrue);
      expect(find.bySemanticsLabel(RegExp('^Buyer link')), findsWidgets);
      expect(
        find.bySemanticsLabel(RegExp(r'^Expires Dec 18, 2026')),
        findsOneWidget,
      );
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });
  });
}

class _FakeSharer implements BuyerLinkSharer {
  final copied = <String>[];
  final shared = <String>[];
  final subjects = <String>[];

  @override
  Future<void> copy(String url) async => copied.add(url);

  @override
  Future<void> share(
    String url, {
    required String subject,
    Rect? origin,
  }) async {
    shared.add(url);
    subjects.add(subject);
  }
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  final details = <int, Map<String, Object?>>{1: _detail(1)};
  int linkStatus = 200;
  bool offline = false;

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
    if (path.endsWith('/einvoice/buyer-link')) {
      await Future<void>.delayed(const Duration(milliseconds: 50));
      if (offline) {
        throw DioException.connectionError(
          requestOptions: options,
          reason: 'offline',
        );
      }
      if (linkStatus != 200) {
        return _json({
          'success': false,
          'error': {'code': 'FORBIDDEN', 'message': 'anything'},
        }, status: linkStatus);
      }
      return _json({
        'buyerUrl': _url,
        'expiresAt': _expires,
        'invoiceNo': '0000770001',
      });
    }
    if (RegExp(r'/invoices/\d+$').hasMatch(path)) {
      return _json(details[int.parse(options.uri.pathSegments.last)]);
    }
    if (path.endsWith('/accounting/documents')) return _json({'documents': []});
    return _json([]);
  }

  @override
  void close({bool force = false}) {}
}
