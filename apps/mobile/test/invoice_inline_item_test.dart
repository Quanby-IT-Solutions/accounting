// INV-11: free-text lines and the inline catalog item (M07, M08, M22, P08).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/inline_item.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_line_sheets.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _row(String id, String name) => {
  'id': id,
  'referenceNo': 'PS-2026-000$id',
  'status': 'Active',
  'sku': 'SKU-$id',
  'barcode': '',
  'name': name,
  'description': name,
  'type': 'Service',
  'unit': 'hour',
  'unitPrice': '100.00',
  'cost': '0.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': null,
  'notes': '',
};

Catalog _catalog(List<CatalogItem> items) =>
    Catalog(items, const ['Product', 'Service']);

DioException _error(DioExceptionType type, {int? status, Object? body}) =>
    DioException(
      requestOptions: RequestOptions(path: '/products-services'),
      type: type,
      response: status == null
          ? null
          : Response(
              requestOptions: RequestOptions(path: '/products-services'),
              statusCode: status,
              data: body,
            ),
    );

class _Fake {
  final keys = <String>[];
  final bodies = <Map<String, Object?>>[];
  int refreshes = 0;
  Object? saveFails;
  String? savedId = '77';
  bool refreshFails = false;

  InlineItemController controller() => InlineItemController(
    save: (body, key) async {
      keys.add(key);
      bodies.add(body);
      final failure = saveFails;
      if (failure != null) throw failure;
      return savedId;
    },
    refresh: () async {
      refreshes++;
      if (refreshFails) throw _error(DioExceptionType.connectionError);
      return _catalog([CatalogItem(_row('77', 'Delivery fee'))]);
    },
    newKey: () => 'key-${keys.length}-${bodies.length}',
  );
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  bool catalogFails = false;
  String saveAnswerId = '77';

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
    if (options.method == 'GET' &&
        path.endsWith('/workspace-data/products-services')) {
      if (catalogFails) return _json({'message': 'down'}, status: 503);
      return _json({
        'records': [_row('1', 'Consulting hour')],
        'allowedItemTypes': ['Product', 'Service'],
      });
    }
    if (options.method == 'GET' && path.endsWith('/workspace-data/customers')) {
      return _json({'records': <Object?>[]});
    }
    if (options.method == 'POST' &&
        path.endsWith('/workspace-data/products-services')) {
      return _json({'ok': true, 'id': int.parse(saveAnswerId)});
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  List<RequestOptions> get writes =>
      // RON-405: a line alone is priced now; a preview saves nothing.
      requests
          .where((r) => r.method != 'GET' && !r.uri.path.contains('preview'))
          .toList();

  @override
  void close({bool force = false}) {}
}

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

AccessFacts _facts({bool catalogGrant = true}) => AccessFacts(
  allowedRoutes: {
    GrantRoutes.salesInvoice,
    if (catalogGrant) GrantRoutes.productsServices,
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
  group('the request bodies', () {
    test('quick-create sends only what the user filled (AC4)', () {
      final body = quickCreateBody(type: 'Service', name: '  Delivery fee ');
      expect(body, {
        'quickCreate': true,
        'type': 'Service',
        'name': 'Delivery fee',
      });
      for (final unset in [
        'statutoryDiscountClassification',
        'discountable',
        'isFood',
        'cost',
        'salesAccount',
        'inventoryAccount',
        'cogsAccount',
        'status',
      ]) {
        expect(body.containsKey(unset), isFalse, reason: unset);
      }
    });

    test('filled optional fields are sent, trimmed', () {
      final body = quickCreateBody(
        type: 'Product',
        name: 'Ice',
        unitPrice: ' 12.50 ',
        unit: ' bag ',
        sku: ' ICE-1 ',
      );
      expect(body['unitPrice'], '12.50');
      expect(body['unit'], 'bag');
      expect(body['sku'], 'ICE-1');
    });

    test('a name is required', () {
      expect(validateInlineItem(name: '  '), contains('name'));
      expect(validateInlineItem(name: 'Ice'), isEmpty);
      expect(validateFreeTextLine(description: ''), contains('description'));
      expect(validateFreeTextLine(description: 'Delivery'), isEmpty);
    });

    test('the save answer\u2019s ID is read from {ok, id}', () {
      expect(savedItemIdOf({'ok': true, 'id': 77}), '77');
      expect(savedItemIdOf({'ok': true, 'id': '78'}), '78');
      expect(savedItemIdOf({'ok': true}), isNull);
      expect(savedItemIdOf({'ok': true, 'id': 0}), isNull);
      expect(savedItemIdOf('x'), isNull);
    });

    test('a free-text line has no catalog ID and is marked (AC1)', () {
      final line = LinePick.freeText(
        description: ' Delivery ',
        unit: 'trip',
        unitPrice: '50',
      );
      expect(line.isFreeText, isTrue);
      expect(line.label, 'Delivery');
      expect(line.detail, freeTextLineLabel);
      expect(line.quantity, '1');
      final body = previewBody(
        companyId: 'c1',
        branchId: 1,
        buyer: BuyerPick.empty.pick(
          Customer({'id': '1', 'name': 'Acme', 'customerNo': 'C-1'}),
        ),
        lines: [line, LinePick(CatalogItem(_row('9', 'Consulting')))],
        notes: '',
        now: DateTime(2026, 12, 11),
      );
      final lines = body['lineItems'] as List;
      final free = lines.first as Map;
      expect(free.containsKey('productServiceId'), isFalse);
      expect(free['description'], 'Delivery');
      expect(free['unit'], 'trip');
      expect(free['unitPrice'], '50');
      expect((lines.last as Map)['productServiceId'], 9);
      expect(LinePick(CatalogItem(_row('9', 'x'))).isFreeText, isFalse);
    });
  });

  group('the inline item controller (AC2)', () {
    final body = quickCreateBody(type: 'Service', name: 'Delivery fee');

    test('the saved ID is used once', () async {
      final fake = _Fake();
      final c = fake.controller();
      await c.save(body);
      expect(c.phase, InlineItemPhase.ready);
      expect(c.savedId, '77');
      expect(fake.bodies, hasLength(1));
      final item = c.take();
      expect(item!.id, '77');
      expect(item.name, 'Delivery fee');
      expect(c.take(), isNull);
      // Nothing more is saved, however often it is asked.
      await c.save(body);
      expect(fake.bodies, hasLength(1));
    });

    test(
      'a failed refresh still uses the saved ID and never saves again',
      () async {
        final fake = _Fake()..refreshFails = true;
        final c = fake.controller();
        await c.save(body);
        expect(c.phase, InlineItemPhase.refreshFailed);
        expect(c.message, refreshFailedText);
        expect(c.canUse, isTrue);
        await c.save(body);
        await c.retryRefresh();
        expect(c.phase, InlineItemPhase.refreshFailed);
        fake.refreshFails = false;
        await c.retryRefresh();
        expect(c.phase, InlineItemPhase.ready);
        expect(fake.bodies, hasLength(1), reason: 'one save for the intent');
        expect(fake.refreshes, 3);
        expect(c.take()!.id, '77');
      },
    );

    test(
      'a lost answer keeps the key; saving again sends the same intent',
      () async {
        final fake = _Fake()
          ..saveFails = _error(DioExceptionType.receiveTimeout);
        final c = fake.controller();
        await c.save(body);
        expect(c.phase, InlineItemPhase.lost);
        expect(c.message, inlineItemLostText);
        final first = c.key;
        expect(first, isNotNull);
        fake.saveFails = null;
        await c.save(body);
        expect(fake.keys, [first, first]);
        expect(c.phase, InlineItemPhase.ready);
      },
    );

    test(
      'a changed body after a loss is a new intent with a new key',
      () async {
        final fake = _Fake()
          ..saveFails = _error(DioExceptionType.connectionError);
        final c = fake.controller();
        await c.save(body);
        fake.saveFails = null;
        await c.save(quickCreateBody(type: 'Service', name: 'Other'));
        expect(fake.keys.toSet(), hasLength(2));
      },
    );

    test('an answer with no ID is never guessed', () async {
      final fake = _Fake()..savedId = null;
      final c = fake.controller();
      await c.save(body);
      expect(c.phase, InlineItemPhase.lost);
      expect(c.message, savedWithoutIdText);
      expect(c.canUse, isFalse);
      expect(c.savedId, isNull);
    });

    test('a refusal names the field and frees the key', () async {
      final fake = _Fake()
        ..saveFails = _error(
          DioExceptionType.badResponse,
          status: 400,
          body: {'message': 'Item name is required.', 'field': 'name'},
        );
      final c = fake.controller();
      await c.save(body);
      expect(c.phase, InlineItemPhase.refused);
      expect(c.fieldError('name'), 'Item name is required.');
      expect(c.key, isNull);
    });

    test('a 403 is the denied state', () async {
      final fake = _Fake()
        ..saveFails = _error(
          DioExceptionType.badResponse,
          status: 403,
          body: {'message': 'Forbidden'},
        );
      final c = fake.controller();
      await c.save(body);
      expect(c.phase, InlineItemPhase.denied);
      expect(c.message, inlineItemDeniedText);
      expect(c.saved, isFalse);
    });

    test('a blank name is refused before anything is sent', () async {
      final fake = _Fake();
      final c = fake.controller();
      await c.save(quickCreateBody(type: 'Service', name: ' '));
      expect(c.phase, InlineItemPhase.refused);
      expect(fake.bodies, isEmpty);
    });
  });

  group('the repository', () {
    test('save answers the ID and sends the registered write', () async {
      final server = _Server();
      final repository = CatalogRepository(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server,
      );
      final id = await repository.save(
        quickCreateBody(type: 'Service', name: 'Delivery fee'),
        create: true,
        key: newIdempotencyKey(),
      );
      expect(id, '77');
      final sent = server.writes.single;
      expect(sent.extra[writeOperationExtra], WriteOperation.catalogSave.id);
      expect(sent.data, containsPair('mode', 'create'));
      expect(sent.data, containsPair('quickCreate', true));
      expect(WriteOperation.catalogSave.replaySafe, isFalse);
    });
  });

  group('the editor lines section', () {
    late _Server server;
    setUp(() => server = _Server());

    Future<void> pump(
      WidgetTester tester, {
      AccessFacts? facts,
      Widget? home,
    }) async {
      tester.view.physicalSize = const Size(800, 4200);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final f = facts ?? _facts();
      final container = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith(
            (ref) async => Access(f, computeCapabilities(f)),
          ),
          currentWorkspaceProvider.overrideWith((ref) => _workspace()),
        ],
      );
      addTearDown(container.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            home: Scaffold(body: home ?? const InvoiceDraftScreen()),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    final catalogLink = find.byKey(const ValueKey('line-0-catalog'));

    // RON-419: a line is typed in the form itself; there is no sheet for it.
    testWidgets('AC1: a typed line is marked as description only, with no '
        'write', (tester) async {
      await pump(tester);
      await tester.enterText(
        find.byKey(const ValueKey('line-0-description')),
        'Delivery',
      );
      await tester.enterText(
        find.byKey(const ValueKey('line-0-unit-price')),
        '50',
      );
      await tester.pumpAndSettle();
      expect(find.text('Delivery'), findsOneWidget);
      expect(
        find.descendant(
          of: catalogLink,
          matching: find.text(descriptionOnlyText),
        ),
        findsOneWidget,
      );
      expect(server.writes, isEmpty, reason: 'no catalog record, no write');
    });

    testWidgets('AC3: inline create is hidden without the catalog grant', (
      tester,
    ) async {
      await pump(tester, facts: _facts(catalogGrant: false));
      // RON-419: both choices are in the line's catalog picker.
      await tester.tap(catalogLink);
      await tester.pumpAndSettle();
      expect(
        find.byKey(const ValueKey('item-description-only')),
        findsOneWidget,
      );
      expect(find.byKey(const ValueKey('item-create')), findsNothing);
    });

    testWidgets(
      'AC3: a forced open without the grant is denied, nothing sent',
      (tester) async {
        await pump(
          tester,
          facts: _facts(catalogGrant: false),
          home: const InlineItemSheet(),
        );
        expect(find.text(inlineItemDeniedText), findsOneWidget);
        expect(find.byKey(const ValueKey('inline-item-name')), findsNothing);
        expect(server.requests, isEmpty);
      },
    );

    testWidgets('AC2: an inline item is saved once and its ID is used once', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(catalogLink);
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('item-create')));
      await tester.pumpAndSettle();
      // The refresh after the save will fail; the saved ID is still used.
      server.catalogFails = true;
      await tester.enterText(
        find.byKey(const ValueKey('inline-item-name')),
        'Delivery fee',
      );
      await tester.tap(find.text('Save item'));
      await tester.pumpAndSettle();
      expect(server.writes, hasLength(1));
      final sent = server.writes.single;
      expect(sent.data['quickCreate'], true);
      expect(sent.data['name'], 'Delivery fee');
      expect(
        (sent.data as Map).containsKey('statutoryDiscountClassification'),
        isFalse,
      );
      expect(find.text(refreshFailedText), findsOneWidget);
      // Retrying the refresh reads the catalog and saves nothing.
      await tester.tap(find.text('Retry refresh'));
      await tester.pumpAndSettle();
      expect(server.writes, hasLength(1));
      await tester.tap(find.text('Add to invoice'));
      await tester.pumpAndSettle();
      expect(
        find.descendant(of: catalogLink, matching: find.text('Delivery fee')),
        findsOneWidget,
      );
      expect(server.writes, hasLength(1));
    });
  });
}
