import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart'
    show PdfPages;
import 'package:mobile/features/offline/data/offline_reconciliation.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'offline_reconciliation_screen.g.dart';

/// The screen's own route (More → Reconciliation).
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

/// Opening the screen with neither key (AC4): the server is still asked, so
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
/// blocks, offline references mapped to server serials, and adjustment
/// notices. It has no reserve, finalize or renumber action.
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
    if (!numbers && !mappings) {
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
      onRefresh: () async {
        ref.invalidate(offlineNumberBlocksProvider);
        ref.invalidate(offlineReconciliationReadProvider);
      },
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: [
          Semantics(
            header: true,
            child: Text(
              'Offline numbers and reconciliation',
              style: theme.textTheme.headlineSmall,
            ),
          ),
          const SizedBox(height: 4),
          Text(_readOnlyNote, style: theme.textTheme.bodyMedium),
          const SizedBox(height: 8),
          Semantics(
            container: true,
            child: Text(
              scope,
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          if (mappings) ..._mappingSections(context, ref),
          if (numbers) ..._blockSection(context, ref),
        ],
      ),
    );
  }

  List<Widget> _mappingSections(BuildContext context, WidgetRef ref) {
    final read = ref.watch(offlineReconciliationReadProvider);
    return [
      const SizedBox(height: 16),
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
            _SectionTitle('Offline invoice mappings', data.mappings.length),
            if (data.mappings.isEmpty)
              const _None('No offline invoices have synced in this scope.'),
            for (final row in data.mappings) _MappingCard(row),
            const SizedBox(height: 16),
            _SectionTitle('Adjustment notices', data.notices.length),
            if (data.notices.isEmpty)
              const _None('No adjustment notices in this scope.'),
            for (final notice in data.notices) _NoticeTile(notice),
          ];
        },
      ),
    ];
  }

  List<Widget> _blockSection(BuildContext context, WidgetRef ref) {
    final read = ref.watch(offlineNumberBlocksProvider);
    return [
      const SizedBox(height: 16),
      _SectionTitleText('Historical reserved number blocks'),
      const Text(
        'Retained as history. New reservations stay closed; the server '
        'assigns each official number when a draft syncs.',
      ),
      const SizedBox(height: 8),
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
          return [for (final block in blocks) _BlockCard(block)];
        },
      ),
    ];
  }
}

class _SectionTitleText extends StatelessWidget {
  const _SectionTitleText(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Text(text, style: Theme.of(context).textTheme.titleMedium),
    ),
  );
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.title, this.count);

  final String title;
  final int count;

  @override
  Widget build(BuildContext context) => _SectionTitleText('$title ($count)');
}

class _None extends StatelessWidget {
  const _None(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 8),
    child: Text(text),
  );
}

/// A label and value read together by a screen reader.
class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value);

  final String label;
  final String? value;

  @override
  Widget build(BuildContext context) {
    final value = this.value;
    if (value == null || value.isEmpty) return const SizedBox.shrink();
    return Semantics(
      container: true,
      label: '$label, $value',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: Text(label)),
            const SizedBox(width: 12),
            Flexible(child: Text(value, textAlign: TextAlign.end)),
          ],
        ),
      ),
    );
  }
}

class _MappingCard extends StatelessWidget {
  const _MappingCard(this.row);

  final OfflineMapping row;

  @override
  Widget build(BuildContext context) {
    final serial = row.finalNumber ?? row.invoiceNo;
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _Fact('Offline reference', row.provisionalNumber),
            _Fact('Server serial', serial ?? 'Not assigned yet'),
            _Fact('Status', row.status),
            _Fact('Captured on device', _when(row.offlineCreatedAt)),
            _Fact('Received by server', _when(row.syncedAt)),
            _Fact('Device', row.deviceId),
            if (row.renumberedAt != null)
              _Fact('Serial changed', _when(row.renumberedAt)),
            _Fact('Reason', row.reason),
          ],
        ),
      ),
    );
  }
}

class _NoticeTile extends StatelessWidget {
  const _NoticeTile(this.notice);

  final OfflineSyncNotice notice;

  @override
  Widget build(BuildContext context) => Card(
    margin: const EdgeInsets.only(bottom: 8),
    child: ListTile(
      title: Text(notice.documentNo),
      subtitle: Text(
        '${notice.provisionalNumber} → ${notice.finalNumber ?? '—'}\n'
        '${notice.outcome} · ${_when(notice.syncedAt)}',
      ),
      isThreeLine: true,
      trailing: const Icon(Icons.chevron_right),
      onTap: () => context.go('$reconciliationPath/notices/${notice.id}'),
    ),
  );
}

class _BlockCard extends StatelessWidget {
  const _BlockCard(this.block);

  final OfflineNumberBlock block;

  @override
  Widget build(BuildContext context) => Card(
    margin: const EdgeInsets.only(bottom: 8),
    child: Padding(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _Fact('Block', '#${block.id}'),
          _Fact('Reserved range', '${block.startNo}–${block.endNo}'),
          _Fact('Recorded cursor', '${block.nextNo}'),
          _Fact('Recorded unused', '${block.unused}'),
          _Fact('Branch code', block.branchCode),
          _Fact('Device', block.deviceId),
          _Fact('Document type', block.documentType),
        ],
      ),
    ),
  );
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
          header: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (notice != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Semantics(
                        header: true,
                        child: Text(
                          notice.documentName,
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      ),
                      _Fact('Notice', notice.documentNo),
                      _Fact('Offline reference', notice.provisionalNumber),
                      _Fact('Server serial', notice.finalNumber),
                      _Fact('Reason', notice.reason),
                      _Fact('Outcome', notice.outcome),
                    ],
                  ),
                ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                child: Wrap(
                  alignment: WrapAlignment.end,
                  spacing: 8,
                  children: [
                    TextButton.icon(
                      onPressed: () =>
                          ref.read(pdfPlatformProvider).share(bytes, filename),
                      icon: const Icon(Icons.ios_share),
                      label: const Text('Share or save'),
                    ),
                    TextButton.icon(
                      onPressed: () =>
                          ref.read(pdfPlatformProvider).print(bytes, filename),
                      icon: const Icon(Icons.print_outlined),
                      label: const Text('Print'),
                    ),
                  ],
                ),
              ),
            ],
          ),
          body: PdfPages(bytes: bytes),
        );
      },
    );
  }
}
