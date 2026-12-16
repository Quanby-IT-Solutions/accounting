// RON-413: an issued invoice shows the public QR printed on it, as the web's
// side panel does (`InvoiceCardQr`). The address is a secret like a buyer
// link (P14).
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/delivery/data/buyer_link.dart';
import 'package:mobile/features/delivery/presentation/invoice_qr_action.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/display/qr_code_view.dart';

const _token = 'p1_41_aaaaaaaaaaaaaaaaaaaaaa';
const _public = 'https://invoices.example.test/buyer-invoice/$_token';
const _staff = 'https://app.example.test/accounting/sales-invoice/scan/41';

class _Server implements HttpClientAdapter {
  _Server(this.answer);

  /// The status and body of the next answers.
  (int, Object?) answer;
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return ResponseBody.fromString(
      jsonEncode(answer.$2),
      answer.$1,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Widget _app(
  _Server server, {
  bool shareable = true,
  Set<String> hosts = const {'app.example.test'},
  bool dark = false,
}) => ProviderScope(
  overrides: [
    appLinkHostsProvider.overrideWithValue(hosts),
    currentWorkspaceProvider.overrideWithValue(null),
    dioProvider.overrideWithValue(Dio()..httpClientAdapter = server),
  ],
  child: MaterialApp(
    theme: dark
        ? FlexThemeConfig.dark(AppColorScheme.brand)
        : FlexThemeConfig.light(AppColorScheme.brand),
    home: Scaffold(
      body: InvoiceQrRow(
        invoiceId: 41,
        invoiceNumber: '000101',
        shareable: shareable,
      ),
    ),
  ),
);

Future<void> _open(WidgetTester tester) async {
  await tester.tap(find.text('Invoice QR code'));
  await tester.pumpAndSettle();
}

String _shown(WidgetTester tester) =>
    tester.widget<QrCodeView>(find.byType(QrCodeView)).data;

void main() {
  testWidgets('an issued invoice shows the public code', (tester) async {
    final server = _Server((200, {'url': _public}));
    await tester.pumpWidget(_app(server));
    await _open(tester);

    expect(_shown(tester), _public);
    expect(find.text('Opens without sign-in'), findsOneWidget);
    expect(find.text('Needs sign-in'), findsNothing);
    expect(server.requests.single.method, 'GET');
    expect(
      server.requests.single.uri.path,
      endsWith('/einvoice/printed-qr/41'),
    );
    expect(server.requests.single.headers['Cache-Control'], 'no-store');
    // The address is never written out or read aloud (P14).
    expect(find.textContaining('buyer-invoice'), findsNothing);
    expect(find.textContaining(_token), findsNothing);
    expect(find.bySemanticsLabel(RegExp(_token)), findsNothing);
  });

  testWidgets('it shows without an app link host', (tester) async {
    final server = _Server((200, {'url': _public}));
    await tester.pumpWidget(_app(server, hosts: const {}));
    await _open(tester);
    expect(_shown(tester), _public);
  });

  testWidgets('no public address: the staff code', (tester) async {
    final server = _Server((200, {'url': null}));
    await tester.pumpWidget(_app(server));
    await _open(tester);
    expect(_shown(tester), _staff);
    expect(find.text('Needs sign-in'), findsOneWidget);
    expect(find.text('Opens without sign-in'), findsNothing);
  });

  testWidgets('no public address and no host: it says there is no code', (
    tester,
  ) async {
    final server = _Server((200, {'url': null}));
    await tester.pumpWidget(_app(server, hosts: const {}));
    await _open(tester);
    expect(find.byType(QrCodeView), findsNothing);
    expect(
      find.text('No QR code is available for this invoice.'),
      findsOneWidget,
    );
  });

  testWidgets('a voided invoice shows the staff code and asks nothing', (
    tester,
  ) async {
    final server = _Server((200, {'url': _public}));
    await tester.pumpWidget(_app(server, shareable: false));
    await _open(tester);
    expect(_shown(tester), _staff);
    expect(find.text('Needs sign-in'), findsOneWidget);
    expect(server.requests, isEmpty);
  });

  testWidgets('a failed load says so, and Try again loads it', (tester) async {
    final server = _Server((500, {'message': 'secret $_public'}));
    await tester.pumpWidget(_app(server));
    await _open(tester);
    expect(find.byType(QrCodeView), findsNothing);
    expect(
      find.text('The invoice QR code could not be loaded. Try again.'),
      findsOneWidget,
    );
    expect(find.textContaining('secret'), findsNothing);

    server.answer = (200, {'url': _public});
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(_shown(tester), _public);
    expect(server.requests, hasLength(2));
  });

  testWidgets('a refusal is denied, with nothing to retry', (tester) async {
    final server = _Server((403, {'message': 'no'}));
    await tester.pumpWidget(_app(server));
    await _open(tester);
    expect(find.byType(QrCodeView), findsNothing);
    expect(
      find.text(
        'Your account can’t see this invoice’s QR code in this workspace.',
      ),
      findsOneWidget,
    );
    expect(find.text('Try again'), findsNothing);
  });

  testWidgets('360x640 at 200 % text, light and dark: no overflow', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final dark in [false, true]) {
      for (final status in [200, 500]) {
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pumpWidget(
          _app(_Server((status, {'url': _public})), dark: dark),
        );
        await _open(tester);
        expect(
          tester.takeException(),
          isNull,
          reason: 'dark: $dark, status: $status',
        );
      }
    }
  });

  test('only a buyer address is accepted, and it is never printed', () {
    expect(parsePrintedInvoiceQr({'url': null}), isNull);
    final qr = parsePrintedInvoiceQr({'url': _public})!;
    expect(qr.url, _public);
    expect('$qr', isNot(contains(_token)));
    for (final bad in [
      null,
      'text',
      <String, Object?>{},
      {'url': 42},
      {'url': 'javascript:alert(1)'},
      {'url': 'https://evil.example/login'},
      {'url': 'https://user:pass@evil.example/buyer-invoice/$_token'},
    ]) {
      expect(
        () => parsePrintedInvoiceQr(bad),
        throwsA(isA<MalformedBuyerLink>()),
        reason: '$bad',
      );
    }
  });
}
