// CRD-3: approve or reject a credit memo.
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/credits/presentation/providers/credit_decision_provider.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/invoice_credits_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _memo(int id, {String approval = 'pending'}) => {
  'id': id,
  'returnNo': 'SR-00000$id',
  'memoKind': 'price_reduction',
  'salesInvoiceId': 7,
  'salesInvoiceLineId': 70,
  'originalReceiptNo': '0000770007',
  'originalInvoiceDate': '2026-12-01T00:00:00.000Z',
  'originalSaleReference': 'T-7',
  'customerName': 'ACME Trading',
  'terminalId': null,
  'branchId': 1,
  'itemName': 'Synthetic item',
  'quantitySold': '2.0000',
  'quantityReturned': '0.0000',
  'eligibleQuantity': '2.0000',
  'itemCondition': 'good',
  'restock': false,
  'returnReason': 'Price corrected',
  'returnAmount': '112.00',
  'outputVatAmount': '12.00',
  'linkedRefundId': null,
  'linkedRefundRef': null,
  'creditMemoRef': null,
  'requestedById': 'u1',
  'approvedById': null,
  'approvalStatus': approval,
  'postingStatus': approval == 'posted' ? 'posted' : 'unposted',
  'reversalJournalEntryId': null,
  'reversalJournalRef': null,
  'adjustmentDocumentId': null,
  'adjustmentDocumentNo': null,
  'originalNetAmount': '1000.00',
  'returnableAmount': '1120.00',
  'notes': null,
  'createdAt': '2026-12-02T01:00:00.000Z',
  'returnedAt': '1970-01-01T00:00:00.000Z',
};

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access(Set<String> routes, {bool readOnly = false}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', ...routes},
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

/// Branch staff with the invoice grant only: the server's rule.
final _staff = _access({'/accounting/sales-invoice'});

void main() {
  test('AC4: credit.memo.approve follows the server: write with either '
      'invoice grant; the credit-memo grant alone or a read-only workspace '
      'has none', () {
    expect(_staff.can(Capability.creditMemoApprove), isTrue);
    expect(
      _access({
        '/accounting/sales-invoice-official-receipt',
      }).can(Capability.creditMemoApprove),
      isTrue,
    );
    expect(
      _access({'/accounting/credit-memo'}).can(Capability.creditMemoApprove),
      isFalse,
    );
    expect(
      _access({
        '/accounting/sales-invoice',
      }, readOnly: true).can(Capability.creditMemoApprove),
      isFalse,
    );
  });

  group('memo detail', () {
    late _Server server;

    setUp(() => server = _Server());

    Future<void> pump(
      WidgetTester tester, {
      Access? access,
      int memo = 2,
      Size size = const Size(800, 2400),
      double textScale = 1,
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
          accessProvider.overrideWith((ref) async => access ?? _staff),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/credit-memos/invoices/7/memos/$memo',
        routes: [
          GoRoute(
            path: '/credit-memos/invoices/:id/memos/:memo',
            builder: (context, state) => Scaffold(
              body: ColoredBox(
                color: Colors.white,
                child: CreditMemoDetailScreen(
                  invoiceId: int.parse(state.pathParameters['id']!),
                  memoId: int.parse(state.pathParameters['memo']!),
                ),
              ),
            ),
          ),
        ],
      );
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MediaQuery(
            data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
            child: MaterialApp.router(routerConfig: router),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    Finder approve() => find.widgetWithText(FilledButton, 'Approve');
    Finder reject() => find.widgetWithText(OutlinedButton, 'Reject');
    List<RequestOptions> posts() =>
        server.requests.where((r) => r.method == 'POST').toList();

    Future<void> decideWith(
      WidgetTester tester,
      Finder button,
      String reason,
    ) async {
      await tester.tap(button);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), reason);
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.byType(FilledButton),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('AC1: approve asks for a reason, sends approveCreditMemo '
        'with it and its key, and the memo shows approved', (tester) async {
      await pump(tester);
      expect(find.bySemanticsLabel('Status, Pending'), findsOneWidget);
      await tester.tap(approve());
      await tester.pumpAndSettle();
      // The reason is required, and the error is visible.
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.byType(FilledButton),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Enter a reason.'), findsOneWidget);
      expect(posts(), isEmpty);
      await tester.enterText(find.byType(TextField), 'Goods checked');
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.byType(FilledButton),
        ),
      );
      await tester.pumpAndSettle();

      final post = posts().single;
      expect(post.uri.path, '/api/v1/invoice-credits/2/approve');
      expect(post.data, {'id': 2, 'notes': 'Goods checked'});
      expect(
        post.headers['Idempotency-Key'],
        matches(RegExp(r'^[0-9a-f-]{36}$')),
      );
      expect(find.text('Credit memo approved.'), findsOneWidget);
      expect(find.bySemanticsLabel('Status, Approved'), findsOneWidget);
      // Approved: no further decision here.
      expect(approve(), findsNothing);
      expect(reject(), findsNothing);
    });

    testWidgets('AC2: reject is confirmed with a reason, sends '
        'rejectCreditMemo, and the memo shows rejected; Cancel sends '
        'nothing', (tester) async {
      await pump(tester);
      await tester.tap(reject());
      await tester.pumpAndSettle();
      expect(
        find.textContaining('releases the value it reserved'),
        findsOneWidget,
      );
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(posts(), isEmpty);

      await decideWith(tester, reject(), 'Duplicate request');
      final post = posts().single;
      expect(post.uri.path, '/api/v1/invoice-credits/2/reject');
      expect(post.data, {'id': 2, 'reason': 'Duplicate request'});
      expect(find.textContaining('Credit memo rejected.'), findsOneWidget);
      expect(find.bySemanticsLabel('Status, Rejected'), findsOneWidget);
    });

    testWidgets('AC3: while the histories refresh or after one failed, both '
        'actions are disabled with the reason', (tester) async {
      server.hold = Completer<void>();
      await pump(tester);
      await tester.pump();
      expect(tester.widget<FilledButton>(approve()).onPressed, isNull);
      expect(tester.widget<OutlinedButton>(reject()).onPressed, isNull);
      expect(
        find.text(disabledReason(ActionAvailability.historyLoading)!),
        findsOneWidget,
      );
      server.hold!.complete();
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(approve()).onPressed, isNotNull);

      // A failed refund history (after a reload) disables both.
      server.refundStatus = 500;
      final element = tester.element(find.byType(CreditMemoDecisions));
      ProviderScope.containerOf(element)
        ..invalidate(invoiceCreditMemosProvider(7))
        ..invalidate(invoiceRefundsProvider(7));
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(approve()).onPressed, isNull);
      expect(
        find.text(disabledReason(ActionAvailability.historyFailed)!),
        findsOneWidget,
      );
      expect(posts(), isEmpty);
    });

    testWidgets('AC4: without credit.memo.approve there is no decision; a '
        'server 403 shows denied, once', (tester) async {
      // A read-only workspace: shown disabled, with the reason.
      await pump(
        tester,
        access: _access({'/accounting/sales-invoice'}, readOnly: true),
      );
      expect(tester.widget<FilledButton>(approve()).onPressed, isNull);
      expect(
        find.text(disabledReason(ActionAvailability.readOnly)!),
        findsOneWidget,
      );
      // The credit-memo grant alone opens nothing.
      await tester.pumpWidget(const SizedBox());
      await pump(tester, access: _access({'/accounting/credit-memo'}));
      expect(approve(), findsNothing);
      expect(posts(), isEmpty);

      await tester.pumpWidget(const SizedBox());
      server.postStatus = [403];
      await pump(tester);
      await decideWith(tester, approve(), 'Goods checked');
      expect(posts(), hasLength(1));
      expect(find.text(CreditDecisionFailure.denied.message), findsOneWidget);
      expect(find.bySemanticsLabel('Status, Pending'), findsOneWidget);
    });

    testWidgets('a refusal shows the reason and re-reads the histories', (
      tester,
    ) async {
      server.postStatus = [400];
      await pump(tester);
      final before = server.requests.length;
      await decideWith(tester, approve(), 'Goods checked');
      expect(find.text(CreditDecisionFailure.refused.message), findsOneWidget);
      expect(
        server.requests.skip(before).where((r) => r.method == 'GET'),
        isNotEmpty,
      );
    });

    testWidgets('a lost answer is resent once with the same key; if still '
        'lost, Try again sends the same decision without asking again', (
      tester,
    ) async {
      server.postStatus = [null, null];
      await pump(tester);
      await decideWith(tester, approve(), 'Goods checked');
      expect(posts(), hasLength(2));
      expect(find.text(CreditDecisionFailure.unknown.message), findsOneWidget);
      // The other decision waits until this one is settled.
      expect(tester.widget<OutlinedButton>(reject()).onPressed, isNull);
      await tester.tap(find.widgetWithText(FilledButton, 'Try again: approve'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(posts(), hasLength(3));
      expect(
        posts().map((p) => p.headers['Idempotency-Key']).toSet(),
        hasLength(1),
      );
      expect(posts().map((p) => jsonEncode(p.data)).toSet(), hasLength(1));
      expect(find.text('Credit memo approved.'), findsOneWidget);
    });

    testWidgets('an approved, rejected or posted memo offers no decision', (
      tester,
    ) async {
      await pump(tester, memo: 1);
      expect(approve(), findsNothing);
      expect(reject(), findsNothing);
    });

    testWidgets('a2y: 320 px at 200 % text has no overflow, Tab reaches both '
        'actions, tap targets pass', (tester) async {
      await pump(tester, size: const Size(320, 4000), textScale: 2);
      expect(tester.takeException(), isNull);
      Future<bool> reaches(Finder target) async {
        for (var i = 0; i < 40; i++) {
          await tester.sendKeyEvent(LogicalKeyboardKey.tab);
          await tester.pump();
          final focused = FocusManager.instance.primaryFocus?.context;
          if (focused == null) continue;
          final node = find.byElementPredicate((e) => e == focused);
          if (find
                  .descendant(of: node, matching: target)
                  .evaluate()
                  .isNotEmpty ||
              find.ancestor(of: node, matching: target).evaluate().isNotEmpty) {
            return true;
          }
        }
        return false;
      }

      expect(await reaches(approve()), isTrue);
      expect(await reaches(reject()), isTrue);
      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
      await tester.tap(reject());
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  String status2 = 'pending';
  int refundStatus = 200;
  Completer<void>? hold;

  /// Answers for successive POSTs: a status, or `null` for a lost answer.
  List<int?> postStatus = [];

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
    final refused = {
      'success': false,
      'error': {'code': 'BAD_REQUEST', 'message': 'anything'},
    };
    if (path.endsWith('/invoice-credits/refunds')) {
      await hold?.future;
      if (refundStatus != 200) return _json(refused, status: refundStatus);
      return _json(<Object>[]);
    }
    if (path.endsWith('/invoice-credits') && options.method == 'GET') {
      return _json([
        _memo(1, approval: 'approved'),
        _memo(2, approval: status2),
      ]);
    }
    if (options.method == 'POST') {
      final status = postStatus.isEmpty ? 200 : postStatus.removeAt(0);
      if (status == null) {
        throw DioException(
          requestOptions: options,
          type: DioExceptionType.connectionError,
        );
      }
      if (status != 200) return _json(refused, status: status);
      status2 = path.endsWith('/approve') ? 'approved' : 'rejected';
      return _json(_memo(2, approval: status2));
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
