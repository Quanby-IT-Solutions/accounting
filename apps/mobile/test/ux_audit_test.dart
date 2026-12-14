// UI/UX audit fixes (UX-001 … UX-026) that no other test covers.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/trim_number.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/presentation/widgets/balance_adjustment.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:shared_preferences/shared_preferences.dart';

double _contrast(Color a, Color b) {
  final x = a.computeLuminance(), y = b.computeLuminance();
  return ((x > y ? x : y) + 0.05) / ((x > y ? y : x) + 0.05);
}

InvoiceDetail _invoice({
  required String total,
  required String paid,
  required String balance,
  String withholding = '0.00',
}) => parseInvoiceDetail({
  'id': 7,
  'invoiceNo': '0000770007',
  'status': 'posted',
  'paymentStatus': 'partial',
  'transactionDate': '2026-12-01',
  'buyerName': 'ACME Trading',
  'lineItems': <Object?>[],
  'grossAmount': total,
  'discountAmount': '0.00',
  'outputVatAmount': '0.00',
  'netAmount': total,
  'withholdingTax': withholding,
  'totalAmountDue': total,
  'amountPaid': paid,
  'balanceDue': balance,
});

void main() {
  for (final (mode, theme) in [
    ('light', FlexThemeConfig.light(AppColorScheme.brand)),
    ('dark', FlexThemeConfig.dark(AppColorScheme.brand)),
  ]) {
    test('UX-026: $mode disabled button and helper text read at 4.5:1', () {
      const disabled = {WidgetState.disabled};
      final button = theme.filledButtonTheme.style!;
      expect(
        _contrast(
          button.foregroundColor!.resolve(disabled)!,
          button.backgroundColor!.resolve(disabled)!,
        ),
        greaterThanOrEqualTo(4.5),
      );
      final helper = theme.inputDecorationTheme.helperStyle!.color!;
      final colors = theme.colorScheme;
      for (final background in [colors.surface, colors.surfaceContainer]) {
        expect(_contrast(helper, background), greaterThanOrEqualTo(4.5));
      }
    });
  }

  test('UX-019: trailing zeros go, significant decimals stay', () {
    expect(formatTrimmed('12.0000'), '12');
    expect(formatTrimmed('1.0000'), '1');
    expect(formatTrimmed('12.5000'), '12.5');
    expect(formatTrimmed('0.0625'), '0.0625');
    expect(formatTrimmed('100'), '100');
  });

  test('UX-012: a balance the rows do not add up to is named', () {
    expect(
      balanceAdjustment(
        _invoice(total: '112.00', paid: '50.00', balance: '42.00'),
      ),
      '−₱20.00',
    );
    expect(
      balanceAdjustment(
        _invoice(total: '112.00', paid: '50.00', balance: '62.00'),
      ),
      isNull,
    );
    expect(
      balanceAdjustment(
        _invoice(
          total: '112.00',
          paid: '110.00',
          balance: '0.00',
          withholding: '2.00',
        ),
      ),
      isNull,
    );
  });

  test('UX-006: no screen says a feature arrives with a ticket', () {
    final literal = RegExp(r'''['"][^'"\n]*[Aa]rrives with''');
    final offenders = [
      for (final file in Directory('lib').listSync(recursive: true))
        if (file is File && file.path.endsWith('.dart'))
          if (file
              .readAsLinesSync()
              .where((line) => !line.trimLeft().startsWith('//'))
              .any(literal.hasMatch))
            file.path,
    ];
    expect(offenders, isEmpty);
  });

  for (final size in const [Size(360, 800), Size(390, 844)]) {
    testWidgets('UX-002: a 12 digit number is never cut short at '
        '${size.width.round()} dp and 130 % text', (tester) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: FlexThemeConfig.light(AppColorScheme.brand),
          home: const MediaQuery(
            data: MediaQueryData(textScaler: TextScaler.linear(1.3)),
            child: Scaffold(
              body: EntityRowTile(
                identifier: true,
                icon: Icons.receipt_long_outlined,
                title: '000077000123',
                subtitle: 'A buyer with a very long registered business name',
                amount: '₱1,234,567.89',
                status: 'Partly paid',
              ),
            ),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      final number = tester.widget<Text>(find.text('000077000123'));
      expect(number.overflow, isNot(TextOverflow.ellipsis));
    });
  }

  testWidgets('UX-001/005/008: a pushed form has one bar and no tabs; the '
      'tab title scrolls away', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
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
    // As in the app's router: the observer tells the shell a form is open.
    final forms = ShellFormObserver();
    final router = GoRouter(
      initialLocation: '/invoices',
      routes: [
        ShellRoute(
          observers: [forms],
          builder: (context, state, child) =>
              AppShell(formOpen: forms, child: child),
          routes: [
            GoRoute(
              path: '/invoices',
              builder: (context, state) => ListView(
                children: [
                  for (var i = 0; i < 40; i++) ListTile(title: Text('Row $i')),
                ],
              ),
              routes: [
                GoRoute(
                  path: 'new',
                  // As in the app: a routed page has no bar of its own.
                  builder: (context, state) => const SizedBox.expand(),
                ),
              ],
            ),
          ],
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          accessProvider.overrideWith(
            (ref) async => Access(facts, computeCapabilities(facts)),
          ),
          sharedPreferencesProvider.overrideWithValue(prefs),
          currentWorkspaceProvider.overrideWithValue(
            const Workspace(
              userId: 'u1',
              companyId: 'c1',
              companyName: 'North Trading Demo',
              branchId: 3,
              branchName: 'North Branch',
              canSwitchCompany: false,
              canSwitchBranch: false,
            ),
          ),
        ],
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
    final slot = find
        .ancestor(
          of: find.byType(TabRootTitleSlot),
          matching: find.byType(ClipRect),
        )
        .first;
    expect(tester.getSize(slot).height, greaterThan(0));

    await tester.drag(find.byType(ListView), const Offset(0, -300));
    await tester.pumpAndSettle();
    expect(tester.getSize(slot).height, 0, reason: 'the title is put away');

    void expectOneBar(String title) {
      expect(find.byType(AppBar), findsOneWidget);
      expect(find.byType(NavigationBar), findsNothing);
      expect(
        find.descendant(of: find.byType(AppBar), matching: find.text(title)),
        findsOneWidget,
      );
    }

    router.go('/invoices/new');
    await tester.pumpAndSettle();
    expectOneBar('New invoice');

    // A form pushed on the shell's navigator owns the only bar.
    Navigator.of(tester.element(find.byType(SizedBox).last)).push<void>(
      MaterialPageRoute(
        builder: (_) =>
            const Scaffold(appBar: AppCompactHeader.sub(title: 'Add item')),
      ),
    );
    await tester.pumpAndSettle();
    expectOneBar('Add item');
  });
}
