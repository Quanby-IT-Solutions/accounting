// RON-408: the invoice list shows what posted credit memos credited, as the
// web's register does (`registerCreditLabel`).
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

Map<String, Object?> _invoice(
  int id, {
  String? credited,
  String total = '1120.00',
  String? net = '1120.00',
}) => {
  'id': id,
  'invoiceNo': '00010$id',
  'primaryDocumentNo': '00010$id',
  'transactionDate': '2026-12-01',
  'buyerName': 'ACME Trading',
  'branchId': 1,
  'status': 'posted',
  'source': 'electronic',
  'recordOrigin': 'system_issued',
  'totalAmountDue': total,
  'netAmount': ?net,
  'balanceDue': total,
  'creditedAmount': ?credited,
};

class _Server implements HttpClientAdapter {
  _Server(this.rows);
  final List<Map<String, Object?>> rows;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final list = options.uri.path.endsWith('/invoices');
    return ResponseBody.fromString(
      jsonEncode(list ? rows : const {'message': 'not found'}),
      list ? 200 : 404,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {'/accounting/sales-invoice'},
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

Future<void> _pump(
  WidgetTester tester,
  List<Map<String, Object?>> rows, {
  Size size = const Size(800, 2000),
  double textScale = 1,
  bool dark = false,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final c = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = _Server(rows),
      ),
      accessProvider.overrideWith((ref) async => _access()),
      currentWorkspaceProvider.overrideWithValue(
        const Workspace(
          userId: 'u1',
          companyId: 'c1',
          companyName: 'Example',
          branchId: 1,
          branchName: 'Head Office',
          canSwitchCompany: false,
          canSwitchBranch: false,
        ),
      ),
      cachedRegisterPageProvider.overrideWith((ref) async => null),
    ],
  );
  addTearDown(c.dispose);
  final router = GoRouter(
    initialLocation: '/invoices',
    routes: [
      GoRoute(
        path: '/invoices',
        builder: (_, _) => const Scaffold(body: InvoiceRegisterScreen()),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: c,
      child: MaterialApp.router(
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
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

void main() {
  group('the web’s rule', () {
    String? label(Map<String, Object?> json) =>
        parseRegisterRow(json).creditLabel;

    test('the whole total, or only part of it', () {
      expect(label(_invoice(1, credited: '1120.00')), 'Credited');
      expect(label(_invoice(1, credited: '500.00')), 'Partly credited');
    });

    test('one centavo short is partly credited, at any size', () {
      // As doubles these two amounts are equal.
      const total = '90071992547409.02';
      expect(
        label(_invoice(1, net: total, credited: '90071992547409.01')),
        'Partly credited',
      );
      expect(label(_invoice(1, net: total, credited: total)), 'Credited');
    });

    test('withholding lowers the amount due, not what can be credited', () {
      Map<String, Object?> row(String credited) =>
          _invoice(1, total: '1100.00', net: '1120.00', credited: credited);
      expect(label(row('1100.00')), 'Partly credited');
      expect(label(row('1120.00')), 'Credited');
    });

    test('none: not sent, as on rows saved before', () {
      final row = parseRegisterRow(_invoice(1, net: null));
      expect(row.creditLabel, isNull);
      expect(row.creditedAmount, isNull);
    });

    test('a malformed amount is refused, never guessed', () {
      expect(
        () => parseRegisterRow({..._invoice(1), 'creditedAmount': 500.0}),
        throwsA(isA<MalformedRegister>()),
      );
    });
  });

  testWidgets('rows: the tag and the amount; total and status unchanged', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await _pump(tester, [
      _invoice(1, credited: '500.00'),
      _invoice(2, credited: '1120.00'),
      _invoice(3),
    ]);
    expect(find.text('Partly credited'), findsOneWidget);
    expect(find.text('Credited ₱500.00'), findsOneWidget);
    expect(find.text('Credited'), findsOneWidget);
    expect(find.text('Credited ₱1,120.00'), findsOneWidget);
    expect(find.text('Total ₱1,120.00'), findsNWidgets(3));
    expect(
      find.descendant(of: find.byType(Card), matching: find.text('Posted')),
      findsNWidgets(3),
    );
    // Under the total, at the same edge.
    final total = tester.getRect(find.text('Total ₱1,120.00').first);
    final credited = tester.getRect(find.text('Credited ₱500.00'));
    expect(credited.top, greaterThanOrEqualTo(total.bottom));
    expect(credited.right, moreOrLessEquals(total.right, epsilon: 1));
    expect(
      find.semantics.byLabel(
        'Invoice 000101, Dec 1, 2026, ACME Trading, Head Office, Electronic, '
        'Posted, Partly credited, Total ₱1,120.00, Credited ₱500.00, '
        'Balance ₱1,120.00',
      ),
      findsOne,
    );
    expect(
      find.semantics.byLabel(
        'Invoice 000103, Dec 1, 2026, ACME Trading, Head Office, Electronic, '
        'Posted, Total ₱1,120.00, Balance ₱1,120.00',
      ),
      findsOne,
    );
    semantics.dispose();
  });

  for (final dark in [false, true]) {
    for (final scale in [1.0, 2.0]) {
      testWidgets('360x640, ${dark ? 'dark' : 'light'}, ${scale}x text: fits', (
        tester,
      ) async {
        await _pump(
          tester,
          [
            _invoice(
              1,
              total: '9999999.99',
              net: '9999999.99',
              credited: '9999999.98',
            ),
          ],
          size: const Size(360, 640),
          textScale: scale,
          dark: dark,
        );
        await tester.scrollUntilVisible(
          find.text('Partly credited'),
          100,
          scrollable: find
              .byWidgetPredicate(
                (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
              )
              .first,
        );
        expect(find.text('Credited ₱9,999,999.98'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
