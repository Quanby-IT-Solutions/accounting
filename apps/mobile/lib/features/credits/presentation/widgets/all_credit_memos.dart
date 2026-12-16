import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/credit_memo_summary.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/shared/widgets/cards/count_card_row.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';
import 'package:mobile/shared/widgets/lists/choice_filter_chips.dart';
import 'package:mobile/shared/widgets/lists/chunked_list.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Every credit memo of the workspace, in the Credit Memos tab (RON-379):
/// two summary figures, the status chips, then the memos by month. Read
/// from the register (CRD-8), only once this view is opened; a row opens
/// the memo, beside the list on a wide window.
class AllCreditMemos extends ConsumerStatefulWidget {
  const AllCreditMemos({
    super.key,
    required this.views,
    required this.onRequest,
  });

  /// The tab's segmented control, pinned above the search.
  final Widget views;

  /// Picks an invoice and opens the request form.
  final VoidCallback onRequest;

  @override
  ConsumerState<AllCreditMemos> createState() => _AllCreditMemosState();
}

class _AllCreditMemosState extends ConsumerState<AllCreditMemos> {
  final _search = TextEditingController();
  final _scroll = ScrollController();
  final _chunks = ChunkedList<CreditMemo>();
  String _term = '';
  CreditMemoFilter _filter = CreditMemoFilter.all;

  @override
  void dispose() {
    _search.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _setTerm(String value) {
    setState(() => _term = value.trim());
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  @override
  Widget build(BuildContext context) {
    final register = ref.watch(creditMemoRegisterProvider);
    final memos = register.isLoading ? null : register.value;
    final rows = [
      for (final memo in memos ?? const <CreditMemo>[])
        if (_filter.matches(memo) && creditMemoMatches(memo, _term)) memo,
    ];
    _chunks.update(rows, resetKey: (_term, _filter, memos));
    final narrowed = _term.isNotEmpty || _filter != CreditMemoFilter.all;
    final count = memos == null || memos.isEmpty
        ? null
        : narrowed
        ? '${countNoun(rows.length, 'match', 'matches')} of ${memos.length}'
        : countNoun(memos.length, 'credit memo');

    return ActionFooterLayout(
      actions: [_RequestButton(onPressed: widget.onRequest)],
      builder: (context, inline) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ListFilterBar(
            top: [widget.views],
            search: ListSearchField(
              controller: _search,
              labelText: 'Search credit memos',
              hintText: 'Memo, invoice or customer',
              maxLength: 100,
              onChanged: _setTerm,
              onSubmitted: _setTerm,
              onCleared: () => _setTerm(''),
            ),
            countText: count,
          ),
          Expanded(
            child: RefreshIndicator(
              color: BrandColors.accentInk(Theme.of(context).colorScheme),
              onRefresh: () => ref.refresh(creditMemoRegisterProvider.future),
              child: ListView(
                controller: _scroll,
                physics: const AlwaysScrollableScrollPhysics(),
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: AppLayout.scrollPadding(
                  context,
                  const EdgeInsets.fromLTRB(
                    AppSpacing.s16,
                    AppSpacing.s8,
                    AppSpacing.s16,
                    AppSpacing.s16,
                  ),
                ),
                children: [
                  // Large text or a short screen: the action leads the list.
                  ...inline.reversed,
                  ...register.when(
                    skipLoadingOnRefresh: false,
                    loading: () => const [AppLoadingSkeleton()],
                    error: (error, _) => [
                      if (isCreditRefusal(error))
                        const AppErrorState(ViewState.denied)
                      else
                        AppErrorState(
                          viewStateForError(error),
                          onRetry: () =>
                              ref.invalidate(creditMemoRegisterProvider),
                        ),
                    ],
                    data: (all) => [
                      if (all.isEmpty)
                        const AppEmptyState(
                          kind: EmptyKind.noData,
                          message: 'No credit memos in this workspace.',
                        )
                      else ...[
                        _summary(all),
                        const SizedBox(height: AppSpacing.s8),
                        ChoiceFilterChips<CreditMemoFilter>(
                          value: _filter,
                          options: [
                            for (final filter in CreditMemoFilter.values)
                              (filter, filter.label),
                          ],
                          onChanged: (value) => setState(() => _filter = value),
                        ),
                        if (rows.isEmpty)
                          AppEmptyState(
                            kind: EmptyKind.noMatch,
                            message: 'No credit memos match.',
                            onClearFilters: () {
                              _search.clear();
                              _filter = CreditMemoFilter.all;
                              _setTerm('');
                            },
                          ),
                      ],
                    ],
                  ),
                  for (final (month, group) in memosByMonth(
                    _chunks.visible,
                  )) ...[
                    AppGroupLabel(month),
                    for (final (index, memo) in group.indexed)
                      GroupSlice(
                        first: index == 0,
                        last: index == group.length - 1,
                        child: _MemoRow(memo),
                      ),
                    const SizedBox(height: AppSpacing.s8),
                  ],
                  if (rows.isNotEmpty)
                    ListFooter(
                      state: _chunks.hasMore
                          ? ListFooterState.hasMore
                          : ListFooterState.end,
                      loadMoreLabel: 'Show more credit memos',
                      endText: 'All ${rows.length} shown',
                      onLoadMore: () => setState(_chunks.showMore),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// Over every memo, whatever the search and the chips show.
  Widget _summary(List<CreditMemo> all) {
    final today = BusinessDate.todayInManila(
      ref.watch(dashboardClockProvider)(),
    );
    final summary = CreditMemoSummary.of(all, today);
    final posted = summary.postedTotal;
    final asked = summary.awaitingTotal;
    return CountCardRow([
      CountCard(
        'Posted credits · ${today.label.split(' ').first}',
        posted ?? '—',
        money: posted != null,
        caption: countNoun(summary.postedCount, 'credit memo'),
      ),
      CountCard(
        'Awaiting approval',
        '${summary.awaitingCount}',
        caption: asked == null
            ? 'Requested'
            : '${formatMoney(asked)} requested',
      ),
    ]);
  }
}

/// The view's one primary action, gated like the row in By invoice.
class _RequestButton extends ConsumerWidget {
  const _RequestButton({required this.onPressed});

  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final action = shellDestinations
        .firstWhere((d) => d.id == 'credit-memos')
        .actions
        .first;
    final availability = actionAvailability(
      access,
      action.capability,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final reason = disabledReason(availability);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (reason != null) ...[
          ReasonLine(reason),
          const SizedBox(height: AppSpacing.s8),
        ],
        FilledButton.icon(
          style: primaryActionStyle(),
          onPressed: availability == ActionAvailability.enabled
              ? onPressed
              : null,
          icon: Icon(action.icon),
          label: Text(action.label),
        ),
      ],
    );
  }
}

class _MemoRow extends StatelessWidget {
  const _MemoRow(this.memo);

  final CreditMemo memo;

  @override
  Widget build(BuildContext context) {
    final number = memo.documentNo ?? memo.returnNo;
    final at = memo.requestedAt;
    final date = at == null ? null : BusinessDate.todayInManila(at).label;
    final (status, tone) = memo.posted
        ? ('Posted', StatusTone.info)
        : switch (memo.status) {
            CreditStatus.pending => ('Requested', StatusTone.outlined),
            CreditStatus.approved => ('Approved', StatusTone.info),
            CreditStatus.posted => ('Posted', StatusTone.info),
            CreditStatus.rejected => ('Rejected', StatusTone.danger),
          };
    final path =
        '/credit-memos/invoices/${memo.salesInvoiceId}/memos/${memo.id}';
    return EntityRowTile(
      identifier: true,
      wholeSubtitle: true,
      showChevron: true,
      selected: isOpenBeside(context, path),
      icon: Icons.description_outlined,
      title: number,
      subtitle: 'For ${memo.sourceInvoiceNo}',
      amount: memo.amount,
      amountPrefix: '−',
      // The year is in the month's label.
      amountNotes: [
        if (date != null)
          Text(
            date.split(',').first,
            style: AppTypography.helper(Theme.of(context)),
          ),
      ],
      status: status,
      statusTone: tone,
      semanticsLabel: [
        'Credit memo $number',
        'for invoice ${memo.sourceInvoiceNo}',
        ?memo.customerName,
        status,
        'credit ${formatMoney(memo.amount)}',
        if (date != null) 'requested $date',
      ].join(', '),
      onTap: () => context.go(path),
    );
  }
}
