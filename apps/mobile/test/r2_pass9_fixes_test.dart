// R2 pass 9: the walk-in record (R2-F4, RON-405), the inline item's tax treatment
// and line-level pricing reasons (R2-F5), and Non-VAT tax settings (L3).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/invoices/data/inline_item.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_line_sheets.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/setup/data/tax_settings.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

const _taxOptions = [
  {
    'id': '1',
    'code': 'EX',
    'name': 'Exempt',
    'taxType': 'vat_exempt',
    'rate': '0',
  },
  {
    'id': '2',
    'code': 'VAT12',
    'name': 'VAT 12%',
    'taxType': 'vatable',
    'rate': '0.12',
    'isDefault': true,
  },
  {
    'id': '3',
    'code': 'NV',
    'name': 'Non-VAT',
    'taxType': 'non_vat',
    'rate': '0',
  },
];

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  String seller = 'vat';

  /// Answers the preview with a 400 carrying these field errors.
  List<Map<String, Object?>>? refusal;

  ResponseBody _json(Object? body, {int status = 200}) =>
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
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/workspace-data/customers')) {
      return _json({
        'records': [
          {
            'id': '5',
            'customerNo': 'WALK-IN',
            'type': 'Walk-in',
            'name': 'Walk-in Customer',
            'arStatus': 'Cash Only',
            'isProtected': 'Yes',
            'status': 'Active',
          },
        ],
      });
    }
    if (path.endsWith('/workspace-data/products-services')) {
      if (options.method == 'POST') return _json({'ok': true, 'id': 77});
      return _json({
        'records': <Object?>[],
        'allowedItemTypes': ['Product', 'Service'],
        'taxOptions': _taxOptions,
      });
    }
    if (path.endsWith('/setup/module-records')) {
      return _json({
        'records': <Object?>[],
        'sellerVatRegistrationType': seller,
      });
    }
    final errors = refusal;
    if (errors != null && path.contains('preview')) {
      return _json({
        'code': 'BAD_REQUEST',
        'message': 'Refused',
        'data': {'fieldErrors': errors},
      }, status: 400);
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  List<RequestOptions> get writes => requests
      .where((r) => r.method != 'GET' && !r.uri.path.contains('preview'))
      .toList();

  @override
  void close({bool force = false}) {}
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

final _access = AccessFacts(
  allowedRoutes: {
    GrantRoutes.salesInvoice,
    GrantRoutes.productsServices,
    '/accounting/tax-configuration',
  },
  isReadOnlyWorkspace: false,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

void main() {
  late _Server server;
  setUp(() => server = _Server());

  Future<void> pump(WidgetTester tester, Widget home) async {
    tester.view.physicalSize = const Size(800, 3200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith(
          (ref) async => Access(_access, computeCapabilities(_access)),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentWorkspaceProvider.overrideWithValue(
          const Workspace(
            userId: 'u1',
            companyId: 'c1',
            companyName: 'North',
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
        child: MaterialApp(home: Scaffold(body: home)),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> saveInlineItem(WidgetTester tester) async {
    await tester.enterText(
      find.byKey(const ValueKey('inline-item-name')),
      'Delivery fee',
    );
    await tester.tap(find.text('Save item'));
    await tester.pumpAndSettle();
  }

  // RON-405: replaces "the picker shows the walk-in as protected".
  testWidgets('R2-F4: the picker does not offer the walk-in record', (
    tester,
  ) async {
    await pump(tester, const CustomerPickerSheet());
    expect(find.text('Walk-in Customer'), findsNothing);
    expect(find.text('No active customers match.'), findsOneWidget);
  });

  group('R2-F5: the inline item', () {
    test('the default treatment follows the seller', () {
      final options = parseTaxOptions({'taxOptions': _taxOptions});
      expect(defaultTaxOption(options, 'vat')!.id, '2');
      expect(defaultTaxOption(options, 'non_vat')!.id, '3');
      expect(defaultTaxOption(const [], 'vat'), isNull);
    });

    test('the body carries the treatment only when one is picked', () {
      expect(
        quickCreateBody(type: 'Service', name: 'x', taxConfigId: '2'),
        containsPair('taxConfigId', 2),
      );
      expect(
        quickCreateBody(type: 'Service', name: 'x').containsKey('taxConfigId'),
        isFalse,
      );
    });

    testWidgets('a VAT seller starts on the default; item and line carry it', (
      tester,
    ) async {
      await pump(tester, const InvoiceDraftScreen());
      // RON-419: the item is created from the line's catalog picker.
      await tester.tap(find.byKey(const ValueKey('line-0-catalog')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('item-create')));
      await tester.pumpAndSettle();
      // RON-455: the line behind the sheet shows the same default.
      expect(
        find.descendant(
          of: find.byType(InlineItemSheet),
          matching: find.text('VATable (12% VAT)'),
        ),
        findsOneWidget,
      );
      await saveInlineItem(tester);
      expect((server.writes.single.data as Map)['taxConfigId'], 2);
      await tester.tap(find.text('Add to invoice'));
      await tester.pumpAndSettle();
      // The line's dropdown shows the same treatment, not the item setting.
      final line = tester.state<FormFieldState<String?>>(
        find.byKey(const ValueKey('line-0-tax')),
      );
      expect(line.value, '2');
    });

    testWidgets('a Non-VAT seller is offered only Non-VAT treatments', (
      tester,
    ) async {
      await pump(
        tester,
        const InlineItemSheet(sellerVatRegistrationType: 'non_vat'),
      );
      const sspt = 'Sales Subject to Percentage Tax (SSPT)';
      expect(find.text(sspt), findsOneWidget);
      await tester.tap(find.text(sspt));
      await tester.pumpAndSettle();
      expect(find.text('Exempt sales'), findsWidgets);
      expect(find.text('VATable (12% VAT)'), findsNothing);
      await tester.tap(find.text(sspt).last);
      await tester.pumpAndSettle();
      await saveInlineItem(tester);
      expect((server.writes.single.data as Map)['taxConfigId'], 3);
    });

    testWidgets('a pricing refusal shows on the line it is about', (
      tester,
    ) async {
      const reason = 'Line 1: Select an active company tax treatment.';
      server.refusal = [
        {'line': 1, 'field': 'taxConfigId', 'message': reason},
      ];
      await pump(tester, const InvoiceDraftScreen());
      // RON-405: the line is priced with no buyer.
      // RON-419: the item is created from the line's catalog picker.
      await tester.tap(find.byKey(const ValueKey('line-0-catalog')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('item-create')));
      await tester.pumpAndSettle();
      await saveInlineItem(tester);
      await tester.tap(find.text('Add to invoice'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('line-0-quantity')),
        '1',
      );
      await tester.pump(const Duration(seconds: 2));
      await tester.pumpAndSettle();
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('line-0-tax')),
          matching: find.text(reason),
        ),
        findsOneWidget,
      );
    });
  });

  group('L3: tax settings', () {
    test('Non-VAT sellers get the three Non-VAT treatments', () {
      expect(allowedTaxTreatments('non_vat'), [
        'VAT Exempt',
        'Non-VAT',
        'Out of Scope',
      ]);
      expect(allowedTaxTreatments('vat'), taxTreatments);
      expect(allowedTaxTreatments(''), taxTreatments);
    });

    Future<void> openAdd(WidgetTester tester) async {
      await pump(tester, const TaxSettingsScreen());
      await tester.tap(find.text('Add tax code'));
      await tester.pumpAndSettle();
    }

    testWidgets('a Non-VAT seller starts on Non-VAT at a zero rate', (
      tester,
    ) async {
      server.seller = 'non_vat';
      await openAdd(tester);
      expect(find.text('Non-VAT'), findsOneWidget);
      expect(find.text('0'), findsOneWidget); // RON-409
      await tester.tap(find.text('Non-VAT'));
      await tester.pumpAndSettle();
      expect(find.text('Out of Scope'), findsWidgets);
      expect(find.text('VATable'), findsNothing);
      expect(find.text('Zero Rated'), findsNothing);
    });

    testWidgets('a VAT seller still starts on VATable 12%', (tester) async {
      await openAdd(tester);
      expect(find.text('VATable'), findsOneWidget);
      expect(find.text('12'), findsOneWidget); // RON-409
    });
  });
}
