// UIUX-P5, area G: the rebuilt offline, downtime and buyer-view layouts.
// Each has its main elements, and fits 360x640 at 200 % text in light and
// dark with no overflow. Behaviour is proven by each screen's own tests.
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/delivery/data/public_buyer_invoice.dart';
import 'package:mobile/features/delivery/presentation/public_buyer_invoice_screen.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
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
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/shared/widgets/display/quick_action.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

const _token = 'abcdefghijklmnopqrstuvwxyz012345';
const _small = Size(360, 640);

Access _access({bool readOnly = false}) {
  final facts = AccessFacts(
    allowedRoutes: const {'/dashboard', '/accounting/sales-invoice'},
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

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

OfflineDraft _draft(
  int id,
  String status, {
  String? record,
  String? serial,
  String? error,
}) => OfflineDraft(
  id: id,
  env: 'test',
  userId: 'u1',
  companyId: 'north',
  branchId: '1',
  offReference: 'OFF-20261211-0000000$id',
  operationUuid: 'uuid-$id',
  capturedAtDevice: DateTime.utc(2026, 12, 11, 2, id).millisecondsSinceEpoch,
  payloadJson: jsonEncode({
    'customerId': 7,
    'lineItems': [
      {'description': 'Coffee', 'quantity': '2', 'unitPrice': '150.00'},
    ],
  }),
  payloadHash: 'hash-$id',
  status: status,
  serverRecordId: record,
  serverSerial: serial,
  lastError: error,
);

final _drafts = [
  _draft(1, 'captured'),
  _draft(2, 'pending'),
  _draft(3, 'synced', record: '41', serial: 'R-41'),
  _draft(4, 'failed', error: 'The server refused this draft.'),
  _draft(5, 'unconfirmed', error: 'No answer from the server yet.'),
];

final _lease = PreparedSnapshot(
  id: 1,
  env: 'test',
  userId: 'u1',
  companyId: 'north',
  branchId: '1',
  revision: 3,
  leaseExpiresAt: DateTime.utc(2026, 12, 12, 2),
  snapshotJson: jsonEncode({'name': 'Branch One Staff'}),
);

const _paper = ManualInvoiceRecord(
  kind: ManualRecordKind.paperRegister,
  id: 7,
  serial: 'PB-0007',
  status: 'recorded',
  total: '1234567.50',
  date: null,
);

final _report = DowntimeReport(
  rows: [
    DowntimeReportRow(
      id: 'offline:1',
      source: DowntimeSource.offline,
      provisionalNumber: 'OFF-20261210-0007',
      finalNumber: '000123',
      created: '2026-12-10T02:15:00.000Z',
      syncedAt: DateTime.utc(2026, 12, 10, 3),
      deviceId: 'device-a',
      issuedBy: 'Branch One Staff',
      customerName: 'ACME Trading Corporation of the North',
      vatable: '100.00',
      vat: '12.00',
      exempt: '0.00',
      zeroRated: '0.00',
      total: '112.00',
      status: 'posted',
      noticeNumber: 'OSAN-000005',
    ),
    const DowntimeReportRow(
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
    count: 2,
    vatable: '1102392.41',
    vat: '132287.09',
    exempt: '0.00',
    zeroRated: '0.00',
    total: '1234679.50',
  ),
);

final _reconciliation = OfflineReconciliation(
  mappings: [
    OfflineMapping(
      id: 1,
      status: 'synced',
      provisionalNumber: 'OFF-20261210-0007',
      finalNumber: '000123',
      deviceId: 'device-a',
      offlineCreatedAt: DateTime.utc(2026, 12, 10, 2, 15),
      syncedAt: DateTime.utc(2026, 12, 10, 2, 30),
      reason: 'Synced after the connection came back.',
    ),
  ],
  notices: [
    OfflineSyncNotice(
      id: 5,
      documentNo: 'OSAN-000005',
      documentName: 'Offline Sync Adjustment Notice',
      provisionalNumber: 'OFF-20261210-0007',
      finalNumber: '000123',
      reason: 'Serial assigned on sync.',
      deviceId: 'device-a',
      outcome: 'renumbered',
      syncedAt: DateTime.utc(2026, 12, 10, 2, 30),
    ),
  ],
);

const _blocks = [
  OfflineNumberBlock(
    id: 3,
    deviceId: 'device-a',
    branchCode: '00001',
    documentType: 'SI',
    startNo: 100,
    endNo: 149,
    nextNo: 120,
    unused: 30,
  ),
];

class _Pdf extends PdfPlatform {
  @override
  Stream<PdfPageImage> pages(Uint8List bytes) => const Stream.empty();

  @override
  Future<void> print(Uint8List bytes, String name) async {}

  @override
  Future<void> share(Uint8List bytes, String filename) async {}
}

final _pdfBytes = Uint8List.fromList(utf8.encode('%PDF-1.4'));

Future<void> _pump(
  WidgetTester tester,
  Widget screen, {
  Size size = const Size(390, 844),
  double textScale = 1,
  bool dark = false,
  bool scaffold = true,
  bool ready = true,
  bool expiredLink = false,
  Access? access,
  List<OfflineDraft>? drafts,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final container = ProviderContainer(
    overrides: [
      accessProvider.overrideWith((ref) async => access ?? _access()),
      currentWorkspaceProvider.overrideWithValue(_workspace),
      // The seller is set up: issuing actions wait for nothing (WSP-3).
      setupReadinessProvider.overrideWith(
        (ref) async => const SetupReadiness(
          ready: true,
          onboardingFinished: true,
          steps: {},
        ),
      ),
      offlineLeaseProvider.overrideWith(
        (ref) async => LeaseCheck(ready ? _lease : null),
      ),
      offlineCaptureReadyProvider.overrideWithValue(ready),
      offlineCustomersProvider.overrideWith(
        (ref) async => const [
          OfflineCustomer(id: 7, name: 'Walk-in Customer', walkIn: true),
        ],
      ),
      offlineCustomersRefreshProvider.overrideWith((ref) async {}),
      offlineDraftsProvider.overrideWith((ref) async => drafts ?? _drafts),
      downtimeReportProvider.overrideWith((ref) async => _report),
      manualInvoiceHistoryProvider.overrideWith(
        (ref) async => const ManualInvoiceHistory(
          legacy: [],
          paperRegister: [_paper],
          paperInScope: true,
        ),
      ),
      offlineReconciliationReadProvider.overrideWith(
        (ref) async => _reconciliation,
      ),
      offlineNumberBlocksProvider.overrideWith((ref) async => _blocks),
      offlineNoticePdfProvider(5).overrideWith((ref) async => _pdfBytes),
      paperSourceCopyProvider(7).overrideWith((ref) async => _pdfBytes),
      pdfPlatformProvider.overrideWithValue(_Pdf()),
      publicBuyerInvoiceProvider(_token).overrideWith(
        (ref) async => expiredLink
            ? throw const BuyerLinkExpired()
            : PublicBuyerInvoice(
                invoiceNo: 'SI-B001-000000000001',
                expiresAt: DateTime.utc(2026, 12, 18, 2),
              ),
      ),
      publicBuyerPdfProvider(_token).overrideWith(
        (ref) async =>
            PublicBuyerPdf(fileName: 'invoice.pdf', bytes: _pdfBytes),
      ),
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

Destination get _queue =>
    shellDestinations.firstWhere((d) => d.id == 'offline-queue');

/// A button that opens the sign-out drafts dialog (OFF-4).
class _SignOutProbe extends StatelessWidget {
  const _SignOutProbe();

  @override
  Widget build(BuildContext context) => Center(
    child: TextButton(
      onPressed: () => askSignOutDrafts(context, 2),
      child: const Text('Sign out'),
    ),
  );
}

void main() {
  final screens = <String, (Widget Function(), bool)>{
    'offline queue': (() => OfflineQueueScreen(_queue), true),
    'offline preparation': (() => const OfflinePreparationScreen(), true),
    'offline draft editor': (() => const OfflineDraftScreen(), true),
    'reconciliation': (() => const OfflineReconciliationScreen(), true),
    'adjustment notice': (() => const OfflineNoticeScreen(noticeId: 5), true),
    'downtime records': (() => const ManualInvoiceHistoryScreen(), true),
    'downtime record': (
      () => const ManualInvoiceDetailScreen(recordKey: 'paper-7'),
      true,
    ),
    'source-record copy': (
      () => const PaperSourceCopyScreen(recordId: 7),
      true,
    ),
    'downtime report': (() => const DowntimeReportScreen(), true),
    'paper record form': (() => const DowntimePaperRecordScreen(), true),
    'public buyer view': (
      () => const PublicBuyerInvoiceScreen(token: _token),
      false,
    ),
  };

  group('360x640 at 200 % text: no overflow', () {
    for (final entry in screens.entries) {
      for (final dark in [false, true]) {
        testWidgets('${entry.key}, ${dark ? 'dark' : 'light'}', (tester) async {
          await _pump(
            tester,
            entry.value.$1(),
            size: _small,
            textScale: 2,
            dark: dark,
            scaffold: entry.value.$2,
          );
          expect(tester.takeException(), isNull);
        });
      }
    }

    for (final dark in [false, true]) {
      testWidgets('unprepared queue, ${dark ? 'dark' : 'light'}', (
        tester,
      ) async {
        await _pump(
          tester,
          OfflineQueueScreen(_queue),
          size: _small,
          textScale: 2,
          dark: dark,
          ready: false,
        );
        expect(tester.takeException(), isNull);
      });

      testWidgets('expired buyer link, ${dark ? 'dark' : 'light'}', (
        tester,
      ) async {
        await _pump(
          tester,
          const PublicBuyerInvoiceScreen(token: _token),
          size: _small,
          textScale: 2,
          dark: dark,
          scaffold: false,
          expiredLink: true,
        );
        expect(tester.takeException(), isNull);
      });

      testWidgets('sign-out drafts dialog, ${dark ? 'dark' : 'light'}', (
        tester,
      ) async {
        await _pump(
          tester,
          const _SignOutProbe(),
          size: _small,
          textScale: 2,
          dark: dark,
        );
        await tester.tap(find.text('Sign out'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await tester.ensureVisible(find.text('Discard…'));
        await tester.tap(find.text('Discard…'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('Offline Queue', () {
    testWidgets('prepared: one status card with one button, the capture and '
        'sync actions as quick actions, no repeated reason', (tester) async {
      await _pump(tester, OfflineQueueScreen(_queue));
      expect(find.byType(OfflineStatusCard), findsOneWidget);
      expect(find.text('Ready for offline'), findsOneWidget);
      expect(find.textContaining('Philippine time'), findsOneWidget);
      final card = find.byType(OfflineStatusCard);
      expect(
        find.descendant(of: card, matching: find.byType(FilledButton)),
        findsOneWidget,
      );
      expect(
        find.widgetWithText(FilledButton, 'Prepare for offline'),
        findsOneWidget,
      );
      final capture = tester.widget<QuickAction>(
        find.widgetWithText(QuickAction, 'New offline draft'),
      );
      expect(capture.onPressed, isNotNull);
      expect(capture.primary, isTrue);
      // captured, pending and unconfirmed are still to send.
      final sync = tester.widget<QuickAction>(
        find.widgetWithText(QuickAction, 'Sync now (3)'),
      );
      expect(sync.onPressed, isNotNull);
      expect(find.text('Prepare this phone first.'), findsNothing);
    });

    testWidgets('unprepared: says so in words, Prepare is the enabled '
        'button, capture is disabled with its reason once', (tester) async {
      await _pump(tester, OfflineQueueScreen(_queue), ready: false);
      expect(find.text('Not prepared for offline'), findsOneWidget);
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Prepare for offline'),
            )
            .onPressed,
        isNotNull,
      );
      expect(
        tester
            .widget<QuickAction>(
              find.widgetWithText(QuickAction, 'New offline draft'),
            )
            .onPressed,
        isNull,
      );
      expect(find.text('Prepare this phone first.'), findsOneWidget);
    });

    testWidgets('read-only: the reason is said once for both actions', (
      tester,
    ) async {
      await _pump(
        tester,
        OfflineQueueScreen(_queue),
        ready: false,
        access: _access(readOnly: true),
      );
      expect(
        find.text(disabledReason(ActionAvailability.readOnly)!),
        findsOneWidget,
      );
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Prepare for offline'),
            )
            .onPressed,
        isNull,
      );
    });

    testWidgets('drafts are flat rows of one group: reference, status pill '
        'with its word, the permanent tag, and each state\'s action', (
      tester,
    ) async {
      await _pump(
        tester,
        OfflineQueueScreen(_queue),
        size: const Size(390, 3000),
      );
      expect(find.text('Offline drafts'), findsOneWidget);
      expect(
        find.ancestor(
          of: find.byType(OfflineDraftTile),
          matching: find.byType(GroupedListCard),
        ),
        findsNWidgets(_drafts.length),
      );
      expect(find.byType(GroupedListCard), findsOneWidget);
      for (final draft in _drafts) {
        expect(find.text(draft.offReference), findsOneWidget);
      }
      for (final word in ['Waiting', 'Synced', 'Failed', 'Unconfirmed']) {
        expect(
          find.widgetWithText(StatusPill, word),
          // RON-417: a captured draft reads "Waiting" too.
          word == 'Waiting' ? findsNWidgets(2) : findsOneWidget,
        );
      }
      // Never colour alone: every status pill carries an icon.
      for (final pill in tester.widgetList<StatusPill>(
        find.byType(StatusPill),
      )) {
        if (pill.label == draftNotIssued) {
          expect(pill.tone, StatusTone.tag);
        } else {
          expect(statusIconFor(pill.tone!), isNotNull);
        }
      }
      expect(find.text(draftNotIssued), findsNWidgets(_drafts.length));
      expect(find.textContaining('Walk-in Customer · Captured'), findsWidgets);
      expect(find.text('The server refused this draft.'), findsOneWidget);
      expect(
        find.widgetWithText(OutlinedButton, 'Edit as new draft'),
        findsOneWidget,
      );
      expect(
        find.widgetWithText(OutlinedButton, 'Review draft'),
        findsOneWidget,
      );
      // No amount is shown: nothing is priced or summed on the phone.
      expect(find.textContaining('₱'), findsNothing);
    });

    testWidgets('no drafts: the empty state', (tester) async {
      await _pump(tester, OfflineQueueScreen(_queue), drafts: const []);
      expect(find.byType(AppEmptyState), findsOneWidget);
      expect(
        find.text('No offline drafts for this workspace.'),
        findsOneWidget,
      );
    });
  });

  testWidgets('Prepare for offline: status in an icon and words, facts in '
      'hairline groups, the 56 dp action pinned at the bottom', (tester) async {
    await _pump(tester, const OfflinePreparationScreen());
    expect(find.byType(OfflineStatusCard), findsOneWidget);
    expect(find.text('Offline capture is ready.'), findsOneWidget);
    expect(find.bySemanticsLabel(RegExp('^Expires, ')), findsOneWidget);
    expect(
      find.bySemanticsLabel('Works offline, Draft invoices only'),
      findsOneWidget,
    );
    final button = find.widgetWithText(FilledButton, 'Prepare again');
    expect(tester.getSize(button).height, greaterThanOrEqualTo(56));
    expect(
      find.ancestor(of: button, matching: find.byType(StickyActionBar)),
      findsOneWidget,
    );
  });

  testWidgets('Prepare for offline: a refusal reason is one calm note', (
    tester,
  ) async {
    await _pump(
      tester,
      const OfflinePreparationScreen(),
      ready: false,
      access: _access(readOnly: true),
    );
    expect(
      find.widgetWithText(
        OfflineNote,
        disabledReason(ActionAvailability.readOnly)!,
      ),
      findsOneWidget,
    );
    expect(
      tester
          .widget<FilledButton>(
            find.widgetWithText(FilledButton, 'Prepare for offline'),
          )
          .onPressed,
      isNull,
    );
  });

  testWidgets('New offline draft: the not-issued banner, the customer, '
      'lines as one group, Save pinned at 56 dp', (tester) async {
    // RON-405: taller, for the help under the customer.
    await _pump(
      tester,
      const OfflineDraftScreen(),
      size: const Size(390, 1100),
    );
    expect(
      find.widgetWithText(OfflineNote, 'Offline draft – not issued'),
      findsOneWidget,
    );
    // RON-419: the online form's own sections.
    expect(find.byKey(const ValueKey('buyer-name')), findsOneWidget);
    expect(
      find.ancestor(
        of: find.byKey(const ValueKey('line-0-description')),
        matching: find.byType(EditorGroup),
      ),
      findsOneWidget,
    );
    await tester.ensureVisible(find.text('Add line item'));
    await tester.tap(find.text('Add line item'));
    await tester.pump();
    expect(find.byKey(const ValueKey('line-1-description')), findsOne);
    final save = find.widgetWithText(FilledButton, 'Save on this device');
    expect(tester.getSize(save).height, greaterThanOrEqualTo(56));
    expect(
      find.ancestor(of: save, matching: find.byType(StickyActionBar)),
      findsOneWidget,
    );
    // The banner stays above the fields.
    expect(
      tester.getTopLeft(find.text('Offline draft – not issued')).dy,
      lessThan(tester.getTopLeft(find.text('Primary Invoice')).dy),
    );
  });

  testWidgets('Sign-out with unsynced drafts: the count in the title, Keep '
      'filled and first, Discard in error ink, Cancel', (tester) async {
    await _pump(tester, const _SignOutProbe());
    await tester.tap(find.text('Sign out'));
    await tester.pumpAndSettle();
    expect(find.text('2 offline drafts not synced'), findsOneWidget);
    final keep = find.widgetWithText(FilledButton, 'Keep for me');
    final discard = find.widgetWithText(TextButton, 'Discard…');
    final cancel = find.widgetWithText(TextButton, 'Cancel');
    expect(tester.widget<FilledButton>(keep).autofocus, isTrue);
    expect(tester.getSize(keep).height, greaterThanOrEqualTo(56));
    expect(tester.getTopLeft(keep).dy, lessThan(tester.getTopLeft(discard).dy));
    expect(
      tester.getTopLeft(discard).dy,
      lessThan(tester.getTopLeft(cancel).dy),
    );
    final theme = Theme.of(tester.element(discard));
    expect(
      tester.widget<TextButton>(discard).style?.foregroundColor?.resolve({}),
      theme.colorScheme.error,
    );
  });

  testWidgets('Reconciliation: a mapping reads reference → serial with its '
      'status pill; notices are rows with a chevron; blocks are a group', (
    tester,
  ) async {
    await _pump(
      tester,
      const OfflineReconciliationScreen(),
      size: const Size(390, 3000),
    );
    final reference = find.text('OFF-20261210-0007');
    final serial = find.text('000123');
    expect(reference, findsOneWidget);
    expect(serial, findsOneWidget);
    expect(
      tester.getTopLeft(reference).dx,
      lessThan(tester.getTopLeft(serial).dx),
    );
    expect(find.byIcon(Icons.arrow_forward), findsOneWidget);
    for (final text in [reference, serial]) {
      expect(
        tester.widget<Text>(text).style?.fontFeatures,
        contains(const FontFeature.tabularFigures()),
      );
    }
    expect(find.widgetWithText(StatusPill, 'synced'), findsOneWidget);
    expect(find.text('OSAN-000005'), findsOneWidget);
    expect(find.byIcon(Icons.chevron_right), findsOneWidget);
    expect(find.text('100–149'), findsOneWidget);
    expect(find.byType(GroupedListCard), findsNWidgets(3));
  });

  testWidgets('Adjustment notice: facts over the PDF, share and print', (
    tester,
  ) async {
    await _pump(tester, const OfflineNoticeScreen(noticeId: 5));
    expect(find.bySemanticsLabel('Server serial, 000123'), findsOneWidget);
    expect(find.byType(OfflinePdfActions), findsOneWidget);
  });

  testWidgets('Downtime Records: one filter block, flat rows, the amount '
      'as the server sent it', (tester) async {
    await _pump(tester, const ManualInvoiceHistoryScreen());
    expect(find.byType(OfflinePeriodField), findsOneWidget);
    expect(
      find.ancestor(
        of: find.widgetWithText(OutlinedButton, 'Print'),
        matching: find.byType(Material),
      ),
      findsWidgets,
    );
    expect(find.text('Paper register (1)'), findsOneWidget);
    expect(find.text('PB-0007'), findsOneWidget);
    expect(find.text('₱1,234,567.50'), findsOneWidget);
  });

  testWidgets('Downtime record: the figure first, then the facts, the copy '
      'as the one action', (tester) async {
    await _pump(tester, const ManualInvoiceDetailScreen(recordKey: 'paper-7'));
    expect(find.byType(SummaryHeader), findsOneWidget);
    expect(find.bySemanticsLabel('Total, ₱1,234,567.50'), findsOneWidget);
    // A concrete branch: the copy is not offered, with the reason.
    expect(find.text('Open source-record copy'), findsNothing);
    expect(
      find.textContaining('available only from All branches'),
      findsOneWidget,
    );
  });

  testWidgets('Source-record copy: the copy label stays on top', (
    tester,
  ) async {
    await _pump(tester, const PaperSourceCopyScreen(recordId: 7));
    expect(find.text(paperCopyLabel), findsOneWidget);
    expect(
      tester.getTopLeft(find.text(paperCopyLabel)).dy,
      lessThan(tester.getTopLeft(find.text('Share or save')).dy),
    );
  });

  testWidgets('Downtime Report: filter block, two export buttons side by '
      'side, a hairline totals grid, Record paper invoice pinned at the '
      'bottom', (tester) async {
    await _pump(tester, const DowntimeReportScreen());
    expect(find.byType(OfflinePeriodField), findsOneWidget);
    expect(find.text('Apply filter'), findsOneWidget);
    final csv = find.widgetWithText(FilledButton, 'Export CSV');
    final pdf = find.widgetWithText(FilledButton, 'Export PDF');
    expect(tester.getTopLeft(csv).dy, tester.getTopLeft(pdf).dy);
    expect(find.byType(OfflineMetricGrid), findsOneWidget);
    expect(find.text('Totals (2)'), findsOneWidget);
    expect(find.bySemanticsLabel('Total, ₱1,234,679.50'), findsOneWidget);
    final record = find.widgetWithText(FilledButton, 'Record paper invoice');
    expect(tester.getSize(record).height, greaterThanOrEqualTo(56));
    expect(
      find.ancestor(of: record, matching: find.byType(StickyActionBar)),
      findsOneWidget,
    );
    expect(
      find.ancestor(of: record, matching: find.byType(ListView)),
      findsNothing,
    );
  });

  testWidgets('Paper record form: the evidence note first, grouped '
      'sections, a sticky footer', (tester) async {
    await _pump(
      tester,
      const DowntimePaperRecordScreen(),
      size: const Size(390, 3000),
    );
    expect(
      find.widgetWithText(OfflineNote, 'Report-only evidence'),
      findsOneWidget,
    );
    for (final title in ['Booklet', 'Date and time', 'Amounts']) {
      expect(find.widgetWithText(FormSection, title), findsOneWidget);
    }
    expect(
      tester.getTopLeft(find.text('Report-only evidence')).dy,
      lessThan(tester.getTopLeft(find.text('Booklet')).dy),
    );
    expect(find.byType(StickyFormFooter), findsOneWidget);
    expect(
      find.widgetWithText(FilledButton, 'Record paper invoice'),
      findsOneWidget,
    );
  });

  testWidgets('Buyer view: the invoice number, a facts group, the pages, '
      'and Share at 56 dp pinned at the bottom; no staff chrome', (
    tester,
  ) async {
    await _pump(
      tester,
      const PublicBuyerInvoiceScreen(token: _token),
      scaffold: false,
    );
    expect(find.text('Invoice SI-B001-000000000001'), findsOneWidget);
    expect(
      find.bySemanticsLabel('Invoice number, SI-B001-000000000001'),
      findsOneWidget,
    );
    expect(
      find.bySemanticsLabel(RegExp(r'^Link expires, .*Philippine time$')),
      findsOneWidget,
    );
    final share = find.widgetWithText(FilledButton, 'Share or save');
    expect(tester.getSize(share).height, greaterThanOrEqualTo(56));
    expect(
      find.ancestor(of: share, matching: find.byType(StickyActionBar)),
      findsOneWidget,
    );
    expect(find.widgetWithText(OutlinedButton, 'Print'), findsOneWidget);
    expect(find.byType(NavigationBar), findsNothing);
  });

  testWidgets('Buyer view: an expired link is one neutral state, with no '
      'error colour and no invoice', (tester) async {
    await _pump(
      tester,
      const PublicBuyerInvoiceScreen(token: _token),
      scaffold: false,
      expiredLink: true,
    );
    expect(find.text(expiredBuyerLinkMessage), findsOneWidget);
    expect(find.textContaining('SI-B001'), findsNothing);
    expect(find.text('Share or save'), findsNothing);
    final error = Theme.of(
      tester.element(find.byType(StateView)),
    ).colorScheme.error;
    for (final text in tester.widgetList<Text>(
      find.descendant(of: find.byType(StateView), matching: find.byType(Text)),
    )) {
      expect(text.style?.color, isNot(error));
    }
    for (final icon in tester.widgetList<Icon>(
      find.descendant(of: find.byType(StateView), matching: find.byType(Icon)),
    )) {
      expect(icon.color, isNot(error));
    }
  });
}
