// RON-364: the accounting audit list and entry fit 360x640 at 200 % text,
// in light and dark, in every state. Behaviour is in
// ron_364_accounting_audit_test.dart.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/accounting_audit/data/accounting_audit.dart';
import 'package:mobile/features/accounting_audit/presentation/accounting_audit_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

const _small = Size(360, 640);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access({bool granted = true, bool readOnly = false}) {
  final facts = AccessFacts(
    allowedRoutes: {
      '/accounting/sales-invoice',
      if (granted) '/accounting/audit-trail',
    },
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

final _entry = AccountingAuditEntry(
  id: 7,
  origin: 'audit_log',
  action: 'post',
  module: 'sales-invoice',
  entityName: 'sales_invoice',
  entityId: '41',
  activity: 'Posted the invoice of ACME Trading Corporation of the North',
  createdAt: DateTime.utc(2026, 12, 10, 17, 30),
  branchId: 1,
  userName: 'Maria Cristina Villanueva-Santos',
  userRole: 'super_administrator',
  reference: 'NORTH-BRANCH-2026-0000000041',
  terminalId: 3,
  ipAddress: '2001:0db8:85a3:0000:0000:8a2e:0370:7334',
  userAgent: 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36',
  oldValues: const {'netAmount': '1234567.50', 'status': 'draft'},
  newValues: const {
    'netAmount': '1234567.50',
    'status': 'posted',
    'sha256':
        '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
  },
  sourceInvoiceId: 41,
);

class _Repository implements AccountingAuditRepository {
  _Repository(this.rows, {this.fails = false});

  final List<AccountingAuditEntry> rows;
  final bool fails;

  @override
  Future<AccountingAuditPage> page(
    int offset, {
    int limit = 50,
    String? dateFrom, // RON-454
    String? dateTo,
  }) async {
    if (fails) throw const FormatException('broken');
    return AccountingAuditPage(
      rows: rows,
      total: rows.length + 1,
      truncated: true,
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> _pump(
  WidgetTester tester, {
  Widget screen = const AccountingAuditScreen(),
  Size size = _small,
  double textScale = 2,
  bool dark = false,
  Access? access,
  List<AccountingAuditEntry>? rows,
  bool fails = false,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final container = ProviderContainer(
    overrides: [
      accessProvider.overrideWith((ref) async => access ?? _access()),
      currentWorkspaceProvider.overrideWithValue(_workspace),
      accountingAuditRepositoryProvider.overrideWithValue(
        _Repository(rows ?? [_entry], fails: fails),
      ),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      key: UniqueKey(),
      container: container,
      child: MaterialApp(
        theme: dark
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

/// Scrolls to the end, so every row is laid out.
Future<void> _scrollThrough(WidgetTester tester) async {
  for (var i = 0; i < 12; i++) {
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -400));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  }
}

void main() {
  testWidgets('the list: outputs, scope, then one grouped card', (
    tester,
  ) async {
    await _pump(tester, size: const Size(390, 844), textScale: 1);
    for (final label in ['Export CSV', 'Print', 'Save as PDF']) {
      expect(find.widgetWithText(OutlinedButton, label), findsOneWidget);
    }
    expect(find.text('This branch only: North Branch.'), findsOneWidget);
    expect(find.byType(GroupedListCard), findsOneWidget);
  });

  for (final dark in [false, true]) {
    final mode = dark ? 'dark' : 'light';
    group('360x640 at 200 % text, $mode', () {
      testWidgets('list', (tester) async {
        await _pump(tester, dark: dark);
        expect(tester.takeException(), isNull);
        await _scrollThrough(tester);
      });

      testWidgets('entry', (tester) async {
        await _pump(
          tester,
          dark: dark,
          screen: AccountingAuditEntryScreen(entryId: _entry.routeId),
        );
        expect(tester.takeException(), isNull);
        await _scrollThrough(tester);
        expect(find.text('Open invoice'), findsOneWidget);
      });

      testWidgets('an entry that is no longer loaded', (tester) async {
        await _pump(
          tester,
          dark: dark,
          screen: const AccountingAuditEntryScreen(entryId: 'gone'),
        );
        expect(find.text('Entry not in the list'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });

      testWidgets('read-only, empty, failed and denied', (tester) async {
        await _pump(tester, dark: dark, access: _access(readOnly: true));
        await _scrollThrough(tester);
        await _pump(tester, dark: dark, rows: const []);
        await tester.scrollUntilVisible(
          find.byType(AppEmptyState),
          100,
          scrollable: find.byType(Scrollable).first,
        );
        await _scrollThrough(tester);
        await _pump(tester, dark: dark, fails: true);
        await tester.scrollUntilVisible(
          find.byType(StateView),
          100,
          scrollable: find.byType(Scrollable).first,
        );
        expect(
          tester.widget<StateView>(find.byType(StateView)).state,
          ViewState.failed,
        );
        await _scrollThrough(tester);
        await _pump(tester, dark: dark, access: _access(granted: false));
        expect(
          tester.widget<StateView>(find.byType(StateView)).state,
          ViewState.denied,
        );
        expect(tester.takeException(), isNull);
      });
    });
  }
}
