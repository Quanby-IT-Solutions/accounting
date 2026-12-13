// UI/UX phase 0: the shared design-system widgets (all-pages spec 2).
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/cards/hero_summary_card.dart';
import 'package:mobile/shared/widgets/cards/unified_kpi_card.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/filter_bottom_sheet.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

Widget _app(Widget child, {ThemeData? theme}) => MaterialApp(
  theme: theme ?? FlexThemeConfig.light(AppColorScheme.blue),
  home: Scaffold(body: child),
);

void main() {
  group('theme tokens', () {
    test('the palette is FlexScheme.blue, light and dark', () {
      final light = FlexThemeConfig.light(AppColorScheme.blue);
      final dark = FlexThemeConfig.dark(AppColorScheme.blue);
      expect(light.colorScheme.primary, const Color(0xFF1565C0));
      expect(dark.brightness, Brightness.dark);
      expect(light.cardTheme.elevation, 0);
      // UIUX-P5: a card is the page's colour inside a hairline; dark lifts
      // it one tonal step.
      expect(light.cardTheme.color, light.colorScheme.surface);
      expect(dark.cardTheme.color, dark.colorScheme.surfaceContainerLow);
      expect(light.appBarTheme.scrolledUnderElevation, 0);
      expect(
        light.inputDecorationTheme.enabledBorder?.borderSide.color,
        light.colorScheme.outline,
      );
    });

    test('radii, spacing and motion', () {
      expect(AppRadii.card, 16); // UIUX-P5
      expect(AppRadii.hero, 24);
      expect(AppRadii.sheet, 28);
      expect(AppRadii.nav, 34);
      expect(AppRadii.field, 14); // UIUX-P5
      expect(AppSpacing.s20, 20);
      expect(AppSpacing.s28, 28);
      expect(AppMotion.durationFast.inMilliseconds, 150);
      expect(AppMotion.durationStandard.inMilliseconds, 250);
      expect(AppLayout.navClearance, greaterThanOrEqualTo(118));
    });
  });

  testWidgets('AppCard is flat: card radius, no shadow', (tester) async {
    await tester.pumpWidget(_app(const AppCard(child: Text('Card'))));
    final box = tester.widget<AnimatedContainer>(
      find.byType(AnimatedContainer),
    );
    final decoration = box.decoration! as BoxDecoration;
    expect(decoration.boxShadow, anyOf(isNull, isEmpty));
    expect(decoration.borderRadius, AppRadii.cardRadius);
  });

  testWidgets('AmountText formats once and reads the full amount', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await tester.pumpWidget(_app(const AmountText('1234567.5')));
    expect(find.text('₱1,234,567.50'), findsOneWidget);
    expect(find.bySemanticsLabel('₱1,234,567.50'), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('StatusPill always shows its text', (tester) async {
    await tester.pumpWidget(
      _app(
        const Column(
          children: [
            StatusPill('Posted'),
            StatusPill('Paid'),
            StatusPill('Voided'),
          ],
        ),
      ),
    );
    expect(find.text('Posted'), findsOneWidget);
    expect(statusToneFor('Paid'), StatusTone.strong);
    expect(statusToneFor('Voided'), StatusTone.danger);
    expect(statusToneFor('Draft'), StatusTone.neutral);
  });

  group('UnifiedKpiCard', () {
    const items = [
      KpiItem(label: 'Original invoiced', value: '248560', helper: 'Before'),
      KpiItem(label: 'Posted credits', value: '1200.5'),
      KpiItem(label: 'Outstanding', value: '1234567'),
      KpiItem(label: 'Refunds', value: '0'),
    ];

    testWidgets('two columns at 390 px', (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        _app(
          const Padding(
            padding: EdgeInsets.all(16),
            child: UnifiedKpiCard(items: items),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      final a = tester.getTopLeft(find.text('Original invoiced')); // UIUX-P5
      final b = tester.getTopLeft(find.text('Posted credits')); // UIUX-P5
      expect(a.dy, b.dy);
    });

    testWidgets('one column at 200 % text, no overflow at 320 px', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(320, 1600);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(
            size: Size(320, 1600),
            textScaler: TextScaler.linear(2),
          ),
          child: _app(
            const SingleChildScrollView(child: UnifiedKpiCard(items: items)),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      final a = tester.getTopLeft(find.text('Original invoiced')); // UIUX-P5
      final b = tester.getTopLeft(find.text('Posted credits')); // UIUX-P5
      expect(a.dx, b.dx);
      expect(b.dy, greaterThan(a.dy));
    });
  });

  testWidgets('HeroSummaryCard: disabled CTA keeps its reason', (tester) async {
    await tester.pumpWidget(
      _app(
        const HeroSummaryCard(
          kicker: 'Net invoiced',
          amount: '248560',
          actionLabel: 'Export CSV',
          disabledReason: 'Nothing to export yet.',
        ),
      ),
    );
    expect(find.text('Net invoiced'), findsOneWidget); // UIUX-P5
    expect(find.text('Export CSV'), findsOneWidget);
    expect(find.text('Nothing to export yet.'), findsOneWidget);
    final button = tester.widget<ButtonStyleButton>(
      find.ancestor(
        of: find.text('Export CSV'),
        matching: find.bySubtype<ButtonStyleButton>(),
      ),
    );
    expect(button.onPressed, isNull);
  });

  testWidgets('GroupedListCard of EntityRowTiles: one tap per row, row '
      'sentence kept', (tester) async {
    final semantics = tester.ensureSemantics();
    var taps = 0;
    await tester.pumpWidget(
      _app(
        GroupedListCard(
          title: 'Matching invoices',
          children: [
            EntityRowTile(
              title: '000001',
              subtitle: 'Dec 11, 2026 · Buyer',
              amount: '1110',
              status: 'Posted',
              icon: Icons.receipt_long,
              semanticsLabel: 'Invoice 000001, Buyer, ₱1,110.00, Posted',
              onTap: () => taps++,
            ),
            const EntityRowTile(title: 'Second'),
          ],
        ),
      ),
    );
    expect(find.text('Matching invoices'), findsOneWidget);
    expect(find.text('₱1,110.00'), findsOneWidget);
    expect(
      find.bySemanticsLabel('Invoice 000001, Buyer, ₱1,110.00, Posted'),
      findsOneWidget,
    );
    await tester.tap(find.text('000001'));
    expect(taps, 1);
    expect(tester.getSize(find.byType(EntityRowTile).first).height, 76);
    semantics.dispose();
  });

  group('FilterBottomSheet', () {
    List<FilterSheetSection<Object?>> sections(String? status) => [
      FilterSheetSection<Object?>(
        id: 'status',
        title: 'Status',
        selected: status,
        options: const [
          (null, 'All'),
          ('posted', 'Posted'),
          ('void', 'Voided'),
        ],
      ),
      const FilterSheetSection<Object?>(
        id: 'branch',
        title: 'Branch',
        selected: 1,
        defaultValue: 1,
        locked: true,
        lockedText: 'Head Office',
        options: [(1, 'Head Office')],
      ),
    ];

    Future<List<Map<String, Object?>?>> open(
      WidgetTester tester,
      String? status,
    ) async {
      final results = <Map<String, Object?>?>[];
      await tester.pumpWidget(
        _app(
          Builder(
            builder: (context) => TextButton(
              onPressed: () async => results.add(
                await showFilterBottomSheet(
                  context,
                  sections: sections(status),
                ),
              ),
              child: const Text('Open'),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      return results;
    }

    testWidgets('Apply returns the pending values once', (tester) async {
      final results = await open(tester, null);
      expect(find.text('Filters'), findsOneWidget);
      expect(find.text('Status'), findsOneWidget);
      expect(find.text('Head Office'), findsOneWidget);
      expect(find.byIcon(Icons.lock_outline), findsOneWidget);
      await tester.tap(find.text('Posted'));
      await tester.pump();
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();
      expect(results, [
        {'status': 'posted', 'branch': 1},
      ]);
    });

    testWidgets('Reset goes back to defaults without closing; close '
        'discards', (tester) async {
      final results = await open(tester, 'void');
      await tester.tap(find.text('Reset'));
      await tester.pump();
      expect(find.text('Apply'), findsOneWidget);
      final voided = tester.widget<FilterOptionRow>(
        find.widgetWithText(FilterOptionRow, 'Voided'), // UIUX-P5: radio rows
      );
      expect(voided.selected, isFalse);
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      expect(results, [null]);
    });

    test('the badge counts only non-default, unlocked filters', () {
      expect(activeFilterCount(sections(null)), 0);
      expect(activeFilterCount(sections('posted')), 1);
    });
  });

  testWidgets('ListFilterBar with a filter button: badge, chips, Clear '
      'filters', (tester) async {
    final semantics = tester.ensureSemantics();
    var opened = 0;
    var removed = 0;
    final controller = TextEditingController(text: 'abc');
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      _app(
        Column(
          children: [
            ListFilterBar(
              search: ListSearchField(
                controller: controller,
                labelText: 'Search invoices',
              ),
              onOpenFilters: () => opened++,
              activeFilterCount: 2,
              activeChips: [
                ActiveFilterChip(
                  label: 'Status: Posted',
                  onRemove: () => removed++,
                ),
              ],
              onClearFilters: () {},
              countText: 'Showing 25 invoices',
            ),
          ],
        ),
      ),
    );
    expect(find.bySemanticsLabel('Filters, 2 active'), findsOneWidget);
    expect(find.text('2'), findsOneWidget);
    expect(find.text('Status: Posted'), findsOneWidget);
    expect(find.text('Clear filters'), findsOneWidget);
    expect(find.text('Showing 25 invoices'), findsOneWidget);
    await tester.tap(find.byType(FilterButton));
    expect(opened, 1);
    await tester.tap(find.byTooltip('Remove Status: Posted'));
    expect(removed, 1);
    await tester.tap(find.byTooltip('Clear search'));
    await tester.pump();
    expect(controller.text, isEmpty);
    expect(
      tester.getSize(find.byType(FilterButton)).height,
      greaterThanOrEqualTo(48),
    );
    semantics.dispose();
  });

  group('forms', () {
    test('banner copy says "highlighted" only when a field is marked', () {
      expect(
        formErrorBannerCopy(fieldErrorCount: 2),
        'Not saved. Check the highlighted field(s).',
      );
      expect(
        formErrorBannerCopy(fieldErrorCount: 0, serverMessage: 'TIN taken.'),
        'Not saved. TIN taken.',
      );
      expect(
        formErrorBannerCopy(fieldErrorCount: 0),
        'Not saved. Your entries are kept. Try again.',
      );
    });

    testWidgets('SectionedFormLayout with banner and sticky footer', (
      tester,
    ) async {
      var shows = 0;
      var saves = 0;
      await tester.pumpWidget(
        _app(
          SectionedFormLayout(
            banner: FormErrorBanner(
              message: highlightedFieldsMessage,
              onShow: () => shows++,
            ),
            sections: const [
              FormSection(
                title: 'Account',
                children: [
                  TextField(decoration: InputDecoration(labelText: 'Name')),
                ],
              ),
            ],
            footer: StickyFormFooter(
              status: 'Unsaved changes',
              primaryLabel: 'Save',
              onPrimary: () => saves++,
              secondaryLabel: 'Discard',
              onSecondary: () {},
            ),
          ),
        ),
      );
      expect(find.text('Account'), findsOneWidget);
      expect(find.text('Unsaved changes'), findsOneWidget);
      await tester.tap(find.text('Show'));
      await tester.tap(find.text('Save'));
      expect((shows, saves), (1, 1));
      expect(
        tester.getSize(find.widgetWithText(FilledButton, 'Save')).height,
        56, // UIUX-P5
      );
      // The footer sits at the bottom of the screen.
      expect(
        tester.getBottomLeft(find.byType(StickyFormFooter)).dy,
        tester.view.physicalSize.height / tester.view.devicePixelRatio,
      );
    });

    testWidgets('StickyFormFooter without a change is disabled', (
      tester,
    ) async {
      await tester.pumpWidget(
        _app(
          const Align(
            alignment: Alignment.bottomCenter,
            child: StickyFormFooter(primaryLabel: 'Save', onPrimary: null),
          ),
        ),
      );
      final save = tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, 'Save'),
      );
      expect(save.onPressed, isNull);
    });
  });

  group('states', () {
    testWidgets('skeleton is one Loading node, still under reduce motion', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: _app(
            const AppLoadingSkeleton(layout: SkeletonLayout.dashboard),
          ),
        ),
      );
      await tester.pump(const Duration(seconds: 2));
      expect(find.bySemanticsLabel('Loading'), findsOneWidget);
      expect(tester.takeException(), isNull);
      semantics.dispose();
    });

    testWidgets('empty: no data vs no match', (tester) async {
      var cleared = 0;
      await tester.pumpWidget(
        _app(
          Column(
            children: [
              AppEmptyState(
                kind: EmptyKind.noData,
                message: 'There are no invoices in this workspace yet.',
                actionLabel: 'New invoice',
                onAction: () {},
              ),
              AppEmptyState(
                kind: EmptyKind.noMatch,
                message: 'No invoices match these filters.',
                onClearFilters: () => cleared++,
              ),
            ],
          ),
        ),
      );
      expect(find.text('New invoice'), findsOneWidget);
      await tester.tap(find.text('Clear filters'));
      expect(cleared, 1);
    });

    testWidgets('error keeps StateView copy; denied has no Retry', (
      tester,
    ) async {
      await tester.pumpWidget(
        _app(
          Column(
            children: [
              AppErrorState(ViewState.offline, onRetry: () {}),
              AppErrorState(ViewState.denied, onRetry: () {}),
              AppOfflineBanner(message: 'You’re offline.', onRetry: () {}),
            ],
          ),
        ),
      );
      expect(
        find.text(StateView.defaults(ViewState.offline).title),
        findsOneWidget,
      );
      expect(
        find.text(StateView.defaults(ViewState.denied).title),
        findsOneWidget,
      );
      expect(find.text('Retry'), findsNWidgets(2));
    });
  });

  testWidgets('dark theme smoke: components build', (tester) async {
    await tester.pumpWidget(
      _app(
        const SingleChildScrollView(
          child: Column(
            children: [
              HeroSummaryCard(kicker: 'Net', amount: '1'),
              UnifiedKpiCard(
                items: [KpiItem(label: 'A', value: '2')],
              ),
              StatusPill('Refunded'),
            ],
          ),
        ),
        theme: FlexThemeConfig.dark(AppColorScheme.blue),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(SystemChrome.latestStyle, anything);
  });
}
