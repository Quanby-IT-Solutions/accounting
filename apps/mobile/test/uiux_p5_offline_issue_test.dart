// UIUX-P5, offline area (RON-344): the issued-invoice rows, the "Issue
// invoice" action and the queue's new section fit 360x640 at 200 % text in
// light and dark with no overflow. Behaviour is proven by
// ron_344_offline_issue_test.dart.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_invoice_face.dart';
import 'package:mobile/features/offline/data/offline_issue.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_issue_actions.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

const _small = Size(360, 640);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access() {
  final facts = AccessFacts(
    allowedRoutes: const {'/dashboard', '/accounting/sales-invoice'},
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

OfflineIssuedInvoice _row(
  int id,
  String state, {
  Map<String, Object?>? result,
  String? error,
  String? server,
}) => OfflineIssuedInvoice(
  id: id,
  env: 'test',
  userId: 'u1',
  companyId: 'north',
  branchId: '1',
  operationUuid: 'uuid-$id',
  deviceId: 'dev-test-0001',
  blockId: 7,
  seriesNumber: 40 + id,
  invoiceNo: '00100000${40 + id}',
  issuedDate: '2026-12-16',
  issuedAtDevice: DateTime.utc(2026, 12, 15, 17, id).millisecondsSinceEpoch,
  printedTotalsJson: '{}',
  printJson: jsonEncode({
    'buyer': {'name': 'ACME Trading Corporation of the North'},
    'totals': {'amountDue': '1234567.50'},
  }),
  state: state,
  serverInvoiceId: server,
  resultJson: result == null ? null : jsonEncode(result),
  lastError: error,
);

final _rows = [
  _row(1, 'issued'),
  _row(2, 'syncing'),
  _row(
    3,
    'synced',
    server: '900',
    result: {
      'invoiceId': 900,
      'invoiceNo': '0010000043',
      'status': 'draft',
      'issued': false,
      'totalsMatch': false,
      'mismatches': [
        {
          'field': 'netAmount',
          'lineNo': null,
          'printed': '1234567.50',
          'server': '1234500.00',
        },
      ],
      'reviewRequired': true,
      'reviewReasons': ['totals_mismatch', 'posting_failed'],
      'hasPostingError': true,
      'replayed': false,
    },
  ),
  _row(
    4,
    'synced',
    server: '901',
    result: {
      'invoiceId': 901,
      'invoiceNo': '0010000044',
      'status': 'posted',
      'issued': true,
      'totalsMatch': true,
      'mismatches': <Object?>[],
      'reviewRequired': false,
      'reviewReasons': <Object?>[],
      'hasPostingError': false,
      'replayed': false,
    },
  ),
  _row(5, 'unconfirmed', error: OfflineIssueFailure.unconfirmed.message),
  _row(6, 'refused', error: OfflineIssueFailure.alreadyUsed.message),
];

OfflineDraft _draft(String status) => OfflineDraft(
  id: 9,
  env: 'test',
  userId: 'u1',
  companyId: 'north',
  branchId: '1',
  offReference: 'OFF-20261211-000000009',
  operationUuid: 'uuid-9',
  capturedAtDevice: DateTime.utc(2026, 12, 11, 2).millisecondsSinceEpoch,
  payloadJson: jsonEncode({
    'customerId': 7,
    'lineItems': [
      {'description': 'Coffee', 'quantity': '2', 'unitPrice': '150.00'},
    ],
  }),
  payloadHash: 'hash',
  status: status,
);

OfflineIssueState _state({int available = 5}) => OfflineIssueState(
  access: _access(),
  stock: OfflineNumberStock(available: available, taken: 0, used: 0),
  face: const OfflineInvoiceFace({
    'sellerRegisteredName': 'North Trading Corp',
    'sellerTin': '123-456-789-00123',
  }),
  concreteBranch: true,
);

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  required bool dark,
  OfflineIssueState? state,
}) async {
  tester.view.physicalSize = _small;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final container = ProviderContainer(
    overrides: [
      accessProvider.overrideWith((ref) async => _access()),
      currentWorkspaceProvider.overrideWithValue(_workspace),
      offlineIssueStateProvider.overrideWith((ref) async => state ?? _state()),
      offlineCustomersProvider.overrideWith(
        (ref) async => const [
          OfflineCustomer(id: 7, name: 'Walk-in Customer', walkIn: true),
        ],
      ),
      offlineItemsProvider.overrideWith((ref) async => const []),
      offlineTaxesProvider.overrideWith((ref) async => const OfflineTaxes()),
      offlineBranchesProvider.overrideWith((ref) async => const []),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, app) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: const TextScaler.linear(2)),
          child: app!,
        ),
        home: Scaffold(
          body: ListView(padding: const EdgeInsets.all(16), children: [child]),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  for (final dark in [false, true]) {
    final theme = dark ? 'dark' : 'light';

    testWidgets('issued invoices in every state fit 360x640 at 200 % text, '
        '$theme', (tester) async {
      await _pump(
        tester,
        GroupedListCard(
          children: [for (final row in _rows) OfflineIssuedTile(row: row)],
        ),
        dark: dark,
      );
      expect(tester.takeException(), isNull);
      expect(find.text('0010000041'), findsOneWidget);
      expect(find.text('Issued'), findsOneWidget);
      expect(find.text('Needs review'), findsOneWidget);
      expect(find.text('Refused'), findsOneWidget);
      expect(find.text('Unconfirmed'), findsOneWidget);
      expect(find.text('Synced'), findsOneWidget);
      // No edit, remove or discard on an issued invoice.
      expect(find.textContaining('Remove'), findsNothing);
      expect(find.textContaining('Edit'), findsNothing);
      expect(find.textContaining('Discard'), findsNothing);
      // Needs review is neutral words, and keeps the number as printed.
      expect(find.textContaining('stay as printed'), findsOneWidget);
    });

    testWidgets('the issue action and its reason fit 360x640 at 200 % text, '
        '$theme', (tester) async {
      await _pump(
        tester,
        GroupedListCard(
          children: [
            OfflineDraftTile(draft: _draft('captured')),
            OfflineDraftTile(draft: _draft('failed')),
          ],
        ),
        dark: dark,
      );
      expect(tester.takeException(), isNull);
      expect(find.text(issueInvoiceLabel), findsOneWidget);
      expect(find.text(issueInvoiceHelp), findsOneWidget);
    });

    testWidgets('a failed draft is never offered the action, $theme', (
      tester,
    ) async {
      await _pump(
        tester,
        GroupedListCard(children: [OfflineDraftTile(draft: _draft('failed'))]),
        dark: dark,
      );
      expect(tester.takeException(), isNull);
      expect(find.text(issueInvoiceLabel), findsNothing);
    });

    testWidgets('with no number left the draft stays a draft and says why '
        'calmly, $theme', (tester) async {
      await _pump(
        tester,
        GroupedListCard(
          children: [OfflineDraftTile(draft: _draft('captured'))],
        ),
        dark: dark,
        state: _state(available: 0),
      );
      expect(tester.takeException(), isNull);
      expect(
        find.textContaining('No reserved invoice number is left'),
        findsOneWidget,
      );
      final button = tester.widget<FilledButton>(
        find.ancestor(
          of: find.text(issueInvoiceLabel),
          matching: find.byType(FilledButton),
        ),
      );
      expect(button.onPressed, isNull);
    });

    testWidgets('with the server feature off the row offers nothing, $theme', (
      tester,
    ) async {
      await _pump(
        tester,
        GroupedListCard(
          children: [OfflineDraftTile(draft: _draft('captured'))],
        ),
        dark: dark,
        state: const OfflineIssueState(
          access: null,
          stock: null,
          face: null,
          concreteBranch: true,
        ),
      );
      expect(tester.takeException(), isNull);
      expect(find.text(issueInvoiceLabel), findsNothing);
    });
  }
}
