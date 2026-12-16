// RON-378: a new invoice in three steps (mockup 06), opened by the app's own
// route inside the real shell. The steps arrange the sections of the one-page
// editor; the entries, the preview and the send are the same.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_scan_sheet.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _customer = {
  'id': '2',
  'customerNo': 'C-2',
  'status': 'Active',
  'name': 'North Buyer Trading Corporation',
  'type': 'Company',
  'tin': '123-456-789-00000',
  'email': 'a@b.c',
  'phone': '1',
  'address': '12 Example Street, Makati City',
  'creditLimit': '0.00',
  'balance': '0.00',
  'arStatus': 'Current',
  'isProtected': 'No',
  'notes': '',
};

const _item = {
  'id': '1',
  'referenceNo': 'PS-1',
  'status': 'Active',
  'taxCode': '',
  'sku': 'RICE-5',
  'barcode': '',
  'name': 'Rice 5kg premium long grain',
  'description': 'Rice',
  'type': 'Product',
  'unit': 'piece',
  'unitPrice': '120.00',
  'cost': '80.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': null,
  'notes': '',
  'salesAccount': '',
  'inventoryAccount': '',
  'cogsAccount': '',
};

const _template = {
  'id': null,
  'companyId': 'c1',
  'templateType': 'vat_invoice',
  'invoiceNumberDigits': 8,
  'brandName': 'Example Company',
  'brandSubtitle': '',
  'logoUrl': '',
  'logoAlt': '',
  'sellerRegisteredName': 'Example Company Inc.',
  'sellerTin': '111-222-333-00000',
  'sellerVatRegistrationType': 'vat',
  'sellerAddress': 'Somewhere',
  'documentTitle': 'Sales Invoice',
  'accentColor': '#123456',
  'footerHtml': '',
  'showVatBreakdown': true,
  'showDraftBadge': true,
  'createdAt': null,
  'updatedAt': null,
};

/// The server's own figures: the phone must show these, not its own.
Map<String, Object?> _preview(int lines) => {
  'preview': true,
  'transactionDate': '2026-12-11',
  'sellerVatRegistrationType': 'vat',
  'grossAmount': '1234567.50',
  'discountAmount': '0.00',
  'vatableAmount': '1102292.41',
  'vatExemptAmount': '0.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '132275.09',
  'netAmount': '1102292.41',
  'statutoryDiscountAmount': '0.00',
  'withholdingTax': '0.00',
  'amountDue': '1234567.50',
  'lines': [
    for (var n = 1; n <= lines; n++)
      {
        'lineNo': n,
        'productServiceId': 1,
        'unit': 'piece',
        'description': 'Rice 5kg premium long grain',
        'quantity': '1.00',
        'unitPrice': '120.00',
        'discountAmount': '0.00',
        'taxConfigId': null,
        'taxType': 'vatable',
        'vatInclusive': true,
        'vatAmount': '12.86',
        'netAmount': '107.14',
        'grossAmount': '987.65',
      },
  ],
};

const _posted = {
  'id': 41,
  'invoiceNo': 'SI-B001-000000041',
  'status': 'posted',
  'transactionDate': '2026-12-11',
  'totalAmountDue': '1234567.50',
  'salesType': 'cash',
};

class _Server implements HttpClientAdapter {
  /// Whether the next create loses its answer.
  bool lose = false;

  final writes = <String>[];
  final previews = <Map<String, Object?>>[];

  /// The fields the next previews are refused for, with their line.
  List<Map<String, Object?>> refuse = const [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    var status = 200;
    final Object? body;
    if (path.endsWith('/totals-preview')) {
      final sent = Map<String, Object?>.from(options.data as Map);
      previews.add(sent);
      if (refuse.isEmpty) {
        body = _preview((sent['lineItems'] as List).length);
      } else {
        status = 400;
        body = {
          'code': 'BAD_REQUEST',
          'message': 'Refused.',
          'data': {'fieldErrors': refuse},
        };
      }
    } else {
      if (options.method != 'GET') writes.add(path);
      if (path.endsWith('/setup/state')) {
        body = {
          'companyId': 'c1',
          'isComplete': true,
          'onboardingFinished': true,
          'requirements': const <String, Object?>{},
          'setupSteps': const {'company': true, 'tax': true, 'template': true},
          'skippedSteps': const <Object?>[],
        };
      } else if (path.contains('/receipt-template/')) {
        body = _template;
      } else if (path.endsWith('/workspace-data/customers')) {
        body = {
          'records': [_customer],
        };
      } else if (path.endsWith('/workspace-data/products-services')) {
        body = {
          'records': [_item],
          'allowedItemTypes': ['Product', 'Service'],
          'taxOptions': [
            {
              'id': 1,
              'code': 'VAT12',
              'name': 'VAT 12%',
              'taxType': 'vatable',
              'rate': '0.12',
            },
          ],
        };
      } else if (options.method == 'POST' && path.endsWith('/invoices')) {
        if (lose) {
          throw DioException(
            requestOptions: options,
            type: DioExceptionType.connectionError,
          );
        }
        body = _posted;
      } else {
        status = 404;
        body = const <String, Object?>{};
      }
    }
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

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {
      '/dashboard',
      '/accounting/sales-invoice',
      '/accounting/customers',
      '/accounting/products-services',
    },
    isReadOnlyWorkspace: false,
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

const _phone = Size(360, 640);
const _portrait = Size(800, 1280);
const _wide = Size(1280, 800);
const _sizes = [_phone, Size(600, 960), _portrait, _wide];

void main() {
  late _Server server;
  late GoRouter router;
  setUp(() => server = _Server());

  Future<void> pump(
    WidgetTester tester, {
    Size size = const Size(390, 844),
    double textScale = 1,
    Brightness brightness = Brightness.light,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const SizedBox());
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final db = LocalDatabase(NativeDatabase.memory());
    addTearDown(db.close);
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith((ref) async => _access()),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        sharedPreferencesProvider.overrideWithValue(prefs),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        operationRecordStoreProvider.overrideWithValue(
          OperationRecordStore(database: (_) async => db),
        ),
      ],
    );
    addTearDown(container.dispose);
    final forms = ShellFormObserver();
    router = GoRouter(
      initialLocation: '/invoices/new',
      routes: [
        ShellRoute(
          observers: [forms],
          builder: (context, state, child) =>
              AppShell(formOpen: forms, sideRail: true, child: child),
          routes: [
            GoRoute(
              path: '/invoices',
              builder: (context, state) => const Text('Register'),
              routes: invoiceChildRoutes,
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

  Finder key(String value) => find.byKey(ValueKey(value));

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  Future<void> tapInSheet(WidgetTester tester, Finder row) async {
    await tester.scrollUntilVisible(
      row,
      80,
      scrollable: find
          .descendant(
            of: find.byType(BottomSheet),
            matching: find.byType(Scrollable),
          )
          .last,
    );
    await tester.pumpAndSettle();
    // Its top corner: a low sheet may show only a part of the row.
    await tester.tapAt(tester.getTopLeft(row) + const Offset(40, 12));
    await tester.pumpAndSettle();
  }

  Future<void> answer(WidgetTester tester) async {
    await tester.pump(previewDebounce + const Duration(milliseconds: 50));
    await tester.pumpAndSettle();
  }

  Future<void> step(WidgetTester tester, String name) async {
    await tester.tap(key('invoice-step-$name'));
    await tester.pumpAndSettle();
  }

  Future<void> pickBuyer(WidgetTester tester) async {
    await tap(tester, find.text('Pick customer'));
    await tapInSheet(tester, key('customer-2'));
  }

  Future<void> addItem(WidgetTester tester) async {
    await tap(tester, key('invoice-add-item'));
    await tapInSheet(tester, key('item-1'));
    await answer(tester);
  }

  /// Buyer picked, one item, the server's answer in, on Items.
  Future<void> fill(WidgetTester tester) async {
    await pickBuyer(tester);
    await step(tester, 'items');
    await addItem(tester);
  }

  final next = key('invoice-step-next');
  final back = key('invoice-step-back');
  final post = key('invoice-create-post');
  final summary = key('invoice-buyer-summary');
  final panel = key('invoice-side-panel');

  Finder stepIcon(String name, IconData icon) => find.descendant(
    of: key('invoice-step-$name'),
    matching: find.byIcon(icon),
  );

  testWidgets('the header marks the current step and checks the done ones; '
      'the bar goes forward and back', (tester) async {
    final semantics = tester.ensureSemantics();
    await pump(tester);
    expect(find.bySemanticsLabel('Step 1 of 3, Buyer, current step'), findsOne);
    expect(find.text('Pick customer'), findsOneWidget);
    expect(key('invoice-sale-type'), findsOneWidget);
    expect(key('invoice-add-item'), findsNothing);
    expect(back, findsNothing);
    expect(post, findsNothing);

    await tester.tap(next);
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('Step 1 of 3, Buyer, done'), findsOne);
    expect(stepIcon('buyer', Icons.check), findsOneWidget);
    expect(find.bySemanticsLabel('Step 2 of 3, Items, current step'), findsOne);
    expect(find.text('Pick customer'), findsNothing);
    expect(find.text('Lines (0)'), findsOneWidget);

    await tester.tap(next);
    await tester.pumpAndSettle();
    expect(stepIcon('items', Icons.check), findsOneWidget);
    expect(next, findsNothing);
    expect(
      find.ancestor(of: post, matching: find.byType(StickyActionBar)),
      findsOneWidget,
    );

    await tester.tap(back);
    await tester.pumpAndSettle();
    expect(find.text('Lines (0)'), findsOneWidget);
    // Looking around sends nothing.
    expect(server.writes, isEmpty);
    expect(server.previews, isEmpty);
    semantics.dispose();
  });

  testWidgets('Items: the buyer with Change, short lines with the server’s '
      'amount, the chips, and the bar’s preview figure', (tester) async {
    await pump(tester);
    await pickBuyer(tester);
    await tap(tester, find.text('Charge sale'));
    await tester.enterText(key('invoice-terms'), 'Net 30');
    await step(tester, 'items');
    expect(
      find.descendant(
        of: summary,
        matching: find.text('North Buyer Trading Corporation'),
      ),
      findsOneWidget,
    );
    expect(find.text('Charge sale · Net 30'), findsOneWidget);
    await addItem(tester);
    expect(find.text('Lines (1)'), findsOneWidget);
    expect(find.text('1 piece × ₱120.00'), findsOneWidget);
    // 987.65 is only in the server's answer.
    expect(find.bySemanticsLabel(RegExp('₱987.65')), findsOneWidget);
    expect(find.widgetWithText(ActionChip, 'Free-text line'), findsOneWidget);
    expect(find.widgetWithText(ActionChip, 'New catalog item'), findsOneWidget);
    final bar = find.byType(StickyActionBar);
    expect(
      find.descendant(of: bar, matching: find.text(footerTotalCaption)),
      findsOneWidget,
    );
    expect(find.bySemanticsLabel('Amount due ₱1,234,567.50'), findsOneWidget);

    await tester.tap(key('invoice-summary-change'));
    await tester.pumpAndSettle();
    expect(key('buyer-change'), findsOneWidget);
    expect(server.writes, isEmpty);
  });

  testWidgets('a line is edited in place, and the figure goes until the '
      'server answers the new entries', (tester) async {
    await pump(tester);
    await fill(tester);
    expect(key('line-0-quantity'), findsNothing);
    await tap(tester, find.byTooltip('Edit Rice 5kg premium long grain'));
    await tester.enterText(key('line-0-quantity'), '3');
    await tester.pump();
    expect(find.byType(EditorFooterTotal), findsNothing);
    await answer(tester);
    expect(find.byType(EditorFooterTotal), findsOneWidget);
    expect((server.previews.last['lineItems'] as List).single['quantity'], '3');
    await tap(tester, key('line-0-done'));
    expect(find.text('3 piece × ₱120.00'), findsOneWidget);
  });

  testWidgets('Tax, discounts and notes starts closed with the VAT, holds '
      'every option, and keeps what was typed', (tester) async {
    await pump(tester);
    await fill(tester);
    final row = key('invoice-extras');
    expect(
      find.descendant(of: row, matching: find.text('VAT ₱132,275.09')),
      findsOneWidget,
    );
    expect(find.text('Statutory benefit'), findsNothing);
    await tap(tester, row);
    expect(find.text('Statutory benefit'), findsOneWidget);
    final notes = find.widgetWithText(TextField, 'Notes (optional)');
    await tester.ensureVisible(notes);
    await tester.enterText(notes, 'Leave at the gate');
    // Let the focused field finish scrolling itself into view.
    await tester.pumpAndSettle();
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    await tap(tester, row);
    expect(notes, findsNothing);
    await step(tester, 'review');
    await step(tester, 'items');
    await tap(tester, row);
    expect(find.text('Leave at the gate'), findsOneWidget);
  });

  testWidgets('a refusal on another step is marked on that step, and its '
      'line opens', (tester) async {
    final semantics = tester.ensureSemantics();
    await pump(tester);
    server.refuse = const [
      {'line': 1, 'field': 'quantity', 'message': 'Line 1: Quantity is wrong.'},
    ];
    await fill(tester);
    expect(key('line-0-quantity'), findsOneWidget);
    expect(find.text('Line 1: Quantity is wrong.'), findsWidgets);
    await step(tester, 'review');
    expect(
      find.bySemanticsLabel('Step 2 of 3, Items, done, needs a correction'),
      findsOneWidget,
    );
    expect(stepIcon('items', Icons.priority_high), findsOneWidget);
    expect(tester.widget<FilledButton>(post).onPressed, isNull);
    semantics.dispose();
  });

  testWidgets('Review reads the lines and totals and has the only send', (
    tester,
  ) async {
    await pump(tester);
    await fill(tester);
    expect(post, findsNothing);
    await step(tester, 'review');
    expect(find.text('Lines (1)'), findsOneWidget);
    expect(find.byTooltip('Edit Rice 5kg premium long grain'), findsNothing);
    expect(key('invoice-preview-totals'), findsOneWidget);
    expect(tester.widget<FilledButton>(post).onPressed, isNotNull);
    expect(server.writes, isEmpty);
  });

  testWidgets('Create & Post sends once; the next invoice starts on Buyer, '
      'empty', (tester) async {
    await pump(tester, size: _wide);
    await fill(tester);
    await step(tester, 'review');
    await tester.tap(post);
    await tester.pumpAndSettle();
    expect(server.writes, hasLength(1));
    expect(find.text('SI-B001-000000041'), findsOneWidget);
    expect(panel, findsNothing);
    await tap(
      tester,
      find.descendant(
        of: find.byType(InvoicePostedView),
        matching: find.text('New invoice'),
      ),
    );
    expect(find.text('Pick customer'), findsOneWidget);
    await step(tester, 'items');
    expect(find.text('Lines (0)'), findsOneWidget);
    expect(server.writes, hasLength(1));
  });

  testWidgets('a lost answer locks every step until Try again (P08)', (
    tester,
  ) async {
    await pump(tester);
    server.lose = true;
    await fill(tester);
    await step(tester, 'review');
    await tester.tap(post);
    await tester.pumpAndSettle();
    expect(key('invoice-outcome-unknown'), findsOneWidget);
    expect(find.text(tryAgainLabel), findsOneWidget);
    expect(post, findsNothing);
    expect(next, findsNothing);
    expect(
      tester.widget<TextButton>(key('invoice-summary-change')).onPressed,
      isNull,
    );
    expect(
      tester.widget<IconButton>(key('invoice-step-scan')).onPressed,
      isNull,
    );
    await step(tester, 'items');
    await tester.tap(
      find.byTooltip('Edit Rice 5kg premium long grain'),
      warnIfMissed: false,
    );
    await tester.pumpAndSettle();
    expect(key('line-0-quantity'), findsNothing);
    expect(server.writes, hasLength(1));
  });

  testWidgets('scan stays in the header; Save draft is not offered before '
      'there is a saved record', (tester) async {
    await pump(tester);
    for (final name in ['items', 'review', 'buyer']) {
      await step(tester, name);
      expect(find.byTooltip(scanDocumentLabel), findsOneWidget, reason: name);
      expect(find.text('Save draft'), findsNothing, reason: name);
    }
  });

  testWidgets('Back with entries asks before they are thrown away', (
    tester,
  ) async {
    await pump(tester);
    await pickBuyer(tester);
    await step(tester, 'items');
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.text('Register'), findsNothing);
  });

  group('wide windows', () {
    testWidgets('expanded: the step at the left, buyer and totals at the '
        'right, the bar under the step only', (tester) async {
      await pump(tester, size: _wide);
      await fill(tester);
      expect(panel, findsOneWidget);
      expect(summary, findsOneWidget);
      expect(find.descendant(of: panel, matching: summary), findsOneWidget);
      expect(
        find.descendant(of: panel, matching: key('invoice-preview-totals')),
        findsOneWidget,
      );
      final side = tester.getRect(panel);
      expect(tester.getRect(next).right, lessThanOrEqualTo(side.left));
      expect(side.width, 360);
      await step(tester, 'review');
      expect(key('invoice-preview-totals'), findsOneWidget);
    });

    testWidgets('medium: one centred form, no panel', (tester) async {
      await pump(tester, size: _portrait);
      await fill(tester);
      expect(panel, findsNothing);
      final form = tester.getRect(key('invoice-step-page-items'));
      expect(form.width, 720);
      expect(form.center.dx, closeTo(_portrait.width / 2, 1));
    });

    testWidgets('turning the device keeps the step, the entries and the '
        'focused field, with the keyboard up', (tester) async {
      await pump(tester, size: _portrait);
      await fill(tester);
      await tap(tester, find.byTooltip('Edit Rice 5kg premium long grain'));
      await tester.tap(key('line-0-quantity'));
      await tester.enterText(key('line-0-quantity'), '7');
      await tester.pump();
      FocusNode focus() => tester
          .widget<EditableText>(
            find.descendant(
              of: key('line-0-quantity'),
              matching: find.byType(EditableText),
            ),
          )
          .focusNode;
      final before = focus();
      expect(before.hasFocus, isTrue);
      for (final size in [_wide, _portrait, _wide]) {
        tester.view.physicalSize = size;
        tester.view.viewInsets = const FakeViewPadding(bottom: 360);
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull, reason: '$size');
        expect(panel, size == _wide ? findsOneWidget : findsNothing);
        expect(focus(), same(before), reason: '$size');
        expect(before.hasFocus, isTrue, reason: '$size');
        expect(find.text('7'), findsOneWidget);
        // The field is above the keyboard.
        expect(
          tester.getRect(key('line-0-quantity')).bottom,
          lessThanOrEqualTo(size.height - 360),
          reason: '$size',
        );
      }
      await answer(tester);
    });
  });

  for (final size in [..._sizes, const Size(844, 390)]) {
    for (final brightness in Brightness.values) {
      for (final scale in [1.0, 2.0]) {
        testWidgets('every step fits ${size.width.toInt()}x'
            '${size.height.toInt()}, ${brightness.name}, ${scale}x text, with '
            'and without the keyboard', (tester) async {
          final semantics = tester.ensureSemantics();
          await pump(
            tester,
            size: size,
            brightness: brightness,
            textScale: scale,
          );
          expect(tester.takeException(), isNull, reason: 'empty');
          await fill(tester);
          await tap(tester, key('invoice-extras'));
          await tap(tester, find.byTooltip('Edit Rice 5kg premium long grain'));
          for (final name in ['buyer', 'items', 'review']) {
            await step(tester, name);
            expect(tester.takeException(), isNull, reason: name);
            // From the top: a target cut by the edge is not a small one.
            await tester.drag(
              key('invoice-step-page-$name'),
              const Offset(0, 5000),
            );
            await tester.pumpAndSettle();
            await expectLater(
              tester,
              meetsGuideline(androidTapTargetGuideline),
            );
            await expectLater(
              tester,
              meetsGuideline(labeledTapTargetGuideline),
            );
            tester.view.viewInsets = FakeViewPadding(
              bottom: size.height < 600 ? 200 : 280,
            );
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull, reason: '$name, keyboard');
            tester.view.viewInsets = FakeViewPadding.zero;
            await tester.pumpAndSettle();
            // The way on can always be reached.
            final on = name == 'review' ? post : next;
            await tester.scrollUntilVisible(
              on,
              300,
              scrollable: find
                  .descendant(
                    of: key('invoice-step-page-$name'),
                    matching: find.byType(Scrollable),
                  )
                  .first,
            );
            expect(tester.takeException(), isNull, reason: '$name, scrolled');
          }
          semantics.dispose();
        });
      }
    }
  }
}
