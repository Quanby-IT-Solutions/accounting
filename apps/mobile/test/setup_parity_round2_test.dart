// Parity round 2 (2026-12-14): SET-11 food flag, SET-12 exempt and
// zero-rated layouts, SET-13 loose-leaf permit footer, SET-14 tax preset,
// SET-15 reactivate a user, SET-16 delete a tax code during onboarding.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/setup/data/staff_users.dart';
import 'package:mobile/features/setup/data/tax_settings.dart';
import 'package:mobile/features/setup/presentation/screens/invoice_setup_screen.dart';
import 'package:mobile/features/setup/presentation/screens/products_services_screen.dart';
import 'package:mobile/features/setup/presentation/screens/staff_user_form_screen.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

typedef _Handler = (int, Object?)? Function(RequestOptions options);

/// Answers by handler; anything unhandled is a 404.
class _Server implements HttpClientAdapter {
  _Server(this.handle);

  final _Handler handle;
  final requests = <RequestOptions>[];

  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final answer =
        handle(options) ?? (404, {'message': 'unexpected ${options.path}'});
    if (answer.$2 is List<int>) {
      return ResponseBody.fromBytes(
        answer.$2 as List<int>,
        answer.$1,
        headers: {
          Headers.contentTypeHeader: ['application/pdf'],
        },
      );
    }
    return ResponseBody.fromString(
      jsonEncode(answer.$2),
      answer.$1,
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

AccessFacts _facts(
  Set<String> routes, {
  bool readOnly = false,
  bool admin = true,
}) => AccessFacts(
  allowedRoutes: routes,
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: admin,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'Example',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Future<void> _pump(
  WidgetTester tester,
  _Server server,
  AccessFacts facts,
  Widget child, {
  Size size = const Size(800, 4000),
  double scale = 1,
  bool dark = false,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final c = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server
          ..interceptors.add(IdempotencyInterceptor()),
      ),
      accessProvider.overrideWith(
        (ref) async => Access(facts, computeCapabilities(facts)),
      ),
      resumeRevalidationProvider.overrideWith(_Idle.new),
      currentWorkspaceProvider.overrideWithValue(_workspace),
    ],
  );
  addTearDown(c.dispose);
  // A fresh tree: a second pump in one test never reuses the old scope.
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: c,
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
        home: Scaffold(body: child),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Map<String, Object?> _taxRow(
  String id,
  String code, {
  String type = 'VATable',
  String rate = '12.0000',
  String status = 'Active',
  String isDefault = 'No',
}) => {
  'id': id,
  'referenceNo': 'TAX-$id',
  'code': code,
  'name': '$code name',
  'taxType': type,
  'rate': rate,
  'effectiveFrom': '2026-01-01',
  'effectiveTo': '',
  'isDefault': isDefault,
  'discountVatRule': '',
  'taxNotes': '',
  'status': status,
};

void main() {
  group('SET-11 food flag', () {
    Map<String, Object?> item(String isFood) => {
      'id': '1',
      'sku': 'MEAL-1',
      'name': 'Meal',
      'description': 'A meal',
      'type': 'Product',
      'unit': 'plate',
      'unitPrice': '150.00',
      'cost': '50.00',
      'discountable': 'No',
      'isFood': isFood,
      'status': 'Active',
      'notes': '',
    };

    _Server catalog() => _Server((o) {
      if (o.path.endsWith('/workspace-data/products-services') &&
          o.method == 'POST') {
        return (200, {'ok': true, 'id': 1});
      }
      return null;
    });

    testWidgets('a new item sends the switch as Yes or No', (tester) async {
      final server = catalog();
      await _pump(
        tester,
        server,
        _facts({'/accounting/products-services'}),
        const ItemFormScreen(),
      );
      final food = find.byKey(const ValueKey('item-is-food'));
      expect(tester.widget<SwitchListTile>(food).value, isFalse);
      expect(find.text('Food / restaurant meal'), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Name'),
        'Meal',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Description'),
        'A meal',
      );
      await tester.enterText(find.widgetWithText(TextFormField, 'SKU'), 'M-1');
      await _tap(tester, food);
      expect(tester.widget<SwitchListTile>(food).value, isTrue);
      await _tap(tester, find.widgetWithText(FilledButton, 'Add item'));
      final body = server.writes.single.data as Map;
      expect(body['isFood'], 'Yes');
      expect(body['mode'], 'create');
    });

    testWidgets('an edit keeps or changes the saved flag', (tester) async {
      final server = catalog();
      await _pump(
        tester,
        server,
        _facts({'/accounting/products-services'}),
        ItemFormScreen(item: CatalogItem(item('Yes'))),
      );
      final food = find.byKey(const ValueKey('item-is-food'));
      expect(tester.widget<SwitchListTile>(food).value, isTrue);
      await _tap(tester, food);
      await _tap(tester, find.text('Save item'));
      final body = server.writes.single.data as Map;
      expect(body['isFood'], 'No');
      expect(body['mode'], 'edit');
    });

    testWidgets('read only: the switch is off-limits', (tester) async {
      final server = catalog();
      await _pump(
        tester,
        server,
        _facts({'/accounting/products-services'}, readOnly: true),
        ItemFormScreen(item: CatalogItem(item('No'))),
      );
      final food = find.byKey(const ValueKey('item-is-food'));
      expect(tester.widget<SwitchListTile>(food).onChanged, isNull);
    });
  });

  group('SET-12 layouts', () {
    test(
      'the exempt and zero-rated layouts are known; the offer is unchanged',
      () {
        expect(formatsFor('vat'), [InvoiceFormat.vat]);
        expect(formatsFor('non_vat'), [
          InvoiceFormat.nonVat,
          InvoiceFormat.nonVatMixed,
        ]);
        expect(InvoiceFormat.values.map((f) => f.key), [
          'vat_invoice',
          'non_vat_invoice',
          'vat_exempt_invoice',
          'vat_zero_rated_invoice',
          'non_vat_mixed_invoice',
        ]);
        expect(defaultFormat('vat'), InvoiceFormat.vat);
        expect(defaultFormat('non_vat'), InvoiceFormat.nonVat);
        expect(
          InvoiceFormat.vatExempt.label,
          'VAT Invoice - VAT Exempt Sales (exempt)',
        );
        expect(
          InvoiceFormat.vatZeroRated.label,
          'VAT Invoice - Zero-Rated Sale (0% VAT)',
        );
      },
    );

    test('the sample receipts carry the web sample figures', () {
      Map<String, Object?> sample(InvoiceFormat format) => sampleReceipt(
        companyId: 'c1',
        branchId: 1,
        format: format,
        documentTitle: 'Sales Invoice',
        numberDigits: 6,
        today: '2026-12-14',
      );
      final exempt = sample(InvoiceFormat.vatExempt);
      expect(exempt['taxTreatment'], 'vat_exempt');
      expect(exempt['vatExemptSales'], 1600);
      expect(exempt['outputVat'], 0);
      expect(
        ((exempt['lineItems'] as List).single as Map)['taxType'],
        'vat_exempt',
      );
      final zero = sample(InvoiceFormat.vatZeroRated);
      expect(zero['taxTreatment'], 'zero_rated');
      expect(zero['vatZeroRatedSales'], 1600);
      expect(
        ((zero['lineItems'] as List).single as Map)['taxType'],
        'zero_rated',
      );
    });
  });

  group('SET-13 invoice footer', () {
    test('the web footer rules', () {
      expect(footerReferenceError(const FooterFields()), isNull);
      expect(
        footerReferenceError(const FooterFields(issuedAt: '2026-01-05'))?.$1,
        'looseLeafPermitNo',
      );
      expect(
        footerReferenceError(
          const FooterFields(permitNo: 'LLP-1', issuedAt: '2026-02-30'),
        )?.$1,
        'looseLeafPermitIssuedAt',
      );
      expect(
        footerReferenceError(
          const FooterFields(permitNo: 'LLP-1', validUntil: '2027-01-01'),
        ),
        (
          'looseLeafPermitIssuedAt',
          'Enter the loose-leaf permit date issued with its Valid Until date.',
        ),
      );
      expect(
        footerReferenceError(
          const FooterFields(
            permitNo: 'LLP-1',
            issuedAt: '2026-05-01',
            validUntil: '2026-04-30',
          ),
        )?.$1,
        'looseLeafPermitValidUntil',
      );
      expect(
        footerReferenceError(
          const FooterFields(
            permitNo: 'LLP-1',
            issuedAt: '2026-05-01',
            validUntil: '2031-04-30',
          ),
        ),
        isNull,
      );
      expect(documentTypeForTitle('Service Invoice'), 'service_invoice');
      expect(documentTypeForTitle('Sales Invoice'), 'sales_invoice');
    });

    Map<String, Object?> template() => {
      'id': 7,
      'companyId': 'c1',
      'templateType': 'vat_invoice',
      'invoiceNumberDigits': 6,
      'brandName': 'Example',
      'logoUrl': '',
      'sellerVatRegistrationType': 'vat',
      'documentTitle': 'Sales Invoice',
      'showVatBreakdown': true,
      'showDraftBadge': true,
    };

    _Server setupServer({
      Map<String, Object?>? series,
      (int, Object?)? resolve,
      (int, Object?)? patch,
    }) => _Server((o) {
      if (o.path.endsWith('/workspace-data/issuing-scope')) {
        return (
          200,
          {'companyId': 'c1', 'companyName': 'Example', 'issuingScope': ''},
        );
      }
      if (o.path.contains('/receipt-template/')) return (200, template());
      if (o.path.endsWith('/einvoice/branches')) {
        return (200, {'ready': true, 'series': [], 'branches': []});
      }
      if (o.path.endsWith('/workspace-data/resolve-document-series')) {
        return resolve ?? (200, {'series': series});
      }
      if (o.path.endsWith('/workspace-data/document-series') &&
          o.method == 'PATCH') {
        return patch ??
            (
              200,
              {
                'series': {
                  ...?series,
                  ...(o.data as Map).cast<String, Object?>(),
                }..remove('looseLeafPermitValidUntil'),
              },
            );
      }
      return null;
    });

    const routes = {
      '/accounting/invoice-setup',
      '/accounting/receipt-template',
    };

    testWidgets('a company series: the permit is saved with a key', (
      tester,
    ) async {
      final server = setupServer(
        series: {
          'id': 11,
          'documentType': 'sales_invoice',
          'looseLeafPermitNo': 'LLP-OLD',
          'looseLeafPermitIssuedAt': '2026-01-05',
        },
      );
      await _pump(tester, server, _facts(routes), const InvoiceSetupScreen());
      final permit = find.byKey(const ValueKey('footer-permit-no'));
      await tester.ensureVisible(permit);
      await tester.pumpAndSettle();
      expect(find.text('Invoice footer details'), findsOneWidget);
      expect(
        server.requests
            .where((r) => r.path.endsWith('/resolve-document-series'))
            .single
            .queryParameters['documentType'],
        'sales_invoice',
      );
      expect(find.text('LLP-OLD'), findsOneWidget);
      await tester.enterText(permit, 'LLP-NEW');
      await tester.pumpAndSettle();
      await _tap(tester, find.text('Save footer details'));
      final patch = server.writes.single;
      expect(patch.method, 'PATCH');
      expect(patch.data, {
        'id': 11,
        'looseLeafPermitNo': 'LLP-NEW',
        'looseLeafPermitIssuedAt': '2026-01-05',
        'looseLeafPermitValidUntil': '',
      });
      expect(patch.headers['Idempotency-Key'], isA<String>());
      expect(find.text('Invoice footer details saved.'), findsOneWidget);
    });

    testWidgets('a date without a permit number is not sent', (tester) async {
      final server = setupServer(
        series: {
          'id': 11,
          'documentType': 'sales_invoice',
          'looseLeafPermitNo': 'LLP-1',
          'looseLeafPermitIssuedAt': '2026-01-05',
        },
      );
      await _pump(tester, server, _facts(routes), const InvoiceSetupScreen());
      final permit = find.byKey(const ValueKey('footer-permit-no'));
      await tester.ensureVisible(permit);
      await tester.enterText(permit, '');
      await tester.pumpAndSettle();
      await _tap(tester, find.text('Save footer details'));
      expect(server.writes, isEmpty);
      expect(
        find.textContaining('Enter the loose-leaf permit number'),
        findsOneWidget,
      );
    });

    testWidgets('a branch series points to Branch & Numbering', (tester) async {
      final server = setupServer(
        resolve: (
          200,
          {
            'series': {'id': 3, 'source': 'branch'},
          },
        ),
      );
      await _pump(tester, server, _facts(routes), const InvoiceSetupScreen());
      await tester.ensureVisible(find.text('Invoice footer details'));
      expect(
        find.textContaining('The branch’s saved invoice series supplies'),
        findsOneWidget,
      );
      expect(find.byKey(const ValueKey('footer-permit-no')), findsNothing);
    });

    testWidgets('without the template grant there is no footer', (
      tester,
    ) async {
      final server = setupServer(series: {'id': 11});
      await _pump(
        tester,
        server,
        _facts({'/accounting/invoice-setup'}),
        const InvoiceSetupScreen(),
      );
      expect(find.text('Invoice footer details'), findsNothing);
      expect(
        server.requests.where(
          (r) => r.path.endsWith('/resolve-document-series'),
        ),
        isEmpty,
      );
    });

    testWidgets('a refusal shows the server words; the entries stay', (
      tester,
    ) async {
      final server = setupServer(
        series: {'id': 11, 'documentType': 'sales_invoice'},
        patch: (409, {'message': 'Database update required.'}),
      );
      await _pump(tester, server, _facts(routes), const InvoiceSetupScreen());
      final permit = find.byKey(const ValueKey('footer-permit-no'));
      await tester.ensureVisible(permit);
      await tester.enterText(permit, 'LLP-9');
      await tester.pumpAndSettle();
      await _tap(tester, find.text('Save footer details'));
      expect(find.text('Not saved: Database update required.'), findsOneWidget);
      expect(find.text('LLP-9'), findsOneWidget);
    });
  });

  group('SET-14 tax preset', () {
    test('the registration and the verification', () {
      expect(taxRegimeOf('VAT Registered'), 'vat');
      expect(taxRegimeOf('Non-VAT'), 'non_vat');
      expect(taxRegimeOf(''), 'unconfigured');
      expect(taxRegimeOf(null), 'unconfigured');
      final saved = [TaxConfiguration(_taxRow('1', 'VAT12'))];
      expect(missingPresetCodes(vatTaxPreset, saved).map((r) => r.code), [
        'VATEX',
        'ZERO',
        'NONVAT',
        'OOS',
      ]);
      expect(nonVatTaxPreset.map((r) => r.code), ['NONVAT', 'VATEX', 'OOS']);
      expect(presetAddedOf({'ok': true, 'added': 4}), 4);
      expect(presetAddedOf({'ok': true}), isNull);
    });

    _Server taxServer({
      required String regime,
      required List<Map<String, Object?>> records,
      (int, Object?)? apply,
    }) {
      var rows = records;
      return _Server((o) {
        if (o.path.endsWith('/setup/module-records')) {
          if (o.queryParameters['module'] == 'company-profile') {
            return (
              200,
              {
                'records': [
                  {'id': 'c1', 'businessTaxRegime': regime},
                ],
              },
            );
          }
          return (200, {'records': rows});
        }
        if (o.path.endsWith('/setup/initialize-records')) {
          if (apply != null) return apply;
          final preset = regime == 'Non-VAT' ? nonVatTaxPreset : vatTaxPreset;
          final have = {for (final r in rows) r['code']};
          final added = [
            for (final (i, p) in preset.indexed)
              if (!have.contains(p.code)) _taxRow('${10 + i}', p.code),
          ];
          rows = [...rows, ...added];
          return (200, {'ok': true, 'companyId': 'c1', 'added': added.length});
        }
        if (o.path.endsWith('/setup/state')) return (404, {});
        return null;
      });
    }

    const routes = {'/accounting/tax-configuration'};

    testWidgets('VAT: preview, apply once, verify, report', (tester) async {
      final server = taxServer(
        regime: 'VAT',
        records: [_taxRow('1', 'VAT12', isDefault: 'Yes')],
      );
      await _pump(tester, server, _facts(routes), const TaxSettingsScreen());
      expect(find.text('Standard tax configurations'), findsOneWidget);
      await _tap(tester, find.byKey(const ValueKey('tax-preset')));
      expect(find.text('Already saved · Active'), findsOneWidget);
      expect(find.text('Will add'), findsNWidgets(4));
      await _tap(tester, find.text('Apply preset to my company'));
      final apply = server.writes.single;
      expect(apply.path, endsWith('/setup/initialize-records'));
      expect(apply.data, {'module': 'tax'});
      expect(apply.headers['Idempotency-Key'], isA<String>());
      expect(
        find.textContaining('4 new tax codes saved. Verified 5 saved codes.'),
        findsOneWidget,
      );
    });

    testWidgets('Non-VAT: the three zero-tax codes, and the VAT warning', (
      tester,
    ) async {
      final server = taxServer(
        regime: 'Non-VAT',
        records: [_taxRow('1', 'VAT12', isDefault: 'Yes')],
      );
      await _pump(tester, server, _facts(routes), const TaxSettingsScreen());
      expect(find.text('NON-VAT sales classifications'), findsOneWidget);
      expect(
        find.textContaining('Existing VAT settings are still saved: VAT12'),
        findsOneWidget,
      );
      await _tap(tester, find.byKey(const ValueKey('tax-preset')));
      expect(find.text('Will add'), findsNWidgets(3));
    });

    testWidgets('no registration: no preset, the web note', (tester) async {
      final server = taxServer(regime: '', records: []);
      await _pump(tester, server, _facts(routes), const TaxSettingsScreen());
      expect(find.byKey(const ValueKey('tax-preset')), findsNothing);
      expect(
        find.textContaining('Choose Business Tax Registration'),
        findsOneWidget,
      );
    });

    testWidgets('a refusal is shown and nothing is verified', (tester) async {
      final server = taxServer(
        regime: 'VAT',
        records: [],
        apply: (
          400,
          {
            'message':
                'Account 2100 must be an active posting account in your company.',
          },
        ),
      );
      await _pump(tester, server, _facts(routes), const TaxSettingsScreen());
      await _tap(tester, find.byKey(const ValueKey('tax-preset')));
      await _tap(tester, find.text('Apply preset to my company'));
      expect(
        find.textContaining('Not applied: Account 2100 must be'),
        findsOneWidget,
      );
      expect(find.text('Apply preset to my company'), findsOneWidget);
    });

    testWidgets('read only: no preset is offered', (tester) async {
      final server = taxServer(regime: 'VAT', records: []);
      await _pump(
        tester,
        server,
        _facts(routes, readOnly: true),
        const TaxSettingsScreen(),
      );
      expect(find.byKey(const ValueKey('tax-preset')), findsNothing);
      expect(server.writes, isEmpty);
    });
  });

  group('SET-15 reactivate', () {
    StaffUser user({required String id, required bool suspended}) =>
        StaffUser.fromJson({
          'id': id,
          'companyId': 'c1',
          'email': '$id@example.com',
          'name': 'User $id',
          'role': 'accountant',
          'isAdmin': false,
          'isSuspended': suspended,
          'branchId': 1,
          'allowedRoutes': <String>[],
        });

    _Server usersServer() => _Server((o) {
      if (o.method == 'PATCH') return (200, {'id': 'u2'});
      if (o.method == 'GET') {
        return (
          200,
          {
            'companyId': 'c1',
            'isAdmin': true,
            'assignedBranchId': null,
            'branches': [
              {'id': 1, 'name': 'Head Office', 'code': 'HO'},
            ],
          },
        );
      }
      return null;
    });

    const routes = {'/accounting/user-management'};

    testWidgets('an inactive user is reactivated after a confirmation', (
      tester,
    ) async {
      final server = usersServer();
      await _pump(
        tester,
        server,
        _facts(routes),
        StaffUserFormScreen(user: user(id: 'u2', suspended: true)),
      );
      expect(find.text('Deactivate user'), findsNothing);
      await _tap(tester, find.text('Reactivate user'));
      expect(find.text('Reactivate this user?'), findsOneWidget);
      await _tap(tester, find.text('Cancel'));
      expect(server.writes, isEmpty);
      await _tap(tester, find.text('Reactivate user'));
      await _tap(tester, find.text('Reactivate'));
      final patch = server.writes.single;
      expect(patch.path, endsWith('/users/u2'));
      expect(patch.data, {'isSuspended': false});
      expect(patch.headers['Idempotency-Key'], isA<String>());
    });

    testWidgets('an active user offers Deactivate, not Reactivate', (
      tester,
    ) async {
      await _pump(
        tester,
        usersServer(),
        _facts(routes),
        StaffUserFormScreen(user: user(id: 'u2', suspended: false)),
      );
      expect(find.text('Reactivate user'), findsNothing);
      expect(find.text('Deactivate user'), findsOneWidget);
    });

    testWidgets('your own account is never reactivated here', (tester) async {
      await _pump(
        tester,
        usersServer(),
        _facts(routes),
        StaffUserFormScreen(user: user(id: 'u1', suspended: true)),
      );
      expect(find.text('Reactivate user'), findsNothing);
    });

    testWidgets('read only: nothing is offered', (tester) async {
      await _pump(
        tester,
        usersServer(),
        _facts(routes, readOnly: true),
        StaffUserFormScreen(user: user(id: 'u2', suspended: true)),
      );
      expect(find.text('Reactivate user'), findsNothing);
    });
  });

  group('SET-16 onboarding delete', () {
    _Server onboardingServer({
      required bool finished,
      (int, Object?)? delete,
    }) => _Server((o) {
      if (o.path.endsWith('/setup/state')) {
        return (
          200,
          {
            'isComplete': false,
            'onboardingFinished': finished,
            'setupSteps': {'company': true},
            'skippedSteps': <String>[],
            'requirements': <String, bool>{},
          },
        );
      }
      if (o.method == 'DELETE' && o.path.endsWith('/setup/records/tax/7')) {
        return delete ?? (200, {'ok': true});
      }
      if (o.path.endsWith('/setup/module-records')) {
        return (200, {'records': <Object>[]});
      }
      return null;
    });

    const routes = {'/accounting/tax-configuration'};
    final tax = TaxConfiguration(_taxRow('7', 'TYPO'));

    testWidgets('during onboarding a code is deleted after a confirmation', (
      tester,
    ) async {
      final server = onboardingServer(finished: false);
      await _pump(tester, server, _facts(routes), TaxFormScreen(tax: tax));
      final delete = find.byKey(const ValueKey('delete-tax-code'));
      await _tap(tester, delete);
      expect(find.text('Delete this tax code?'), findsOneWidget);
      await _tap(tester, find.text('Cancel'));
      expect(server.writes, isEmpty);
      await _tap(tester, delete);
      await _tap(tester, find.widgetWithText(FilledButton, 'Delete'));
      final request = server.writes.single;
      expect(request.method, 'DELETE');
      expect(request.path, endsWith('/setup/records/tax/7'));
      expect(request.headers['Idempotency-Key'], isA<String>());
    });

    testWidgets('a code in use is refused with the server words', (
      tester,
    ) async {
      final server = onboardingServer(
        finished: false,
        delete: (
          409,
          {
            'message':
                'This record is assigned to a product or service. Change that '
                'assignment in Products and Services before deleting it.',
          },
        ),
      );
      await _pump(tester, server, _facts(routes), TaxFormScreen(tax: tax));
      await _tap(tester, find.byKey(const ValueKey('delete-tax-code')));
      await _tap(tester, find.widgetWithText(FilledButton, 'Delete'));
      expect(
        find.textContaining('Not deleted: This record is assigned'),
        findsOneWidget,
      );
    });

    testWidgets('after onboarding there is no Delete', (tester) async {
      final server = onboardingServer(finished: true);
      await _pump(tester, server, _facts(routes), TaxFormScreen(tax: tax));
      expect(find.byKey(const ValueKey('delete-tax-code')), findsNothing);
    });

    testWidgets('not an administrator: no Delete', (tester) async {
      final server = onboardingServer(finished: false);
      await _pump(
        tester,
        server,
        _facts(routes, admin: false),
        TaxFormScreen(tax: tax),
      );
      expect(find.byKey(const ValueKey('delete-tax-code')), findsNothing);
    });
  });

  group('UIUX-P5: 360x640 at 200 % text, light and dark', () {
    Future<void> scroll(WidgetTester tester) async {
      final lists = find.byWidgetPredicate(
        (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
      );
      if (lists.evaluate().isEmpty) return;
      for (var i = 0; i < 20; i++) {
        await tester.drag(
          lists.first,
          const Offset(0, -400),
          warnIfMissed: false,
        );
        await tester.pump();
        expect(tester.takeException(), isNull);
      }
      await tester.pumpAndSettle();
    }

    _Server server() => _Server((o) {
      if (o.path.endsWith('/setup/module-records')) {
        if (o.queryParameters['module'] == 'company-profile') {
          return (
            200,
            {
              'records': [
                {'id': 'c1', 'businessTaxRegime': 'Non-VAT'},
              ],
            },
          );
        }
        return (
          200,
          {
            'records': [_taxRow('1', 'VAT12', isDefault: 'Yes')],
          },
        );
      }
      if (o.path.endsWith('/setup/state')) {
        return (
          200,
          {
            'isComplete': false,
            'onboardingFinished': false,
            'setupSteps': <String, bool>{},
            'skippedSteps': <String>[],
            'requirements': <String, bool>{},
          },
        );
      }
      return null;
    });

    for (final dark in [false, true]) {
      testWidgets('tax preset and onboarding delete (dark: $dark)', (
        tester,
      ) async {
        const small = Size(360, 640);
        final facts = _facts({'/accounting/tax-configuration'});
        await _pump(
          tester,
          server(),
          facts,
          const TaxSettingsScreen(),
          size: small,
          scale: 2,
          dark: dark,
        );
        expect(tester.takeException(), isNull);
        await scroll(tester);
        await _pump(
          tester,
          server(),
          facts,
          const TaxPresetScreen(
            rows: nonVatTaxPreset,
            title: 'NON-VAT sales classifications',
            description: 'Add three zero-tax invoice sales classifications.',
            enabled: true,
          ),
          size: small,
          scale: 2,
          dark: dark,
        );
        expect(tester.takeException(), isNull);
        await scroll(tester);
        await _pump(
          tester,
          server(),
          facts,
          TaxFormScreen(tax: TaxConfiguration(_taxRow('7', 'TYPO'))),
          size: small,
          scale: 2,
          dark: dark,
        );
        expect(tester.takeException(), isNull);
        await scroll(tester);
        expect(find.byKey(const ValueKey('delete-tax-code')), findsOneWidget);
      });
    }
  });
}
