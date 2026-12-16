// RON-317: the statutory benefit classification review on the item form.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/setup/data/statutory_review.dart';
import 'package:mobile/features/setup/presentation/screens/products_services_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return ResponseBody.fromString(
      jsonEncode({'ok': true, 'id': 1}),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  List<Map<Object?, Object?>> get saves => [
    for (final r in requests)
      if (r.method == 'POST') r.data as Map,
  ];

  @override
  void close({bool force = false}) {}
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

CatalogItem _item(Object? classification) => CatalogItem({
  'id': '1',
  'status': 'Active',
  'sku': 'LPG-11',
  'name': 'LPG cylinder',
  'description': 'LPG cylinder',
  'type': 'Product',
  'unit': 'piece',
  'unitPrice': '900.00',
  'cost': '700.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': classification,
});

void main() {
  late _Server server;
  setUp(() => server = _Server());

  Future<void> pump(WidgetTester tester, CatalogItem item) async {
    tester.view.physicalSize = const Size(800, 4000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    const facts = AccessFacts(
      allowedRoutes: {'/accounting/products-services'},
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
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        accessProvider.overrideWith(
          (ref) async => Access(facts, computeCapabilities(facts)),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentWorkspaceProvider.overrideWithValue(
          const Workspace(
            userId: 'u1',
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
    await container.read(accessProvider.future);
    // A second pump starts from nothing: the saved screen popped itself.
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(home: ItemFormScreen(item: item)),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> choose(WidgetTester tester, String option) async {
    await tester.tap(find.byKey(const ValueKey('statutory-review')));
    await tester.pumpAndSettle();
    await tester.tap(find.text(option).last);
    await tester.pumpAndSettle();
  }

  Future<void> save(WidgetTester tester) async {
    await tester.tap(find.widgetWithText(FilledButton, 'Save item'));
    await tester.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  test('the rules and the body match the web', () {
    expect(const StatutoryReview().body, isNull);
    expect(const StatutoryReview(review: notEligible).validate().keys, [
      'evidence',
    ]);
    const none = StatutoryReview(review: reviewedEligible, evidence: 'e');
    expect(none.validate().keys, ['categories']);
    const fuels = StatutoryReview(
      review: reviewedEligible,
      codes: {'bnpc_kerosene_5', 'bnpc_lpg_5'},
      evidence: ' DTI list ',
      lpgUnitKg: '0',
      keroseneUnitLitres: '1.5',
    );
    expect(fuels.validate().keys, ['lpgUnitKg']);
    expect(fuels.body, {
      'categoryCodes': ['bnpc_lpg_5', 'bnpc_kerosene_5'],
      'evidence': 'DTI list',
      'lpgUnitKg': '0',
      'keroseneUnitLitres': '1.5',
    });
    // Not eligible carries no category or size.
    expect(
      const StatutoryReview(
        review: notEligible,
        codes: {'bnpc_lpg_5'},
        evidence: 'e',
        lpgUnitKg: '11',
      ).body,
      {'categoryCodes': <String>[], 'evidence': 'e'},
    );
  });

  testWidgets('a review needs categories, evidence and the LPG weight', (
    tester,
  ) async {
    await pump(tester, _item(null));
    await choose(tester, reviewedEligible);
    await save(tester);
    expect(
      find.text(
        'Enter the evidence or reference used to review item eligibility.',
      ),
      findsOneWidget,
    );
    expect(find.textContaining('Select at least one'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('statutory-bnpc_lpg_5')));
    await tester.pumpAndSettle();
    await tester.enterText(
      field('Classification evidence / reference'),
      'DTI memo',
    );
    await save(tester);
    expect(
      find.text('Enter the LPG kilograms per catalog unit.'),
      findsOneWidget,
    );
    expect(server.saves, isEmpty);
    await tester.enterText(field('LPG kilograms per catalog unit'), '11');
    await save(tester);
    expect(server.saves.single['statutoryDiscountClassification'], {
      'categoryCodes': ['bnpc_lpg_5'],
      'evidence': 'DTI memo',
      'lpgUnitKg': '11',
    });
  });

  testWidgets('an unchanged review is left out; Unclassified sends null', (
    tester,
  ) async {
    final item = _item({
      'categoryCodes': <String>[],
      'evidence': 'Checked',
      'reviewedById': 'u1',
      'reviewedAt': '2026-11-28T00:00:00Z',
    });
    await pump(tester, item);
    expect(
      find.textContaining('Reviewed Nov 28, 2026, 8:00 AM.'),
      findsOneWidget,
    );
    await tester.enterText(field('Unit price'), '950.00');
    await tester.pump();
    await save(tester);
    expect(
      server.saves.single.containsKey('statutoryDiscountClassification'),
      isFalse,
    );

    await pump(tester, item);
    await choose(tester, unclassified);
    await save(tester);
    final body = server.saves.last;
    expect(body.containsKey('statutoryDiscountClassification'), isTrue);
    expect(body['statutoryDiscountClassification'], isNull);
  });
}
