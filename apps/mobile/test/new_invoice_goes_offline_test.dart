// Owner, 2026-12-17: "New invoice" opened while the app still believed it was
// online kept the online form, which can't save with no connection. The form
// now goes on offline with everything entered.
import 'dart:convert';
import 'dart:io';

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
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_form.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_estimate.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/services/api/connection_monitor.dart';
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

/// RON-419: a new invoice is saved as a draft, with no number.
const _savedDraft = {
  'id': 41,
  'invoiceNo': null,
  'status': 'draft',
  'transactionDate': '2026-12-11',
  'totalAmountDue': '1234567.50',
  'salesType': 'cash',
};

class _Server implements HttpClientAdapter {
  /// Whether the next create loses its answer.
  bool lose = false;

  /// No connection at all, from any request.
  bool offline = false;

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
    if (offline) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
        error: const SocketException("Failed host lookup: 'invoices.ph'"),
      );
    }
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
        body = _savedDraft;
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

void main() {
  late _Server server;
  late GoRouter router;
  late LocalDatabase local;
  setUp(() => server = _Server());

  Future<void> pump(
    WidgetTester tester, {
    Size size = const Size(390, 844),
    double textScale = 1,
    Brightness brightness = Brightness.light,
    bool ready = true,
  }) async {
    connectionMonitor.value = null;
    addTearDown(() => connectionMonitor.value = null);
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const SizedBox());
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final db = LocalDatabase(NativeDatabase.memory());
    addTearDown(db.close);
    local = db;
    final container = ProviderContainer(
      overrides: [
        offlineDraftStoreProvider.overrideWithValue(
          OfflineDraftStore(database: (_) async => db),
        ),
        offlineCaptureReadyProvider.overrideWithValue(ready),
        offlineLeaseProvider.overrideWith(
          (ref) async => const LeaseCheck(null),
        ),
        offlineCustomersRefreshProvider.overrideWith((ref) async {}),
        offlineCustomersProvider.overrideWith((ref) async => const []),
        offlineItemsProvider.overrideWith((ref) async => const []),
        offlineTaxesProvider.overrideWith(
          (ref) async => const OfflineTaxes(
            sellerType: 'vat',
            options: [
              TaxOption(
                id: '1',
                code: 'VAT12',
                name: 'VAT 12%',
                taxType: 'vatable',
                rate: '0.12',
              ),
            ],
          ),
        ),
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(ConnectionMonitorInterceptor(connectionMonitor)),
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

  Future<void> pickBuyer(WidgetTester tester) async {
    await tap(tester, key('buyer-choose'));
    await tapInSheet(tester, key('customer-2'));
  }

  /// [lost]: the connection goes once the item is picked.
  Future<void> addItem(WidgetTester tester, {bool lost = false}) async {
    await tap(tester, key('line-0-catalog'));
    await tapInSheet(tester, key('item-1'));
    server.offline = lost;
    await tester.ensureVisible(key('line-0-quantity'));
    await tester.enterText(key('line-0-quantity'), '1');
    await tester.pump();
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    // Its value: at large text the help under it is the taller part.
    await tap(
      tester,
      find.descendant(
        of: key('invoice-tax'),
        matching: find.text(perLineTaxText),
      ),
    );
    await tester.tap(find.text('VATable (12% VAT)').last);
    await tester.pumpAndSettle();
    await answer(tester);
  }

  /// Buyer picked, one item with its treatment, the server's answer in.
  Future<void> fill(WidgetTester tester) async {
    await pickBuyer(tester);
    await addItem(tester);
  }

  final save = key('invoice-save-as-draft');

  final goOffline = key('invoice-continue-offline');
  const saveHere = 'Save on this device';

  testWidgets('the connection goes while filling in: Continue offline keeps '
      'every entry and the draft is saved on the phone', (tester) async {
    await pump(tester);
    await pickBuyer(tester);
    await addItem(tester, lost: true);
    await tester.ensureVisible(key('invoice-notes'));
    await tester.enterText(key('invoice-notes'), 'Gate 2');
    await answer(tester);
    // The first failed preview is how the app learns it.
    expect(save, findsNothing);
    expect(find.text(continueOfflineText), findsOneWidget);
    await tester.tap(goOffline);
    await tester.pumpAndSettle();

    expect(find.byType(OfflineDraftScreen), findsOneWidget);
    expect(find.text('North Buyer Trading Corporation'), findsWidgets);
    await tester.tap(find.widgetWithText(FilledButton, saveHere));
    await tester.pumpAndSettle();
    expect(find.text('Saved offline'), findsOneWidget);
    final draft = (await local.select(local.offlineDrafts).get()).single;
    final payload = jsonDecode(draft.payloadJson) as Map;
    expect(payload['customerId'], 2);
    expect(payload['notes'], contains('Gate 2'));
    final line = (payload['lineItems'] as List).single as Map;
    expect(line['productServiceId'], 1);
    expect(line['quantity'], '1');
    expect(line['unitPrice'], '120.00');
    expect(line['taxConfigId'], 1);
    expect(server.writes, isEmpty);
  });

  testWidgets('Save as Draft with no connection sent nothing, so it goes on '
      'offline too', (tester) async {
    await pump(tester);
    await fill(tester);
    server.offline = true;
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(key('invoice-outcome-unknown'), findsNothing);
    expect(find.text(noConnectionText), findsOneWidget);
    await tester.tap(goOffline);
    await tester.pumpAndSettle();
    expect(find.byType(OfflineDraftScreen), findsOneWidget);
    expect(find.text('Rice 5kg premium long grain'), findsWidgets);
  });

  testWidgets('an answer that may have arrived stays unknown: no second '
      'invoice offline', (tester) async {
    await pump(tester);
    await fill(tester);
    server.lose = true;
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(key('invoice-outcome-unknown'), findsOneWidget);
    expect(goOffline, findsNothing);
  });

  testWidgets('an untouched form becomes the offline form by itself', (
    tester,
  ) async {
    await pump(tester);
    expect(find.byType(OfflineDraftScreen), findsNothing);
    connectionMonitor.unreachable();
    await tester.pumpAndSettle();
    expect(find.byType(OfflineDraftScreen), findsOneWidget);
  });

  testWidgets('carried entries ask before they are thrown away', (
    tester,
  ) async {
    await pump(tester);
    await pickBuyer(tester);
    connectionMonitor.unreachable();
    await tester.pumpAndSettle();
    await tester.tap(goOffline);
    await tester.pumpAndSettle();
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsOneWidget);
  });

  testWidgets('back online before continuing: Save as Draft is back', (
    tester,
  ) async {
    await pump(tester);
    await fill(tester);
    connectionMonitor.unreachable();
    await tester.pumpAndSettle();
    expect(goOffline, findsOneWidget);
    connectionMonitor.answered();
    await tester.pumpAndSettle();
    expect(goOffline, findsNothing);
    expect(tester.widget<FilledButton>(save).onPressed, isNotNull);
  });

  testWidgets('a phone never prepared says what to do', (tester) async {
    await pump(tester, ready: false);
    await pickBuyer(tester);
    await addItem(tester, lost: true);
    expect(goOffline, findsNothing);
    expect(find.text(offlineGoOnlineOnce), findsOneWidget);
  });

  for (final brightness in Brightness.values) {
    testWidgets('360x640 at 200 % text, ${brightness.name}', (tester) async {
      await pump(tester, size: _phone, textScale: 2, brightness: brightness);
      await pickBuyer(tester);
      connectionMonitor.unreachable();
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tap(tester, goOffline);
      expect(find.byType(OfflineDraftScreen), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
