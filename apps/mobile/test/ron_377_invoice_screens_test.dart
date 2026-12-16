// RON-377: the invoice register and the invoice detail as the approved
// mockups 04 and 05 show them, inside the real shell, at every width the
// tablet foundation (RON-382) has.
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Odd rows are partly paid, every fourth is a draft, the others are paid.
String _status(int id) => id.isOdd
    ? 'partially_paid'
    : id % 4 == 0
    ? 'draft'
    : 'paid';

Map<String, Object?> _row(int id) => {
  'id': id,
  'invoiceNo': _status(id) == 'draft' ? null : id.toString().padLeft(6, '0'),
  'primaryDocumentNo': id.toString().padLeft(6, '0'),
  'receiptNo': 'R-$id',
  'transactionNo': 'T-$id',
  'transactionDate': '2026-12-01',
  'buyerName': 'Buyer $id Trading Corporation',
  'branchId': 1,
  'status': _status(id),
  'source': _status(id) == 'draft' ? 'draft' : 'electronic',
  'totalAmountDue': '48500.00',
  'balanceDue': _status(id) == 'partially_paid' ? '28500.00' : '0.00',
};

Map<String, Object?> _detail(int id) => {
  ..._row(id),
  'documentLabel': 'Sales Invoice',
  'dueDate': '2026-12-31',
  'paymentStatus': _status(id) == 'draft' ? 'unpaid' : _status(id),
  'recordOrigin': 'system_issued',
  'manualSerial': null,
  'customerId': 3,
  'sourceCustomerName': null,
  'salesType': 'credit',
  'terms': 'Net 30',
  'grossAmount': '48500.00',
  'discountAmount': '0.00',
  'outputVatAmount': '5196.43',
  'netAmount': '43303.57',
  'withholdingTax': '0.00',
  'amountPaid': _status(id) == 'partially_paid' ? '20000.00' : '48500.00',
  'lineItems': [
    for (var n = 1; n <= 2; n++)
      {
        'id': n,
        'lineNo': n,
        'description': 'A rather long item description that wraps onto lines',
        'quantity': '1.0000',
        'unit': n == 1 ? 'month' : null,
        'unitPrice': '24250.00',
        'netAmount': '24250.00',
        'discountAmount': '0.00',
        'grossAmount': '24250.00',
        'vatAmount': '2598.21',
      },
  ],
};

class _Server implements HttpClientAdapter {
  final lists = <Map<String, String>>[];

  /// Set to hold every answer back.
  Completer<void>? hold;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    await hold?.future;
    final path = options.uri.path;
    final query = options.uri.queryParameters;
    final detail = RegExp(r'/invoices/(\d+)$').firstMatch(path);
    final Object? body;
    if (path.endsWith('/setup/state')) {
      body = {
        'companyId': 'c1',
        'isComplete': true,
        'onboardingFinished': true,
        'requirements': const <String, Object?>{},
        'setupSteps': const {'company': true, 'tax': true, 'template': true},
        'skippedSteps': const <Object?>[],
      };
    } else if (detail != null) {
      body = _detail(int.parse(detail.group(1)!));
    } else if (path.endsWith('/accounting/documents')) {
      body = {
        'documents': [
          {
            'id': '6f1b6a8e-1d2c-4a5b-9c3d-000000000001',
            'kind': 'invoice',
            'event': 'invoice_posted',
            'status': 'pending',
            'documentNumber': '000001',
            'invoiceId': 1,
            'paymentId': null,
            'createdAt': '2026-12-01T02:05:00.000Z',
            'readyAt': null,
            'attempts': 0,
            'lastErrorCode': null,
            'retention': null,
          },
        ],
      };
    } else if (path.endsWith('/invoices')) {
      lists.add(query);
      body = [for (var id = 1; id <= 12; id++) _row(id)]
          .where((r) => [null, r['status']].contains(query['status']))
          .skip(int.parse(query['offset'] ?? '0'))
          .toList();
    } else {
      body = const <Object?>[];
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

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

Access _access({bool readOnly = false}) {
  final facts = AccessFacts(
    allowedRoutes: const {
      '/dashboard',
      '/accounting/sales-invoice',
      '/accounting/credit-memo',
    },
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'Example Company',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

final _current = NotifierProvider<_Current, Workspace?>(_Current.new);

/// The ready workspace; null while a switch runs, as `SwitchingWorkspace`.
class _Current extends Notifier<Workspace?> {
  @override
  Workspace? build() => _workspace;

  void set(Workspace? next) => state = next;
}

const _phone = Size(360, 640);
const _wide = Size(1280, 800);
const _sizes = [_phone, Size(600, 960), Size(800, 1280), _wide];

void main() {
  late _Server server;
  late GoRouter router;
  late ProviderContainer container;
  setUp(() => server = _Server());

  Future<void> pump(
    WidgetTester tester,
    String start, {
    Size size = const Size(390, 844),
    double textScale = 1,
    Brightness brightness = Brightness.light,
    bool readOnly = false,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    // The last screen leaves first, while its providers are still alive.
    await tester.pumpWidget(const SizedBox());
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith((ref) async => _access(readOnly: readOnly)),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        sharedPreferencesProvider.overrideWithValue(prefs),
        currentWorkspaceProvider.overrideWith((ref) => ref.watch(_current)),
        cachedRegisterPageProvider.overrideWith((ref) async => null),
      ],
    );
    addTearDown(container.dispose);
    final forms = ShellFormObserver();
    router = GoRouter(
      initialLocation: start,
      routes: [
        ShellRoute(
          observers: [forms],
          builder: (context, state, child) =>
              AppShell(formOpen: forms, sideRail: true, child: child),
          routes: [
            GoRoute(
              path: '/invoices',
              pageBuilder: (context, state) => ListPanePage(
                key: state.pageKey,
                emptyTitle: 'No invoice open',
                emptyMessage: 'Choose an invoice to see it here.',
                child: const InvoiceRegisterScreen(),
              ),
              routes: [
                GoRoute(
                  path: 'new',
                  builder: (context, state) => const Text('New invoice form'),
                ),
                ...invoiceChildRoutes.where(
                  (route) => route is GoRoute && route.path == ':id',
                ),
              ],
            ),
          ],
        ),
      ],
    );
    addTearDown(router.dispose);
    addTearDown(() => tester.pumpWidget(const SizedBox()));
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
          debugShowCheckedModeBanner: false,
          routerConfig: router,
          theme: brightness == Brightness.dark
              ? FlexThemeConfig.dark(AppColorScheme.brand)
              : FlexThemeConfig.light(AppColorScheme.brand),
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

  final add = find.byWidgetPredicate(
    (w) => w is FloatingActionButton && w.tooltip == 'New invoice',
  );
  Finder quick(String label) => find.widgetWithText(ChoiceChip, label);
  bool chosen(WidgetTester tester, String label) =>
      tester.widget<ChoiceChip>(quick(label)).selected;

  test('a period is written once, without repeating month or year', () {
    BusinessDate day(String iso) => BusinessDate.tryParse(iso)!;
    String range(String a, String b) => day(a).rangeLabelTo(day(b));
    expect(range('2026-12-01', '2026-12-15'), 'Dec 1 – 15, 2026');
    expect(range('2026-11-20', '2026-12-05'), 'Nov 20 – Dec 5, 2026');
    expect(range('2025-12-30', '2026-01-02'), 'Dec 30, 2025 – Jan 2, 2026');
    expect(range('2026-12-01', '2026-12-01'), 'Dec 1, 2026');
  });

  group('register', () {
    testWidgets('the quick chips ask the server for their status, show no '
        'count, and are not repeated as an active filter', (tester) async {
      await pump(tester, '/invoices');
      expect(
        [
          for (final chip in tester.widgetList<ChoiceChip>(
            find.byType(ChoiceChip),
          ))
            (chip.label as Text).data,
        ],
        ['All', 'Posted', 'Draft', 'Incomplete drafts'], // RON-418
      );
      expect(chosen(tester, 'All'), isTrue);

      // RON-418: the web's filters.
      await tester.tap(quick('Draft'));
      await tester.pumpAndSettle();
      expect(server.lists.last['status'], 'draft');
      expect(chosen(tester, 'Draft'), isTrue);
      expect(chosen(tester, 'All'), isFalse);
      expect(find.textContaining('Status:'), findsNothing);
      expect(find.text('Clear filters'), findsOneWidget);

      await tester.ensureVisible(quick('Incomplete drafts'));
      await tester.tap(quick('Incomplete drafts'));
      await tester.pumpAndSettle();
      expect(
        container.read(invoiceRegisterFiltersProvider).view,
        RegisterView.incompleteDrafts,
      );

      await tester.ensureVisible(quick('Posted'));
      await tester.tap(quick('Posted'));
      await tester.pumpAndSettle();
      // The web's own rule: every issued invoice, whatever was paid.
      expect(
        container.read(invoiceRegisterFiltersProvider).view,
        RegisterView.submitted,
      );
      expect(server.lists.last.containsKey('status'), isFalse);

      await tester.ensureVisible(quick('All'));
      await tester.tap(quick('All'));
      await tester.pumpAndSettle();
      expect(server.lists.last.containsKey('status'), isFalse);
      expect(find.text('Clear filters'), findsNothing);
    });

    testWidgets('a status only the sheet offers leaves every quick chip off '
        'and keeps its own removable chip', (tester) async {
      await pump(tester, '/invoices');
      container
          .read(invoiceRegisterFiltersProvider.notifier)
          .set(const RegisterFilters(status: ReportStatus.voided));
      await tester.pumpAndSettle();
      // RON-418
      for (final label in ['All', 'Posted', 'Draft', 'Incomplete drafts']) {
        expect(chosen(tester, label), isFalse, reason: label);
      }
      expect(find.text('Status: Voided'), findsOneWidget);
    });

    testWidgets('the period, the count and Clear filters share one line', (
      tester,
    ) async {
      await pump(tester, '/invoices', size: const Size(600, 960));
      container
          .read(invoiceRegisterFiltersProvider.notifier)
          .set(
            RegisterFilters(
              from: BusinessDate.tryParse('2026-12-01'),
              to: BusinessDate.tryParse('2026-12-15'),
            ),
          );
      await tester.pumpAndSettle();
      final line = find.text('Dec 1 – 15, 2026 · Showing all 12 invoices');
      final clear = find.text('Clear filters');
      expect(line, findsOneWidget);
      expect(
        (tester.getCenter(line).dy - tester.getCenter(clear).dy).abs(),
        lessThan(2),
      );
      await tester.tap(clear);
      await tester.pumpAndSettle();
      expect(find.text('Showing all 12 invoices'), findsOneWidget);
    });

    testWidgets('the round + starts an invoice, clear of Back to top, and is '
        'put away with the keyboard up', (tester) async {
      await pump(tester, '/invoices', size: _phone);
      expect(add, findsOneWidget);
      expect(tester.getSize(add), const Size.square(56));
      await tester.drag(
        find.byType(InvoiceRegisterScreen),
        const Offset(0, -900),
      );
      await tester.pumpAndSettle();
      final top = find.byTooltip('Back to top');
      expect(top, findsOneWidget);
      expect(tester.getRect(top).overlaps(tester.getRect(add)), isFalse);

      tester.view.viewInsets = const FakeViewPadding(bottom: 280);
      await tester.pumpAndSettle();
      expect(add, findsNothing);
      tester.view.viewInsets = FakeViewPadding.zero;
      await tester.pumpAndSettle();
      await tester.tap(add);
      await tester.pumpAndSettle();
      expect(find.text('New invoice form'), findsOneWidget);
    });

    testWidgets('without write access there is no +, and no row is covered '
        'by it', (tester) async {
      await pump(tester, '/invoices', readOnly: true);
      expect(add, findsNothing);
      await pump(tester, '/invoices', size: _phone);
      final list = find.descendant(
        of: find.byType(InvoiceRegisterScreen),
        matching: find.byType(Scrollable),
      );
      for (var i = 0; i < 8; i++) {
        await tester.drag(list.last, const Offset(0, -900));
        await tester.pumpAndSettle();
      }
      expect(
        tester.getRect(find.byType(Card).last).bottom,
        lessThanOrEqualTo(tester.getRect(add).top),
      );
    });

    testWidgets('beside its invoice, only the open row carries the mark', (
      tester,
    ) async {
      await pump(tester, '/invoices/1', size: _wide);
      final mark = find.byKey(const ValueKey('open-row-mark'));
      expect(mark, findsOneWidget);
      expect(
        find.descendant(
          of: find.ancestor(of: mark, matching: find.byType(Card)),
          matching: find.text('Buyer 1 Trading Corporation'),
        ),
        findsOneWidget,
      );
      await pump(tester, '/invoices', size: _wide);
      expect(mark, findsNothing);
    });
  });

  group('detail', () {
    final header = find.byType(SummaryHeader);

    testWidgets('opens on the forest card: status words and icon, Total due, '
        'the paid share and what stands for it', (tester) async {
      for (final brightness in Brightness.values) {
        await pump(tester, '/invoices/1', brightness: brightness);
        final colors = Theme.of(tester.element(header)).colorScheme;
        final box = tester.widget<Container>(
          find.descendant(of: header, matching: find.byType(Container)).first,
        );
        expect(
          (box.decoration! as BoxDecoration).color,
          BrandColors.hero(colors).$1,
        );
        for (final words in [
          'Total due',
          '₱48,500.00',
          'Paid ₱20,000.00',
          'Balance ₱28,500.00 of ₱48,500.00',
        ]) {
          expect(
            find.descendant(of: header, matching: find.text(words)),
            findsOneWidget,
            reason: words,
          );
        }
        final status = find.descendant(
          of: header,
          matching: find.widgetWithText(
            StatusPill,
            'Invoice: Posted',
          ), // RON-418
        );
        expect(
          find.descendant(of: status, matching: find.byType(Icon)),
          findsOneWidget,
        );
        expect(
          find.descendant(of: header, matching: find.text('Charge sale')),
          findsOneWidget,
        );
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        await tester.pumpWidget(const SizedBox());
      }
    });

    testWidgets('the bar shows the balance before Collect payment; the '
        'actions and the line unit are there', (tester) async {
      await pump(tester, '/invoices/1');
      final bar = find.byType(StickyActionBar);
      final due = find.descendant(of: bar, matching: find.text('Balance due'));
      final collect = find.widgetWithText(FilledButton, 'Collect payment');
      expect(due, findsOneWidget);
      expect(
        find.descendant(of: bar, matching: find.text('₱28,500.00')),
        findsOneWidget,
      );
      expect(tester.getRect(due).right, lessThan(tester.getRect(collect).left));
      for (final action in [
        'View PDF',
        'Email to buyer',
        'Create buyer link',
        'Payments and receipts',
      ]) {
        expect(find.text(action), findsOneWidget, reason: action);
      }
      await tester.scrollUntilVisible(
        find.text('1 month × ₱24,250.00'),
        200,
        scrollable: find
            .descendant(
              of: find.byType(InvoiceDetailScreen),
              matching: find.byType(Scrollable),
            )
            .first,
      );
      expect(find.text('1 × ₱24,250.00'), findsOneWidget);
    });

    testWidgets('in the pane, the bar belongs to the invoice, not the list', (
      tester,
    ) async {
      await pump(tester, '/invoices/1', size: _wide);
      final pane = tester.getRect(find.byType(InvoiceDetailScreen));
      final collect = tester.getRect(
        find.widgetWithText(FilledButton, 'Collect payment'),
      );
      expect(collect.left, greaterThanOrEqualTo(pane.left));
      expect(collect.right, lessThanOrEqualTo(pane.right));
    });
  });

  testWidgets('a workspace switch clears both panes before the new answers '
      'come (P03)', (tester) async {
    await pump(tester, '/invoices/1', size: _wide);
    expect(find.text('Buyer 1 Trading Corporation'), findsWidgets);
    expect(find.text('₱48,500.00'), findsWidgets);
    expect(find.text('Collect payment'), findsOneWidget);
    server.hold = Completer<void>();
    void gone(String when) {
      for (final text in [
        'Buyer 1 Trading Corporation',
        '₱48,500.00',
        'Collect payment',
      ]) {
        expect(find.text(text), findsNothing, reason: '$text, $when');
      }
    }

    container.read(_current.notifier).set(null);
    await tester.pump();
    gone('while switching');
    container
        .read(_current.notifier)
        .set(
          const Workspace(
            userId: 'u1',
            companyId: 'c2',
            companyName: 'Other Company',
            branchId: 2,
            branchName: 'Other Branch',
            canSwitchCompany: false,
            canSwitchBranch: false,
          ),
        );
    await tester.pump();
    await tester.pump();
    gone('before the new answers');
    server.hold!.complete();
    await tester.pumpAndSettle();
  });

  for (final size in _sizes) {
    for (final brightness in Brightness.values) {
      for (final scale in [1.0, 2.0]) {
        testWidgets('fits ${size.width.toInt()}x${size.height.toInt()}, '
            '${brightness.name}, ${scale}x text, labelled and 48 dp', (
          tester,
        ) async {
          final semantics = tester.ensureSemantics();
          for (final start in ['/invoices', '/invoices/1', '/invoices/2']) {
            await pump(
              tester,
              start,
              size: size,
              brightness: brightness,
              textScale: scale,
            );
            expect(tester.takeException(), isNull, reason: start);
            await expectLater(
              tester,
              meetsGuideline(androidTapTargetGuideline),
            );
            await expectLater(
              tester,
              meetsGuideline(labeledTapTargetGuideline),
            );
            final pages = find.byType(
              start == '/invoices'
                  ? InvoiceRegisterScreen
                  : InvoiceDetailScreen,
            );
            await tester.drag(pages, const Offset(0, -600));
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull, reason: '$start scrolled');
            await tester.pumpWidget(const SizedBox());
          }
          semantics.dispose();
        });
      }
    }
  }
}
