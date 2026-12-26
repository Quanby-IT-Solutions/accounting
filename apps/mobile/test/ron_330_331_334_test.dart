// RON-330 "Open buyer invoice", RON-331 the register's QR, additional
// details and delivery histories, RON-334 the live template preview.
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
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/presentation/widgets/template_live_preview.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/display/qr_code_view.dart';

const _token = 'b1l_aaaaaaaaaaaaaaaaaaaa';
const _link = 'https://app.example.test/buyer-invoice/$_token';
const _qr = 'https://app.example.test/buyer-invoice/b1q_bbbbbbbbbbbbbbbbbbbb';

const _workspace = Workspace(
  userId: 'user-a',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access() {
  const facts = AccessFacts(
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

Map<String, Object?> _row(int id, {Map<String, Object?> more = const {}}) => {
  'id': id,
  'invoiceNo': '00000$id',
  'transactionNo': 'T-$id',
  'transactionDate': '2026-12-01',
  'documentLabel': 'Sales Invoice',
  'buyerName': 'ACME Trading',
  'branchId': 1,
  'status': 'posted',
  'source': 'electronic',
  'totalAmountDue': '1120.00',
  'balanceDue': '720.00',
  ...more,
};

class _Server implements HttpClientAdapter {
  List<Object?> rows = [];
  List<Object?> history = [];
  final paths = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    paths.add('${options.method} $path');
    Object? body;
    if (path.endsWith('/invoices')) {
      body = rows;
    } else if (path.contains('/buyer-delivery')) {
      body = history;
    } else if (path.contains('/buyer-shares/') ||
        path.endsWith('/buyer-link')) {
      body = {
        'buyerUrl': _link,
        'buyerQrUrl': _qr,
        'expiresAt': '2027-12-20T00:00:00.000Z',
        'invoiceNo': '000001',
      };
    } else {
      body = <Object?>[];
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Map<String, Object?> _share(String channel, {String? firstOpenedAt}) => {
  'id': 9,
  'status': 'created',
  'channel': channel,
  'occurredAt': '2026-12-01T01:00:00.000Z',
  'expiresAt': '2027-12-08T01:00:00.000Z',
  'canReveal': true,
  'firstOpenedAt': firstOpenedAt,
};

Map<String, Object?> _access1(String channel) => {
  'id': 3,
  'status': 'accessed',
  'channel': channel,
  'occurredAt': '2026-12-02T01:00:00.000Z',
  'format': 'pdf',
};

Future<void> _pumpRegister(WidgetTester tester, _Server server) async {
  tester.view.physicalSize = const Size(800, 3000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server,
      ),
      accessProvider.overrideWith((ref) async => _access()),
      currentWorkspaceProvider.overrideWithValue(_workspace),
      cachedRegisterPageProvider.overrideWith((ref) async => null),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: const MaterialApp(home: Scaffold(body: InvoiceRegisterScreen())),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('RON-330 Open buyer invoice', () {
    test('only a usable token gives an in-app location', () {
      expect(buyerViewLocation(_link), '/buyer-invoice/$_token');
      expect(buyerViewLocation('https://a.test/buyer-invoice/short'), isNull);
    });

    testWidgets('the sheet opens the public buyer view in the app', (
      tester,
    ) async {
      final link = BuyerLink(
        url: _link,
        qrUrl: _qr,
        expiresAt: DateTime.utc(2027, 12, 20),
        invoiceNo: 'SI-1',
      );
      final router = GoRouter(
        routes: [
          GoRoute(
            path: '/',
            builder: (_, _) => Scaffold(body: BuyerLinkSheet(link: link)),
          ),
          GoRoute(
            path: '/buyer-invoice/:token',
            builder: (_, state) =>
                Text('buyer view ${state.pathParameters['token']}'),
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(child: MaterialApp.router(routerConfig: router)),
      );
      await tester.ensureVisible(find.text('Open buyer invoice'));
      await tester.tap(find.text('Open buyer invoice'));
      await tester.pumpAndSettle();
      expect(find.text('buyer view $_token'), findsOneWidget);
    });
  });

  group('RON-331 register', () {
    testWidgets('"Additional details" hides type, transaction and balance', (
      tester,
    ) async {
      final server = _Server()..rows = [_row(1)];
      await _pumpRegister(tester, server);
      expect(find.textContaining('T-1'), findsOneWidget);
      expect(find.text('Balance ₱720.00'), findsOneWidget);
      await tester.tap(find.text('Additional details'));
      await tester.pumpAndSettle();
      expect(find.textContaining('T-1'), findsNothing);
      expect(find.textContaining('Sales Invoice'), findsNothing);
      expect(find.text('Balance ₱720.00'), findsNothing);
      expect(find.text('Total ₱1,120.00'), findsOneWidget);
    });

    testWidgets('a row’s Buyer QR code shows the active share only', (
      tester,
    ) async {
      final server = _Server()
        ..rows = [_row(1)]
        ..history = [_share('qr')];
      await _pumpRegister(tester, server);
      await tester.tap(find.byTooltip('Actions for invoice 000001'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Buyer QR code'));
      await tester.pumpAndSettle();
      expect(find.byType(QrCodeView), findsOneWidget);
      expect(find.text('Open buyer invoice'), findsOneWidget);
      expect(server.paths.where((p) => p.startsWith('POST')), isEmpty);
    });

    testWidgets('with no active share the QR sheet says so and makes none', (
      tester,
    ) async {
      final server = _Server()..rows = [_row(1)];
      await _pumpRegister(tester, server);
      await tester.tap(find.byTooltip('Actions for invoice 000001'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Buyer QR code'));
      await tester.pumpAndSettle();
      expect(
        find.text('No active buyer QR code is available for this invoice.'),
        findsOneWidget,
      );
      expect(server.paths.where((p) => p.startsWith('POST')), isEmpty);
    });

    testWidgets('a delivery badge is a 48 dp button to that channel only', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      final server = _Server()
        ..rows = [
          _row(
            1,
            more: {
              'buyerDeliveryStatus': 'sent',
              'buyerAccessModes': ['link'],
            },
          ),
        ]
        ..history = [
          _access1('link'),
          _access1('qr'),
          _share('link', firstOpenedAt: '2026-12-02T01:00:00.000Z'),
          _share('qr'),
        ];
      await _pumpRegister(tester, server);
      expect(find.text('Email sent'), findsOneWidget);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await tester.tap(find.text('Invoice viewed (Link)'));
      await tester.pumpAndSettle();
      expect(find.text('Link history — 000001'), findsOneWidget);
      expect(find.text('First opened'), findsOneWidget);
      expect(find.text('Buyer access'), findsOneWidget);
      expect(find.text('Invoice viewed'), findsOneWidget);
      expect(find.text('Link · Invoice PDF'), findsOneWidget);
      expect(find.text('QR · Invoice PDF'), findsNothing);
      // The active link of this channel is shown again, not made.
      expect(find.text(_link), findsOneWidget);
      expect(server.paths.where((p) => p.startsWith('POST')), isEmpty);
      handle.dispose();
    });

    testWidgets('a channel without an active share offers a new one, once', (
      tester,
    ) async {
      final server = _Server()
        ..rows = [
          _row(
            1,
            more: {
              'buyerCreatedModes': ['qr'],
            },
          ),
        ];
      await _pumpRegister(tester, server);
      await tester.tap(find.text('QR created'));
      await tester.pumpAndSettle();
      expect(
        find.text('No active buyer QR code is available.'),
        findsOneWidget,
      );
      expect(find.text('No recorded events for this channel.'), findsOneWidget);
      await tester.tap(find.text('Create new buyer QR code'));
      await tester.pumpAndSettle();
      expect(find.byType(QrCodeView), findsOneWidget);
      expect(server.paths.where((p) => p.startsWith('POST')), hasLength(1));
    });

    test('legacy badge labels map to their original history modes', () {
      expect(
        [
          'Received',
          'Email received',
          'Legacy delivery',
          'Link created',
          'QR accessed',
          'Link / QR accessed',
        ].map(DeliveryHistoryMode.ofBadge),
        [
          DeliveryHistoryMode.email,
          DeliveryHistoryMode.email,
          DeliveryHistoryMode.email,
          DeliveryHistoryMode.link,
          DeliveryHistoryMode.qr,
          DeliveryHistoryMode.legacy,
        ],
      );
    });

    test('a share keeps whether its opening is tracked', () {
      final history = parseBuyerHistory([
        _share('link'),
        {..._share('qr'), 'id': 10}..remove('firstOpenedAt'),
      ]);
      expect(history.shares.first.tracksOpening, isTrue);
      expect(history.shares.first.firstOpenedAt, isNull);
      expect(history.shares.last.tracksOpening, isFalse);
    });
  });

  testWidgets('RON-334: the live preview follows unsaved entries', (
    tester,
  ) async {
    TemplateDraft draft(String brand, int digits) => TemplateDraft(
      documentTitle: 'Service Invoice',
      numberDigits: digits,
      brandName: brand,
      logoUrl: '',
      logoAlt: '',
      sellerRegisteredName: 'ACME Corporation',
      sellerTin: '123-456-789',
      sellerAddress: 'Manila',
    );
    Widget app(TemplateDraft value) => ProviderScope(
      child: MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: TemplateLivePreview(
              draft: value,
              format: InvoiceFormat.vat,
              vatRegistration: 'vat',
              footer: '',
            ),
          ),
        ),
      ),
    );
    tester.view.physicalSize = const Size(360, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(app(draft('Acme', 6)));
    // RON-402: always open, drawn as the printed invoice.
    await tester.pumpAndSettle();
    expect(find.text('Acme'), findsOneWidget);
    expect(find.text('SERVICE'), findsOneWidget); // RON-402
    expect(find.text('INVOICE'), findsOneWidget); // RON-402
    expect(find.text('Invoice No. 000001'), findsOneWidget); // RON-402
    expect(
      find.text('VAT REG TIN 123-456-789-00000'), // RON-402
      findsOneWidget,
    );
    expect(find.textContaining('DRAFT'), findsOneWidget);
    await tester.pumpWidget(app(draft('Acme Renamed', 8)));
    await tester.pumpAndSettle();
    expect(find.text('Acme Renamed'), findsOneWidget);
    expect(find.text('Invoice No. 00000001'), findsOneWidget); // RON-402
    expect(tester.takeException(), isNull);
  });
}
