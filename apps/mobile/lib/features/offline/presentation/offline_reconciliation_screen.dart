import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:mobile/shared/widgets/display/identifier_text.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart'
    show PdfPages;
import 'package:mobile/features/offline/data/offline_reconciliation.dart';
import 'package:mobile/features/offline/presentation/local_archive_checks_section.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:mobile/core/theme/brand_colors.dart';

part 'offline_reconciliation_screen.g.dart';

/// The screen's own route (Invoices → Reconciliation).
const reconciliationPath = '/more/reconciliation';

/// What the screen says about itself: history only, nothing to act on.
const _readOnlyNote =
    'Read-only history. Serials are shown exactly as the server recorded '
    'them. Nothing here reserves, finalizes or renumbers a number.';

/// No automatic retry: a refused or failed read shows its state and Retry.
Duration? _noRetry(int retryCount, Object error) => null;

/// Historical reserved blocks, fresh, never cached (`downtime.numbers.view`).
@Riverpod(retry: _noRetry)
Future<List<OfflineNumberBlock>?> offlineNumberBlocks(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null || access == null) return null;
  if (!access.can(Capability.downtimeNumbersView)) return null;
  return ref.watch(offlineReconciliationRepositoryProvider).blocks();
}

/// Offline references mapped to server serials and the adjustment notices,
/// fresh, never cached (`downtime.reconciliation.view`). The server limits
/// assigned-branch staff to their branch (OFF-6).
@Riverpod(retry: _noRetry)
Future<OfflineReconciliation?> offlineReconciliationRead(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null || access == null) return null;
  if (!access.can(Capability.downtimeReconciliationView)) return null;
  return ref.watch(offlineReconciliationRepositoryProvider).reconciliation();
}

/// Opening the screen with none of its keys (AC4): the server is still asked, so
/// it decides and audits; the app shows only denied.
@Riverpod(retry: _noRetry)
Future<void> reconciliationDeniedProbe(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return;
  try {
    await ref.read(offlineReconciliationRepositoryProvider).reconciliation();
  } catch (_) {
    // Refused (403, audited by the server) or failed: denied either way.
  }
}

/// A notice PDF as the server rendered it. Never cached; rebuilt (and so
/// dropped) on a workspace change.
@Riverpod(retry: _noRetry)
Future<Uint8List> offlineNoticePdf(Ref ref, int id) async {
  ref.watch(currentWorkspaceProvider);
  return ref.read(offlineReconciliationRepositoryProvider).noticePdf(id);
}

String _when(DateTime? instant) =>
    instant == null ? '—' : '${formatManilaInstant(instant)} (Manila)';

/// Offline numbers and reconciliation (OFF-6, M26): historical reserved
/// blocks, offline references mapped to server serials, adjustment notices,
/// and the local invoice checks (RON-365). It has no reserve, finalize or renumber action.
class OfflineReconciliationScreen extends ConsumerWidget {
  const OfflineReconciliationScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    final numbers = access.can(Capability.downtimeNumbersView);
    final mappings = access.can(Capability.downtimeReconciliationView);
    final archives = access.can(Capability.downtimeArchiveView);
    if (!numbers && !mappings && !archives) {
      ref.watch(reconciliationDeniedProbeProvider);
      return const StateView(
        ViewState.denied,
        message: 'Your account can’t view offline numbers or reconciliation.',
      );
    }
    final theme = Theme.of(context);
    final scope = access.facts.isAdmin
        ? 'Company-wide: offline invoices and notices of every branch.'
        : 'Your assigned branch only: the server returns only its offline '
              'invoices and notices.';
    return RefreshIndicator(
      color: BrandColors.accentInk(Theme.of(context).colorScheme),
      onRefresh: () async {
        ref.invalidate(offlineNumberBlocksProvider);
        ref.invalidate(offlineReconciliationReadProvider);
        ref.invalidate(localArchiveChecksProvider);
      },
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          // Whose records these are, in one line above the rows.
          OfflineNote(scope, icon: Icons.account_tree_outlined),
          if (mappings) ..._mappingSections(context, ref),
          if (numbers) ..._blockSection(context, ref),
          if (archives) ...const [
            SizedBox(height: AppSpacing.s24),
            LocalArchiveChecksSection(),
          ],
          const SizedBox(height: AppSpacing.s24),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s4),
            child: Text(_readOnlyNote, style: AppTypography.helper(theme)),
          ),
        ],
      ),
    );
  }

  List<Widget> _mappingSections(BuildContext context, WidgetRef ref) {
    final read = ref.watch(offlineReconciliationReadProvider);
    return [
      const SizedBox(height: AppSpacing.s24),
      ...read.when(
        skipLoadingOnRefresh: false,
        loading: () => [const StateView(ViewState.loading)],
        error: (error, _) => [
          StateView(
            viewStateForError(error),
            message: viewStateForError(error) == ViewState.denied
                ? 'Your account can’t view offline reconciliation here.'
                : null,
            onRetry: () => ref.invalidate(offlineReconciliationReadProvider),
          ),
        ],
        data: (data) {
          if (data == null) return [const StateView(ViewState.loading)];
          return [
            OfflineSectionTitle(
              'Offline invoice mappings (${data.mappings.length})',
            ),
            if (data.mappings.isEmpty)
              const _None('No offline invoices have synced in this scope.')
            else
              OfflineChunkedCard<OfflineMapping>(
                items: data.mappings,
                rowBuilder: _MappingFacts.new,
              ),
            const SizedBox(height: AppSpacing.s24),
            OfflineSectionTitle('Adjustment notices (${data.notices.length})'),
            if (data.notices.isEmpty)
              const _None('No adjustment notices in this scope.')
            else
              OfflineChunkedCard<OfflineSyncNotice>(
                items: data.notices,
                rowBuilder: _NoticeTile.new,
              ),
          ];
        },
      ),
    ];
  }

  List<Widget> _blockSection(BuildContext context, WidgetRef ref) {
    final read = ref.watch(offlineNumberBlocksProvider);
    return [
      const SizedBox(height: AppSpacing.s24),
      const OfflineSectionTitle('Historical reserved number blocks'),
      ...read.when(
        skipLoadingOnRefresh: false,
        loading: () => [const StateView(ViewState.loading)],
        error: (error, _) => [
          StateView(
            viewStateForError(error),
            onRetry: () => ref.invalidate(offlineNumberBlocksProvider),
          ),
        ],
        data: (blocks) {
          if (blocks == null) return [const StateView(ViewState.loading)];
          if (blocks.isEmpty) {
            return [const _None('No reserved blocks are recorded.')];
          }
          return [
            OfflineChunkedCard<OfflineNumberBlock>(
              items: blocks,
              rowBuilder: _BlockFacts.new,
            ),
          ];
        },
      ),
      // What the group is, under it (UIUX-P5 rule 1).
      Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.s4,
          AppSpacing.s8,
          AppSpacing.s4,
          0,
        ),
        child: Text(
          'Retained as history. New reservations stay closed; the server '
          'assigns each official number when a draft syncs.',
          style: AppTypography.helper(Theme.of(context)),
        ),
      ),
    ];
  }
}

class _None extends StatelessWidget {
  const _None(this.text);

  final String text;

  @override
  Widget build(BuildContext context) =>
      AppEmptyState(kind: EmptyKind.noData, message: text);
}

/// A serial exactly as the server recorded it: tabular figures, read with
/// its label.
class _Serial extends StatelessWidget {
  const _Serial(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    label: '$label, $value',
    excludeSemantics: true,
    // Whole on one line: scaled down, never broken or cut (UIUX-P5).
    child: IdentifierText(
      value,
      style: AppTypography.rowTitle(Theme.of(context)),
    ),
  );
}

/// One mapping as a flat row: "OFF-… → serial" with its status pill, then
/// when it was captured and received, and what else the server recorded.
class _MappingFacts extends StatelessWidget {
  const _MappingFacts(this.row);

  final OfflineMapping row;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final serial = row.finalNumber ?? row.invoiceNo;
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final pill = StatusPill(row.status);
    final reason = row.reason;
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // UIUX-P5: a "from / to" block. The offline reference on
              // the first line, the arrow and the server's serial on the
              // second; neither number is broken or cut.
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    _Serial('Offline reference', row.provisionalNumber ?? '—'),
                    const SizedBox(height: AppSpacing.s4),
                    Row(
                      children: [
                        ExcludeSemantics(
                          child: Icon(
                            Icons.arrow_forward,
                            size: 16,
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                        const SizedBox(width: AppSpacing.s4),
                        Expanded(
                          child: _Serial(
                            'Server serial',
                            serial ?? 'Not assigned yet',
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              if (!stacked) ...[const SizedBox(width: AppSpacing.s12), pill],
            ],
          ),
          if (stacked) ...[const SizedBox(height: AppSpacing.s8), pill],
          const SizedBox(height: AppSpacing.s8),
          OfflineFact('Captured on device', _when(row.offlineCreatedAt)),
          OfflineFact('Received by server', _when(row.syncedAt)),
          OfflineFact('Device', row.deviceId),
          if (row.renumberedAt != null)
            OfflineFact('Serial changed', _when(row.renumberedAt)),
          if (reason != null && reason.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.s4),
            Text(reason, style: AppTypography.helper(theme)),
          ],
          // RON-319: what the web lists under the status.
          for (final review in row.reviewReasons)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s4),
              child: OfflineNote(
                review,
                icon: Icons.error_outline,
                tone: OfflineTone.caution,
              ),
            ),
        ],
      ),
    );
  }
}

class _NoticeTile extends StatelessWidget {
  const _NoticeTile(this.notice);

  final OfflineSyncNotice notice;

  @override
  Widget build(BuildContext context) => EntityRowTile(
    icon: Icons.description_outlined,
    title: notice.documentNo,
    subtitle: '${notice.provisionalNumber} → ${notice.finalNumber ?? '—'}',
    thirdLine: '${notice.outcome} · ${_when(notice.syncedAt)}',
    // The pair of serials stays on one line (UIUX-P5).
    wholeSubtitle: true,
    showChevron: true,
    onTap: () => context.go('$reconciliationPath/notices/${notice.id}'),
  );
}

/// One historical block as a flat row: its number and reserved range, then
/// what the server recorded for it.
class _BlockFacts extends StatelessWidget {
  const _BlockFacts(this.block);

  final OfflineNumberBlock block;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            container: true,
            label:
                'Block #${block.id}, reserved range '
                '${block.startNo}–${block.endNo}',
            excludeSemantics: true,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: AppSpacing.s12,
              runSpacing: AppSpacing.s4,
              children: [
                Text(
                  'Block #${block.id}',
                  style: AppTypography.rowTitle(theme),
                ),
                Text(
                  '${block.startNo}–${block.endNo}',
                  style: AppTypography.moneyRow(theme),
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          OfflineFact('Recorded cursor', '${block.nextNo}'),
          OfflineFact('Recorded unused', '${block.unused}'),
          OfflineFact('Branch code', block.branchCode),
          OfflineFact('Device', block.deviceId),
          OfflineFact('Document type', block.documentType),
        ],
      ),
    );
  }
}

/// One adjustment notice: its facts and the server's PDF. Print and share
/// only; no reserve, finalize or renumber action.
class OfflineNoticeScreen extends ConsumerWidget {
  const OfflineNoticeScreen({super.key, required this.noticeId});

  final int noticeId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    final pdf = ref.watch(offlineNoticePdfProvider(noticeId));
    final notice = ref
        .watch(offlineReconciliationReadProvider)
        .value
        ?.notice(noticeId);
    return pdf.when(
      loading: () => const StateView(ViewState.loading),
      error: (error, _) {
        if (error is DioException && error.response?.statusCode == 404) {
          return const StateView(
            ViewState.empty,
            title: 'Notice not found',
            message: 'This notice isn’t in your company and branch scope.',
          );
        }
        return StateView(
          viewStateForError(error),
          onRetry: () => ref.invalidate(offlineNoticePdfProvider(noticeId)),
        );
      },
      data: (bytes) {
        final filename = '${notice?.documentNo ?? 'notice-$noticeId'}.pdf';
        return CappedHeader(
          header: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (notice != null) ...[
                  OfflineSectionTitle(notice.documentName),
                  OfflineFactsCard([
                    ('Notice', notice.documentNo),
                    ('Offline reference', notice.provisionalNumber),
                    ('Server serial', notice.finalNumber),
                    ('Reason', notice.reason),
                    ('Outcome', notice.outcome),
                  ]),
                  const SizedBox(height: AppSpacing.s12),
                ],
                OfflinePdfActions(
                  onShare: () =>
                      ref.read(pdfPlatformProvider).share(bytes, filename),
                  onPrint: () =>
                      ref.read(pdfPlatformProvider).print(bytes, filename),
                ),
              ],
            ),
          ),
          body: PdfPages(bytes: bytes),
        );
      },
    );
  }
}
