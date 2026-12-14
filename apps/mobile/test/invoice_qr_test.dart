// QR-1: the buyer QR in the buyer link sheet, and the invoice (staff) QR
// on an issued invoice.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/delivery/data/buyer_link.dart';
import 'package:mobile/features/delivery/data/invoice_scan.dart';
import 'package:mobile/features/delivery/presentation/buyer_link_action.dart';
import 'package:mobile/features/delivery/presentation/invoice_qr_action.dart';
import 'package:mobile/shared/widgets/display/qr_code_view.dart';

const _link = 'https://app.example.test/buyer-invoice/b1l_aaaaaaaaaaaaaaaaaaaa';
const _qr = 'https://app.example.test/buyer-invoice/b1q_bbbbbbbbbbbbbbbbbbbb';

Map<String, Object?> _body({Object? qr = _qr}) => {
  'buyerUrl': _link,
  'buyerQrUrl': ?qr,
  'expiresAt': '2026-12-20T00:00:00.000Z',
  'invoiceNo': 'SI-000123',
};

Widget _app(Widget child, {bool dark = false, Set<String> hosts = const {}}) =>
    ProviderScope(
      overrides: [appLinkHostsProvider.overrideWithValue(hosts)],
      child: MaterialApp(
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        home: Scaffold(body: child),
      ),
    );

void main() {
  group('buyer QR', () {
    test('the QR link is read from the answer, apart from the link', () {
      final link = parseBuyerLink(_body());
      expect(link.url, _link);
      expect(link.qrUrl, _qr);
      // Neither is ever in what gets printed (P14).
      expect(link.toString(), isNot(contains('buyer-invoice')));
    });

    test('no QR link, or one that is not a buyer link, gives no QR', () {
      expect(parseBuyerLink(_body(qr: null)).qrUrl, isNull);
      expect(parseBuyerLink(_body(qr: 42)).qrUrl, isNull);
      expect(
        parseBuyerLink(_body(qr: 'https://evil.example/login')).qrUrl,
        isNull,
      );
      expect(parseBuyerLink(_body(qr: 'javascript:alert(1)')).qrUrl, isNull);
    });

    testWidgets(
      'the sheet shows the QR above the link, and says who can use it',
      (tester) async {
        final semantics = tester.ensureSemantics();
        await tester.pumpWidget(
          _app(BuyerLinkSheet(link: parseBuyerLink(_body()))),
        );
        expect(find.byType(QrCodeView), findsOneWidget);
        expect(
          find.bySemanticsLabel('Buyer QR code for invoice SI-000123'),
          findsOneWidget,
        );
        // The QR's own link is never written out.
        expect(find.textContaining('b1q_'), findsNothing);
        expect(
          tester.getTopLeft(find.byType(QrCodeView)).dy,
          lessThan(tester.getTopLeft(find.text(_link)).dy),
        );
        expect(find.textContaining('link or QR code'), findsOneWidget);
        expect(find.text('Share link'), findsOneWidget);
        expect(find.text('Copy link'), findsOneWidget);
        semantics.dispose();
      },
    );

    testWidgets('without a QR link the sheet is the link alone', (
      tester,
    ) async {
      await tester.pumpWidget(
        _app(BuyerLinkSheet(link: parseBuyerLink(_body(qr: null)))),
      );
      expect(find.byType(QrCodeView), findsNothing);
      expect(find.text(_link), findsOneWidget);
    });

    testWidgets('360x640 at 200 % text, light and dark: no overflow', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(360, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      for (final dark in [false, true]) {
        await tester.pumpWidget(
          MediaQuery(
            data: const MediaQueryData(
              size: Size(360, 640),
              textScaler: TextScaler.linear(2),
            ),
            child: _app(
              BuyerLinkSheet(link: parseBuyerLink(_body())),
              dark: dark,
            ),
          ),
        );
        expect(tester.takeException(), isNull, reason: 'dark: $dark');
      }
    });
  });

  group('invoice QR', () {
    test('the link is the printed lookup link, which the scanner accepts', () {
      const hosts = {'app.example.test'};
      final url = invoiceQrUrl(hosts, 41);
      expect(url, 'https://app.example.test/accounting/sales-invoice/scan/41');
      expect(classifyScannedCode(url!, hosts), isA<StaffInvoiceCode>());
      // No host configured: the app can't know the address.
      expect(invoiceQrUrl(const {}, 41), isNull);
      expect(invoiceQrUrl(hosts, 0), isNull);
    });

    testWidgets('the row opens the code; hidden when no host is set', (
      tester,
    ) async {
      await tester.pumpWidget(
        _app(const InvoiceQrRow(invoiceId: 41, invoiceNumber: 'SI-000123')),
      );
      expect(find.text('Invoice QR code'), findsNothing);

      await tester.pumpWidget(
        _app(
          const InvoiceQrRow(invoiceId: 41, invoiceNumber: 'SI-000123'),
          hosts: {'app.example.test'},
        ),
      );
      await tester.tap(find.text('Invoice QR code'));
      await tester.pumpAndSettle();
      expect(find.text('QR code for invoice SI-000123'), findsOneWidget);
      expect(find.byType(QrCodeView), findsOneWidget);
      expect(find.textContaining('asks for sign-in'), findsOneWidget);
      await tester.tap(find.text('Close'));
      await tester.pumpAndSettle();
      expect(find.byType(QrCodeView), findsNothing);
    });
  });

  testWidgets('the code is black on white in both themes', (tester) async {
    for (final dark in [false, true]) {
      await tester.pumpWidget(
        _app(
          const Center(
            child: QrCodeView(data: _qr, semanticsLabel: 'Test code'),
          ),
          dark: dark,
        ),
      );
      final tile = tester.widget<Container>(
        find.descendant(
          of: find.byType(QrCodeView),
          matching: find.byType(Container),
        ),
      );
      expect(
        (tile.decoration! as BoxDecoration).color,
        const Color(0xFFFFFFFF),
      );
      expect(tester.getSize(find.byType(QrCodeView)), const Size(220, 220));
    }
  });
}
