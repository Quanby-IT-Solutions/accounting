import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/data/local_archive_checks.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/identifier_text.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'local_archive_checks_section.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// One page of [workspace]'s checks after [afterInvoiceId], fresh, never
/// cached (`downtime.archive.view`). A cursor belongs to the workspace it came
/// from, so after a switch the old pages ask for nothing (P03).
@Riverpod(retry: _noRetry)
Future<LocalArchiveChecksPage?> localArchiveChecks(
  Ref ref,
  Workspace workspace,
  int? afterInvoiceId,
) async {
  if (ref.watch(currentWorkspaceProvider) != workspace) return null;
  final access = await ref.watch(accessProvider.future);
  if (access == null) return null;
  if (!access.can(Capability.downtimeArchiveView)) return null;
  return ref.watch(localArchiveChecksRepositoryProvider).page(afterInvoiceId);
}

/// Issued invoices checked against their saved archives (RON-365): the local
/// half of the web's diagnostics. Read-only, with nothing to repair.
class LocalArchiveChecksSection extends ConsumerStatefulWidget {
  const LocalArchiveChecksSection({super.key});

  @override
  ConsumerState<LocalArchiveChecksSection> createState() =>
      _LocalArchiveChecksSectionState();
}

class _LocalArchiveChecksSectionState
    extends ConsumerState<LocalArchiveChecksSection> {
  /// How many pages the user asked for. Each cursor comes from the page
  /// before it, so a refresh never leaves a gap between pages.
  int _pages = 1;

  @override
  Widget build(BuildContext context) {
    ref.listen(currentWorkspaceProvider, (_, _) => setState(() => _pages = 1));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const OfflineSectionTitle('Local invoice checks'),
        ..._content(),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s4,
            AppSpacing.s8,
            AppSpacing.s4,
            0,
          ),
          child: Text(
            'Read-only checks of issued invoices against their saved '
            'archives, for human review. They don’t cover retained '
            'certification records.',
            style: AppTypography.helper(Theme.of(context)),
          ),
        ),
      ],
    );
  }

  List<Widget> _content() {
    final rows = <LocalArchiveCheck>[];
    var footer = ListFooterState.none;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (workspace == null) return const [StateView(ViewState.loading)];
    int? after;
    for (var page = 0; page < _pages; page++) {
      final provider = localArchiveChecksProvider(workspace, after);
      final read = ref.watch(provider);
      if (read.isLoading || (!read.hasError && read.value == null)) {
        if (page == 0) return const [StateView(ViewState.loading)];
        footer = ListFooterState.loading;
        break;
      }
      if (read.hasError) {
        void retry() => ref.invalidate(provider);
        if (page == 0) return [_firstPageError(read.error, retry)];
        return [
          _card(rows),
          ListFooter(state: ListFooterState.error, onRetry: retry),
        ];
      }
      rows.addAll(read.requireValue!.rows);
      after = read.requireValue!.nextAfterInvoiceId;
      if (after == null) {
        footer = ListFooterState.none;
        break;
      }
      footer = ListFooterState.hasMore;
    }
    if (rows.isEmpty) {
      return const [
        AppEmptyState(
          kind: EmptyKind.noData,
          message: 'No issued invoices to check in this scope.',
        ),
      ];
    }
    return [
      _card(rows),
      if (footer != ListFooterState.none)
        ListFooter(
          state: footer,
          loadMoreLabel: 'Load more checks',
          onLoadMore: () => setState(() => _pages++),
        ),
    ];
  }

  Widget _firstPageError(Object? error, VoidCallback retry) {
    final state = viewStateForError(error);
    return StateView(
      state,
      message: switch (state) {
        ViewState.denied =>
          'Your account can’t view the local invoice checks here.',
        ViewState.offline => null,
        // The web's words: a failed read is never an all-clear.
        _ =>
          'Evidence checks could not be loaded. No reconciliation result is '
              'available.',
      },
      onRetry: retry,
    );
  }

  Widget _card(List<LocalArchiveCheck> rows) =>
      GroupedListCard(children: [for (final row in rows) _CheckRow(row)]);
}

/// One invoice: its number and status, then what the server found.
class _CheckRow extends StatelessWidget {
  const _CheckRow(this.row);

  final LocalArchiveCheck row;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final invoiceNo = row.invoiceNo;
    final number = invoiceNo == null || invoiceNo.isEmpty
        ? 'Source invoice #${row.invoiceId}'
        : invoiceNo;
    final title = Semantics(
      container: true,
      label: 'Invoice, $number',
      excludeSemantics: true,
      // Whole on one line: scaled down, never broken or cut (UIUX-P5).
      child: IdentifierText(number, style: AppTypography.rowTitle(theme)),
    );
    final pill = StatusPill(row.invoiceStatus);
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (stacked) ...[
            title,
            const SizedBox(height: AppSpacing.s8),
            pill,
          ] else
            Row(
              children: [
                Expanded(child: title),
                const SizedBox(width: AppSpacing.s12),
                pill,
              ],
            ),
          if (row.issues.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s8),
              child: Text(
                'No discrepancy identified by these checks.',
                style: AppTypography.helper(theme),
              ),
            ),
          for (final issue in row.issues)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s8),
              child: OfflineNote(
                localArchiveIssueText(issue),
                icon: Icons.error_outline,
                tone: OfflineTone.caution,
              ),
            ),
        ],
      ),
    );
  }
}
