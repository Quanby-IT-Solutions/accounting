// DLV-4: verified app links for the buyer view and scan destinations.
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/delivery/data/public_buyer_invoice.dart';
import 'package:mobile/features/delivery/presentation/public_buyer_invoice_screen.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';

const _host = 'invoices.example.ph';
const _token = 'Zk3pQ9rT2vW8xY1aB4cD6eF0gH5jK7mN9pR2sT4uV6w';
final _hosts = {_host};

Uri _link(String path, {String scheme = 'https', String host = _host}) =>
    Uri.parse('$scheme://$host$path');

// A minimal PDF header is enough: the fake platform draws the pages.
final _pdf = base64Encode(utf8.encode('%PDF-1.7\nsynthetic'));

void main() {
  group('allowlist (AC1, AC3)', () {
    test('a buyer link on an approved host opens the buyer view at the same '
        'path; its query and fragment are dropped', () {
      expect(
        appLinkLocation(_link('/buyer-invoice/$_token'), _hosts),
        '/buyer-invoice/$_token',
      );
      expect(
        appLinkLocation(
          _link('/buyer-invoice/$_token?companyId=9&next=https://evil.test#x'),
          _hosts,
        ),
        '/buyer-invoice/$_token',
      );
    });

    test('a scan link opens its scan destination, nothing else', () {
      expect(
        appLinkLocation(_link('/accounting/sales-invoice/scan/7'), _hosts),
        '/accounting/sales-invoice/scan/7',
      );
      expect(
        appLinkLocation(
          _link('/accounting/sales-invoice/scan/7?branchId=2'),
          _hosts,
        ),
        '/accounting/sales-invoice/scan/7',
      );
    });

    test('any other host, scheme, port, route or malformed token or id is '
        'ignored', () {
      for (final uri in [
        _link('/buyer-invoice/$_token', host: 'evil.example.com'),
        _link('/buyer-invoice/$_token', scheme: 'http'),
        Uri.parse('https://$_host:8443/buyer-invoice/$_token'),
        Uri.parse('https://user@$_host/buyer-invoice/$_token'),
        _link('/buyer-invoice/short'),
        _link('/buyer-invoice/$_token/extra'),
        _link('/buyer-invoice/'),
        _link('/accounting/sales-invoice/scan/abc'),
        _link('/accounting/sales-invoice/scan/0'),
        _link('/accounting/sales-invoice/scan/7/edit'),
        _link('/accounting/sales-invoice'),
        _link('/dashboard'),
        _link('/'),
      ]) {
        expect(appLinkLocation(uri, _hosts), isNull, reason: '$uri');
      }
      // No approved host configured: nothing opens.
      expect(appLinkLocation(_link('/buyer-invoice/$_token'), {}), isNull);
    });

    test('the ACC-3 reset link still opens as before', () {
      expect(
        appLinkLocation(
          _link('/reset-password?email=a%40b.test&token=t&extra=1'),
          _hosts,
        ),
        '/reset-password?email=a%40b.test&token=t',
      );
    });
  });

  group('routing (AC1, AC4)', () {
    test('the buyer view opens in any session state: no sign-in, workspace '
        'or session check first', () {
      for (final (checked, authenticated, workspace) in [
        (false, false, false),
        (true, false, false),
        (true, true, false),
        (true, true, true),
      ]) {
        expect(
          appRedirect(
            location: '/buyer-invoice/$_token',
            sessionChecked: checked,
            authenticated: authenticated,
            workspaceReady: workspace,
          ),
          isNull,
        );
      }
    });

    test('a buyer token is never remembered as a sign-in destination', () {
      expect(safeReturnTo('/buyer-invoice/$_token'), isNull);
      expect(registeredReturnTo('/buyer-invoice/$_token'), isNull);
    });

    test(
      'AC4: a scan link while signed out asks for sign-in, remembers the '
      'scan destination through workspace selection, then opens its invoice',
      () {
        const scan = '/accounting/sales-invoice/scan/7';
        final toLogin = appRedirect(
          location: scan,
          sessionChecked: true,
          authenticated: false,
          workspaceReady: false,
        );
        expect(
          toLogin,
          Uri(path: '/login', queryParameters: {'from': scan}).toString(),
        );
        final from = Uri.parse(toLogin!).queryParameters['from'];
        expect(registeredReturnTo(from), scan);
        expect(
          appRedirect(
            location: '/login',
            sessionChecked: true,
            authenticated: true,
            workspaceReady: false,
            returnTo: registeredReturnTo(from),
          ),
          Uri(path: '/workspace', queryParameters: {'from': scan}).toString(),
        );
        expect(
          appRedirect(
            location: '/workspace',
            sessionChecked: true,
            authenticated: true,
            workspaceReady: true,
            returnTo: registeredReturnTo(from),
          ),
          '/invoices/7',
        );
        // Signed in with the workspace already resolved: straight to it.
        expect(
          appRedirect(
            location: '/login',
            sessionChecked: true,
            authenticated: true,
            workspaceReady: true,
            returnTo: registeredReturnTo(from),
          ),
          '/invoices/7',
        );
        // Only a well-formed scan destination is remembered.
        expect(registeredReturnTo('$scan/edit'), isNull);
        expect(
          registeredReturnTo('/accounting/sales-invoice/scan/abc'),
          isNull,
        );
      },
    );

    test('AC4: the scan destination becomes the invoice detail only when '
        'signed in with a workspace, never before', () {
      const scan = '/accounting/sales-invoice/scan/7';
      expect(
        appRedirect(
          location: scan,
          sessionChecked: true,
          authenticated: true,
          workspaceReady: true,
        ),
        '/invoices/7',
      );
      expect(
        appRedirect(
          location: scan,
          sessionChecked: false,
          authenticated: false,
          workspaceReady: false,
        ),
        '/startup',
      );
      expect(
        appRedirect(
          location: scan,
          sessionChecked: true,
          authenticated: true,
          workspaceReady: false,
        ),
        '/workspace',
      );
    });
  });

  group('public buyer view', () {
    late _Server server;
    late _FakePlatform platform;

    setUp(() {
      server = _Server();
      platform = _FakePlatform();
    });

    Future<void> pump(
      WidgetTester tester, {
      String token = _token,
      Size size = const Size(800, 1600),
      double textScale = 1,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          publicBuyerDioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          pdfPlatformProvider.overrideWithValue(platform),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/buyer-invoice/$token',
        routes: [
          GoRoute(path: '/', builder: (_, _) => const Text('Home')),
          GoRoute(
            path: '/buyer-invoice/:token',
            builder: (context, state) =>
                PublicBuyerInvoiceScreen(token: state.pathParameters['token']!),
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

    testWidgets('AC1: the bound invoice, its expiry and its PDF, from '
        'publicInvoice and publicInvoicePdf only, with no session, workspace '
        'or staff action', (tester) async {
      await pump(tester);
      expect(find.text('Invoice SI-B001-000000000001'), findsOneWidget);
      expect(find.textContaining('Philippine time'), findsOneWidget);
      expect(find.textContaining('only this invoice'), findsOneWidget);
      expect(platform.rendered, hasLength(1));
      expect(find.bySemanticsLabel('Page 1 of 2'), findsOneWidget);
      expect(server.requests.map((r) => '${r.method} ${r.uri.path}'), [
        'GET /api/v1/einvoice/buyer/$_token',
        'GET /api/v1/einvoice/buyer/$_token/pdf',
      ]);
      for (final request in server.requests) {
        expect(
          request.headers.keys.map((k) => k.toLowerCase()),
          isNot(anyOf(contains('cookie'), contains('x-workspace-company-id'))),
        );
      }
      expect(find.byType(NavigationBar), findsNothing);
      expect(find.text('Create buyer link'), findsNothing);
      expect(find.text('Email to buyer'), findsNothing);

      await tester.tap(find.byTooltip('Share or save'));
      await tester.tap(find.byTooltip('Print'));
      expect(platform.shared.single, utf8.encode('%PDF-1.7\nsynthetic'));
      expect(platform.printed, hasLength(1));
    });

    testWidgets('AC2: an expired or foreign token shows only the expired '
        'state: no invoice number, no PDF request', (tester) async {
      server.invoiceStatus = 404;
      await pump(tester);
      expect(find.text(expiredBuyerLinkMessage), findsOneWidget);
      expect(find.textContaining('SI-B001'), findsNothing);
      expect(find.byTooltip('Share or save'), findsNothing);
      expect(
        server.requests.where((r) => r.uri.path.endsWith('/pdf')),
        isEmpty,
      );
      expect(platform.rendered, isEmpty);
    });

    testWidgets('AC2: a token that expires between the two reads shows the '
        'expired state, not the invoice', (tester) async {
      server.pdfStatus = 404;
      await pump(tester);
      expect(find.text(expiredBuyerLinkMessage), findsOneWidget);
      expect(find.textContaining('SI-B001'), findsNothing);
      expect(platform.rendered, isEmpty);
    });

    testWidgets('a malformed token is not sent to the server at all', (
      tester,
    ) async {
      await pump(tester, token: 'not-a-token');
      expect(find.text(expiredBuyerLinkMessage), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    testWidgets('a server failure (5xx) is failed with retry, not expired', (
      tester,
    ) async {
      server.invoiceStatus = 503;
      await pump(tester);
      expect(find.text(expiredBuyerLinkMessage), findsNothing);
      expect(find.text('Retry'), findsOneWidget);
    });

    testWidgets('Close leaves the buyer view', (tester) async {
      await pump(tester);
      await tester.tap(find.byType(CloseButton));
      await tester.pumpAndSettle();
      expect(find.text('Home'), findsOneWidget);
    });

    testWidgets('a2y: 320 px at 200 % text has no overflow (invoice and '
        'expired), Tab reaches Share, tap targets pass', (tester) async {
      await pump(tester, size: const Size(320, 1600), textScale: 2);
      expect(tester.takeException(), isNull);
      var reached = false;
      for (var i = 0; i < 20 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        if (focused == null) continue;
        reached =
            find
                .ancestor(
                  of: find.byElementPredicate((e) => e == focused),
                  matching: find.byTooltip('Share or save'),
                )
                .evaluate()
                .isNotEmpty ||
            find
                .descendant(
                  of: find.byElementPredicate((e) => e == focused),
                  matching: find.byTooltip('Share or save'),
                )
                .evaluate()
                .isNotEmpty;
      }
      expect(reached, isTrue);
      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();

      await tester.pumpWidget(const SizedBox());
      server.invoiceStatus = 404;
      await pump(tester, size: const Size(320, 1600), textScale: 2);
      expect(tester.takeException(), isNull);
      expect(find.text(expiredBuyerLinkMessage), findsOneWidget);
    });
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int invoiceStatus = 200;
  int pdfStatus = 200;

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  ResponseBody _refused(int status) => _json({
    'success': false,
    'error': {'code': 'NOT_FOUND', 'message': 'anything'},
  }, status: status);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/pdf')) {
      if (pdfStatus != 200) return _refused(pdfStatus);
      return _json({'filename': 'invoice-SI-B001.pdf', 'pdfBase64': _pdf});
    }
    if (path.contains('/einvoice/buyer/')) {
      if (invoiceStatus != 200) return _refused(invoiceStatus);
      return _json({
        'invoiceNo': 'SI-B001-000000000001',
        'expiresAt': '2026-12-18T02:05:00.000Z',
        'html': '<p>ignored by the app</p>',
      });
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}

class _FakePlatform implements PdfPlatform {
  final rendered = <Uint8List>[];
  final shared = <Uint8List>[];
  final printed = <Uint8List>[];

  @override
  Stream<PdfPageImage> pages(Uint8List bytes) async* {
    rendered.add(bytes);
    for (var i = 0; i < 2; i++) {
      final recorder = ui.PictureRecorder();
      Canvas(recorder).drawRect(
        const Rect.fromLTWH(0, 0, 60, 84),
        Paint()..color = const Color(0xFFFFFFFF),
      );
      final image = await recorder.endRecording().toImage(60, 84);
      yield PdfPageImage(image, width: 60, height: 84);
    }
  }

  @override
  Future<void> share(Uint8List bytes, String filename) async =>
      shared.add(bytes);

  @override
  Future<void> print(Uint8List bytes, String name) async => printed.add(bytes);
}
