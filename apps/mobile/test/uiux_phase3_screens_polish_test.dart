// UIUX-P3: setup, auth, account, offline, buyer view and polish.
import 'dart:async';
import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/core/widgets/startup_screen.dart';
import 'package:mobile/features/account/data/account_profile.dart';
import 'package:mobile/features/account/presentation/providers/account_provider.dart';
import 'package:mobile/features/account/presentation/screens/account_screen.dart';
import 'package:mobile/features/account_deletion/presentation/screens/delete_account_screen.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/change_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/forgot_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/screens/reset_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/two_factor_screen.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/delivery/data/public_buyer_invoice.dart';
import 'package:mobile/features/delivery/presentation/public_buyer_invoice_screen.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/data/downtime_report.dart';
import 'package:mobile/features/offline/data/manual_invoice_history.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_reconciliation.dart';
import 'package:mobile/features/offline/presentation/downtime_paper_record_screen.dart';
import 'package:mobile/features/offline/presentation/downtime_report_screen.dart';
import 'package:mobile/features/offline/presentation/manual_invoice_history_screen.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/offline/presentation/offline_reconciliation_screen.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart'; // UIUX-P5
import 'package:mobile/features/registration/presentation/screens/register_screen.dart';
import 'package:mobile/features/security/data/security_repository.dart';
import 'package:mobile/features/security/presentation/providers/security_overview_provider.dart';
import 'package:mobile/features/security/presentation/screens/security_screen.dart';
import 'package:mobile/features/setup/data/staff_access.dart';
import 'package:mobile/features/setup/data/staff_users.dart';
import 'package:mobile/features/setup/presentation/screens/branch_numbering_screen.dart';
import 'package:mobile/features/setup/presentation/screens/company_profile_screen.dart';
import 'package:mobile/features/setup/presentation/screens/invoice_setup_screen.dart';
import 'package:mobile/features/setup/presentation/screens/pos_terminals_screen.dart';
import 'package:mobile/features/setup/presentation/screens/staff_access_form_screen.dart';
import 'package:mobile/features/setup/presentation/screens/staff_access_screen.dart';
import 'package:mobile/features/setup/presentation/screens/staff_user_form_screen.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/features/setup/presentation/screens/user_management_screen.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_readiness_panel.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/screens/workspace_screen.dart';
import 'package:mobile/features/workspace/presentation/widgets/workspace_banner.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/display/quick_action.dart'; // UIUX-P5
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

import 'support/date_field.dart';

void main() {
  cpTests();
  txTests();
  usTests();
  auTests();
  ofTests();
  polishTests();
}

const cpRecord = {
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

class CpServer implements HttpClientAdapter {
  ResponseBody cpJson(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    if (path.endsWith('/setup/module-records')) {
      return cpJson({
        'records': [cpRecord],
        'managedFields': {'softwareName': 'Quanby E-Invoicing'},
      });
    }
    if (path.endsWith('/setup/state')) {
      return cpJson({'message': 'no'}, status: 404);
    }
    if (path.endsWith('/workspace-data/issuing-scope')) {
      return cpJson({
        'companyId': 'c1',
        'companyName': 'Example Trading Corp.',
        'issuingScope': 'goods_only',
      });
    }
    if (path.contains('/receipt-template/')) {
      return cpJson({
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
      });
    }
    if (path.endsWith('/einvoice/branches')) {
      return cpJson({
        'ready': true,
        'canWrite': true,
        'actorBranchId': 1,
        'branches': [
          {'id': 1, 'code': '000', 'name': 'Head Office'},
        ],
        'series': [
          {
            'id': 1,
            'branchCode': '000',
            'branchName': '000',
            'documentType': 'sales_invoice',
            'prefix': '',
            'startNo': 1,
            'nextNo': 42,
            'endNo': 999999,
            'lastIssued': 41,
            'atpNo': null,
            'ptuNo': null,
            'source': 'branch',
          },
        ],
      });
    }
    return cpJson({'message': 'unexpected $path'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}

class CpIdle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

const cpFacts = AccessFacts(
  allowedRoutes: {
    '/accounting/company-profile',
    '/accounting/invoice-setup',
    '/accounting/receipt-template',
    '/accounting/tax-settings',
  },
  isReadOnlyWorkspace: false,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

Future<ProviderContainer> cpPump(
  WidgetTester tester,
  Widget screen, {
  Size size = const Size(390, 844),
  double textScale = 1,
  bool dark = false,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = CpServer(),
      ),
      accessProvider.overrideWith(
        (ref) async => Access(cpFacts, computeCapabilities(cpFacts)),
      ),
      resumeRevalidationProvider.overrideWith(CpIdle.new),
      currentWorkspaceProvider.overrideWithValue(
        const Workspace(
          userId: 'u1',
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
      container: container,
      child: MaterialApp(
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.blue)
            : FlexThemeConfig.light(AppColorScheme.blue),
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
  return container;
}

/// Scrolls the whole screen so every lazy section is laid out.
Future<void> cpScrollThrough(WidgetTester tester) async {
  for (var i = 0; i < 40; i++) {
    await tester.drag(find.byType(ListView).first, const Offset(0, -400));
    await tester.pump();
    expect(tester.takeException(), isNull);
  }
  await tester.pumpAndSettle();
}

Finder cpField(String label) => find.widgetWithText(TextFormField, label);

const cpSizes = [
  (Size(360, 800), 1.0),
  (Size(390, 844), 1.0),
  (Size(320, 640), 2.0),
];

void cpTests() {
  group('UIUX-P3 company profile and invoice setup', () {
    testWidgets('Company Profile: section cards and a pinned Save', (
      tester,
    ) async {
      await cpPump(tester, const CompanyProfileScreen());
      expect(find.text('Company'), findsOneWidget);
      // Pinned: visible before any scrolling.
      expect(
        find.descendant(
          of: find.byType(StickyActionBar),
          matching: find.widgetWithText(FilledButton, 'Save company profile'),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: find.byType(StickyActionBar),
          matching: find.text('All changes saved'),
        ),
        findsOneWidget,
      );
      // TIN and branch code share a row.
      expect(
        tester.getTopLeft(cpField('TIN')).dy,
        tester.getTopLeft(cpField('Branch Code')).dy, // RON-399
      );
      for (final title in [
        'Company Logo', // UIUX-P5: the logo is the header card, first.
        'Registration and tax', // UIUX-P5: permits are their own section.
        'Software and provider',
      ]) {
        await tester.scrollUntilVisible(
          find.text(title),
          300,
          scrollable: find.byType(Scrollable).first,
        );
        expect(find.text(title), findsOneWidget);
      }
    });

    testWidgets(
      'Company Profile: an edit arms the guard; errors banner on top',
      (tester) async {
        await cpPump(
          tester,
          const CompanyProfileScreen(),
          size: const Size(390, 6000),
        );
        await tester.enterText(
          cpField('Permit to Issue E-Invoice / E-Receipt No. (optional)'),
          'EP-1',
        ); // RON-399
        await setDate(
          tester,
          cpField('E-invoice permit date issued (optional)'),
          '2026-05-01',
        ); // RON-399
        await setDate(
          tester,
          cpField('E-invoice permit valid until (optional)'),
          '2026-01-01',
        ); // RON-399
        await tester.pump();
        expect(
          tester
              .widget<UnsavedChangesGuard>(find.byType(UnsavedChangesGuard))
              .dirty,
          isTrue,
        );
        await tester.tap(
          find.widgetWithText(FilledButton, 'Save company profile'),
        );
        await tester.pumpAndSettle();
        final banner = find.textContaining('Not saved.');
        expect(banner, findsOneWidget);
        expect(
          tester.getTopLeft(banner).dy,
          lessThan(tester.getTopLeft(find.text('Company')).dy),
        );
        expect(find.widgetWithText(TextButton, 'Show'), findsOneWidget);
      },
    );

    testWidgets('Invoice Setup: sections, links and the pinned pair', (
      tester,
    ) async {
      final container = await cpPump(tester, const InvoiceSetupScreen());
      final footer = find.byType(StickyActionBar);
      for (final text in ['Save Template', 'Discard', 'All changes saved']) {
        expect(
          find.descendant(of: footer, matching: find.text(text)),
          findsOneWidget,
        );
      }
      for (final title in [
        'Invoice design', // RON-404
        'Seller details', // RON-404
        'Numbering and company setup',
      ]) {
        await tester.scrollUntilVisible(
          find.text(title),
          300,
          scrollable: find.byType(Scrollable).first,
        );
      }
      // SET-12 (owner decision 2026-12-14): the Layout list moves the
      // selects up; scroll back to them first.
      await tester.scrollUntilVisible(
        find.text('Document Title'),
        -300,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.byIcon(Icons.arrow_drop_down), findsWidgets);
      await tester.ensureVisible(cpField('Registered Name'));
      await tester.enterText(cpField('Registered Name'), 'Changed');
      await tester.pump();
      expect(container.read(unsavedChangesProvider), isNotEmpty);
      expect(
        find.descendant(of: footer, matching: find.text('Unsaved changes')),
        findsOneWidget,
      );
    });

    testWidgets('no overflow at 360, 390 and 320 wide with large text', (
      tester,
    ) async {
      for (final (size, scale) in cpSizes) {
        for (final screen in const [
          CompanyProfileScreen(),
          InvoiceSetupScreen(),
        ]) {
          await tester.pumpWidget(const SizedBox.shrink());
          await cpPump(tester, screen, size: size, textScale: scale);
          expect(tester.takeException(), isNull);
          await cpScrollThrough(tester);
        }
      }
    });

    testWidgets('dark theme: soft cards use the colour roles', (tester) async {
      for (final screen in const [
        CompanyProfileScreen(),
        InvoiceSetupScreen(),
      ]) {
        await tester.pumpWidget(const SizedBox.shrink());
        await cpPump(tester, screen, dark: true);
        final section = find.byType(FormSection).first;
        final colors = Theme.of(tester.element(section)).colorScheme;
        expect(colors.brightness, Brightness.dark);
        final material = tester.widget<Material>(
          find.descendant(of: section, matching: find.byType(Material)).first,
        );
        // UIUX-P5: the dark card is one tonal step above the page.
        expect(material.color, colors.surfaceContainerLow);
        await cpScrollThrough(tester);
      }
    });

    testWidgets('readiness panel: a soft card, also in dark and large text', (
      tester,
    ) async {
      await cpPump(
        tester,
        ListView(children: const [SetupReadinessPanel()]),
        size: const Size(320, 640),
        textScale: 2,
        dark: true,
      );
      expect(find.byType(Card), findsOneWidget);
      expect(find.text('Invoice setup could not be checked'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}

const txSizes = <(Size, double)>[
  (Size(360, 800), 1),
  (Size(390, 844), 1),
  (Size(320, 640), 2),
];

Map<String, Object?> txTax(String id, String code, {String isDefault = 'No'}) =>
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

const txBranch = <String, Object?>{
  'id': 2,
  'code': '001',
  'name': 'Cebu Business Park Branch',
  'address': '12th floor, a long street name, Cebu City',
  'tinBranchSuffix': '00007',
  'isHeadOffice': false,
  'isActive': true,
};

const txSeries = <String, Object?>{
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

const txTerminal = <String, Object?>{
  'id': '1',
  'terminalCode': 'POS-FRONT-COUNTER-01',
  'status': 'Draft',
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

class TxServer implements HttpClientAdapter {
  TxServer({this.branchCount = 1});

  final int branchCount;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    final Object body = path.endsWith('/setup/module-records')
        ? {
            'records': [
              txTax('1', 'VAT12', isDefault: 'Yes'),
              txTax('2', 'VAT12-SERVICES'),
            ],
          }
        : path.endsWith('/einvoice/branches')
        ? {
            'ready': true,
            'canWrite': true,
            'actorBranchId': null,
            'branches': [
              txBranch,
              for (var i = 3; i < branchCount + 2; i++)
                {...txBranch, 'id': i, 'code': '00$i', 'name': 'Branch $i'},
            ],
            'series': [txSeries],
          }
        : path.endsWith('/einvoice/branch-series')
        ? [txSeries]
        : path.endsWith('/workspace-data/branches')
        ? {
            'records': [
              {
                'id': '2',
                'code': '00002',
                'name': 'Cebu Business Park Branch',
                'status': 'Active',
              },
            ],
          }
        : {
            'records': [txTerminal],
          };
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

class TxIdle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

Future<void> txPump(
  WidgetTester tester,
  Widget screen, {
  Size size = const Size(360, 800),
  double scale = 1,
  bool dark = false,
  TxServer? server,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  const facts = AccessFacts(
    allowedRoutes: {
      '/accounting/tax-configuration',
      '/accounting/company-profile',
      '/accounting/pos-terminals',
    },
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  // Unmount the last screen while its container is still alive.
  await tester.pumpWidget(const SizedBox());
  await tester.pump();
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server ?? TxServer(),
      ),
      accessProvider.overrideWith(
        (ref) async => const Access(facts, {}).txWithCapabilities(),
      ),
      resumeRevalidationProvider.overrideWith(TxIdle.new),
      currentWorkspaceProvider.overrideWithValue(
        const Workspace(
          userId: 'u1',
          companyId: 'c1',
          companyName: 'Example',
          branchId: null,
          branchName: 'All branches',
          canSwitchCompany: false,
          canSwitchBranch: false,
        ),
      ),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.blue)
            : FlexThemeConfig.light(AppColorScheme.blue),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: Scaffold(body: screen),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

extension on Access {
  Access txWithCapabilities() => Access(facts, computeCapabilities(facts));
}

Future<void> txOpen(WidgetTester tester, Finder target) async {
  await tester.scrollUntilVisible(
    target,
    120,
    scrollable: find.byType(Scrollable).hitTestable().last,
  );
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

/// Scrolls the whole form so every section is laid out once.
Future<void> txScrollThrough(WidgetTester tester) async {
  final list = find.descendant(
    of: find.byType(SectionedFormLayout),
    matching: find.byType(ListView),
  );
  for (var i = 0; i < 12; i++) {
    await tester.drag(list, const Offset(0, -300));
    await tester.pump();
  }
  await tester.pumpAndSettle();
}

/// Every plain Material surface under the body follows the theme.
void txExpectDark(WidgetTester tester) {
  final scheme = FlexThemeConfig.dark(AppColorScheme.blue).colorScheme;
  expect(scheme.brightness, Brightness.dark);
  for (final card in tester.widgetList<Material>(find.byType(Material))) {
    final color = card.color;
    if (color == null || color.a < 1) continue;
    expect(color.computeLuminance(), lessThan(0.6));
  }
}

void txTests() {
  group('UIUX-P3 tax, branch and terminal layouts', () {
    testWidgets('tax list: no search, one Add tax code, grouped rows', (
      tester,
    ) async {
      await txPump(tester, const TaxSettingsScreen());
      expect(find.byType(TextField), findsNothing);
      expect(find.text('Add tax code'), findsOneWidget);
      expect(find.byType(GroupedListCard), findsOneWidget);
      expect(find.text('12%'), findsNWidgets(2));
      expect(find.text('Active'), findsNWidgets(2));
    });

    testWidgets('branch form fields are outlined, in sections', (tester) async {
      await txPump(tester, const BranchNumberingScreen());
      await txOpen(tester, find.text('Edit branch'));
      expect(find.byType(FormSection), findsAtLeastNWidgets(1));
      for (final field in tester.widgetList<InputDecorator>(
        find.byType(InputDecorator),
      )) {
        expect(field.decoration.border, isA<OutlineInputBorder>());
      }
      expect(find.text('Branch code (TIN suffix)'), findsOneWidget);
      expect(find.text('All changes saved'), findsOneWidget);
      await tester.enterText(find.byType(TextFormField).at(1), 'Changed');
      await tester.pump();
      expect(find.text('Unsaved changes'), findsOneWidget);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text('Discard changes?'), findsOneWidget);
    });

    testWidgets('a typed terminal edit is guarded on Back', (tester) async {
      await txPump(tester, const PosTerminalsScreen());
      await txOpen(tester, find.text('POS-FRONT-COUNTER-01'));
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Terminal code'),
        'POS-2',
      );
      await tester.pump();
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text('Discard changes?'), findsOneWidget);
    });

    testWidgets('branch search appears above eight branches only', (
      tester,
    ) async {
      await txPump(tester, const BranchNumberingScreen());
      expect(find.text('Search branches'), findsNothing);
      await txPump(
        tester,
        const BranchNumberingScreen(),
        server: TxServer(branchCount: 9),
      );
      expect(find.text('Search branches'), findsOneWidget);
    });

    for (final dark in [false, true]) {
      for (final (size, scale) in txSizes) {
        final name =
            '${size.width.toInt()} @ $scale ${dark ? 'dark' : 'light'}';

        testWidgets('tax settings fit $name', (tester) async {
          await txPump(
            tester,
            const TaxSettingsScreen(),
            size: size,
            scale: scale,
            dark: dark,
          );
          if (dark) txExpectDark(tester);
          await txOpen(tester, find.textContaining('VAT12 ·'));
          await txScrollThrough(tester);
          expect(tester.takeException(), isNull);
          if (dark) txExpectDark(tester);
        });

        testWidgets('branch and series forms fit $name', (tester) async {
          for (final target in [
            find.text('Edit branch'),
            find.byIcon(Icons.edit),
          ]) {
            await txPump(
              tester,
              const BranchNumberingScreen(),
              size: size,
              scale: scale,
              dark: dark,
            );
            await txOpen(tester, target);
            await txScrollThrough(tester);
            expect(tester.takeException(), isNull);
            if (dark) txExpectDark(tester);
          }
        });

        testWidgets('terminals fit $name', (tester) async {
          await txPump(
            tester,
            const PosTerminalsScreen(),
            size: size,
            scale: scale,
            dark: dark,
          );
          if (dark) txExpectDark(tester);
          await txOpen(tester, find.text('POS-FRONT-COUNTER-01'));
          await txScrollThrough(tester);
          expect(tester.takeException(), isNull);
          if (dark) txExpectDark(tester);
        });
      }
    }
  });
}

Map<String, Object?> _usUser(
  String id,
  String name, {
  bool suspended = false,
}) => {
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

class _UsServer implements HttpClientAdapter {
  _UsServer({int extra = 0}) {
    users = [
      _usUser('s1', 'Staff Sam Santos-Villanueva'),
      _usUser('s2', 'Cora Gone', suspended: true),
      for (var i = 0; i < extra; i++) _usUser('e$i', 'Extra $i'),
    ];
  }

  late final List<Map<String, Object?>> users;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final body = options.uri.path.endsWith('/branch-workspaces')
        ? {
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
          }
        : users;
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

class _UsIdle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

const _usSizes = <(Size, double)>[
  (Size(360, 800), 1),
  (Size(390, 844), 1),
  (Size(320, 720), 2),
];

Future<void> _usPump(
  WidgetTester tester,
  Widget home, {
  Size size = const Size(390, 844),
  double scale = 1,
  bool dark = false,
  _UsServer? server,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  const facts = AccessFacts(
    allowedRoutes: {'/accounting/user-management'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server ?? _UsServer(),
      ),
      accessProvider.overrideWith(
        (ref) async => Access(facts, computeCapabilities(facts)),
      ),
      resumeRevalidationProvider.overrideWith(_UsIdle.new),
      currentWorkspaceProvider.overrideWithValue(
        const Workspace(
          userId: 'a1',
          companyId: 'c1',
          companyName: 'Example',
          branchId: 1,
          branchName: 'Head Office',
          canSwitchCompany: false,
          canSwitchBranch: false,
        ),
      ),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.blue)
            : FlexThemeConfig.light(AppColorScheme.blue),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: home,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

StaffUser _usStaff() => StaffUser.fromJson(_usUser('s1', 'Staff Sam'));

/// Scrolls the whole screen so every row lays out at this size.
Future<void> _usScroll(WidgetTester tester) async {
  final list = find.byType(Scrollable).first;
  for (var i = 0; i < 12; i++) {
    await tester.drag(list, const Offset(0, -500));
    await tester.pumpAndSettle();
  }
}

void usTests() {
  group('phase 3 user management and staff access', () {
    final screens = <String, Widget Function()>{
      'User Management': () => const Scaffold(body: UserManagementScreen()),
      'add user': () => const StaffUserFormScreen(),
      'edit user': () => StaffUserFormScreen(user: _usStaff()),
      'staff access': () => const StaffAccessScreen(),
      'staff access form': () => const StaffAccessFormScreen(userId: 's1'),
    };

    for (final MapEntry(key: name, value: build) in screens.entries) {
      testWidgets('$name fits at phone sizes and large text', (tester) async {
        for (final (size, scale) in _usSizes) {
          await _usPump(tester, build(), size: size, scale: scale);
          await _usScroll(tester);
          expect(tester.takeException(), isNull, reason: '$size x$scale');
          await tester.pumpWidget(const SizedBox.shrink());
        }
      });

      testWidgets('$name renders in the dark theme', (tester) async {
        await _usPump(tester, build(), dark: true);
        expect(tester.takeException(), isNull);
        final colors = FlexThemeConfig.dark(AppColorScheme.blue).colorScheme;
        for (final material in tester.widgetList<Material>(
          find.byType(Material),
        )) {
          final color = material.color;
          if (color == null || color.a == 0) continue;
          expect(
            color,
            isNot(anyOf(Colors.white, colors.onSurface)),
            reason: 'light surface in $name',
          );
        }
      });
    }

    testWidgets('the user list groups rows and keeps the chips inline', (
      tester,
    ) async {
      await _usPump(tester, const Scaffold(body: UserManagementScreen()));
      expect(find.byType(GroupedListCard), findsNWidgets(2));
      expect(find.byKey(const ValueKey('role-all')), findsOneWidget);
      expect(find.byKey(const ValueKey('status-all')), findsOneWidget);
      expect(find.text('Inactive'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'nobody');
      await tester.pumpAndSettle();
      expect(find.text('No users match.'), findsOneWidget);
      await tester.tap(find.text('Clear filters'));
      await tester.pumpAndSettle();
      expect(find.text('Cora Gone'), findsOneWidget);
    });

    testWidgets('the user form has sections, a pinned footer and a guard', (
      tester,
    ) async {
      await _usPump(
        tester,
        Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () => Navigator.of(context).push<void>(
                MaterialPageRoute(builder: (_) => const StaffUserFormScreen()),
              ),
              child: const Text('open'),
            ),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.widgetWithText(FormSection, 'Account'), findsOneWidget);
      expect(find.widgetWithText(FormSection, 'Password'), findsOneWidget);
      expect(
        find.ancestor(
          of: find.text('Create user'),
          matching: find.byType(StickyActionBar),
        ),
        findsOneWidget,
      );
      expect(find.byIcon(Icons.arrow_drop_down), findsWidgets);
      expect(find.byTooltip('Show password'), findsOneWidget);
      await tester.enterText(find.byKey(const ValueKey('name')), 'New');
      await tester.pumpAndSettle();
      expect(find.text('Unsaved changes'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('Discard changes?'), findsOneWidget);
      await tester.tap(find.text('Discard'));
      await tester.pumpAndSettle();
      expect(find.byType(StaffUserFormScreen), findsNothing);
    });

    testWidgets('search appears only for a long staff list', (tester) async {
      await _usPump(tester, const StaffAccessScreen());
      expect(find.byType(TextField), findsNothing);
      expect(find.text('SS'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
      await _usPump(
        tester,
        const StaffAccessScreen(),
        server: _UsServer(extra: 14),
      );
      await tester.enterText(find.byType(TextField), 'cora');
      await tester.pumpAndSettle();
      expect(find.text('Cora Gone'), findsOneWidget);
      expect(find.text('Extra 1'), findsNothing);
    });

    for (final dark in [false, true]) {
      testWidgets(
        'Dashboard is a lock row at normal contrast${dark ? ' (dark)' : ''}',
        (tester) async {
          await _usPump(
            tester,
            const StaffAccessFormScreen(userId: 's1'),
            size: const Size(390, 2400),
            dark: dark,
          );
          final row = find.byKey(const ValueKey('page-$dashboardPage'));
          final box = tester.widget<CheckboxListTile>(row);
          expect(box.value, isTrue);
          expect(box.onChanged, isNull);
          final tile = tester.widget<ListTile>(
            find.descendant(of: row, matching: find.byType(ListTile)),
          );
          expect(tile.enabled, isTrue);
          expect(tile.onTap, isNull);
          final theme = Theme.of(tester.element(row));
          expect(
            box.fillColor?.resolve({
              WidgetState.disabled,
              WidgetState.selected,
            }),
            theme.colorScheme.primary,
          );
          expect(
            find.descendant(of: row, matching: find.byIcon(Icons.lock_outline)),
            findsOneWidget,
          );
          final title = tester.widget<RichText>(
            find.descendant(of: row, matching: find.byType(RichText)).first,
          );
          expect(title.text.style?.color, isNot(theme.disabledColor));
          await tester.tap(row);
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          expect(tester.widget<CheckboxListTile>(row).value, isTrue);
          expect(find.text('All changes saved'), findsOneWidget);
          expect(find.byIcon(Icons.arrow_drop_down), findsOneWidget);
        },
      );
    }
  });
}

class _AuAuth implements AuthRepository {
  _AuAuth({this.session});

  /// What the launch's session check does.
  final Future<SessionModel?> Function()? session;

  @override
  Future<SessionModel?> getSession() async => await session?.call();

  @override
  Future<void> sendSignInCode() async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _AuWorkspaces extends WorkspaceController {
  _AuWorkspaces(this.step);

  final WorkspaceStep step;
  final chosen = <Object?>[];

  @override
  Future<WorkspaceStep> build() async => step;

  @override
  Future<void> chooseCompany(String companyId) async => chosen.add(companyId);

  @override
  Future<void> chooseBranch(int? branchId) async => chosen.add(branchId);

  @override
  Future<SwitchOptions> loadSwitchOptions() async => SwitchOptions(
    companies: [auCompany('c1', 'North Trading'), auCompany('c2', 'Client Co')],
    branches: auBranches,
  );
}

ClientWorkspace auCompany(String id, String name) => ClientWorkspace(
  id: id,
  name: name,
  tradeName: null,
  isHome: id == 'c1',
  isArchived: false,
  canEnter: true,
);

const auBranches = BranchWorkspaceDirectory(
  companyId: 'c1',
  isAdmin: true,
  assignedBranchId: null,
  branches: [
    BranchWorkspace(id: 1, name: 'Main', code: '00001', isHeadOffice: true),
    BranchWorkspace(
      id: 2,
      name: 'Downtown Branch With A Long Name',
      code: '00002',
      isHeadOffice: false,
    ),
  ],
);

const auWorkspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North Trading',
  branchId: 1,
  branchName: '00001 · Main',
  canSwitchCompany: true,
  canSwitchBranch: true,
);

Access auAccess() {
  const facts = AccessFacts(
    allowedRoutes: {GrantRoutes.account, '/dashboard'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: true,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

const auUser = UserModel(
  id: 'u1',
  name: 'Sam Staff',
  email: 'sam.staff.with.a.long.address@example.com',
);

final auProfile = AccountProfile(
  email: auUser.email,
  fields: {
    for (final key in selfProfileKeys) key: key == 'name' ? 'Sam Staff' : '',
  },
  image: null,
);

const _auSizes = <(Size, double)>[
  (Size(360, 800), 1),
  (Size(390, 844), 1),
  (Size(320, 640), 2),
];

void auTests() {
  group('phase 3 auth, workspace and account', () {
    Future<void> pump(
      WidgetTester tester,
      Widget screen, {
      Size size = const Size(390, 844),
      double scale = 1,
      bool dark = false,
      _AuAuth? auth,
      _AuWorkspaces? workspaces,
      bool settle = true,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(const SizedBox());
      // Disposed at tear-down: a form's guard clears itself after its frame.
      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(auth ?? _AuAuth()),
          currentUserProvider.overrideWithValue(auUser),
          currentWorkspaceProvider.overrideWithValue(auWorkspace),
          accessProvider.overrideWith((ref) async => auAccess()),
          accountProfileProvider.overrideWith((ref) async => auProfile),
          accountSignatureProvider.overrideWith((ref) async => null),
          securityOverviewProvider.overrideWith(
            (ref) async => SecurityOverview(
              twoFactorEnabled: false,
              signedInSince: DateTime.utc(2026, 12, 1),
              expiresAt: DateTime.utc(2026, 12, 31),
            ),
          ),
          if (workspaces != null)
            workspaceControllerProvider.overrideWith(() => workspaces),
        ],
      );
      addTearDown(container.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          key: UniqueKey(),
          container: container,
          child: MaterialApp(
            theme: dark
                ? FlexThemeConfig.dark(AppColorScheme.blue)
                : FlexThemeConfig.light(AppColorScheme.blue),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: TextScaler.linear(scale)),
              child: child!,
            ),
            home: screen,
          ),
        ),
      );
      if (settle) {
        await tester.pumpAndSettle();
      } else {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    ChooseBranch branchStep() => const ChooseBranch(
      companyName: 'North Trading',
      directory: auBranches,
      preselected: null,
      canSwitchCompany: true,
    );

    ChooseCompany companyStep(int count) => ChooseCompany(
      companies: [
        for (var i = 0; i < count; i++) auCompany('c$i', 'Company $i'),
      ],
      currentCompanyId: 'c1',
    );

    /// Every redesigned screen, in a body where the shell would hold it.
    final screens = <String, Widget Function()>{
      'login': () => const LoginScreen(),
      'register': () => const RegisterScreen(),
      'two factor': () => const TwoFactorScreen(),
      'forgot password': () => const ForgotPasswordScreen(),
      'reset password': () =>
          const ResetPasswordScreen(email: 'a@x.test', token: 't'),
      'change password': () => const ChangePasswordScreen(),
      'account': () => const Scaffold(body: AccountScreen()),
      'security': () => const Scaffold(body: SecurityScreen()),
      'delete account': () => const DeleteAccountScreen(),
    };

    for (final MapEntry(key: name, value: screen) in screens.entries) {
      testWidgets('$name: no overflow on small phones, light and dark', (
        tester,
      ) async {
        for (final dark in [false, true]) {
          for (final (size, scale) in _auSizes) {
            await pump(tester, screen(), size: size, scale: scale, dark: dark);
            expect(tester.takeException(), isNull, reason: '$size x$scale');
          }
        }
        // Stops the resend timer of the code screen.
        await tester.pumpWidget(const SizedBox());
      });
    }

    testWidgets('workspace steps: no overflow, light and dark', (tester) async {
      for (final dark in [false, true]) {
        for (final (size, scale) in _auSizes) {
          for (final step in <WorkspaceStep>[companyStep(12), branchStep()]) {
            await pump(
              tester,
              const WorkspaceScreen(),
              size: size,
              scale: scale,
              dark: dark,
              workspaces: _AuWorkspaces(step),
            );
            expect(tester.takeException(), isNull, reason: '$size x$scale');
          }
        }
      }
    });

    testWidgets('sign in: one soft card, 52 dp primary, password eye', (
      tester,
    ) async {
      await pump(tester, const LoginScreen(), dark: true);
      // UIUX-P5: the fields sit on the page under one heading, with no
      // slab behind them.
      expect(find.byType(AuthCard), findsOneWidget);
      expect(find.text('Welcome back'), findsOneWidget);
      final button = find.widgetWithText(FilledButton, 'Sign in');
      expect(tester.getSize(button).height, greaterThanOrEqualTo(52));
      expect(find.byTooltip('Show password'), findsOneWidget);
      await tester.tap(find.byTooltip('Show password'));
      await tester.pump();
      expect(find.byTooltip('Hide password'), findsOneWidget);
      for (final link in ['Forgot password?', 'Create account']) {
        expect(
          tester.getSize(find.widgetWithText(TextButton, link)).height,
          greaterThanOrEqualTo(48),
        );
      }
    });

    testWidgets('startup: brand mark with loading, then Retry', (tester) async {
      final pending = Completer<SessionModel?>();
      await pump(
        tester,
        const StartupScreen(),
        dark: true,
        auth: _AuAuth(session: () => pending.future),
        settle: false,
      );
      expect(find.bySemanticsLabel('Loading'), findsOneWidget);
      expect(find.byType(AppBar), findsNothing);

      await pump(
        tester,
        const StartupScreen(),
        size: const Size(320, 640),
        scale: 2,
        auth: _AuAuth(session: () async => throw const SessionCheckFailed()),
      );
      expect(find.text('Could not check your session'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'Retry'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets(
      'workspace: search above 8 companies, branch rows and Continue',
      (tester) async {
        await pump(
          tester,
          const WorkspaceScreen(),
          workspaces: _AuWorkspaces(companyStep(8)),
        );
        expect(find.byType(TextField), findsNothing);

        final companies = _AuWorkspaces(companyStep(9));
        await pump(tester, const WorkspaceScreen(), workspaces: companies);
        await tester.enterText(find.byType(TextField), 'company 7');
        await tester.pump();
        expect(find.byType(ListTile), findsOneWidget);
        await tester.tap(find.text('Company 7'));
        expect(companies.chosen, ['c7']);

        final branches = _AuWorkspaces(branchStep());
        await pump(tester, const WorkspaceScreen(), workspaces: branches);
        final next = find.widgetWithText(FilledButton, 'Continue');
        expect(tester.widget<FilledButton>(next).onPressed, isNull);
        expect(tester.getSize(next).height, greaterThanOrEqualTo(52));
        await tester.tap(find.text('All branches'));
        await tester.pump();
        expect(find.byIcon(Icons.check), findsOneWidget);
        await tester.tap(next);
        expect(branches.chosen, [null]);
      },
    );

    testWidgets('switcher sheet: pick a row, then Switch asks first', (
      tester,
    ) async {
      for (final (size, scale) in _auSizes) {
        await pump(
          tester,
          const Scaffold(body: WorkspaceBanner()),
          size: size,
          scale: scale,
          dark: scale > 1,
          workspaces: _AuWorkspaces(const WorkspaceReady(auWorkspace)),
        );
        await tester.tap(find.widgetWithText(TextButton, 'Switch'));
        await tester.pumpAndSettle();
        final apply = find.widgetWithText(FilledButton, 'Switch');
        expect(tester.widget<FilledButton>(apply).onPressed, isNull);
        expect(tester.getSize(apply).height, greaterThanOrEqualTo(52));
        expect(tester.takeException(), isNull, reason: '$size x$scale');
        final row = find.text('Client Co');
        await tester.scrollUntilVisible(
          row,
          100,
          scrollable: find.byType(Scrollable).last,
        );
        await tester.tap(row);
        await tester.pump();
        await tester.tap(apply);
        await tester.pumpAndSettle();
        expect(find.text('Switch to Client Co?'), findsOneWidget);
        await tester.tap(find.text('Cancel'));
        await tester.pumpAndSettle();
      }
    });

    testWidgets('account and security use flat section cards, never nested', (
      tester,
    ) async {
      await pump(
        tester,
        const Scaffold(body: SecurityScreen()),
        size: const Size(390, 2400),
      );
      expect(find.byType(FormSection), findsNWidgets(3));
      expect(find.byType(Card), findsNothing);
      expect(
        find.descendant(
          of: find.byType(FormSection),
          matching: find.byType(FormSection),
        ),
        findsNothing,
      );

      await pump(tester, const Scaffold(body: AccountScreen()));
      expect(find.byType(Card), findsNothing);
      expect(find.text(auUser.email), findsOneWidget);
      // The pinned footer.
      final save = find.widgetWithText(FilledButton, 'Save profile');
      expect(tester.getSize(save).height, greaterThanOrEqualTo(52));
      expect(find.text('All changes saved'), findsOneWidget);
      await tester.ensureVisible(find.text('Delete my account'));
      await tester.pumpAndSettle();
      final colors = FlexThemeConfig.light(AppColorScheme.blue).colorScheme;
      expect(
        tester.widget<Text>(find.text('Delete my account')).style?.color,
        colors.error,
      );
    });

    testWidgets('delete account warns in an error card before the fields', (
      tester,
    ) async {
      await pump(tester, const DeleteAccountScreen(), dark: true);
      final colors = FlexThemeConfig.dark(AppColorScheme.blue).colorScheme;
      expect(find.byIcon(Icons.warning_amber_rounded), findsOneWidget);
      expect(
        find.ancestor(
          of: find.byIcon(Icons.warning_amber_rounded),
          matching: find.byWidgetPredicate(
            (w) => w is Material && w.color == colors.errorContainer,
          ),
        ),
        findsOneWidget,
      );
      final button = tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, 'Delete my account'),
      );
      expect(button.style?.backgroundColor?.resolve({}), colors.error);
    });
  });
}

const ofSizes = [
  (Size(360, 800), 1.0),
  (Size(390, 844), 1.0),
  (Size(320, 2400), 2.0),
];

const ofToken = 'abcdefghijklmnopqrstuvwxyz012345';

Access ofAccess() {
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
  return Access(facts, computeCapabilities(facts));
}

const ofWorkspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

const ofRecord = ManualInvoiceRecord(
  kind: ManualRecordKind.paperRegister,
  id: 7,
  serial: 'PB-0007',
  status: 'recorded',
  total: '1234567.50',
  date: null,
);

class OfPdf extends PdfPlatform {
  @override
  Stream<PdfPageImage> pages(Uint8List bytes) => const Stream.empty();

  @override
  Future<void> print(Uint8List bytes, String name) async {}

  @override
  Future<void> share(Uint8List bytes, String filename) async {}
}

final ofReport = DowntimeReport(
  rows: const [
    DowntimeReportRow(
      id: 'paper:7',
      source: DowntimeSource.paperRegister,
      provisionalNumber: 'PB-0007',
      created: '2026-12-04',
      vatable: '100.00',
      vat: '12.00',
      exempt: '0.00',
      zeroRated: '0.00',
      total: '1234567.50',
      status: 'recorded',
    ),
  ],
  totals: const DowntimeTotals(
    count: 1,
    vatable: '1102292.41',
    vat: '132275.09',
    exempt: '0.00',
    zeroRated: '0.00',
    total: '1234567.50',
  ),
);

Future<void> ofPump(
  WidgetTester tester,
  Widget screen, {
  Size size = const Size(360, 800),
  double textScale = 1,
  bool dark = false,
  bool scaffold = true,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  // An outside container, so the guard's post-frame clear on teardown still
  // has one.
  final container = ProviderContainer(
    overrides: [
      accessProvider.overrideWith((ref) async => ofAccess()),
      currentWorkspaceProvider.overrideWithValue(ofWorkspace),
      offlineLeaseProvider.overrideWith((ref) async => const LeaseCheck(null)),
      offlineCaptureReadyProvider.overrideWithValue(true),
      offlineCustomersProvider.overrideWith(
        (ref) async => const [
          OfflineCustomer(id: 7, name: 'Walk-in Customer', walkIn: true),
        ],
      ),
      offlineCustomersRefreshProvider.overrideWith((ref) async {}),
      offlineDraftsProvider.overrideWith((ref) async => const []),
      downtimeReportProvider.overrideWith((ref) async => ofReport),
      manualInvoiceHistoryProvider.overrideWith(
        (ref) async => const ManualInvoiceHistory(
          legacy: [],
          paperRegister: [ofRecord],
          paperInScope: true,
        ),
      ),
      offlineReconciliationReadProvider.overrideWith(
        (ref) async => const OfflineReconciliation(mappings: [], notices: []),
      ),
      offlineNumberBlocksProvider.overrideWith((ref) async => const []),
      pdfPlatformProvider.overrideWithValue(OfPdf()),
      publicBuyerInvoiceProvider(ofToken).overrideWith(
        (ref) async => PublicBuyerInvoice(
          invoiceNo: 'SI-B001-000000000001',
          expiresAt: DateTime.utc(2026, 12, 18, 2),
        ),
      ),
      publicBuyerPdfProvider(ofToken).overrideWith(
        (ref) async => PublicBuyerPdf(
          fileName: 'invoice.pdf',
          bytes: Uint8List.fromList(utf8.encode('%PDF-1.4')),
        ),
      ),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.blue)
            : FlexThemeConfig.light(AppColorScheme.blue),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
        home: scaffold ? Scaffold(body: screen) : screen,
      ),
    ),
  );
  // The queue's post-frame sync touches no network with nothing to send.
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 300));
  await tester.pump(const Duration(milliseconds: 300));
}

void ofTests() {
  group('UIUX phase 3: offline, downtime and buyer view', () {
    final screens = <String, (Widget, bool)>{
      'offline draft': (const OfflineDraftScreen(), true),
      'offline preparation': (const OfflinePreparationScreen(), true),
      'manual history': (const ManualInvoiceHistoryScreen(), true),
      'manual detail': (
        const ManualInvoiceDetailScreen(recordKey: 'paper-7'),
        true,
      ),
      'reconciliation': (const OfflineReconciliationScreen(), true),
      'paper record': (const DowntimePaperRecordScreen(), true),
      'downtime report': (const DowntimeReportScreen(), true),
      'public buyer': (const PublicBuyerInvoiceScreen(token: ofToken), false),
    };
    for (final entry in screens.entries) {
      for (final (size, scale) in ofSizes) {
        testWidgets(
          '${entry.key}: no overflow at ${size.width.toInt()} px, ${scale}x',
          (tester) async {
            await ofPump(
              tester,
              entry.value.$1,
              size: size,
              textScale: scale,
              scaffold: entry.value.$2,
            );
            expect(tester.takeException(), isNull);
          },
        );
      }
      testWidgets('${entry.key}: dark theme smoke', (tester) async {
        await ofPump(
          tester,
          entry.value.$1,
          dark: true,
          scaffold: entry.value.$2,
        );
        expect(tester.takeException(), isNull);
        final dark = FlexThemeConfig.dark(AppColorScheme.blue).colorScheme;
        for (final material in tester.widgetList<Material>(
          find.byType(Material),
        )) {
          final color = material.color;
          if (color == null || color.a < 1) continue;
          expect(
            color == dark.primary || color.computeLuminance() < 0.5,
            isTrue,
            reason: 'light surface $color',
          );
        }
      });
    }

    testWidgets('queue: action card, drafts section and empty state', (
      tester,
    ) async {
      final queue = shellDestinations.firstWhere(
        (d) => d.id == 'offline-queue',
      );
      await ofPump(tester, OfflineQueueScreen(queue), dark: true);
      expect(tester.takeException(), isNull);
      expect(find.text('Offline drafts'), findsOneWidget);
      expect(
        find.text('No offline drafts for this workspace.'),
        findsOneWidget,
      );
      // UIUX-P5: a quick action under the status card, not a filled button.
      expect(
        find.widgetWithText(QuickAction, 'New offline draft'), // UIUX-P5
        findsOneWidget,
      );
    });

    testWidgets('offline draft: sections, outlined select with an arrow, '
        'pinned save', (tester) async {
      await ofPump(tester, const OfflineDraftScreen());
      // RON-419: the online form's sections, as on the web.
      expect(find.text('Customer Information'), findsOneWidget);
      expect(find.text('Primary Invoice'), findsOneWidget);
      expect(find.byIcon(Icons.arrow_drop_down), findsWidgets);
      expect(
        find.ancestor(
          of: find.widgetWithText(FilledButton, 'Save on this device'),
          matching: find.byType(SingleChildScrollView), // RON-419
        ),
        findsNothing,
      );
    });

    testWidgets('downtime report: KPI totals through formatMoney', (
      tester,
    ) async {
      await ofPump(tester, const DowntimeReportScreen());
      // UIUX-P5: the totals are a flat hairline grid.
      expect(find.byType(OfflineMetricGrid), findsOneWidget); // UIUX-P5
      expect(find.text('Totals (1)'), findsOneWidget);
      expect(find.text('₱1,234,567.50'), findsWidgets);
    });

    testWidgets('manual history: rows show formatMoney output', (tester) async {
      await ofPump(tester, const ManualInvoiceHistoryScreen());
      expect(find.text('₱1,234,567.50'), findsOneWidget);
    });

    testWidgets('public buyer view: title "Invoice", no NavigationBar, two '
        'buttons', (tester) async {
      await ofPump(
        tester,
        const PublicBuyerInvoiceScreen(token: ofToken),
        scaffold: false,
      );
      expect(
        find.descendant(
          of: find.byType(AppBar),
          matching: find.text('Invoice'),
        ),
        findsOneWidget,
      );
      expect(find.text('Invoice SI-B001-000000000001'), findsOneWidget);
      expect(find.byType(NavigationBar), findsNothing);
      expect(
        find.widgetWithText(FilledButton, 'Share or save'),
        findsOneWidget,
      );
      expect(find.widgetWithText(OutlinedButton, 'Print'), findsOneWidget);
    });
  });
}

void polishTests() {
  group('phase 3 polish', () {
    test('app bars never tint or lift when scrolled under, light and dark', () {
      for (final scheme in AppColorScheme.values) {
        for (final theme in [
          FlexThemeConfig.light(scheme),
          FlexThemeConfig.dark(scheme),
        ]) {
          expect(theme.appBarTheme.scrolledUnderElevation, 0);
          expect(theme.appBarTheme.surfaceTintColor, Colors.transparent);
          expect(theme.appBarTheme.backgroundColor, theme.colorScheme.surface);
        }
      }
    });

    testWidgets('a select field is outlined and shows its arrow', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: FlexThemeConfig.dark(AppColorScheme.blue),
          home: Scaffold(
            body: DropdownButtonFormField<int>(
              initialValue: 1,
              items: const [DropdownMenuItem(value: 1, child: Text('One'))],
              onChanged: (_) {},
            ),
          ),
        ),
      );
      expect(find.byIcon(Icons.arrow_drop_down), findsOneWidget);
      final decorator = tester.widget<InputDecorator>(
        find.byType(InputDecorator),
      );
      expect(decorator.decoration.enabledBorder, isA<OutlineInputBorder>());
    });
  });
}
