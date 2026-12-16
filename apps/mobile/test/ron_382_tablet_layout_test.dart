// RON-382: the tablet foundation. Width classes, the side rail, the page
// width, the invoice register beside its open invoice, and the step bar.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/navigation/shell/app_navigation_rail.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/navigation/shell/floating_pill_nav.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/display/step_progress_bar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, Object?> _row(int id) => {
  'id': id,
  'invoiceNo': id.toString().padLeft(6, '0'),
  'primaryDocumentNo': id.toString().padLeft(6, '0'),
  'receiptNo': 'R-$id',
  'transactionNo': 'T-$id',
  'transactionDate': '2026-12-01',
  'buyerName': 'Buyer $id',
  'branchId': 1,
  'status': 'posted',
  'source': 'electronic',
  'totalAmountDue': '1120.00',
  'balanceDue': '0.00',
};

Map<String, Object?> _detail(int id) => {
  ..._row(id),
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-11-15',
  'dueDate': null,
  'paymentStatus': 'paid',
  'recordOrigin': 'system_issued',
  'manualSerial': null,
  'customerId': 3,
  'sourceCustomerName': null,
  'salesType': 'cash',
  'terms': null,
  'grossAmount': '1120.00',
  'discountAmount': '0.00',
  'outputVatAmount': '120.00',
  'netAmount': '1000.00',
  'withholdingTax': '0.00',
  'amountPaid': '1120.00',
  'lineItems': [
    {
      'id': 1,
      'lineNo': 1,
      'description': 'A rather long item description that wraps onto lines',
      'quantity': '1.0000',
      'unitPrice': '1000.00',
      'netAmount': '1000.00',
      'discountAmount': '0.00',
      'grossAmount': '1120.00',
      'vatAmount': '120.00',
    },
  ],
};

class _Server implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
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
      body = {'documents': const <Object?>[]};
    } else if (path.endsWith('/invoices')) {
      final offset = int.parse(options.uri.queryParameters['offset'] ?? '0');
      body = [for (var id = 1; id <= 20; id++) _row(id)].skip(offset).toList();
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

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Staff', 'email': 's@x.test'},
  });
}

class _Workspaces extends WorkspaceController {
  @override
  Future<WorkspaceStep> build() async => const WorkspaceReady(_workspace);
}

const _facts = AccessFacts(
  allowedRoutes: {
    '/dashboard',
    '/accounting/sales-invoice',
    '/accounting/credit-memo',
  },
  isReadOnlyWorkspace: false,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

const _phone = Size(360, 640);
const _medium = Size(600, 960);
const _tablet = Size(800, 1280);
const _wide = Size(1280, 800);

/// A pinned footer over a form, with a field and the unsaved-changes guard.
class _FormPage extends StatelessWidget {
  const _FormPage();

  @override
  Widget build(BuildContext context) => UnsavedChangesGuard(
    dirty: true,
    child: SectionedFormLayout(
      sections: const [
        FormSection(
          title: 'Section',
          children: [TextField(key: ValueKey('form-field'))],
        ),
      ],
      footer: StickyFormFooter(primaryLabel: 'Save', onPrimary: () {}),
    ),
  );
}

void main() {
  late GoRouter router;

  void resize(WidgetTester tester, Size size) {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
  }

  Future<void> pump(
    WidgetTester tester,
    String start, {
    required Size size,
    double textScale = 1,
    Brightness brightness = Brightness.light,
  }) async {
    resize(tester, size);
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final container = ProviderContainer(
      overrides: [
        // RON-417: nothing waits on this phone.
        offlineDraftsProvider.overrideWith((ref) async => const []),
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = _Server(),
        ),
        accessProvider.overrideWith(
          (ref) async => Access(_facts, computeCapabilities(_facts)),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        sharedPreferencesProvider.overrideWithValue(prefs),
        currentWorkspaceProvider.overrideWithValue(_workspace),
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
              path: '/dashboard',
              builder: (context, state) =>
                  const SizedBox.expand(child: Text('Dashboard page')),
            ),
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
                  builder: (context, state) => const _FormPage(),
                ),
                // The app's own detail route.
                ...invoiceChildRoutes.where(
                  (route) => route is GoRoute && route.path == ':id',
                ),
              ],
            ),
            GoRoute(
              path: '/credit-memos',
              builder: (context, state) => const Text('Credit memos page'),
            ),
            GoRoute(
              path: '/more',
              builder: (context, state) => const _FormPage(),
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

  String location() => router.routerDelegate.currentConfiguration.uri.path;
  final register = find.byType(InvoiceRegisterScreen);
  final detail = find.byType(InvoiceDetailScreen);
  final search = find.widgetWithText(TextField, 'Search');
  Finder row(int id) =>
      find.descendant(of: register, matching: find.text('Buyer $id'));

  test('the width alone decides the class', () {
    expect(AppWidthClass.forWidth(599.9), AppWidthClass.compact);
    expect(AppWidthClass.forWidth(600), AppWidthClass.medium);
    expect(AppWidthClass.forWidth(839.9), AppWidthClass.medium);
    expect(AppWidthClass.forWidth(840), AppWidthClass.expanded);
  });

  test('only a list and its records are a pair of panes', () {
    expect(listPaneRoot('/invoices'), '/invoices');
    expect(listPaneRoot('/invoices/12'), '/invoices');
    for (final path in [
      '/invoices/new',
      '/invoices/scan',
      '/invoices/12/edit',
      '/invoices/12/collect',
      '/invoices/12/receipts',
      '/dashboard',
      '/more',
    ]) {
      expect(listPaneRoot(path), isNull, reason: path);
    }
  });

  group('navigation', () {
    testWidgets('a phone has the bottom bar, wider windows the side rail with '
        'the same tabs', (tester) async {
      await pump(tester, '/dashboard', size: _phone);
      expect(find.byType(FloatingPillBottomNav), findsOneWidget);
      expect(find.byType(AppNavigationRail), findsNothing);
      for (final size in [_medium, _tablet, _wide]) {
        resize(tester, size);
        await tester.pumpAndSettle();
        expect(find.byType(FloatingPillBottomNav), findsNothing);
        final rail = find.byType(AppNavigationRail);
        expect(tester.getSize(rail).width, AppLayout.navRailWidth);
        // RON-416
        for (final tab in ['Dashboard', 'Invoices', 'Credit Memos', 'Setup']) {
          expect(
            find.descendant(of: rail, matching: find.text(tab)),
            findsOneWidget,
            reason: '$tab at $size',
          );
        }
      }
      await tester.tap(find.text('Credit Memos').first);
      await tester.pumpAndSettle();
      expect(location(), '/credit-memos');
    });

    testWidgets('forms hide the rail', (tester) async {
      await pump(tester, '/invoices/new', size: _tablet);
      expect(find.byType(AppNavigationRail), findsNothing);
      expect(find.byType(FloatingPillBottomNav), findsNothing);
    });

    testWidgets('a rail tap asks before dropping unsaved changes', (
      tester,
    ) async {
      await pump(tester, '/more', size: _tablet);
      await tester.tap(
        find.descendant(
          of: find.byType(AppNavigationRail),
          matching: find.text('Dashboard'),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
      expect(location(), '/more');
    });

    testWidgets('the rail is reached and left with Tab', (tester) async {
      await pump(tester, '/invoices', size: _wide);
      bool inside(Finder area) {
        final focused = FocusManager.instance.primaryFocus?.context;
        return focused != null &&
            find
                .ancestor(
                  of: find.byElementPredicate((e) => identical(e, focused)),
                  matching: area,
                )
                .evaluate()
                .isNotEmpty;
      }

      var rail = false;
      var list = false;
      for (var i = 0; i < 40 && !(rail && list); i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        rail = rail || inside(find.byType(AppNavigationRail));
        list = list || inside(register);
      }
      expect(rail, isTrue);
      expect(list, isTrue);
    });
  });

  group('page width', () {
    testWidgets('a form is centred, and its pinned footer lines up with it', (
      tester,
    ) async {
      await pump(tester, '/invoices/new', size: _wide);
      final card = tester.getRect(find.byType(FormSection));
      final save = tester.getRect(find.widgetWithText(FilledButton, 'Save'));
      expect(card.width, AppLayout.contentWidth - 32);
      expect(card.center.dx, _wide.width / 2);
      expect(save.left, card.left);
      expect(save.right, card.right);
    });

    testWidgets('outside the shell the same form centres itself', (
      tester,
    ) async {
      resize(tester, _wide);
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SectionedFormLayout(
              sections: const [FormSection(title: 'Section', children: [])],
              footer: StickyFormFooter(primaryLabel: 'Save', onPrimary: () {}),
            ),
          ),
        ),
      );
      final card = tester.getRect(find.byType(FormSection));
      final save = tester.getRect(find.widgetWithText(FilledButton, 'Save'));
      expect(card.width, AppLayout.contentWidth - 32);
      expect((save.left, save.right), (card.left, card.right));
      // The bar itself still spans the window.
      expect(tester.getSize(find.byType(StickyActionBar)).width, _wide.width);
    });

    testWidgets('a phone keeps the whole width', (tester) async {
      await pump(tester, '/invoices/new', size: _phone);
      expect(tester.getSize(find.byType(FormSection)).width, _phone.width - 32);
    });
  });

  group('the register and its invoice', () {
    for (final size in [_phone, _medium, _tablet]) {
      testWidgets('one screen at a time at ${size.width.toInt()}', (
        tester,
      ) async {
        await pump(tester, '/invoices', size: size);
        expect(find.text('No invoice open'), findsNothing);
        await tester.ensureVisible(row(1));
        await tester.pumpAndSettle();
        await tester.tap(row(1));
        await tester.pumpAndSettle();
        expect(location(), '/invoices/1');
        expect(detail, findsOneWidget);
        expect(register, findsNothing, reason: 'covered at $size');
        // The bar names the invoice and has ←.
        expect(
          find.descendant(
            of: find.byType(AppBar),
            matching: find.text('Invoice 000001'),
          ),
          findsOneWidget,
        );
        expect(find.byType(BackButton), findsOneWidget);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
        expect(location(), '/invoices');
        expect(register, findsOneWidget);
      });
    }

    testWidgets('an expanded window shows the list at the left and the open '
        'invoice at the right; another row replaces it; Back closes it', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pump(tester, '/invoices', size: _wide);
      expect(find.text('No invoice open'), findsOneWidget);
      final list = tester.getRect(register);
      expect(list.width, AppLayout.listPaneWidth);
      expect(list.left, AppLayout.navRailWidth);

      await tester.tap(row(1));
      await tester.pumpAndSettle();
      expect(location(), '/invoices/1');
      expect(find.text('No invoice open'), findsNothing);
      expect(tester.getRect(register), list, reason: 'the list stays put');
      expect(tester.getRect(detail).left, greaterThanOrEqualTo(list.right));
      // Each part is named once: the page by the list, the pane by the
      // invoice.
      expect(find.byType(WorkspacePill), findsOneWidget);
      expect(find.byType(BackButton), findsNothing);
      expect(
        find.descendant(of: detail, matching: find.text('Invoice 000001')),
        findsOneWidget,
      );
      // The open row says so, and the list can still be read and used.
      expect(
        tester.getSemantics(row(1)),
        isSemantics(isSelected: true, isButton: true),
      );
      await tester.tap(row(2));
      await tester.pumpAndSettle();
      expect(location(), '/invoices/2');
      expect(detail, findsOneWidget);
      expect(tester.widget<InvoiceDetailScreen>(detail).id, 2);
      expect(
        find.descendant(of: detail, matching: find.text('Invoice 000002')),
        findsOneWidget,
      );
      expect(tester.getSemantics(row(2)), isSemantics(isSelected: true));

      expect(await tester.binding.handlePopRoute(), isTrue);
      await tester.pumpAndSettle();
      expect(location(), '/invoices');
      expect(detail, findsNothing);
      expect(find.text('No invoice open'), findsOneWidget);
      expect(tester.takeException(), isNull);
      semantics.dispose();
    });

    testWidgets('a deep link opens both panes; a form over them hides both', (
      tester,
    ) async {
      await pump(tester, '/invoices/3', size: _wide);
      expect(register, findsOneWidget);
      expect(tester.widget<InvoiceDetailScreen>(detail).id, 3);

      router.go('/invoices/new');
      await tester.pumpAndSettle();
      expect(find.byType(FormSection), findsOneWidget);
      expect(register, findsNothing);
      expect(detail, findsNothing);
    });

    testWidgets('an invoice pushed over another page is a full screen', (
      tester,
    ) async {
      await pump(tester, '/dashboard', size: _wide);
      router.push('/invoices/4');
      await tester.pumpAndSettle();
      expect(detail, findsOneWidget);
      expect(register, findsNothing);
      expect(find.text('Dashboard page'), findsNothing);
      expect(
        tester.getSize(detail).width,
        lessThanOrEqualTo(AppLayout.contentWidth),
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('the keyboard reaches the list beside an open invoice', (
      tester,
    ) async {
      await pump(tester, '/invoices/1', size: _wide);
      var reached = false;
      for (var i = 0; i < 60 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        reached =
            focused?.findAncestorWidgetOfExactType<InvoiceRegisterScreen>() !=
            null;
      }
      expect(reached, isTrue);
    });
  });

  testWidgets('the app’s own router: the rail, both panes, the redirect rules '
      'and a phone again', (tester) async {
    resize(tester, _wide);
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final container = ProviderContainer(
      overrides: [
        // RON-417: nothing waits on this phone.
        offlineDraftsProvider.overrideWith((ref) async => const []),
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = _Server(),
        ),
        authStateProvider.overrideWith(_Auth.new),
        workspaceControllerProvider.overrideWith(_Workspaces.new),
        accessProvider.overrideWith(
          (ref) async => Access(_facts, computeCapabilities(_facts)),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        sharedPreferencesProvider.overrideWithValue(prefs),
        cachedRegisterPageProvider.overrideWith((ref) async => null),
      ],
    );
    addTearDown(container.dispose);
    addTearDown(() => tester.pumpWidget(const SizedBox()));
    final app = container.read(appRouterProvider);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(routerConfig: app),
      ),
    );
    await tester.pump(const Duration(seconds: 1));
    app.go('/invoices/3');
    await tester.pumpAndSettle();
    expect(app.routerDelegate.currentConfiguration.uri.path, '/invoices/3');
    expect(find.byType(AppNavigationRail), findsOneWidget);
    expect(register, findsOneWidget);
    expect(detail, findsOneWidget);
    // A scan link still ends on its invoice, now beside the list.
    app.go('/accounting/sales-invoice/scan/4');
    await tester.pumpAndSettle();
    expect(app.routerDelegate.currentConfiguration.uri.path, '/invoices/4');
    expect(tester.widget<InvoiceDetailScreen>(detail).id, 4);
    expect(register, findsOneWidget);
    resize(tester, _phone);
    await tester.pumpAndSettle();
    expect(find.byType(FloatingPillBottomNav), findsOneWidget);
    expect(register, findsNothing);
    expect(detail, findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  group('turning or resizing the window', () {
    testWidgets('keeps the open invoice, the typed search and the scroll', (
      tester,
    ) async {
      await pump(tester, '/invoices', size: _wide);
      await tester.enterText(search, 'Buyer');
      await tester.pumpAndSettle(const Duration(milliseconds: 500));
      await tester.drag(row(2), const Offset(0, -500));
      await tester.pumpAndSettle();
      ScrollPosition position() => tester
          .state<ScrollableState>(
            find
                .descendant(
                  of: find.descendant(
                    of: find.byType(InvoiceRegisterScreen, skipOffstage: false),
                    matching: find.byType(ListView, skipOffstage: false),
                  ),
                  matching: find.byType(Scrollable, skipOffstage: false),
                )
                .first,
          )
          .position;
      final offset = position().pixels;
      expect(offset, greaterThan(0));
      final registerState = tester.state(register);
      router.go('/invoices/5');
      await tester.pumpAndSettle();
      final detailElement = tester.element(detail);

      for (final size in [_tablet, _phone, _wide]) {
        resize(tester, size);
        await tester.pumpAndSettle();
        expect(location(), '/invoices/5');
        expect(tester.element(detail), same(detailElement), reason: '$size');
        expect(
          tester.state(find.byType(InvoiceRegisterScreen, skipOffstage: false)),
          same(registerState),
        );
        expect(
          register,
          size == _wide ? findsOneWidget : findsNothing,
          reason: 'covered unless expanded, at $size',
        );
        expect(tester.takeException(), isNull, reason: '$size');
      }
      expect(position().pixels, offset);
      expect(tester.widget<TextField>(search).controller!.text, 'Buyer');

      // Back on a phone: the list is there, not left faded out.
      resize(tester, _phone);
      await tester.pumpAndSettle();
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(register.hitTestable(), findsOneWidget);
    });

    testWidgets('an invoice opened on a phone gets its list when widened', (
      tester,
    ) async {
      await pump(tester, '/invoices', size: _phone);
      await tester.ensureVisible(row(1));
      await tester.tap(row(1));
      await tester.pumpAndSettle();
      resize(tester, _wide);
      await tester.pumpAndSettle();
      await tester.tap(row(2));
      await tester.pumpAndSettle();
      expect(location(), '/invoices/2');
      // Not left faded out by the phone's transition.
      for (final fade in tester.widgetList<FadeTransition>(
        find.ancestor(of: register, matching: find.byType(FadeTransition)),
      )) {
        expect(fade.opacity.value, 1);
      }
    });

    testWidgets('keeps a focused field and its text', (tester) async {
      await pump(tester, '/more', size: _phone);
      final field = find.byKey(const ValueKey('form-field'));
      await tester.enterText(field, 'typed');
      final state = tester.state(field);
      for (final size in [_tablet, _wide, _phone]) {
        resize(tester, size);
        await tester.pumpAndSettle();
        expect(tester.state(field), same(state));
        expect(find.text('typed'), findsOneWidget);
        expect(FocusManager.instance.primaryFocus?.context, isNotNull);
        expect(tester.testTextInput.hasAnyClients, isTrue, reason: '$size');
      }
    });
  });

  for (final size in [_phone, _medium, _tablet, _wide]) {
    for (final brightness in Brightness.values) {
      for (final scale in [1.0, 2.0]) {
        testWidgets('no overflow at ${size.width.toInt()}x'
            '${size.height.toInt()}, ${brightness.name}, ${scale}x text', (
          tester,
        ) async {
          for (final start in ['/invoices', '/invoices/1', '/invoices/new']) {
            await pump(
              tester,
              start,
              size: size,
              brightness: brightness,
              textScale: scale,
            );
            expect(tester.takeException(), isNull, reason: start);
            await tester.pumpWidget(const SizedBox());
          }
        });
      }
    }
  }

  group('StepProgressBar', () {
    testWidgets('fills up to the current step and reads as one line', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      for (final scale in [1.0, 2.0]) {
        await tester.pumpWidget(
          MaterialApp(
            home: MediaQuery(
              data: MediaQueryData(textScaler: TextScaler.linear(scale)),
              child: const Material(
                child: StepProgressBar(step: 2, total: 5, label: 'Documents'),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        final colors = Theme.of(
          tester.element(find.byType(StepProgressBar)),
        ).colorScheme;
        for (var i = 1; i <= 5; i++) {
          final box = tester.widget<AnimatedContainer>(
            find.byKey(ValueKey('step-$i')),
          );
          expect(
            (box.decoration! as BoxDecoration).color,
            i <= 2 ? colors.primary : colors.outlineVariant,
          );
        }
        expect(find.text('STEP 2 OF 5 · DOCUMENTS'), findsOneWidget);
        expect(find.semantics.byLabel('Step 2 of 5 · Documents'), findsOne);
        expect(tester.takeException(), isNull);
      }
      semantics.dispose();
    });
  });
}
