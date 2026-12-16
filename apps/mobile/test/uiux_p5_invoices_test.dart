// UIUX-P5, area B (invoices, read side): the rebuilt register, invoice
// detail, historical record, QR scan and filter sheet. The main elements
// are there, the primary action is reachable, and 360x640 at 200 % text
// has no overflow in light and dark.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart'
    show offlineDraftsProvider;
import 'package:mobile/features/collections/presentation/widgets/collect_payment_button.dart';
import 'package:mobile/features/delivery/presentation/buyer_email_section.dart';
import 'package:mobile/features/delivery/presentation/buyer_link_action.dart';
import 'package:mobile/features/delivery/presentation/invoice_scan_screen.dart';
import 'package:mobile/features/invoices/data/historical_record.dart';
import 'package:mobile/features/invoices/presentation/providers/historical_record_controller.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/historical_record_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/quick_action.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/filter_bottom_sheet.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

const _doc = '6f1b6a8e-1d2c-4a5b-9c3d-000000000001';
const _doc2 = '6f1b6a8e-1d2c-4a5b-9c3d-000000000002';

Map<String, Object?> _row(
  int id, {
  String? buyer = 'ACME Trading',
  String status = 'posted',
  String source = 'electronic',
  String balance = '0.00',
}) => {
  'id': id,
  'invoiceNo': '00000$id',
  'primaryDocumentNo': '00000$id',
  'receiptNo': 'R-$id',
  'transactionNo': 'T-$id',
  'transactionDate': '2026-12-01',
  'buyerName': buyer,
  'branchId': 1,
  'status': status,
  'source': source,
  'totalAmountDue': '1120.00',
  'balanceDue': balance,
};

/// A partly paid charge invoice (id 1), a paid cash one (id 2) and a
/// draft (id 3).
Map<String, Object?> _detail(int id) => {
  'id': id,
  'invoiceNo': id == 3 ? null : '000077000$id',
  'primaryDocumentNo': id == 3 ? null : '000077000$id',
  'receiptNo': 'R-$id',
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-11-15',
  'dueDate': id == 1 ? '2026-12-15' : null,
  'status': switch (id) {
    1 => 'partially_paid',
    2 => 'paid',
    _ => 'draft',
  },
  'paymentStatus': switch (id) {
    1 => 'partially_paid',
    2 => 'paid',
    _ => 'unpaid',
  },
  'recordOrigin': 'system_issued',
  'manualSerial': null,
  'customerId': 3,
  'buyerName': 'North Trading Demo Sample Buyer',
  'sourceCustomerName': null,
  'salesType': id == 1 ? 'credit' : 'cash',
  'terms': id == 1 ? 'Net 30' : null,
  'grossAmount': '1120.00',
  'discountAmount': '0.00',
  'outputVatAmount': '120.00',
  'netAmount': '1000.00',
  'withholdingTax': '0.00',
  'totalAmountDue': '1120.00',
  'amountPaid': switch (id) {
    1 => '400.00',
    2 => '1120.00',
    _ => '0.00',
  },
  'balanceDue': switch (id) {
    1 => '720.00',
    2 => '0.00',
    _ => '1120.00',
  },
  'lineItems': [
    for (var n = 1; n <= 2; n++)
      {
        'id': n,
        'lineNo': n,
        'description': 'A rather long item description that wraps onto lines',
        'quantity': '1.0000',
        'unitPrice': '500.00',
        'netAmount': '500.00',
        'discountAmount': '0.00',
        'grossAmount': '560.00',
        'vatAmount': '60.00',
      },
  ],
};

Map<String, Object?> _document(String id, String status, String event) => {
  'id': id,
  'kind': 'invoice',
  'event': event,
  'status': status,
  'documentNumber': '0000770001',
  'invoiceId': 1,
  'paymentId': null,
  'createdAt': '2026-11-15T02:05:00.000Z',
  'readyAt': status == 'ready' ? '2026-11-15T02:06:00.000Z' : null,
  'attempts': 0,
  'lastErrorCode': null,
  'retention': null,
};

class _Server implements HttpClientAdapter {
  List<Map<String, Object?>> rows = [
    _row(1, balance: '720.00', status: 'partially_paid'),
    _row(2),
    _row(3, buyer: null, status: 'draft', source: 'draft', balance: '1120.00'),
    _row(4, buyer: 'Walk-in Customer', source: 'manual'),
  ];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    final Object? body;
    final detail = RegExp(r'/invoices/(\d+)$').firstMatch(path);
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
          _document(_doc, 'ready', 'invoice_posted'),
          _document(_doc2, 'pending', 'invoice_posted'),
        ],
      };
    } else if (path.contains('/einvoice/buyer-delivery-history/')) {
      body = [
        {
          'id': 2,
          'status': 'sent',
          'occurredAt': '2026-12-11T02:02:00.000Z',
          'attemptId': 1,
          'channel': 'smtp',
          'recipient': 'buyer@example.test',
          'messageId': '<m2@example.test>',
          'errorCategory': null,
        },
      ];
    } else if (path.endsWith('/invoices')) {
      final offset = int.parse(options.uri.queryParameters['offset'] ?? '0');
      body = rows.skip(offset).take(25).toList();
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
  companyName: 'Example',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

/// The small phone of REL-2 at 200 % text, and a usual phone.
const _small = Size(360, 640);
const _phone = Size(390, 844);

void main() {
  late _Server server;
  setUp(() => server = _Server());

  Future<void> pump(
    WidgetTester tester,
    Widget screen, {
    Size size = _phone,
    double textScale = 1,
    Brightness brightness = Brightness.light,
    Access? access,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const SizedBox());
    final container = ProviderContainer(
      overrides: [
        // RON-417: nothing waits on this phone.
        offlineDraftsProvider.overrideWith((ref) async => const []),
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith((ref) async => access ?? _access()),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        cachedRegisterPageProvider.overrideWith((ref) async => null),
        qrCameraProvider.overrideWithValue(
          (context, onCode, onDenied) => const SizedBox.expand(),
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

  group('register', () {
    testWidgets('rows are one hairline group: an avatar, the buyer, then the '
        'number with the total at the right, then the pills', (tester) async {
      await pump(
        tester,
        const InvoiceRegisterScreen(),
        size: const Size(390, 1600),
      );
      expect(find.widgetWithText(TextField, 'Search'), findsOneWidget);
      expect(find.byTooltip('Filters'), findsOneWidget);
      expect(find.text('Showing all 4 invoices'), findsOneWidget);
      // One avatar a row: initials for a buyer, an icon for a walk-in or
      // a row with no buyer.
      expect(find.byType(AppAvatar), findsNWidgets(4));
      expect(find.text('AT'), findsNWidgets(2));
      expect(find.byIcon(Icons.storefront_outlined), findsNWidgets(2));
      // The buyer is the row's title, on a line of its own; under it the
      // number at the left and the total at the row's right edge.
      final name = find.text('ACME Trading').first;
      final total = find.text('Total ₱1,120.00').first;
      final number = find.text('000001');
      final row = find.byType(Card).first;
      expect(
        tester.getSize(name).height,
        lessThan(50), // UIUX-P5: the name shares its line with the total
        reason: 'at most two lines',
      );
      expect(
        tester.getTopLeft(number).dy,
        greaterThanOrEqualTo(tester.getBottomLeft(name).dy),
      );
      expect(tester.getTopLeft(number).dx, tester.getTopLeft(name).dx);
      expect(
        // UIUX-P5: the total is on the buyer's line, not the number's.
        (tester.getTopLeft(name).dy - tester.getTopLeft(total).dy).abs(),
        lessThan(6),
      );
      expect(
        tester.getTopRight(total).dx,
        tester.getTopRight(row).dx - 16,
        reason: 'the total ends at the row padding',
      );
      // The balance sits under the total; the status under the number.
      final balance = find.text('Balance ₱720.00');
      expect(
        tester.getTopLeft(balance).dy,
        greaterThan(tester.getBottomLeft(total).dy),
      );
      expect(
        // RON-418: every issued invoice reads Posted.
        tester.getTopLeft(find.widgetWithText(StatusPill, 'Posted').first).dy,
        greaterThan(tester.getBottomLeft(number).dy),
      );
      // Status, source and balance are words, never colour alone.
      expect(
        find.widgetWithText(StatusPill, 'Posted'),
        findsWidgets,
      ); // RON-418
      expect(find.widgetWithText(StatusPill, 'Electronic'), findsNWidgets(2));
      expect(find.widgetWithText(StatusPill, 'Paper (manual)'), findsOneWidget);
      expect(find.text('Balance ₱720.00'), findsOneWidget);
      // Rows touch: no gap between one row and the next.
      final cards = find.byType(Card);
      expect(cards, findsNWidgets(4));
      expect(
        tester.getBottomLeft(cards.at(0)).dy,
        tester.getTopLeft(cards.at(1)).dy,
      );
      expect(find.byType(ListFooter), findsOneWidget);
    });

    // UIUX-P5 polish: the number has its own line, the date and branch
    // are one line with no leading dot, and the menu is centred.
    testWidgets('a row reads buyer and total, the number alone, one line of '
        'date and branch, then pills and balance; the menu is centred', (
      tester,
    ) async {
      await pump(
        tester,
        const InvoiceRegisterScreen(),
        size: const Size(360, 1600),
      );
      expect(tester.takeException(), isNull);
      final number = find.text('000002');
      expect(number, findsOneWidget, reason: 'nothing shares its Text');
      expect(
        find.ancestor(of: number, matching: find.byType(FittedBox)),
        findsOneWidget,
        reason: 'scaled down, never broken or cut',
      );
      expect(tester.widget<Text>(number).softWrap, isFalse);
      final meta = find.text('Dec 1, 2026 · Head Office');
      expect(meta, findsWidgets);
      expect(tester.widget<Text>(meta.first).maxLines, 1);
      expect(find.textContaining(RegExp(r'^\s*·')), findsNothing);
      expect(
        tester.getTopLeft(meta.first).dy,
        greaterThanOrEqualTo(tester.getBottomLeft(find.text('000001')).dy),
      );
      // The menu: the middle of its row's right edge.
      final menu = find.byTooltip('Actions for invoice 000002');
      final row = find.ancestor(of: menu, matching: find.byType(Card));
      expect(
        (tester.getCenter(menu).dy - tester.getCenter(row).dy).abs(),
        lessThan(2),
      );
      expect(tester.getTopRight(menu).dx, tester.getTopRight(row).dx - 4);
      // It covers neither the total nor the balance.
      final menuRect = tester.getRect(menu).deflate(12);
      for (final text
          in find.descendant(of: row, matching: find.byType(Text)).evaluate()) {
        final box = text.renderObject! as RenderBox;
        final rect = box.localToGlobal(Offset.zero) & box.size;
        expect(rect.overlaps(menuRect), isFalse, reason: '${text.widget}');
      }
    });

    testWidgets('the row menu keeps its actions; the row opens the invoice', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pump(tester, const InvoiceRegisterScreen());
      expect(find.byType(PopupMenuButton<RowAction>), findsNWidgets(2));
      expect(
        tester.getSize(find.byTooltip('Actions for invoice 000002')),
        const Size(48, 48),
      );
      await tester.tap(find.byTooltip('Actions for invoice 000002'));
      await tester.pumpAndSettle();
      for (final action in [
        'New credit memo', // RON-415
        'Share buyer link',
        'Email to buyer',
      ]) {
        expect(find.text(action), findsOneWidget, reason: action);
      }
      await tester.tapAt(const Offset(4, 4));
      await tester.pumpAndSettle();
      expect(
        find.semantics.byLabel(
          'Invoice 000002, Dec 1, 2026, ACME Trading, Head Office, '
          'Electronic, Posted, Total ₱1,120.00, Balance ₱0.00',
        ),
        findsOne,
      );
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });

    for (final brightness in Brightness.values) {
      testWidgets('360x640 at 200 % text, ${brightness.name}: no overflow, '
          'the number is whole', (tester) async {
        await pump(
          tester,
          const InvoiceRegisterScreen(),
          size: _small,
          textScale: 2,
          brightness: brightness,
        );
        expect(tester.takeException(), isNull);
        final number = tester.widget<Text>(find.text('000001'));
        expect(number.maxLines, isNull);
        expect(number.overflow, isNot(TextOverflow.ellipsis));
      });
    }
  });

  group('filter sheet', () {
    testWidgets('radio rows in a group for each section; a quiet Reset beside '
        'one filled Apply of 56', (tester) async {
      final handle = tester.ensureSemantics();
      await pump(tester, const InvoiceRegisterScreen());
      await tester.tap(find.byTooltip('Filters'));
      await tester.pumpAndSettle();
      expect(find.text('Status'), findsOneWidget);
      expect(find.text('Source'), findsOneWidget);
      expect(find.byType(FilterOptionRow), findsWidgets);
      final all = tester.widget<FilterOptionRow>(
        find.widgetWithText(FilterOptionRow, 'All statuses'),
      );
      expect(all.selected, isTrue);
      expect(
        tester.getSize(find.widgetWithText(FilterOptionRow, 'Posted')).height,
        greaterThanOrEqualTo(48),
      );
      await tester.tap(find.widgetWithText(FilterOptionRow, 'Posted'));
      await tester.pump();
      expect(
        tester
            .widget<FilterOptionRow>(
              find.widgetWithText(FilterOptionRow, 'Posted'),
            )
            .selected,
        isTrue,
      );
      expect(
        tester.getSemantics(find.widgetWithText(FilterOptionRow, 'Posted')),
        isSemantics(
          label: 'Posted',
          isChecked: true,
          hasCheckedState: true,
          isInMutuallyExclusiveGroup: true,
          hasTapAction: true,
        ),
      );
      expect(find.widgetWithText(TextButton, 'Reset'), findsOneWidget);
      final apply = find.widgetWithText(FilledButton, 'Apply');
      expect(
        find.descendant(
          of: find.byType(FilterBottomSheet),
          matching: find.byType(FilledButton),
        ),
        findsOneWidget,
      );
      expect(tester.getSize(apply).height, greaterThanOrEqualTo(56));
      await tester.tap(apply);
      await tester.pumpAndSettle();
      // RON-418: Posted has its own quick chip, so it is not repeated.
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'Posted'))
            .selected,
        isTrue,
      );
      handle.dispose();
    });

    for (final brightness in Brightness.values) {
      testWidgets('360x640 at 200 % text, ${brightness.name}: no overflow, '
          'Apply reachable', (tester) async {
        await pump(
          tester,
          const InvoiceRegisterScreen(),
          size: _small,
          textScale: 2,
          brightness: brightness,
        );
        await tester.tap(find.byTooltip('Filters'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(find.text('Apply').hitTestable(), findsOneWidget);
      });
    }
  });

  group('invoice detail', () {
    testWidgets('a partly paid charge invoice: summary header, quick actions, '
        'documents, then the facts as groups; Collect payment pinned', (
      tester,
    ) async {
      await pump(
        tester,
        const InvoiceDetailScreen(id: 1),
        size: const Size(390, 3200),
      );
      double top(Finder f) => tester.getTopLeft(f).dy;

      // The header: status, tags, the figure, the balance and its bar.
      final header = find.byType(SummaryHeader);
      expect(header, findsOneWidget);
      Finder inHeader(Finder f) => find.descendant(of: header, matching: f);
      expect(inHeader(find.text('Invoice: Posted')), findsOneWidget); // RON-418
      expect(inHeader(find.text('Sales Invoice')), findsOneWidget);
      expect(inHeader(find.text('Electronic')), findsOneWidget);
      expect(inHeader(find.text('Total due')), findsOneWidget);
      expect(inHeader(find.text('₱1,120.00')), findsOneWidget);
      expect(
        inHeader(find.text('Balance ₱720.00 of ₱1,120.00')),
        findsOneWidget,
      );
      final bar = tester.widget<LinearProgressIndicator>(
        inHeader(find.byType(LinearProgressIndicator)),
      );
      expect(bar.value, closeTo(400 / 1120, 0.001));

      // The quick actions, each still its own button.
      final strip = find.byType(QuickActionStrip);
      expect(top(strip), greaterThan(top(header)));
      Finder inStrip(Finder f) => find.descendant(of: strip, matching: f);
      expect(inStrip(find.byType(BuyerLinkButton)), findsOneWidget);
      expect(inStrip(find.byType(BuyerEmailAction)), findsOneWidget);
      expect(inStrip(find.widgetWithText(QuickAction, 'View PDF')), findsOne);
      expect(inStrip(find.byType(PaymentsAndReceiptsButton)), findsOneWidget);
      expect(
        tester
            .widget<OutlinedButton>(
              find.widgetWithText(OutlinedButton, 'Create buyer link'),
            )
            .onPressed,
        isNotNull,
      );
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Email to buyer'),
            )
            .onPressed,
        isNotNull,
      );
      expect(
        find.widgetWithText(TextButton, 'Payments and receipts'),
        findsOneWidget,
      );

      // One quiet note, not paragraphs.
      final note = find.byKey(const ValueKey('invoice-credit-memo-note'));
      expect(
        find.descendant(of: note, matching: find.byType(Text)),
        findsOneWidget,
      );

      // The groups, in order, each under its label.
      final order = [
        top(strip),
        top(note),
        top(find.text('Buyer')),
        top(find.text('Details')),
        top(find.text('Lines (2)')),
        top(find.text('Totals')),
        top(find.text('Email history')),
      ];
      expect(order, [...order]..sort());
      expect(find.byType(GroupedListCard), findsNWidgets(5)); // RON-413
      expect(find.text('NB'), findsOneWidget, reason: 'the buyer avatar');
      expect(find.text('North Trading Demo Sample Buyer'), findsOneWidget);

      // RON-420: the issued PDF is ready, so no document status shows.
      expect(find.textContaining('PDF being prepared'), findsNothing);
      expect(find.text('Saved PDF versions'), findsNothing);
      // A line: its name, "quantity × price" under it, the amount.
      expect(find.text('1 × ₱500.00'), findsNWidgets(2));
      expect(find.text('₱500.00'), findsNWidgets(2));
      // The email history says what the mail server did.
      expect(find.widgetWithText(StatusPill, 'SMTP accepted'), findsOneWidget);

      // The one primary action: a 56 dp pill in the footer.
      final collect = find.widgetWithText(FilledButton, 'Collect payment');
      expect(
        find.ancestor(of: collect, matching: find.byType(StickyActionBar)),
        findsOneWidget,
      );
      expect(tester.getSize(collect).height, greaterThanOrEqualTo(56));
      expect(tester.widget<FilledButton>(collect).onPressed, isNotNull);
    });

    testWidgets('the balance closes the totals; nothing is summed here', (
      tester,
    ) async {
      await pump(
        tester,
        const InvoiceDetailScreen(id: 1),
        size: const Size(390, 3200),
      );
      // RON-413: the first card is the invoice QR row.
      final totals = find.byType(GroupedListCard).at(3);
      Finder inTotals(String text) =>
          find.descendant(of: totals, matching: find.text(text));
      for (final label in ['Gross', 'Discount', 'VAT', 'Net', 'Paid']) {
        expect(inTotals(label), findsOneWidget, reason: label);
      }
      expect(inTotals('Balance'), findsOneWidget);
      expect(inTotals('₱720.00'), findsOneWidget);
      expect(inTotals('₱400.00'), findsOneWidget);
    });

    testWidgets('a paid cash invoice has no footer and no bar', (tester) async {
      await pump(tester, const InvoiceDetailScreen(id: 2));
      expect(find.byType(StickyActionBar), findsNothing);
      expect(find.text('Collect payment'), findsNothing);
      expect(find.text('Payments and receipts'), findsNothing);
      expect(
        find.descendant(
          of: find.byType(SummaryHeader),
          matching: find.byType(LinearProgressIndicator),
        ),
        findsNothing,
      );
      expect(find.text('Balance ₱0.00'), findsOneWidget);
    });

    testWidgets('a read-only workspace keeps the actions, disabled, with the '
        'reason in words', (tester) async {
      await pump(
        tester,
        const InvoiceDetailScreen(id: 1),
        access: _access(readOnly: true),
      );
      expect(
        tester
            .widget<OutlinedButton>(
              find.widgetWithText(OutlinedButton, 'Create buyer link'),
            )
            .onPressed,
        isNull,
      );
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Email to buyer'),
            )
            .onPressed,
        isNull,
      );
      expect(
        find.text(disabledReason(ActionAvailability.readOnly)!),
        findsWidgets,
      );
    });

    testWidgets('a draft: Edit draft pinned, the preview as a quick action, '
        'one note, no saved versions', (tester) async {
      await pump(tester, const InvoiceDetailScreen(id: 3));
      final edit = find.byKey(const ValueKey('invoice-edit-draft'));
      expect(
        find.ancestor(of: edit, matching: find.byType(StickyActionBar)),
        findsOneWidget,
      );
      expect(tester.getSize(edit).height, greaterThanOrEqualTo(56));
      expect(
        find.widgetWithText(QuickAction, 'Preview draft PDF'),
        findsOneWidget,
      );
      expect(find.textContaining(draftNotIssued), findsOneWidget);
      expect(find.text('Saved PDF versions'), findsNothing);
      expect(find.text('Create buyer link'), findsNothing);
      expect(find.text('Email history'), findsNothing);
      expect(find.text('Invoice: Draft'), findsOneWidget);
    });

    for (final brightness in Brightness.values) {
      for (final id in [1, 3]) {
        testWidgets('360x640 at 200 % text, ${brightness.name}, invoice $id: '
            'no overflow, the primary action reachable', (tester) async {
          await pump(
            tester,
            InvoiceDetailScreen(id: id),
            size: _small,
            textScale: 2,
            brightness: brightness,
          );
          expect(tester.takeException(), isNull);
          // At large text the action joins the end of the list.
          final action = id == 1
              ? find.text('Collect payment')
              : find.byKey(const ValueKey('invoice-edit-draft'));
          await tester.scrollUntilVisible(
            action,
            300,
            scrollable: find.byType(Scrollable).first,
          );
          await tester.ensureVisible(action);
          await tester.pump();
          expect(tester.takeException(), isNull);
          expect(action.hitTestable(), findsOneWidget);
        });
      }
    }

    testWidgets('meets the tap-target, label and contrast guidelines', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      for (final brightness in Brightness.values) {
        await pump(
          tester,
          const InvoiceDetailScreen(id: 1),
          size: const Size(390, 3200),
          brightness: brightness,
        );
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        await expectLater(tester, meetsGuideline(textContrastGuideline));
      }
      handle.dispose();
    });
  });

  group('scan', () {
    testWidgets('the camera with its frame and hint, over a number panel that '
        'stays at the bottom', (tester) async {
      await pump(tester, const InvoiceScanScreen());
      final camera = find.bySemanticsLabel(RegExp('^Camera view'));
      expect(camera, findsOneWidget);
      expect(find.text(scanHintText), findsOneWidget);
      final field = find.widgetWithText(TextField, 'Invoice number');
      expect(
        tester.getTopLeft(field).dy,
        greaterThan(tester.getBottomLeft(camera).dy),
      );
      expect(find.text(enterNumberLabel), findsOneWidget);
      expect(
        tester.getSize(find.byTooltip('Search invoices')).height,
        greaterThanOrEqualTo(48),
      );
      // The panel ends at the bottom edge of the screen.
      expect(tester.getBottomLeft(field).dy, greaterThan(844 - 120));
    });

    for (final brightness in Brightness.values) {
      testWidgets('360x640 at 200 % text, ${brightness.name}: no overflow, '
          'the number field reachable', (tester) async {
        await pump(
          tester,
          const InvoiceScanScreen(),
          size: _small,
          textScale: 2,
          brightness: brightness,
        );
        expect(tester.takeException(), isNull);
        final field = find.widgetWithText(TextField, 'Invoice number');
        await tester.ensureVisible(field);
        await tester.pump();
        expect(tester.takeException(), isNull);
        expect(field.hitTestable(), findsOneWidget);
      });
    }
  });

  group('historical record', () {
    testWidgets('the form: its job, grouped fields and Save pinned at 56', (
      tester,
    ) async {
      await pump(tester, const HistoricalRecordScreen());
      expect(find.text(historicalTitle), findsOneWidget);
      expect(find.text(historicalIntroText), findsOneWidget);
      expect(find.byType(FormSection), findsWidgets);
      final save = find.byKey(const ValueKey('historical-save'));
      expect(
        find.ancestor(of: save, matching: find.byType(StickyActionBar)),
        findsOneWidget,
      );
      expect(tester.getSize(save).height, greaterThanOrEqualTo(56));
    });

    testWidgets('unconfirmed facts are pills with their word', (tester) async {
      await pump(
        tester,
        const HistoricalRecordScreen(),
        size: const Size(390, 3200),
      );
      final card = find.byKey(const ValueKey('historical-unconfirmed'));
      expect(
        find.descendant(
          of: card,
          matching: find.widgetWithText(StatusPill, 'Unconfirmed'),
        ),
        findsNWidgets(2),
      );
    });

    for (final brightness in Brightness.values) {
      testWidgets('360x640 at 200 % text, ${brightness.name}: no overflow', (
        tester,
      ) async {
        await pump(
          tester,
          const HistoricalRecordScreen(),
          size: _small,
          textScale: 2,
          brightness: brightness,
        );
        expect(tester.takeException(), isNull);
      });

      testWidgets('the saved view, 360x640 at 200 % text, ${brightness.name}: '
          'the facts as one group, Post reachable', (tester) async {
        final controller = HistoricalRecordController(
          workspace: _workspace,
          save: (_, _) async => throw UnimplementedError(),
          records: () => throw UnimplementedError(),
          post: (_) async => throw UnimplementedError(),
        );
        addTearDown(controller.dispose);
        final record = parseHistoricalRecord({
          'id': 77,
          'status': 'draft',
          'recordOrigin': 'historical',
          'sourceReference': 'Ledger B137',
          'originalInvoiceNo': 'OLD-1',
          'transactionDate': '2025-01-02',
          'historicalFactsConfirmed': false,
          'historicalReceivableConfirmed': false,
          'amountPaid': '0.00',
          'netAmount': '1.00',
        });
        await pump(
          tester,
          HistoricalSavedView(
            controller: controller,
            record: record,
            onOpen: () {},
            onNew: () {},
          ),
          size: _small,
          textScale: 2,
          brightness: brightness,
        );
        expect(tester.takeException(), isNull);
        expect(find.text(historicalSavedTitle), findsOneWidget);
        expect(
          find.byType(GroupedListCard, skipOffstage: false),
          findsOneWidget,
        );
        final post = find.byKey(const ValueKey('historical-post'));
        await tester.scrollUntilVisible(post, 200);
        await tester.ensureVisible(post);
        await tester.pump();
        expect(tester.takeException(), isNull);
        expect(post.hitTestable(), findsOneWidget);
        expect(tester.getSize(post).height, greaterThanOrEqualTo(56));
      });
    }
  });
}
