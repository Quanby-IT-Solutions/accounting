// DLV-3: scan a printed invoice QR.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/features/delivery/data/invoice_scan.dart';
import 'package:mobile/features/delivery/presentation/invoice_scan_screen.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

const _host = 'invoices.example.test';
const _token = 'Zk3pQ9rT2vW8xY1aB4cD6eF0gH5jK7mN9pR2sT4uV6w';
const _staffQr = 'https://$_host/accounting/sales-invoice/scan/7';

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

void main() {
  group('what a QR is (AC1, AC3)', () {
    final hosts = {_host};

    test('a staff QR on the approved host names its invoice', () {
      final code = classifyScannedCode(' $_staffQr ', hosts);
      expect(code, isA<StaffInvoiceCode>());
      expect((code as StaffInvoiceCode).invoiceId, 7);
    });

    test('the signed code printed on an invoice names that invoice', () {
      final code = classifyScannedCode(
        'https://$_host/buyer-invoice/p1_7_aB3dE5gH7jK9mN1pQ3sT5u',
        hosts,
      );
      expect(code, isA<StaffInvoiceCode>());
      expect((code as StaffInvoiceCode).invoiceId, 7);
    });

    test('a buyer link is a buyer link, never a staff invoice', () {
      final code = classifyScannedCode(
        'https://$_host/buyer-invoice/$_token',
        hosts,
      );
      expect(code, isA<BuyerLinkCode>());
      expect((code as BuyerLinkCode).location, '/buyer-invoice/$_token');
    });

    test('another host, scheme, route, an altered path or plain text is '
        'unsupported', () {
      for (final raw in [
        'https://evil.example.com/accounting/sales-invoice/scan/7',
        'http://$_host/accounting/sales-invoice/scan/7',
        'https://$_host/accounting/sales-invoice/scan/7x',
        'https://$_host/accounting/sales-invoice/scan/-7',
        'https://$_host/accounting/sales-invoice?invoice=7',
        'https://$_host/dashboard',
        '/accounting/sales-invoice/scan/7',
        '0000770007',
        'not a link',
      ]) {
        expect(
          classifyScannedCode(raw, hosts),
          isA<UnsupportedCode>(),
          reason: raw,
        );
      }
      expect(classifyScannedCode(_staffQr, {}), isA<UnsupportedCode>());
    });
  });

  group('scanner screen', () {
    late _Server server;
    late _FakeCamera camera;

    setUp(() {
      server = _Server();
      camera = _FakeCamera();
    });

    Future<ProviderContainer> pump(
      WidgetTester tester, {
      Size size = const Size(800, 1600),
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
          appLinkHostsProvider.overrideWithValue({_host}),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          qrCameraProvider.overrideWithValue(camera.build),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/invoices/scan',
        routes: [
          GoRoute(
            path: '/invoices',
            builder: (_, _) => Consumer(
              builder: (_, ref, _) => Text(
                'Register "${ref.watch(invoiceRegisterFiltersProvider).search}"',
              ),
            ),
            routes: [
              GoRoute(
                path: 'scan',
                builder: (_, _) => const Scaffold(body: InvoiceScanScreen()),
              ),
              GoRoute(
                path: ':id',
                builder: (_, state) =>
                    Text('Invoice detail ${state.pathParameters['id']}'),
              ),
            ],
          ),
          GoRoute(
            path: '/buyer-invoice/:token',
            builder: (_, _) => const Text('Public buyer view'),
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
      return c;
    }

    Future<void> scan(WidgetTester tester, String code) async {
      camera.onCode!(code);
      await tester.pumpAndSettle();
    }

    List<RequestOptions> lookups() =>
        server.requests.where((r) => r.uri.path.endsWith('/scan')).toList();

    testWidgets('AC1: a staff QR is checked by the server in the current '
        'workspace, then the invoice detail opens', (tester) async {
      await pump(tester);
      expect(find.bySemanticsLabel(RegExp('^Camera view')), findsOneWidget);
      await scan(tester, _staffQr);
      final lookup = lookups().single;
      expect(
        lookup.uri.path,
        '/api/v1/sales-invoice-official-receipt/invoices/7/scan',
      );
      expect(lookup.method, 'GET');
      expect(lookup.headers['Cache-Control'], 'no-store');
      expect(find.text('Invoice detail 7'), findsOneWidget);
    });

    testWidgets('AC2: another company\'s invoice or an altered ID (refused) '
        'shows only that it can\'t be opened, never the invoice', (
      tester,
    ) async {
      for (final status in [404, 400]) {
        server.status = status;
        await pump(tester);
        await scan(tester, _staffQr);
        expect(find.text(scanUnavailableMessage), findsOneWidget);
        expect(find.textContaining('Invoice detail'), findsNothing);
        await tester.pumpWidget(const SizedBox());
      }
      // An answer for a different invoice is not trusted either.
      server.status = 200;
      server.answerId = 8;
      await pump(tester);
      await scan(tester, _staffQr);
      expect(find.text(scanUnavailableMessage), findsOneWidget);
      expect(find.textContaining('Invoice detail'), findsNothing);
    });

    testWidgets('AC3: a buyer link opens the public view with no staff '
        'lookup; another host is ignored and Retry scans again', (
      tester,
    ) async {
      await pump(tester);
      await scan(
        tester,
        'https://evil.example.com/accounting/sales-invoice/scan/7',
      );
      expect(find.text(scanUnsupportedMessage), findsOneWidget);
      expect(server.requests, isEmpty);
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel(RegExp('^Camera view')), findsOneWidget);
      await scan(tester, 'https://$_host/buyer-invoice/$_token');
      expect(find.text('Public buyer view'), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    testWidgets('AC4: with the camera denied, invoice number search stays '
        'available and opens the register searched', (tester) async {
      camera.denied = true;
      await pump(tester);
      expect(find.text(cameraDeniedMessage), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextField, 'Invoice number'),
        ' SI-B001-000000000001 ',
      );
      await tester.tap(find.byTooltip('Search invoices'));
      await tester.pumpAndSettle();
      expect(find.text('Register "SI-B001-000000000001"'), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    testWidgets('AC5: without invoice.register.view the server refuses (403, '
        'audited there) and the app shows denied', (tester) async {
      server.status = 403;
      await pump(tester);
      await scan(tester, _staffQr);
      expect(lookups(), hasLength(1));
      expect(find.text(scanDeniedMessage), findsOneWidget);
      expect(find.textContaining('Invoice detail'), findsNothing);
    });

    testWidgets('a 5xx is failed with Retry, not denied', (tester) async {
      server.status = 503;
      await pump(tester);
      await scan(tester, _staffQr);
      expect(find.text('Retry'), findsOneWidget);
      expect(find.text(scanDeniedMessage), findsNothing);
    });

    testWidgets('a2y: 320 px at 200 % text has no overflow (camera, denied, '
        'camera refused), Tab reaches the number search, tap targets pass', (
      tester,
    ) async {
      await pump(tester, size: const Size(320, 1400), textScale: 2);
      expect(tester.takeException(), isNull);
      var reached = false;
      for (var i = 0; i < 20 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        reached =
            focused != null &&
            find
                .ancestor(
                  of: find.byElementPredicate((e) => e == focused),
                  matching: find.widgetWithText(TextField, 'Invoice number'),
                )
                .evaluate()
                .isNotEmpty;
      }
      expect(reached, isTrue);
      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
      server.status = 403;
      await scan(tester, _staffQr);
      expect(tester.takeException(), isNull);
      expect(find.text(scanDeniedMessage), findsOneWidget);

      await tester.pumpWidget(const SizedBox());
      camera.denied = true;
      await pump(tester, size: const Size(320, 1400), textScale: 2);
      expect(tester.takeException(), isNull);
      expect(find.text(cameraDeniedMessage), findsOneWidget);
    });
  });
}

/// Stands in for the camera: the test scans by calling [onCode].
class _FakeCamera {
  bool denied = false;
  void Function(String code)? onCode;

  Widget build(
    BuildContext context,
    void Function(String code) onCode,
    VoidCallback onCameraDenied,
  ) {
    this.onCode = onCode;
    if (denied) {
      WidgetsBinding.instance.addPostFrameCallback((_) => onCameraDenied());
    }
    return const ColoredBox(color: Colors.black);
  }
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int status = 200;
  int answerId = 7;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final body = status == 200
        ? {'id': answerId}
        : {
            'success': false,
            'error': {'code': 'REFUSED', 'message': 'Invoice R-1 of North'},
          };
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
