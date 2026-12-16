import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart'
    show PdfPages;
import 'package:mobile/features/offline/data/manual_invoice_history.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:mobile/core/theme/brand_colors.dart';

part 'manual_invoice_history_screen.g.dart';

/// The history's own route (Invoices → Downtime Records).
const manualHistoryPath = '/more/downtime-records';

/// The label on every source-record copy (AC3).
const paperCopyLabel = 'COPY – NOT AN ORIGINAL SCAN';

/// What every record says: the paper original stays authoritative.
const _readOnlyNote =
    'Read-only record. The paper original stays authoritative. Nothing here '
    'issues an electronic invoice, posts, credits or shares with a buyer.';

/// No automatic retry: a refused or failed read shows its state and Retry.
Duration? _noRetry(int retryCount, Object error) => null;

/// The clock "this month" is taken from (tests move it).
@riverpod
DateTime Function() manualHistoryClock(Ref ref) => DateTime.now;

/// A history period (Manila calendar dates).
class ManualHistoryPeriod {
  const ManualHistoryPeriod(this.from, this.to);

  final BusinessDate from;
  final BusinessDate to;
}

/// The period for the current workspace; a new workspace starts again from
/// this month in Manila.
@riverpod
class ManualHistoryFilters extends _$ManualHistoryFilters {
  @override
  ManualHistoryPeriod build() {
    ref.watch(currentWorkspaceProvider);
    final today = BusinessDate.todayInManila(
      ref.read(manualHistoryClockProvider)(),
    );
    return ManualHistoryPeriod(today.startOfMonth, today);
  }

  /// Applies a period, or returns why it cannot be asked for (never sent).
  String? setPeriod(BusinessDate from, BusinessDate to) {
    final error = reportPeriodError(from, to);
    if (error == null) state = ManualHistoryPeriod(from, to);
    return error;
  }
}

/// The history of the period, fresh from the server, never cached. Legacy
/// rows come for the workspace branch; the paper register only in All
/// branches, because it has no verified branch (M25).
@Riverpod(retry: _noRetry)
Future<ManualInvoiceHistory?> manualInvoiceHistory(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null || access == null) return null;
  if (!access.can(Capability.downtimeManualView)) return null;
  final period = ref.watch(manualHistoryFiltersProvider);
  final repository = ref.watch(manualInvoiceHistoryRepositoryProvider);
  final allBranches = workspace.branchId == null;
  final legacy = await repository.legacy(period.from, period.to);
  final paper = allBranches
      ? await repository.paperRegister(period.from, period.to)
      : const <ManualInvoiceRecord>[];
  return ManualInvoiceHistory(
    legacy: legacy,
    paperRegister: paper,
    paperInScope: allBranches,
  );
}

/// Opening the history without `downtime.manual.view` (AC4): the server is
/// still asked, so it decides and audits; the app shows only denied.
@Riverpod(retry: _noRetry)
Future<void> manualHistoryDeniedProbe(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return;
  final today = BusinessDate.todayInManila(
    ref.read(manualHistoryClockProvider)(),
  );
  try {
    await ref
        .read(manualInvoiceHistoryRepositoryProvider)
        .legacy(today.startOfMonth, today);
  } catch (_) {
    // Refused (403, audited by the server) or failed: denied either way.
  }
}

/// A paper register record's source-record copy, as the server rendered it.
/// Never cached; rebuilt (and so dropped) on a workspace change.
@Riverpod(retry: _noRetry)
Future<Uint8List> paperSourceCopy(Ref ref, int id) async {
  ref.watch(currentWorkspaceProvider);
  return ref.read(manualInvoiceHistoryRepositoryProvider).paperCopy(id);
}

/// The history as a printable PDF made on the phone from the rows shown.
/// Amounts are the server's strings, digit for digit (P05).
Future<Uint8List> manualHistoryPdf({
  required ManualInvoiceHistory history,
  required ManualHistoryPeriod period,
  required String companyName,
  required String scope,
}) {
  String money(String? value) =>
      value == null ? '' : formatMoney(value, symbol: 'PHP ');
  String date(ManualInvoiceRecord r) => r.date?.toIso() ?? r.dateLabel;
  final doc = pw.Document(title: 'Manual invoice history');
  pw.Widget table(String title, List<ManualInvoiceRecord> rows) => pw.Column(
    crossAxisAlignment: pw.CrossAxisAlignment.start,
    children: [
      pw.SizedBox(height: 12),
      pw.Text(title, style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
      pw.SizedBox(height: 4),
      if (rows.isEmpty)
        pw.Text('None in this period.')
      else
        pw.TableHelper.fromTextArray(
          headers: ['Date', 'Paper serial', 'Reference', 'Status', 'Total'],
          data: [
            for (final r in rows)
              [date(r), r.serial, r.invoiceNo ?? '', r.status, money(r.total)],
          ],
          cellAlignments: {4: pw.Alignment.centerRight},
          cellStyle: const pw.TextStyle(fontSize: 9),
          headerStyle: pw.TextStyle(
            fontSize: 9,
            fontWeight: pw.FontWeight.bold,
          ),
        ),
    ],
  );
  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      build: (context) => [
        pw.Text(
          'Manual invoice history',
          style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold),
        ),
        pw.Text(companyName),
        pw.Text(
          'Period: ${period.from.toIso()} to ${period.to.toIso()} '
          '(Philippine dates). $scope',
        ),
        pw.SizedBox(height: 4),
        pw.Text(
          'Read-only history printed from the app. It is not an invoice and '
          'not an original scan; the paper originals stay authoritative.',
          style: const pw.TextStyle(fontSize: 9),
        ),
        if (history.paperInScope)
          table('Paper register', history.paperRegister),
        table('Legacy manual invoices', history.legacy),
      ],
    ),
  );
  return doc.save();
}

/// Manual invoices recorded during downtime (OFF-5, M25): a read-only history
/// with a period filter and print. It never offers issue, post, credit or
/// buyer-link actions.
class ManualInvoiceHistoryScreen extends ConsumerStatefulWidget {
  const ManualInvoiceHistoryScreen({super.key});

  @override
  ConsumerState<ManualInvoiceHistoryScreen> createState() =>
      _ManualInvoiceHistoryScreenState();
}

class _ManualInvoiceHistoryScreenState
    extends ConsumerState<ManualInvoiceHistoryScreen> {
  String? _periodError;
  bool _printing = false;

  Future<void> _pickPeriod(ManualHistoryPeriod current) async {
    final today = BusinessDate.todayInManila(
      ref.read(manualHistoryClockProvider)(),
    );
    final picked = await showDateRangePicker(
      context: context,
      initialEntryMode: DatePickerEntryMode.calendar,
      firstDate: DateTime.utc(2000),
      lastDate: today.toUtcMidnight(),
      initialDateRange: DateTimeRange(
        start: current.from.toUtcMidnight(),
        end: current.to.toUtcMidnight(),
      ),
      helpText: 'History period (Philippine dates)',
      saveText: 'Apply',
      confirmText: 'Apply',
    );
    if (picked == null || !mounted) return;
    applyPeriod(
      BusinessDate.fromPicked(picked.start),
      BusinessDate.fromPicked(picked.end),
    );
  }

  /// Applies a period, or shows why it cannot be asked for.
  @visibleForTesting
  void applyPeriod(BusinessDate from, BusinessDate to) {
    setState(
      () => _periodError = ref
          .read(manualHistoryFiltersProvider.notifier)
          .setPeriod(from, to),
    );
  }

  Future<void> _print(
    ManualInvoiceHistory history,
    ManualHistoryPeriod period,
    String companyName,
    String scope,
  ) async {
    setState(() => _printing = true);
    try {
      final bytes = await manualHistoryPdf(
        history: history,
        period: period,
        companyName: companyName,
        scope: scope,
      );
      await ref
          .read(pdfPlatformProvider)
          .print(
            bytes,
            'manual-invoice-history-${period.from.toIso()}-${period.to.toIso()}',
          );
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('The history could not be printed.')),
        );
      }
    } finally {
      if (mounted) setState(() => _printing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.downtimeManualView)) {
      ref.watch(manualHistoryDeniedProbeProvider);
      return const StateView(
        ViewState.denied,
        message: 'Your account can’t view manual invoice history here.',
      );
    }
    final theme = Theme.of(context);
    final period = ref.watch(manualHistoryFiltersProvider);
    final history = ref.watch(manualInvoiceHistoryProvider);
    final loaded = history.value;
    final allBranches = workspace.branchId == null;
    final scope = allBranches
        ? 'All branches: legacy manual invoices of every branch and the '
              'company’s paper register.'
        : 'This branch’s legacy manual invoices. Paper register records have '
              'no verified branch: review them, and their copies, from All '
              'branches.';
    final periodText = '${period.from.label} – ${period.to.label}';

    final report = access.can(Capability.downtimeReportView);
    return RefreshIndicator(
      color: BrandColors.accentInk(Theme.of(context).colorScheme),
      onRefresh: () => ref.refresh(manualInvoiceHistoryProvider.future),
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          // One compact block: the period, then what can be done with it.
          Material(
            color: AppSurfaces.cardFill(theme.colorScheme),
            shape: AppSurfaces.cardShape(theme.colorScheme),
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  OfflinePeriodField(
                    label: 'History period (Philippine dates)',
                    semanticsName: 'History period',
                    value: periodText,
                    errorText: _periodError,
                    onTap: () => _pickPeriod(period),
                  ),
                  const SizedBox(height: AppSpacing.s12),
                  Wrap(
                    spacing: AppSpacing.s8,
                    runSpacing: AppSpacing.s8,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(48, AppSizes.controlSmall),
                        ),
                        onPressed: loaded == null || loaded.isEmpty || _printing
                            ? null
                            : () => _print(
                                loaded,
                                period,
                                workspace.companyName,
                                allBranches ? 'All branches.' : 'One branch.',
                              ),
                        icon: const Icon(Icons.print_outlined),
                        label: const Text('Print'),
                      ),
                      if (report)
                        TextButton.icon(
                          style: TextButton.styleFrom(
                            minimumSize: const Size(48, AppSizes.controlSmall),
                          ),
                          onPressed: () => context.go('/more/downtime-report'),
                          icon: const Icon(Icons.summarize_outlined),
                          label: const Text('Open the Downtime Report'),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.s12),
          OfflineNote(scope, icon: Icons.account_tree_outlined),
          const SizedBox(height: AppSpacing.s24),
          ...history.when(
            skipLoadingOnRefresh: false,
            loading: () => [const StateView(ViewState.loading)],
            error: (error, _) => [
              StateView(
                viewStateForError(error),
                onRetry: () => ref.invalidate(manualInvoiceHistoryProvider),
              ),
            ],
            data: (data) {
              if (data == null) return [const StateView(ViewState.loading)];
              if (data.isEmpty) {
                return [
                  const AppEmptyState(
                    kind: EmptyKind.noData,
                    message: 'No manual invoices are recorded for this period.',
                  ),
                ];
              }
              Widget records(List<ManualInvoiceRecord> rows, String none) =>
                  rows.isEmpty
                  ? AppEmptyState(kind: EmptyKind.noData, message: none)
                  : OfflineChunkedCard<ManualInvoiceRecord>(
                      items: rows,
                      resetKey: '${period.from} ${period.to}',
                      rowBuilder: _RecordTile.new,
                    );
              return [
                if (data.paperInScope) ...[
                  OfflineSectionTitle(
                    'Paper register (${data.paperRegister.length})',
                  ),
                  records(
                    data.paperRegister,
                    'No paper register records in this period.',
                  ),
                  const SizedBox(height: AppSpacing.s24),
                ],
                OfflineSectionTitle(
                  'Legacy manual invoices (${data.legacy.length})',
                ),
                records(
                  data.legacy,
                  'No legacy manual invoices in this period.',
                ),
              ];
            },
          ),
          // What the list is, under it (UIUX-P5 rule 1).
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s4,
              AppSpacing.s16,
              AppSpacing.s4,
              0,
            ),
            child: Text(
              'Paper invoices recorded during downtime. Read-only: the paper '
              'original stays authoritative.',
              style: AppTypography.helper(theme),
            ),
          ),
        ],
      ),
    );
  }
}

class _RecordTile extends StatelessWidget {
  const _RecordTile(this.record);

  final ManualInvoiceRecord record;

  @override
  Widget build(BuildContext context) {
    final identity = record.kind == ManualRecordKind.paperRegister
        ? 'Paper register record #${record.id}'
        : 'Legacy manual invoice'
              '${record.invoiceNo == null ? '' : ', ${record.invoiceNo}'}';
    return EntityRowTile(
      icon: record.kind == ManualRecordKind.paperRegister
          ? Icons.receipt_long_outlined
          : Icons.history_edu_outlined,
      title: record.serial,
      subtitle: identity,
      thirdLine: '${record.dateLabel} · ${record.status}',
      amount: record.total,
      onTap: () => context.go('$manualHistoryPath/${record.key}'),
    );
  }
}

/// One record (AC2): its facts only. No issue, post, credit or buyer-link
/// action exists here; a paper register record offers its source-record copy
/// in All branches (AC3).
class ManualInvoiceDetailScreen extends ConsumerWidget {
  const ManualInvoiceDetailScreen({super.key, required this.recordKey});

  final String recordKey;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.downtimeManualView)) {
      return const StateView(ViewState.denied);
    }
    final history = ref.watch(manualInvoiceHistoryProvider);
    return history.when(
      loading: () => const StateView(ViewState.loading),
      error: (error, _) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(manualInvoiceHistoryProvider),
      ),
      data: (data) {
        final record = data?.find(recordKey);
        if (data == null) return const StateView(ViewState.loading);
        if (record == null) {
          return const StateView(
            ViewState.empty,
            title: 'Record not shown',
            message:
                'This record isn’t in the selected period or the current '
                'workspace.',
          );
        }
        return _RecordFacts(record, allBranches: workspace.branchId == null);
      },
    );
  }
}

class _RecordFacts extends StatelessWidget {
  const _RecordFacts(this.record, {required this.allBranches});

  final ManualInvoiceRecord record;
  final bool allBranches;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final paper = record.kind == ManualRecordKind.paperRegister;
    String? money(String? value) => value == null ? null : formatMoney(value);
    return ActionFooterLayout(
      actions: [
        // The one thing to do with a paper record: open its copy.
        if (paper && allBranches)
          FilledButton.icon(
            style: FilledButton.styleFrom(
              minimumSize: const Size(48, AppSizes.control),
            ),
            onPressed: () =>
                context.go('$manualHistoryPath/${record.key}/copy'),
            icon: const Icon(Icons.picture_as_pdf_outlined),
            label: const Text('Open source-record copy'),
          ),
      ],
      builder: (context, inline) => ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Semantics(
            header: true,
            child: Text(
              record.serial,
              style: AppTypography.subScreenTitle(
                theme,
              ).copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
            ),
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(
            paper ? 'Paper register record #${record.id}' : record.kind.label,
            style: AppTypography.helper(theme),
          ),
          const SizedBox(height: AppSpacing.s16),
          SummaryHeader(
            label: paper ? 'Total on paper' : 'Net amount',
            amount: record.total,
            status: record.status,
            statusTone: StatusTone.neutral,
            caption: record.dateLabel,
          ),
          const SizedBox(height: AppSpacing.s24),
          OfflineSectionTitle(paper ? 'Paper facts' : 'Recorded facts'),
          OfflineFactsCard(
            paper
                ? [
                    ('Booklet serial', record.serial),
                    (
                      record.date != null
                          ? 'Date printed on paper'
                          : 'Time on paper',
                      record.dateLabel,
                    ),
                    ('Customer', record.customerName),
                    ('Customer TIN', record.customerTin),
                    ('VATable', money(record.vatable)),
                    ('VAT', money(record.vat)),
                    ('Exempt', money(record.exempt)),
                    ('Zero-rated', money(record.zeroRated)),
                    ('Total', money(record.total)),
                    ('Register status', record.status),
                    ('Recorded by', record.recordedBy),
                    (
                      'Recorded',
                      record.recordedAt == null
                          ? null
                          : '${formatManilaInstant(record.recordedAt!)} '
                                '(Manila)',
                    ),
                  ]
                : [
                    ('Manual serial', record.serial),
                    ('Recorded invoice reference', record.invoiceNo),
                    ('Date', record.dateLabel),
                    (
                      'Downtime',
                      record.downtimeFrom == null && record.downtimeTo == null
                          ? null
                          // The server's strings as they are (a test pins
                          // them), not reformatted.
                          : '${record.downtimeFrom ?? '?'} to '
                                '${record.downtimeTo ?? '?'}',
                    ),
                    ('Reason', record.downtimeReason),
                    ('Status', record.status),
                    ('Gross', money(record.grossAmount)),
                    ('Net', money(record.total)),
                  ],
          ),
          const SizedBox(height: AppSpacing.s16),
          const OfflineNote(_readOnlyNote, icon: Icons.lock_outline),
          if (paper && !allBranches) ...[
            const SizedBox(height: AppSpacing.s12),
            const OfflineNote(
              'Its source-record copy is available only from All branches: '
              'this record has no verified branch.',
            ),
          ],
          ...inline,
        ],
      ),
    );
  }
}

/// "Copy, not an original scan": one banner with the persistent label pill,
/// on the caution wash so it is the first thing seen above the pages.
class _CopyBanner extends StatelessWidget {
  const _CopyBanner();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final (wash, ink) = BrandColors.status(colors, StatusHue.caution);
    return Material(
      color: wash,
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s12,
        ),
        child: Column(
          children: [
            DecoratedBox(
              decoration: BoxDecoration(
                color: colors.surface,
                borderRadius: BorderRadius.circular(AppRadii.circle),
                border: Border.all(color: ink),
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.s12,
                  vertical: AppSpacing.s4,
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.content_copy, size: 16, color: colors.onSurface),
                    const SizedBox(width: AppSpacing.s8),
                    Flexible(
                      child: Text(
                        paperCopyLabel,
                        textAlign: TextAlign.center,
                        style: theme.textTheme.titleSmall?.copyWith(
                          color: colors.onSurface,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.s8),
            Text(
              'Generated from the saved paper facts. The paper original '
              'stays authoritative.',
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium?.copyWith(color: ink),
            ),
          ],
        ),
      ),
    );
  }
}

/// The source-record PDF copy of a paper register record (AC3): the server's
/// bytes, labelled as a copy, never an original scan; print and share.
class PaperSourceCopyScreen extends ConsumerWidget {
  const PaperSourceCopyScreen({super.key, required this.recordId});

  final int recordId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final workspace = ref.watch(currentWorkspaceProvider);
    if (workspace == null) return const StateView(ViewState.loading);
    final copy = ref.watch(paperSourceCopyProvider(recordId));
    final filename = 'paper-source-record-$recordId-copy.pdf';
    return copy.when(
      loading: () => const StateView(ViewState.loading),
      error: (error, _) {
        void retry() => ref.invalidate(paperSourceCopyProvider(recordId));
        if (error is DioException && error.response?.statusCode == 403) {
          return StateView(
            ViewState.denied,
            message: workspace.branchId == null
                ? 'Your account can’t open this source-record copy.'
                : 'Source-record copies are available only from All '
                      'branches. This record has no verified branch.',
          );
        }
        if (error is DioException && error.response?.statusCode == 404) {
          return const StateView(
            ViewState.empty,
            title: 'Record not found',
            message: 'This paper record isn’t in this company.',
          );
        }
        return StateView(viewStateForError(error), onRetry: retry);
      },
      data: (bytes) => CappedHeader(
        // The one information banner: what this PDF is, with its pill.
        header: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              container: true,
              label:
                  'Copy, not an original scan. Generated from the saved paper '
                  'facts; the paper original stays authoritative.',
              excludeSemantics: true,
              child: const _CopyBanner(),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.s16,
                vertical: AppSpacing.s12,
              ),
              child: OfflinePdfActions(
                onShare: () =>
                    ref.read(pdfPlatformProvider).share(bytes, filename),
                onPrint: () =>
                    ref.read(pdfPlatformProvider).print(bytes, filename),
              ),
            ),
            // OFF-10: the web's "Copy authenticated link", once the server
            // has shown this account the copy. Hidden without a web host.
            if (paperCopyLink(ref.watch(appLinkHostsProvider), recordId)
                case final link?)
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.s16,
                  0,
                  AppSpacing.s16,
                  AppSpacing.s12,
                ),
                child: Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, AppSizes.controlSmall),
                    ),
                    onPressed: () => copyPaperCopyLink(context, link),
                    icon: const Icon(Icons.link),
                    label: const Text('Copy authenticated link'),
                  ),
                ),
              ),
          ],
        ),
        body: PdfPages(bytes: bytes),
      ),
    );
  }
}

/// OFF-10: the web address of a paper record's source-record copy, as the
/// web builds it (`${origin}/api/v1/einvoice/downtime-paper-invoices/{id}/copy`
/// on the downtime report): the first app link host (`APP_LINK_HOSTS`, the
/// web host, as for the staff QR and the legal pages). Null when no host is
/// configured or [recordId] is not a record ID. Opening it needs a web
/// sign-in with access to the record; it grants nothing.
Uri? paperCopyLink(Set<String> hosts, int recordId) =>
    hosts.isEmpty || recordId <= 0
    ? null
    : Uri.https(
        hosts.first,
        '/api/v1/einvoice/downtime-paper-invoices/$recordId/copy',
      );

/// What the copy confirms, in the web's words. The link itself is never
/// shown in a message or logged (P14).
const paperCopyLinkCopied =
    'Authenticated link copied. The recipient must sign in and have access to '
    'this paper record.';

/// Copies [link] to the clipboard and says so.
Future<void> copyPaperCopyLink(BuildContext context, Uri link) async {
  final messenger = ScaffoldMessenger.maybeOf(context);
  var copied = true;
  try {
    await Clipboard.setData(ClipboardData(text: link.toString()));
  } catch (_) {
    copied = false;
  }
  messenger?.showSnackBar(
    SnackBar(
      behavior: SnackBarBehavior.floating,
      content: Text(
        copied
            ? paperCopyLinkCopied
            : 'Clipboard access was unavailable. Nothing was copied.',
      ),
    ),
  );
}
