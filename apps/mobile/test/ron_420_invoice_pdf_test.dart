// RON-420: "View PDF" opens the same saved PDF as the web: the updated copy
// with QR, else the issued PDF, never the draft or a payment copy.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/display/quick_action.dart';

String _id(int n) => '6f1b6a8e-1d2c-4a5b-9c3d-00000000000$n';

Map<String, Object?> _doc(
  int n,
  String event, {
  String status = 'ready',
  String? error,
}) => {
  'id': _id(n),
  'kind': 'invoice',
  'event': event,
  'status': status,
  'documentNumber': '000101',
  'createdAt': '2026-12-17T02:0$n:00.000Z',
  'lastErrorCode': error,
};

/// The owner's invoice 000101, as the server sends it (newest first): the
/// draft and payment copies failed, the issued PDF is ready.
final _reported = [
  _doc(3, 'payment_recorded', status: 'pending', error: 'RENDER_FAILED'),
  _doc(2, 'invoice_posted'),
  _doc(1, 'draft_created', status: 'pending', error: 'RENDER_FAILED'),
];

const _preparing = 'The saved invoice PDF is being prepared.';

Map<String, Object?> _invoice(String status) => {
  'id': 1,
  'invoiceNo': status == 'draft' ? null : '000101',
  'primaryDocumentNo': status == 'draft' ? null : '000101',
  'receiptNo': 'R-1',
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-12-17',
  'status': status,
  'paymentStatus': 'unpaid',
  'recordOrigin': 'system_issued',
  'grossAmount': '1000.00',
  'discountAmount': '0.00',
  'outputVatAmount': '120.00',
  'netAmount': '1000.00',
  'withholdingTax': '0.00',
  'totalAmountDue': '1120.00',
  'amountPaid': '0.00',
  'balanceDue': '1120.00',
  'lineItems': const <Object?>[],
};

class _Server implements HttpClientAdapter {
  List<Map<String, Object?>> documents = _reported;
  String status = 'posted';
  int lists = 0;
  final posts = <Uri>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    Object? body = const <Object?>[];
    if (options.method == 'POST') {
      posts.add(options.uri);
      body = {'status': 'pending'};
    } else if (path.endsWith('/accounting/documents')) {
      lists++;
      body = {'documents': documents};
    } else if (RegExp(r'/invoices/\d+$').hasMatch(path)) {
      body = _invoice(status);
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

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {'/accounting/sales-invoice'},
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

void main() {
  SavedDocument? pick(List<Map<String, Object?>> documents) =>
      selectInvoicePdf(parseSavedDocuments({'documents': documents}));

  group('the web’s choice', () {
    test('the QR copy, then invoice_posted, then posted', () {
      expect(
        pick([
          _doc(4, 'payment_recorded'),
          _doc(3, 'invoice_qr_updated'),
          _doc(2, 'invoice_posted'),
          _doc(1, 'draft_created'),
        ])?.id,
        _id(3),
      );
      expect(pick(_reported)?.id, _id(2));
      expect(
        pick([_doc(3, 'updated'), _doc(2, 'posted'), _doc(1, 'created')])?.id,
        _id(2),
      );
    });

    test('a QR copy still being prepared is the choice, as on the web', () {
      expect(
        pick([
          _doc(3, 'invoice_qr_updated', status: 'pending'),
          _doc(2, 'invoice_posted'),
        ])?.status,
        DocumentStatus.pending,
      );
    });

    test('of several, the newest: the server’s order is kept', () {
      expect(
        pick([
          _doc(3, 'invoice_qr_updated'),
          _doc(2, 'invoice_qr_updated'),
        ])?.id,
        _id(3),
      );
    });

    test('with no issued copy, the first that is not a payment event', () {
      expect(
        pick([
          _doc(3, 'payment_reversed'),
          _doc(2, 'payment_recorded'),
          _doc(1, 'current_record_preserved'),
        ])?.id,
        _id(1),
      );
      expect(pick([_doc(1, 'payment_recorded')])?.id, _id(1));
      expect(pick([]), isNull);
    });
  });

  group('invoice detail', () {
    late _Server server;
    setUp(() => server = _Server());

    Future<GoRouter> pump(
      WidgetTester tester, {
      Size size = const Size(800, 3000),
      double textScale = 1,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => _access()),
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
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/invoices/1',
        routes: [
          GoRoute(
            path: '/invoices/:id',
            builder: (context, state) =>
                const Scaffold(body: InvoiceDetailScreen(id: 1)),
          ),
          GoRoute(
            path: '/invoices/:id/documents/:doc',
            builder: (context, state) =>
                Text('opened ${state.pathParameters['doc']}'),
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp.router(
            routerConfig: router,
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
      return router;
    }

    final view = find.widgetWithText(QuickAction, 'View PDF');
    bool enabled(WidgetTester tester) =>
        tester.widget<QuickAction>(view).onPressed != null;

    testWidgets('the reported invoice: View PDF opens the issued PDF; the '
        'failed draft and payment copies show nothing', (tester) async {
      await pump(tester);
      for (final text in [
        'Saved PDF versions',
        'Draft created',
        'Payment recorded',
        'Issued',
        'failed',
        _preparing,
        'Retry PDF preparation',
      ]) {
        expect(find.textContaining(text), findsNothing, reason: text);
      }
      await tester.tap(view);
      await tester.pumpAndSettle();
      expect(find.text('opened ${_id(2)}'), findsOneWidget);
    });

    testWidgets('while it is being prepared it says so, and updates by '
        'itself when ready', (tester) async {
      server.documents = [
        _doc(2, 'invoice_posted', status: 'pending'),
        _doc(1, 'draft_created'),
      ];
      await pump(tester);
      expect(find.text(_preparing), findsOneWidget);
      expect(enabled(tester), isFalse, reason: 'never the draft copy');
      expect(find.text('Retry PDF preparation'), findsNothing);
      server.documents = [_doc(2, 'invoice_posted'), _doc(1, 'draft_created')];
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(find.text(_preparing), findsNothing);
      expect(enabled(tester), isTrue);
      expect(server.posts, isEmpty, reason: 'looking only reads');
      final reads = server.lists;
      await tester.pump(const Duration(minutes: 1));
      expect(server.lists, reads, reason: 'ready: no more reads');
    });

    testWidgets('it stops looking after a minute, as the web does', (
      tester,
    ) async {
      server.documents = [_doc(2, 'invoice_posted', status: 'pending')];
      await pump(tester);
      for (var i = 0; i < 20; i++) {
        await tester.pump(const Duration(seconds: 5));
        await tester.pumpAndSettle();
      }
      expect(server.lists, 13, reason: 'the first read and 12 more');
    });

    testWidgets('its own failure shows, with a retry of that document only', (
      tester,
    ) async {
      server.documents = [
        _doc(3, 'payment_recorded', status: 'pending', error: 'X'),
        _doc(2, 'invoice_posted', status: 'pending', error: 'RENDER_FAILED'),
        _doc(1, 'draft_created'),
      ];
      await pump(tester);
      expect(find.text('PDF preparation failed'), findsOneWidget);
      expect(enabled(tester), isFalse);
      await tester.tap(find.text('Retry PDF preparation'));
      await tester.pump();
      server.documents = [_doc(2, 'invoice_posted'), _doc(1, 'draft_created')];
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(find.text('PDF preparation failed'), findsNothing);
      expect(enabled(tester), isTrue);
      // P13: only the document's own retry; the posting is never repeated.
      expect(
        server.posts.single.path,
        endsWith('/accounting/documents/${_id(2)}/retry'),
      );
    });

    testWidgets('no saved PDF at all says so', (tester) async {
      server.documents = [];
      await pump(tester);
      expect(
        find.text('No saved invoice PDF is available for this record.'),
        findsOneWidget,
      );
      expect(enabled(tester), isFalse);
    });

    testWidgets('a draft keeps its preview and asks for no saved PDF', (
      tester,
    ) async {
      server.status = 'draft';
      await pump(tester);
      expect(find.text('Preview draft PDF'), findsOneWidget);
      expect(view, findsNothing);
      expect(server.lists, 0);
    });

    for (final failed in [false, true]) {
      testWidgets('360x640 at 200 % text, ${failed ? 'failed' : 'pending'}: '
          'no overflow', (tester) async {
        server.documents = [
          _doc(
            2,
            'invoice_posted',
            status: 'pending',
            error: failed ? 'RENDER_FAILED' : null,
          ),
        ];
        await pump(tester, size: const Size(360, 640), textScale: 2);
        final text = find.text(failed ? 'Retry PDF preparation' : _preparing);
        await tester.scrollUntilVisible(
          text,
          200,
          scrollable: find.byType(Scrollable).first,
        );
        expect(tester.takeException(), isNull);
        expect(text, findsOneWidget);
      });
    }
  });
}
