// UIUX-P5, area F (setup and master data): the rebuilt list screens, the
// Company Profile sections, the readiness checklist and staff access. Each
// layout's main elements are there, the primary action is in the bar under
// the list, and 360x640 at 200 % text has no overflow in light and dark.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/setup/data/staff_access.dart';
import 'package:mobile/features/setup/presentation/screens/branch_numbering_screen.dart';
import 'package:mobile/features/setup/presentation/screens/company_profile_screen.dart';
import 'package:mobile/features/setup/presentation/screens/customers_screen.dart';
import 'package:mobile/features/setup/presentation/screens/invoice_setup_screen.dart';
import 'package:mobile/features/setup/presentation/screens/pos_terminals_screen.dart';
import 'package:mobile/features/setup/presentation/screens/products_services_screen.dart';
import 'package:mobile/features/setup/presentation/screens/staff_access_form_screen.dart';
import 'package:mobile/features/setup/presentation/screens/staff_access_screen.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/features/setup/presentation/screens/user_management_screen.dart';
import 'package:mobile/features/setup/presentation/widgets/company_logo_section.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_person_header.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_readiness_panel.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

Map<String, Object?> _customer(int i, {String status = 'Active'}) => {
  'id': '$i',
  'referenceNo': 'CUST-2026-000$i',
  'status': status,
  'customerNo': 'CUST-$i',
  'type': 'Company',
  'name': 'North Trading and Supply Corporation $i',
  'tin': '123-456-789-0000$i',
  'email': 'buyer$i@example.com',
  'phone': '09170000000',
  'address': 'Legazpi City',
  'creditLimit': '150000.00',
  'arStatus': 'Good Standing',
  'isProtected': i == 1 ? 'Yes' : 'No',
  'notes': '',
};

Map<String, Object?> _item(int i, {String type = 'Product'}) => {
  'id': '$i',
  'referenceNo': 'PS-2026-000$i',
  'status': 'Active',
  'taxCode': '',
  'sku': 'SKU-$i',
  'barcode': '',
  'name': 'Premium jasmine rice five kilogram sack $i',
  'description': '',
  'type': type,
  'unit': 'piece',
  'unitPrice': '120.00',
  'cost': '80.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': null,
  'notes': '',
  'salesAccount': '4000 - Sales',
  'inventoryAccount': '',
  'cogsAccount': '',
};

Map<String, Object?> _tax(String id, String code, {String isDefault = 'No'}) =>
    {
      'id': id,
      'referenceNo': 'TAX-$id',
      'code': code,
      'name': 'Value added tax on sales of goods',
      'taxType': 'VATable',
      'rate': '12.0000',
      'effectiveFrom': '2026-01-01',
      'effectiveTo': '',
      'isDefault': isDefault,
      'discountVatRule': '',
      'taxNotes': '',
      'status': 'Active',
      'isActive': true,
    };

const _branch = <String, Object?>{
  'id': 2,
  'code': '001',
  'name': 'Cebu Business Park Branch',
  'address': '12th floor, a long street name, Cebu City',
  'tinBranchSuffix': '00007',
  'isHeadOffice': false,
  'isActive': true,
};

const _series = <String, Object?>{
  'id': 6,
  'branchCode': '001',
  'branchName': '001',
  'documentType': 'sales_invoice',
  'prefix': 'CEB-',
  'startNo': 1,
  'nextNo': 11,
  'endNo': 500,
  'lastIssued': 10,
  'atpNo': 'ATP-6',
  'ptuNo': null,
  'source': 'branch',
};

const _terminal = <String, Object?>{
  'id': '1',
  'terminalCode': 'POS-FRONT-COUNTER-01',
  'status': 'Active',
  'machineIdentificationNo': 'MIN-000000000001',
  'serialNo': 'SERIAL-000000000001',
  'model': 'T1',
  'branch': 'Cebu Business Park Branch',
  'branchId': '2',
  'branchStatus': 'Active',
  'softwareVersion': '1.0.0',
  'invoiceSeries': 'SI 000001-000100, next 000005',
  'seriesDocumentTitle': 'Sales Invoice',
  'trainingMode': 'Enabled',
  'onlineStatus': 'Offline',
  'notes': '',
};

Map<String, Object?> _user(String id, String name, {bool suspended = false}) =>
    {
      'id': id,
      'companyId': 'c1',
      'email': '$id.with.a.rather.long.address@example-company.com',
      'name': name,
      'position': 'Senior bookkeeping officer',
      'role': 'accountant',
      'isAdmin': false,
      'isPlatformAdmin': false,
      'isSuspended': suspended,
      'branchId': 1,
      'allowedRoutes': [dashboardPage],
    };

const _company = {
  'id': 'c1',
  'legalName': 'Example Trading Corporation of the Philippines',
  'tradeName': 'Example Trading',
  'tin': '123-456-789',
  'branchCode': '00000',
  'businessAddress': '1 Example St',
  'businessTaxRegime': 'vat',
  'registeredTaxTypes':
      '[{"id":"a","taxType":"Value-added tax","formType":"2550Q"}]',
};

/// Answers every read the setup screens make; [empty] answers with nothing
/// saved yet.
class _Server implements HttpClientAdapter {
  _Server({this.empty = false});

  final bool empty;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    final module = options.uri.queryParameters['module'];
    var status = 200;
    final Object? body;
    if (path.endsWith('/workspace-data/customers')) {
      body = {
        'records': [
          if (!empty) ...[
            for (var i = 1; i <= 3; i++) _customer(i),
            _customer(4, status: 'Archived'),
          ],
        ],
      };
    } else if (path.endsWith('/workspace-data/products-services')) {
      body = {
        'records': [
          if (!empty) ...[
            for (var i = 1; i <= 3; i++) _item(i),
            _item(4, type: 'Service'),
          ],
        ],
        'allowedItemTypes': ['Product', 'Service'],
      };
    } else if (path.endsWith('/setup/module-records')) {
      body = module == 'company-profile'
          ? {
              'records': [_company],
              'managedFields': {'softwareName': 'Quanby E-Invoicing'},
            }
          : {
              'records': [
                if (!empty) ...[
                  _tax('1', 'VAT12', isDefault: 'Yes'),
                  _tax('2', 'VAT12-SERVICES'),
                ],
              ],
            };
    } else if (path.endsWith('/setup/state')) {
      body = {
        'companyId': 'c1',
        'isComplete': false,
        'onboardingFinished': false,
        'requirements': {
          'companyProfile': true,
          'taxConfiguration': false,
          'documentSeries': false,
          'productsServices': true,
          'customers': true,
          'usersRoles': true,
        },
        'setupSteps': {
          'company': true,
          'accounts': false,
          'tax': false,
          'template': false,
          'opening': false,
        },
        'skippedSteps': ['template'],
      };
    } else if (path.endsWith('/einvoice/branches')) {
      body = {
        'ready': true,
        'canWrite': true,
        'actorBranchId': null,
        'branches': [
          if (!empty) ...[
            _branch,
            {..._branch, 'id': 3, 'code': '002', 'name': 'Davao Branch'},
          ],
        ],
        'series': [if (!empty) _series],
      };
    } else if (path.endsWith('/einvoice/branch-series')) {
      body = [if (!empty) _series];
    } else if (path.endsWith('/workspace-data/branches')) {
      body = {
        'records': [
          {
            'id': '2',
            'code': '00002',
            'name': 'Cebu Business Park Branch',
            'status': 'Active',
          },
        ],
      };
    } else if (path.endsWith('/workspace-data/pos-terminals')) {
      body = {
        'records': [if (!empty) _terminal],
      };
    } else if (path.endsWith('/branch-workspaces')) {
      body = {
        'companyId': 'c1',
        'isAdmin': true,
        'assignedBranchId': null,
        'branches': [
          {
            'id': 1,
            'name': 'Head Office in the Old Business District',
            'code': 'HO',
            'isHeadOffice': true,
          },
        ],
      };
    } else if (path.endsWith('/users')) {
      body = [
        _user('s1', 'Staff Sam Santos-Villanueva'),
        _user('s2', 'Cora Gone', suspended: true),
      ];
    } else if (path.endsWith('/workspace-data/issuing-scope')) {
      body = {
        'companyId': 'c1',
        'companyName': 'Example Trading Corp.',
        'issuingScope': 'goods_only',
      };
    } else if (path.contains('/receipt-template/')) {
      body = {
        'id': 7,
        'companyId': 'c1',
        'templateType': options.uri.queryParameters['templateType'],
        'invoiceNumberDigits': 6,
        'brandName': 'Example Trading',
        'brandSubtitle': 'Example Trading Corp.',
        'logoUrl': '',
        'logoAlt': '',
        'sellerRegisteredName': 'Example Trading Corp.',
        'sellerTin': '123-456-789',
        'sellerVatRegistrationType': 'vat',
        'sellerAddress': '1 Example St',
        'documentTitle': 'Sales Invoice',
        'accentColor': '#000000',
        'footerHtml': 'Thank you.',
        'showVatBreakdown': true,
        'showDraftBadge': true,
        'createdAt': null,
        'updatedAt': null,
      };
    } else {
      status = 404;
      body = {'message': 'unexpected $path'};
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

AccessFacts _facts({bool readOnly = false}) => AccessFacts(
  allowedRoutes: const {
    GrantRoutes.companyProfile,
    GrantRoutes.invoiceSetup,
    '/accounting/receipt-template',
    GrantRoutes.taxConfiguration,
    GrantRoutes.posTerminals,
    GrantRoutes.customers,
    GrantRoutes.productsServices,
    GrantRoutes.userManagement,
    GrantRoutes.salesInvoice,
  },
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

Future<void> _pump(
  WidgetTester tester,
  Widget screen, {
  Size size = const Size(390, 844),
  double scale = 1,
  bool dark = false,
  bool empty = false,
  bool readOnly = false,
  bool wrap = true,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  // The last screen leaves first, while its providers are still alive.
  await tester.pumpWidget(const SizedBox.shrink());
  final facts = _facts(readOnly: readOnly);
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = _Server(empty: empty),
      ),
      accessProvider.overrideWith(
        (ref) async => Access(facts, computeCapabilities(facts)),
      ),
      resumeRevalidationProvider.overrideWith(_Idle.new),
      currentWorkspaceProvider.overrideWithValue(
        const Workspace(
          userId: 'a1',
          companyId: 'c1',
          companyName: 'Example Trading Corp.',
          branchId: 1,
          branchName: 'Head Office',
          canSwitchCompany: false,
          canSwitchBranch: false,
        ),
      ),
    ],
  );
  addTearDown(() async {
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
    container.dispose();
  });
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
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: wrap ? Scaffold(body: screen) : screen,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

/// The vertical list of the screen on top.
Finder _list() => find
    .byWidgetPredicate(
      (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
    )
    .first;

/// Scrolls the whole screen, so every row and section is laid out once.
Future<void> _scrollThrough(WidgetTester tester) async {
  if (_list().evaluate().isEmpty) return;
  for (var i = 0; i < 30; i++) {
    await tester.drag(_list(), const Offset(0, -400), warnIfMissed: false);
    await tester.pump();
    expect(tester.takeException(), isNull);
  }
  await tester.pumpAndSettle();
}

/// The filled button with [label] inside the bar pinned under the list.
Finder _pinned(String label) => find.descendant(
  of: find.byType(StickyActionBar),
  matching: find.ancestor(
    of: find.text(label),
    matching: find.bySubtype<FilledButton>(),
  ),
);

void main() {
  group('list screens', () {
    // (screen, its add action, a row title, whether it has a search field)
    final lists =
        <String, (Widget Function(), String label, String row, bool search)>{
          'customers': (
            () => const CustomersScreen(),
            'Add customer',
            'North Trading and Supply Corporation 2',
            true,
          ),
          'products and services': (
            () => const ProductsServicesScreen(),
            'Add item',
            'Premium jasmine rice five kilogram sack 2',
            true,
          ),
          'tax codes': (
            () => const TaxSettingsScreen(),
            'Add tax code',
            'VAT12 · Value added tax on sales of goods',
            false,
          ),
          'terminals': (
            () => const PosTerminalsScreen(),
            'Add terminal',
            'POS-FRONT-COUNTER-01',
            true,
          ),
          'branches': (
            () => const BranchNumberingScreen(),
            'Add branch',
            'Cebu Business Park Branch',
            false,
          ),
          'users': (
            () => const UserManagementScreen(),
            'Add user',
            'Cora Gone',
            true,
          ),
        };

    for (final MapEntry(key: name, value: (build, label, row, search))
        in lists.entries) {
      testWidgets('$name: rows in a group, the add action in the bottom bar', (
        tester,
      ) async {
        await _pump(tester, build());
        // One primary action: 56 dp, pinned under the list, not above it.
        final add = _pinned(label);
        expect(add, findsOneWidget);
        expect(find.text(label), findsOneWidget);
        expect(
          tester.getSize(add).height,
          greaterThanOrEqualTo(AppSizes.control),
        );
        expect(tester.widget<FilledButton>(add).onPressed, isNotNull);
        final rowFinder = find.widgetWithText(EntityRowTile, row);
        expect(rowFinder, findsOneWidget);
        expect(
          tester.getTopLeft(add).dy,
          greaterThan(tester.getBottomLeft(rowFinder).dy),
        );
        // Flat rows, not a card each.
        expect(
          find.ancestor(of: rowFinder, matching: find.byType(Card)),
          findsNothing,
        );
        expect(
          find.ancestor(
            of: rowFinder,
            matching: find.byWidgetPredicate(
              (w) => w is SetupGroupRow || w is GroupedListCard,
            ),
          ),
          findsOneWidget,
        );
        if (search) {
          // Search first: above every row.
          expect(find.byType(TextField), findsOneWidget);
          expect(
            tester.getTopLeft(find.byType(TextField)).dy,
            lessThan(tester.getTopLeft(rowFinder).dy),
          );
        }
      });

      testWidgets('$name: read-only has no add action and says why', (
        tester,
      ) async {
        await _pump(tester, build(), readOnly: true);
        expect(find.text(label), findsNothing);
        expect(find.byType(StickyActionBar), findsNothing);
        expect(find.byType(SetupNote), findsWidgets);
      });
    }

    testWidgets('customers: initials, identifiers, and the state as a pill', (
      tester,
    ) async {
      await _pump(tester, const CustomersScreen());
      // Initials avatar, name, one line of identifiers.
      expect(find.text('N2'), findsOneWidget);
      expect(find.text('CUST-2 · 123-456-789-00002'), findsOneWidget);
      expect(find.widgetWithText(StatusPill, 'Protected'), findsOneWidget);
      // The count is small, under the filters.
      expect(find.text('Showing 3 of 3 customers'), findsOneWidget);
      // The filter is a chip with its state as a check, on the filter line.
      final chip = find.widgetWithText(
        FilterChip,
        'Show archived and inactive',
      );
      expect(tester.widget<FilterChip>(chip).selected, isFalse);
      expect(find.text('Clear filters'), findsNothing);
      await tester.tap(chip);
      await tester.pumpAndSettle();
      expect(tester.widget<FilterChip>(chip).selected, isTrue);
      expect(find.text('Showing 4 of 4 customers'), findsOneWidget);
      expect(find.widgetWithText(StatusPill, 'Archived'), findsOneWidget);
      expect(find.text('Clear filters'), findsOneWidget);
    });

    testWidgets(
      'tax codes: the rate at the right of its row, with its status',
      (tester) async {
        await _pump(tester, const TaxSettingsScreen());
        final row = find.widgetWithText(
          EntityRowTile,
          'VAT12-SERVICES · Value added tax on sales of goods',
        );
        final rate = find.descendant(of: row, matching: find.text('12%'));
        // The figure ends at the row's right edge, beside or under the name.
        expect(
          tester.getTopRight(rate).dx,
          greaterThan(tester.getCenter(row).dx),
        );
        expect(
          tester.getTopRight(row).dx - tester.getTopRight(rate).dx,
          lessThanOrEqualTo(AppSpacing.s16 + 1),
        );
        expect(
          find.descendant(of: row, matching: find.text('Active')),
          findsOneWidget,
        );
        expect(find.widgetWithText(StatusPill, 'Default'), findsOneWidget);
        expect(find.text('2 tax codes'), findsOneWidget);
      },
    );

    testWidgets('users: both filters on one scrolling line, access as a row', (
      tester,
    ) async {
      await _pump(tester, const UserManagementScreen());
      final role = find.byKey(const ValueKey('role-all'));
      final status = find.byKey(const ValueKey('status-all'));
      expect(tester.getCenter(role).dy, tester.getCenter(status).dy);
      expect(
        find.ancestor(
          of: role,
          matching: find.byWidgetPredicate(
            (w) => w is Scrollable && w.axisDirection == AxisDirection.right,
          ),
        ),
        findsOneWidget,
      );
      // "Pages and branch access" is a row in a group, not a button.
      final entry = find.widgetWithText(
        EntityRowTile,
        'Pages and branch access',
      );
      expect(entry, findsOneWidget);
      expect(
        find.ancestor(of: entry, matching: find.byType(GroupedListCard)),
        findsOneWidget,
      );
      // People lead with their initials; only an inactive one has a pill.
      expect(find.text('CG'), findsOneWidget);
      expect(find.byType(StatusPill), findsOneWidget);
      expect(find.widgetWithText(StatusPill, 'Inactive'), findsOneWidget);
    });

    testWidgets('an empty list offers its add action in the empty state', (
      tester,
    ) async {
      for (final (screen, label) in <(Widget, String)>[
        (const CustomersScreen(), 'Add customer'),
        (const ProductsServicesScreen(), 'Add item'),
        (const TaxSettingsScreen(), 'Add tax code'),
        (const PosTerminalsScreen(), 'Add terminal'),
      ]) {
        await _pump(tester, screen, empty: true);
        expect(
          find.descendant(
            of: find.byType(AppEmptyState),
            matching: find.text(label),
          ),
          findsOneWidget,
          reason: label,
        );
        // Offered once.
        expect(find.text(label), findsOneWidget, reason: label);
      }
    });

    testWidgets('at large text the add action leads the list instead', (
      tester,
    ) async {
      await _pump(
        tester,
        const CustomersScreen(),
        size: const Size(360, 640),
        scale: 2,
      );
      expect(find.byType(StickyActionBar), findsNothing);
      final add = find.ancestor(
        of: find.text('Add customer'),
        matching: find.bySubtype<FilledButton>(),
      );
      expect(add, findsOneWidget);
      expect(
        tester.getTopLeft(add).dy,
        lessThan(
          tester
              .getTopLeft(find.text('North Trading and Supply Corporation 1'))
              .dy,
        ),
      );
      expect(tester.takeException(), isNull);
    });
  });

  group('Company Profile', () {
    Finder field(String label) => find.widgetWithText(TextFormField, label);

    testWidgets('the logo header card first, then the sections in order', (
      tester,
    ) async {
      await _pump(
        tester,
        const CompanyProfileScreen(),
        size: const Size(390, 6000),
      );
      final logo = find.byType(CompanyLogoSection);
      expect(logo, findsOneWidget);
      expect(
        find.descendant(
          of: logo,
          matching: find.text('Company Logo'),
        ), // RON-399
        findsOneWidget,
      );
      expect(
        find.descendant(of: logo, matching: find.text('No logo')),
        findsOneWidget,
      );
      // Quiet actions: text buttons, never filled.
      for (final label in ['Choose logo file', 'Choose from photos']) {
        expect(
          find.ancestor(
            of: find.text(label),
            matching: find.bySubtype<TextButton>(),
          ),
          findsOneWidget,
        );
      }
      var last = tester.getTopLeft(logo).dy;
      for (final title in [
        'Company',
        'Address and contact',
        'Registration and tax',
        'Permits',
        'Software and provider',
      ]) {
        final section = find.widgetWithText(FormSection, title);
        expect(section, findsOneWidget, reason: title);
        final top = tester.getTopLeft(section).dy;
        expect(top, greaterThan(last), reason: title);
        last = top;
      }
      // Save stays pinned, 56 dp.
      final save = _pinned('Save company profile');
      expect(save, findsOneWidget);
      expect(
        tester.getSize(save).height,
        greaterThanOrEqualTo(AppSizes.control),
      );
    });

    testWidgets('TIN and branch code share a row at 390 and stack at 360', (
      tester,
    ) async {
      await _pump(tester, const CompanyProfileScreen());
      expect(
        tester.getTopLeft(field('TIN')).dy,
        tester.getTopLeft(field('Branch Code')).dy, // RON-399
      );
      await _pump(
        tester,
        const CompanyProfileScreen(),
        size: const Size(360, 800),
      );
      expect(
        tester.getTopLeft(field('Branch Code')).dy, // RON-399
        greaterThan(tester.getBottomLeft(field('TIN')).dy),
      );
      expect(
        tester.getSize(field('Branch Code')).width, // RON-399
        tester.getSize(field('TIN')).width,
      );
      await _pump(
        tester,
        const CompanyProfileScreen(),
        size: const Size(390, 3000),
        scale: 2,
      );
      expect(
        tester.getTopLeft(field('Branch Code')).dy, // RON-399
        greaterThan(tester.getBottomLeft(field('TIN')).dy),
      );
      expect(tester.takeException(), isNull);
    });
  });

  group('readiness checklist', () {
    testWidgets('each step is a row with an icon and the words for its state', (
      tester,
    ) async {
      await _pump(tester, ListView(children: const [SetupReadinessPanel()]));
      expect(find.text('Finish invoice setup'), findsOneWidget);
      expect(find.text('1 of 3 steps saved'), findsOneWidget);
      // The state is said in words; the icon only repeats it.
      for (final (label, words, icon) in [
        ('Company Profile', 'Saved', Icons.check_circle),
        ('Tax Settings', 'Needs setup', Icons.error_outline),
        ('Invoice Template', 'Skipped', Icons.remove_circle_outline),
      ]) {
        final step = find.bySemanticsLabel('$label: $words');
        expect(step, findsOneWidget, reason: label);
        expect(
          find.descendant(of: step, matching: find.text(words)),
          findsOneWidget,
          reason: label,
        );
        expect(find.byIcon(icon), findsWidgets, reason: label);
      }
      // The fix is on the row it fixes: under its step, above the next.
      final open = find.text('Open Tax Settings');
      expect(open, findsOneWidget);
      expect(find.text('Open Company Profile'), findsNothing);
      expect(
        tester.getTopLeft(open).dy,
        greaterThan(tester.getTopLeft(find.text('Tax Settings')).dy),
      );
      expect(
        tester.getTopLeft(open).dy,
        lessThan(tester.getTopLeft(find.text('Invoice Template')).dy),
      );
      expect(find.widgetWithText(OutlinedButton, 'Skip'), findsOneWidget);
      expect(tester.getSize(open).height, greaterThan(0));
      expect(
        tester
            .getSize(
              find.ancestor(of: open, matching: find.bySubtype<TextButton>()),
            )
            .height,
        greaterThanOrEqualTo(48),
      );
    });

    testWidgets('fits 360x640 at 200 % text, light and dark', (tester) async {
      for (final dark in [false, true]) {
        await _pump(
          tester,
          ListView(children: const [SetupReadinessPanel()]),
          size: const Size(360, 640),
          scale: 2,
          dark: dark,
        );
        expect(tester.takeException(), isNull);
        await _scrollThrough(tester);
      }
    });
  });

  group('staff access', () {
    testWidgets('the person first, then the pages grouped by area', (
      tester,
    ) async {
      await _pump(
        tester,
        const StaffAccessFormScreen(userId: 's1'),
        size: const Size(390, 3200),
        wrap: false,
      );
      final header = find.byType(SetupPersonHeader);
      expect(header, findsOneWidget);
      expect(
        find.descendant(of: header, matching: find.byType(AppAvatar)),
        findsOneWidget,
      );
      for (final text in [
        'Staff Sam Santos-Villanueva',
        's1.with.a.rather.long.address@example-company.com',
        'Accountant (Cashier)',
      ]) {
        expect(
          find.descendant(of: header, matching: find.text(text)),
          findsOneWidget,
          reason: text,
        );
      }
      // One hairline group per area, under its label.
      expect(
        find.byType(GroupedListCard),
        findsNWidgets(staffPageGroups.length),
      );
      for (final (category, pages) in staffPageGroups) {
        expect(find.widgetWithText(AppGroupLabel, category), findsOneWidget);
        for (final page in pages) {
          final row = find.byKey(ValueKey('page-${page.route}'));
          expect(row, findsOneWidget, reason: page.route);
          // The whole row is the target, at least 48 dp tall.
          expect(
            tester.getSize(row).height,
            greaterThanOrEqualTo(48),
            reason: page.route,
          );
          expect(
            find.ancestor(of: row, matching: find.byType(GroupedListCard)),
            findsOneWidget,
          );
        }
      }
      // Tapping the row's title toggles it.
      final customers = find.byKey(
        const ValueKey('page-${GrantRoutes.customers}'),
      );
      expect(tester.widget<CheckboxListTile>(customers).value, isFalse);
      await tester.tap(
        find.descendant(of: customers, matching: find.text('Customers')),
      );
      await tester.pumpAndSettle();
      expect(tester.widget<CheckboxListTile>(customers).value, isTrue);
      expect(_pinned('Save access'), findsOneWidget);
      expect(
        tester.getSize(_pinned('Save access')).height,
        greaterThanOrEqualTo(AppSizes.control),
      );
    });
  });

  group('360x640 at 200 % text', () {
    final screens = <String, (Widget Function(), bool wrap)>{
      'customers': (() => const CustomersScreen(), true),
      'products and services': (() => const ProductsServicesScreen(), true),
      'tax codes': (() => const TaxSettingsScreen(), true),
      'terminals': (() => const PosTerminalsScreen(), true),
      'branches': (() => const BranchNumberingScreen(), true),
      'users': (() => const UserManagementScreen(), true),
      'staff access list': (() => const StaffAccessScreen(), false),
      'staff access form': (
        () => const StaffAccessFormScreen(userId: 's1'),
        false,
      ),
      'company profile': (() => const CompanyProfileScreen(), true),
      'invoice setup': (() => const InvoiceSetupScreen(), true),
    };

    for (final MapEntry(key: name, value: (build, wrap)) in screens.entries) {
      for (final dark in [false, true]) {
        testWidgets('$name has no overflow, ${dark ? 'dark' : 'light'}', (
          tester,
        ) async {
          await _pump(
            tester,
            build(),
            size: const Size(360, 640),
            scale: 2,
            dark: dark,
            wrap: wrap,
          );
          expect(tester.takeException(), isNull);
          await _scrollThrough(tester);
          expect(tester.takeException(), isNull);
        });
      }
    }

    testWidgets('the forms opened from a list have no overflow', (
      tester,
    ) async {
      for (final (screen, row) in <(Widget, String)>[
        (const CustomersScreen(), 'North Trading and Supply Corporation 2'),
        (
          const ProductsServicesScreen(),
          'Premium jasmine rice five kilogram sack 2',
        ),
        (
          const TaxSettingsScreen(),
          'VAT12 · Value added tax on sales of goods',
        ),
        (const PosTerminalsScreen(), 'POS-FRONT-COUNTER-01'),
        (const UserManagementScreen(), 'Cora Gone'),
      ]) {
        await _pump(tester, screen, size: const Size(360, 640), scale: 2);
        await tester.scrollUntilVisible(
          find.text(row),
          200,
          scrollable: _list(),
        );
        await tester.ensureVisible(find.text(row));
        await tester.pumpAndSettle();
        await tester.tap(find.text(row));
        await tester.pumpAndSettle();
        expect(find.byType(FormSection), findsWidgets, reason: row);
        expect(tester.takeException(), isNull, reason: row);
        await _scrollThrough(tester);
      }
    });
  });
}
