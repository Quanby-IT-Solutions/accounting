// UIUX-P5, area C: the rebuilt invoice editor (write side), its sheets, and
// the two shared form widgets. Layout only: the main elements are there, the
// primary action is reachable, and nothing overflows at 360x640 with 200 %
// text, with and without the keyboard, in light and dark.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_numbering_section.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/ocr_review.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_line_sheets.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_ocr_review_sheet.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_scan_sheet.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';

Map<String, Object?> _customer(
  int id,
  String name, {
  String type = 'Company',
  bool protected = false,
}) => {
  'id': '$id',
  'customerNo': 'C-$id',
  'status': 'Active',
  'name': name,
  'type': type,
  'tin': '123-456-789-00000',
  'email': 'a@b.c',
  'phone': '1',
  'address': '12 Rizal Street, Barangay San Antonio, Makati City',
  'creditLimit': '0.00',
  'balance': '0.00',
  'arStatus': 'Current',
  'isProtected': protected ? 'Yes' : 'No',
  'notes': '',
};

final _item = {
  'id': '1',
  'referenceNo': 'PS-2026-0001',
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

const _preview = {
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
    {
      'lineNo': 1,
      'productServiceId': 1,
      'unit': 'piece',
      'description': 'Rice 5kg premium long grain',
      'quantity': '1.00',
      'unitPrice': '1234567.50',
      'discountAmount': '0.00',
      'taxConfigId': null,
      'taxType': 'vatable',
      'vatInclusive': true,
      'vatAmount': '132275.09',
      'netAmount': '1102292.41',
      'grossAmount': '1234567.50',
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
    final Object? body;
    if (path.endsWith('/workspace-data/customers')) {
      body = {
        'records': [
          _customer(1, 'Walk-in Customer', type: 'Walk-in', protected: true),
          _customer(2, 'North Buyer Trading Corporation'),
        ],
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
    } else if (path.endsWith('/totals-preview')) {
      body = _preview;
    } else {
      return ResponseBody.fromString('{}', 404);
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

const _template = InvoiceTemplate(
  companyId: 'c1',
  templateType: 'vat_invoice',
  sellerVatRegistrationType: 'vat',
  brandName: 'North Trading',
  documentTitle: 'Sales Invoice',
  sellerRegisteredName: 'North Trading Incorporated',
  sellerTin: '111-222-333-00000',
  sellerAddress: 'Somewhere',
);

OcrProposedField _read(String label, String? value, [double? confidence]) =>
    OcrProposedField(label, value: value, confidence: confidence);

final _proposal = OcrInvoiceProposal(
  invoiceNumber: _read('Invoice number', '000123', 96),
  documentDate: _read('Invoice date', null),
  buyerName: _read('Buyer name', 'Beta Trading', 55),
  buyerTin: _read('Buyer TIN', '123-456-789-00000', 91),
  buyerAddress: _read('Buyer address', null),
  total: _read('Total', '1120.00', 40),
  lines: const [
    OcrProposedLine(description: 'Rice 5kg', quantity: '2', unitPrice: '500'),
    OcrProposedLine(description: 'Smudged line'),
  ],
  overallConfidence: 70,
  hasHandwriting: true,
  warnings: const [],
);

/// The small phone of REL-2, and its keyboard.
const _small = Size(360, 640);
const _keyboard = 280.0;

void main() {
  Future<void> pump(
    WidgetTester tester,
    Widget screen, {
    Size size = const Size(390, 844),
    double textScale = 1,
    Brightness brightness = Brightness.light,
    double keyboard = 0,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    tester.view.viewInsets = FakeViewPadding(bottom: keyboard);
    addTearDown(tester.view.reset);
    final access = _access();
    // The last screen leaves first, while its providers are still alive.
    await tester.pumpWidget(const SizedBox());
    final container = ProviderContainer(
      overrides: [
        // RON-414: this seller has a number range.
        invoiceNumberingProvider.overrideWith(
          (ref, _) async => const InvoiceNumberingSaved(),
        ),
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = _Server(),
        ),
        accessProvider.overrideWith((ref) async => access),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentWorkspaceProvider.overrideWithValue(
          const Workspace(
            userId: 'u1',
            companyId: 'c1',
            companyName: 'North Trading',
            branchId: 1,
            branchName: 'Head Office',
            canSwitchCompany: false,
            canSwitchBranch: false,
          ),
        ),
      ],
    );
    addTearDown(container.dispose);
    addTearDown(() => tester.pumpWidget(const SizedBox()));
    await tester.pumpWidget(
      UncontrolledProviderScope(
        key: UniqueKey(),
        container: container,
        child: MaterialApp(
          theme: brightness == Brightness.dark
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

  Future<void> tapVisible(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  /// Taps a row of the open sheet's list, scrolling to it first.
  Future<void> tapInSheet(WidgetTester tester, Finder row) async {
    await tester.scrollUntilVisible(
      row,
      80,
      scrollable: find
          .descendant(
            of: find.byType(BottomSheet),
            matching: find.byType(Scrollable),
          )
          // The list, after the search field's own scrollable.
          .last,
    );
    await tester.pumpAndSettle();
    await tester.tap(row);
    await tester.pumpAndSettle();
  }

  /// Picks the customer and the item, and waits for the server's totals.
  Future<void> fill(WidgetTester tester) async {
    await tapVisible(tester, find.text('Pick customer'));
    await tapInSheet(tester, find.byKey(const ValueKey('customer-2')));
    await tapVisible(tester, find.text('Add item'));
    await tapInSheet(tester, find.byKey(const ValueKey('item-1')));
    await tester.pump(previewDebounce + const Duration(milliseconds: 50));
    await tester.pumpAndSettle();
  }

  double top(WidgetTester tester, Finder f) => tester.getTopLeft(f).dy;

  group('the editor', () {
    testWidgets('opens on the customer: a compact context block, a quiet '
        'Scan, then the buyer', (tester) async {
      await pump(tester, const InvoiceDraftScreen(template: _template));
      expect(find.text('New sales invoice'), findsOneWidget);
      expect(find.text('North Trading'), findsOneWidget);
      expect(find.text('TIN 111-222-333-00000'), findsOneWidget);
      // The branch is a quiet locked line with its reason, not a field.
      final branch = tester.widget<InputDecorator>(
        find.byKey(const ValueKey('invoice-branch')),
      );
      expect(branch.decoration.border, InputBorder.none);
      expect(find.text('Head Office'), findsOneWidget);
      expect(
        find.text('Set by the workspace. Switch workspace to change it.'),
        findsOneWidget,
      );
      // Scan is a compact tonal pill by the heading, with its words and a
      // 48 dp target; never a full-width button above the form (358 here).
      final scan = find.byKey(const ValueKey('invoice-scan'));
      expect(find.text(scanDocumentLabel), findsOneWidget);
      expect(tester.getSize(scan).height, 48);
      expect(tester.getSize(scan).width, lessThan(280));
      expect(
        top(tester, scan),
        lessThan(top(tester, find.text('Pick customer'))),
      );
      // The buyer is reached within the first screen, above the name field.
      // (The test font is twice as wide as Inter, so the context wraps more.)
      expect(top(tester, find.text('Pick customer')), lessThan(340));
      expect(
        top(tester, find.text('Pick customer')),
        lessThan(top(tester, find.widgetWithText(TextField, 'Buyer name'))),
      );
      expect(find.text(noCustomerSelected), findsOneWidget);
    });

    testWidgets('sale type is one full-width segmented control, 48 dp, with '
        'the reason under it', (tester) async {
      await pump(tester, const InvoiceDraftScreen(template: _template));
      final control = find.byKey(const ValueKey('invoice-sale-type'));
      expect(tester.getSize(control).width, 390 - 2 * 16 - 2 * 16);
      expect(tester.getSize(control).height, greaterThanOrEqualTo(48));
      expect(find.text('Cash sale'), findsOneWidget);
      expect(find.text('Charge sale'), findsOneWidget);
      final hint = find.byKey(const ValueKey('invoice-charge-hint'));
      expect(top(tester, hint), greaterThan(top(tester, control)));
    });

    testWidgets('lines are flat rows in one group; the ways to add a line '
        'are its last rows', (tester) async {
      await pump(tester, const InvoiceDraftScreen(template: _template));
      expect(find.text('No items yet.'), findsOneWidget);
      final add = find.widgetWithText(EditorActionRow, 'Add item');
      final free = find.widgetWithText(EditorActionRow, 'Free-text line');
      expect(add, findsOneWidget);
      expect(free, findsOneWidget);
      expect(tester.getSize(add).height, greaterThanOrEqualTo(56));
      expect(tester.getSize(add).width, 390 - 2 * 16);
      expect(
        top(tester, add),
        greaterThan(top(tester, find.text('No items yet.'))),
      );
      expect(top(tester, free), greaterThan(top(tester, add)));
    });

    testWidgets('a picked buyer is a row with an avatar and Change; a line '
        'shows the server’s figure; totals are label and value rows', (
      tester,
    ) async {
      await pump(tester, const InvoiceDraftScreen(template: _template));
      await fill(tester);
      // Buyer row.
      expect(find.text('Pick customer'), findsNothing);
      expect(find.byKey(const ValueKey('buyer-change')), findsOneWidget);
      final selection = find.byKey(const ValueKey('buyer-selection'));
      expect(tester.widget<Text>(selection).data, 'C-2 · Company');
      expect(
        find.descendant(
          of: find.ancestor(of: selection, matching: find.byType(Row)).first,
          matching: find.byType(AppAvatar),
        ),
        findsOneWidget,
      );
      expect(find.byKey(const ValueKey('buyer-tin')), findsOneWidget);
      // The line: its name, the item's price line, the server's gross at
      // the right, and its two fields.
      final line = find.byKey(const ValueKey('invoice-line-0'));
      expect(line, findsOneWidget);
      expect(
        find.descendant(
          of: line,
          matching: find.text('Rice 5kg premium long grain'),
        ),
        findsOneWidget,
      );
      expect(
        tester
            .widget<AmountText>(
              find.descendant(of: line, matching: find.byType(AmountText)),
            )
            .amount,
        '1234567.50',
      );
      expect(
        find.descendant(of: line, matching: find.byType(TextField)),
        findsNWidgets(2),
      );
      expect(find.byTooltip('Remove Rice 5kg premium long grain'), findsOne);
      // Totals: FactRows, the server's strings unchanged, the amount due
      // the largest.
      final totals = find.byKey(const ValueKey('invoice-preview-totals'));
      final rows = tester
          .widgetList<FactRow>(
            find.descendant(of: totals, matching: find.byType(FactRow)),
          )
          .toList();
      expect(rows.map((r) => r.label), contains('VAT'));
      expect(rows.last.label, 'Amount due');
      expect(rows.last.value, '1234567.50');
      expect(
        rows.last.valueStyle!.fontSize!,
        greaterThan(
          Theme.of(tester.element(totals)).textTheme.bodyMedium!.fontSize!,
        ),
      );
    });

    testWidgets('the footer pins Create & Post at 56 dp with the server’s '
        'amount due at its left', (tester) async {
      await pump(tester, const InvoiceDraftScreen(template: _template));
      final post = find.byKey(const ValueKey('invoice-create-post'));
      final bar = find.ancestor(
        of: post,
        matching: find.byType(StickyActionBar),
      );
      expect(bar, findsOneWidget);
      expect(tester.getSize(post).height, 56);
      // No server figure yet: the button takes the bar, off, with why.
      expect(tester.getSize(post).width, 390 - 2 * 16);
      expect(tester.widget<FilledButton>(post).onPressed, isNull);
      expect(
        find.descendant(of: bar, matching: find.text(postNeedsPreviewText)),
        findsOneWidget,
      );
      expect(find.byType(EditorFooterTotal), findsNothing);
      await fill(tester);
      final total = find.descendant(
        of: bar,
        matching: find.byType(EditorFooterTotal),
      );
      expect(total, findsOneWidget);
      expect(find.text(footerTotalCaption), findsOneWidget);
      expect(tester.getTopLeft(total).dx, lessThan(tester.getTopLeft(post).dx));
      expect(tester.getSize(post).height, 56);
      expect(find.text(createAndPostLabel), findsOneWidget);
      expect(tester.widget<FilledButton>(post).onPressed, isNotNull);
      expect(find.bySemanticsLabel('Amount due ₱1,234,567.50'), findsOneWidget);
    });

    testWidgets('with the keyboard up the figure is put away and the button '
        'takes the bar', (tester) async {
      await pump(tester, const InvoiceDraftScreen(template: _template));
      await fill(tester);
      tester.view.viewInsets = const FakeViewPadding(bottom: _keyboard);
      await tester.pumpAndSettle();
      expect(find.byType(EditorFooterTotal), findsNothing);
      final post = find.byKey(const ValueKey('invoice-create-post'));
      expect(tester.getSize(post).height, 56);
      expect(tester.getSize(post).width, 390 - 2 * 16);
    });

    for (final brightness in Brightness.values) {
      for (final keyboard in [0.0, _keyboard]) {
        testWidgets('fits 360x640 at 200 % text, ${brightness.name}, '
            '${keyboard == 0 ? 'no keyboard' : 'keyboard up'}', (tester) async {
          await pump(
            tester,
            const InvoiceDraftScreen(template: _template),
            size: _small,
            textScale: 2,
            brightness: brightness,
            keyboard: keyboard,
          );
          expect(tester.takeException(), isNull, reason: 'empty');
          await fill(tester);
          expect(tester.takeException(), isNull, reason: 'filled');
          // The primary action is the form's last item and can be reached.
          final post = find.byKey(const ValueKey('invoice-create-post'));
          await tester.scrollUntilVisible(
            post,
            300,
            scrollable: find.byType(Scrollable).first,
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: 'scrolled');
          expect(tester.getSize(post).height, greaterThanOrEqualTo(56));
          expect(tester.widget<FilledButton>(post).onPressed, isNotNull);
        });
      }
    }

    testWidgets('fits 360x640 at normal text with the footer pinned, light '
        'and dark', (tester) async {
      for (final brightness in Brightness.values) {
        await pump(
          tester,
          const InvoiceDraftScreen(template: _template),
          size: _small,
          brightness: brightness,
        );
        await fill(tester);
        expect(tester.takeException(), isNull, reason: brightness.name);
        expect(find.byType(StickyActionBar), findsOneWidget);
      }
    });
  });

  group('the posted result', () {
    const posted = PostedInvoice(
      id: 41,
      number: 'SI-B001-000000041',
      status: 'posted',
      transactionDate: '2026-12-11',
      totalAmountDue: '1234567.50',
      salesType: 'charge',
      dueDate: '2027-01-10',
      terms: 'Net 30',
      balanceDue: '1234567.50',
    );

    testWidgets('is centred on the number and total, with Open invoice '
        'pinned', (tester) async {
      await pump(
        tester,
        InvoicePostedView(invoice: posted, onOpen: () {}, onNew: () {}),
      );
      expect(find.text('Invoice posted'), findsOneWidget);
      expect(find.text('SI-B001-000000041'), findsOneWidget);
      expect(
        tester.widget<SummaryHeader>(find.byType(SummaryHeader)).amount,
        '1234567.50',
      );
      final open = find.widgetWithText(FilledButton, 'Open invoice');
      expect(
        find.ancestor(of: open, matching: find.byType(StickyActionBar)),
        findsOneWidget,
      );
      expect(tester.getSize(open).height, 56);
    });

    testWidgets('fits 360x640 at 200 % text, light and dark', (tester) async {
      for (final brightness in Brightness.values) {
        await pump(
          tester,
          InvoicePostedView(invoice: posted, onOpen: () {}, onNew: () {}),
          size: _small,
          textScale: 2,
          brightness: brightness,
        );
        expect(tester.takeException(), isNull, reason: brightness.name);
        await tester.scrollUntilVisible(find.text('Open invoice'), 200);
        expect(tester.takeException(), isNull);
      }
    });
  });

  group('sheets', () {
    Widget opener(Future<Object?> Function(BuildContext, WidgetRef) open) =>
        Consumer(
          builder: (context, ref, _) => Center(
            child: TextButton(
              onPressed: () => open(context, ref),
              child: const Text('open'),
            ),
          ),
        );

    final sheets = <String, Future<Object?> Function(BuildContext, WidgetRef)>{
      'customer picker': pickCustomer,
      'item picker': pickItem,
      'free-text line': addFreeTextLine,
      'inline item': (context, ref) => createItemInline(context, ref),
      'scan': (context, _) => showInvoiceScanSheet(context),
      'OCR review': (context, _) => showOcrReviewSheet(
        context,
        proposal: _proposal,
        currentBuyer: BuyerPick.empty,
        currentNotes: '',
      ),
    };

    for (final entry in sheets.entries) {
      testWidgets('${entry.key}: a title and Close; fits 360x640 at 200 % '
          'text with and without the keyboard, light and dark', (tester) async {
        for (final brightness in Brightness.values) {
          for (final keyboard in [0.0, _keyboard]) {
            await pump(
              tester,
              opener(entry.value),
              size: _small,
              textScale: 2,
              brightness: brightness,
              keyboard: keyboard,
            );
            await tester.tap(find.text('open'));
            await tester.pumpAndSettle();
            expect(
              tester.takeException(),
              isNull,
              reason: '${brightness.name}, keyboard $keyboard',
            );
            expect(find.byTooltip('Close'), findsOneWidget);
            // One sheet at a time.
            expect(find.byType(BottomSheet), findsOneWidget);
            await tester.tap(find.byTooltip('Close'));
            await tester.pumpAndSettle();
            expect(find.byType(BottomSheet), findsNothing);
          }
        }
      });
    }

    testWidgets('customer picker: search pinned over rows with avatars', (
      tester,
    ) async {
      await pump(tester, opener(pickCustomer));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.text('Pick a customer'), findsOneWidget);
      final search = find.widgetWithText(TextField, 'Search customers');
      final row = find.byKey(const ValueKey('customer-2'));
      expect(top(tester, search), lessThan(top(tester, row)));
      expect(tester.getSize(row).height, greaterThanOrEqualTo(64));
      expect(tester.widget<EntityRowTile>(row).initials, 'NC');
      // The protected walk-in keeps its lock.
      expect(
        tester
            .widget<EntityRowTile>(find.byKey(const ValueKey('customer-1')))
            .icon,
        Icons.lock_outline,
      );
      // The list scrolls under the search, which stays where it is.
      final before = top(tester, search);
      await tester.drag(row, const Offset(0, -80));
      await tester.pumpAndSettle();
      expect(top(tester, search), before);
    });

    testWidgets('item picker: each row leads with an icon and ends with the '
        'server’s price', (tester) async {
      await pump(tester, opener(pickItem));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      final row = find.byKey(const ValueKey('item-1'));
      expect(tester.getSize(row).height, greaterThanOrEqualTo(64));
      final tile = tester.widget<EntityRowTile>(row);
      expect(tile.icon, isNotNull);
      expect(tile.amount, '120.00');
      expect(find.text('SKU RICE-5 · 120.00 per piece'), findsOneWidget);
    });

    testWidgets('free-text line: its 56 dp button is pinned under the form', (
      tester,
    ) async {
      await pump(tester, opener(addFreeTextLine));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.text('Free-text line'), findsOneWidget);
      final add = find.widgetWithText(FilledButton, 'Add line');
      expect(tester.getSize(add).height, 56);
      expect(
        find.ancestor(of: add, matching: find.byType(StickyActionBar)),
        findsOneWidget,
      );
    });

    testWidgets('scan: one 56 dp primary source and two quieter ones', (
      tester,
    ) async {
      await pump(tester, opener((context, _) => showInvoiceScanSheet(context)));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.text('Scan a paper invoice'), findsOneWidget);
      expect(find.text(scanRulesText), findsOneWidget);
      expect(
        tester.getSize(find.byKey(const ValueKey('ocr-take-photo'))).height,
        56,
      );
      for (final key in ['ocr-choose-photo', 'ocr-choose-file']) {
        expect(
          tester.getSize(find.byKey(ValueKey(key))).height,
          greaterThanOrEqualTo(48),
        );
      }
    });

    testWidgets('OCR review: what needs checking comes first, tagged '
        '"Check" with an icon; Apply is pinned at 56 dp', (tester) async {
      await pump(
        tester,
        opener(
          (context, _) => showOcrReviewSheet(
            context,
            proposal: _proposal,
            currentBuyer: BuyerPick.empty,
            currentNotes: '',
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.text(reviewTitle), findsOneWidget);
      // Not found and low confidence first; the confident number last.
      final missing = find.text('Invoice date: not found');
      final weak = find.text('Total: 1120.00 (40% confidence)');
      final sure = find.text('Invoice number: 000123 (96% confidence)');
      expect(top(tester, missing), lessThan(top(tester, weak)));
      expect(top(tester, weak), lessThan(top(tester, sure)));
      Finder tagIn(Finder text) => find.descendant(
        of: find.ancestor(of: text, matching: find.byType(Row)).first,
        matching: find.widgetWithText(EditorTag, checkTagLabel),
      );
      expect(tagIn(missing), findsOneWidget);
      expect(tagIn(weak), findsOneWidget);
      expect(tagIn(sure), findsNothing);
      // The tag is a word and an icon, never colour alone.
      expect(
        find.descendant(
          of: find.byType(EditorTag).first,
          matching: find.byType(Icon),
        ),
        findsOneWidget,
      );
      final apply = find.byKey(const ValueKey('ocr-apply'));
      expect(tester.getSize(apply).height, 56);
      expect(
        find.ancestor(of: apply, matching: find.byType(StickyActionBar)),
        findsOneWidget,
      );
    });
  });

  group('shared form widgets', () {
    testWidgets('FormErrorBanner: an icon and words on the danger wash, with '
        'Show at 48 dp', (tester) async {
      var shown = 0;
      for (final brightness in Brightness.values) {
        await pump(
          tester,
          Padding(
            padding: const EdgeInsets.all(16),
            child: FormErrorBanner(
              message: highlightedFieldsMessage,
              onShow: () => shown++,
            ),
          ),
          size: _small,
          textScale: 2,
          brightness: brightness,
        );
        expect(tester.takeException(), isNull);
        final colors = Theme.of(
          tester.element(find.byType(FormErrorBanner)),
        ).colorScheme;
        final (wash, ink) = BrandColors.status(colors, StatusHue.danger);
        final box = tester.widget<Container>(
          find
              .descendant(
                of: find.byType(FormErrorBanner),
                matching: find.byType(Container),
              )
              .first,
        );
        expect((box.decoration! as BoxDecoration).color, wash);
        expect(
          tester.widget<Icon>(find.byIcon(Icons.error_outline)).color,
          ink,
        );
        expect(find.text(highlightedFieldsMessage), findsOneWidget);
        final show = find.widgetWithText(TextButton, 'Show');
        expect(tester.getSize(show).height, greaterThanOrEqualTo(48));
        await tester.tap(show);
      }
      expect(shown, 2);
    });

    testWidgets('CalendarDateField: 56 dp with the theme’s field shape, '
        'and 48 dp buttons', (tester) async {
      final controller = TextEditingController(text: '2026-03-05');
      addTearDown(controller.dispose);
      await pump(
        tester,
        Padding(
          padding: const EdgeInsets.all(16),
          child: CalendarDateField(
            label: 'Due',
            controller: controller,
            fieldKey: const ValueKey('due'),
          ),
        ),
      );
      expect(find.text('Mar 5, 2026'), findsOneWidget);
      expect(
        tester.getSize(find.byType(InputDecorator)).height,
        greaterThanOrEqualTo(AppSizes.control),
      );
      final decoration = tester
          .widget<InputDecorator>(find.byType(InputDecorator))
          .decoration;
      expect(
        (decoration.enabledBorder! as OutlineInputBorder).borderRadius,
        AppRadii.fieldRadius,
      );
      // Both buttons keep a 48 dp target inside the field.
      for (final button in tester.widgetList<IconButton>(
        find.byType(IconButton),
      )) {
        expect(button.tooltip, anyOf('Pick Due', 'Clear Due'));
      }
      for (final element in find.byType(IconButton).evaluate()) {
        final size = element.size!;
        expect(size.height, greaterThanOrEqualTo(48));
        expect(size.width, greaterThanOrEqualTo(48));
      }
    });

    testWidgets('CalendarDateField fits 360 wide at 200 % text', (
      tester,
    ) async {
      for (final brightness in Brightness.values) {
        await pump(
          tester,
          const Padding(
            padding: EdgeInsets.all(16),
            child: CalendarDateField(
              label: 'TIN issuance date',
              initialValue: '2026-03-05',
              helperText: 'As printed on the certificate.',
            ),
          ),
          size: _small,
          textScale: 2,
          brightness: brightness,
        );
        expect(tester.takeException(), isNull, reason: brightness.name);
      }
    });
  });
}
