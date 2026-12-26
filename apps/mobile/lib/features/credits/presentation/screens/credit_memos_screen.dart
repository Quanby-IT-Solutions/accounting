import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';
import 'package:mobile/shared/widgets/lists/chunked_list.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Whether [error] means the server refused (403 or 404), or the key is
/// missing: the denied state, nothing else shown.
bool isCreditRefusal(Object? error) =>
    error is CreditsNotGranted ||
    (error is DioException &&
        (error.response?.statusCode == 403 ||
            error.response?.statusCode == 404));

/// The colour of a memo's status word ([CreditMemo.statusLabel]), as the
/// web's dot (RON-464): posted green, rejected red, not posted grey.
StatusTone creditMemoTone(CreditMemo memo) => memo.posted
    ? StatusTone.info
    : memo.status == CreditStatus.rejected
    ? StatusTone.danger
    : StatusTone.neutral;

/// The Credit Memos tab (RON-415), the web's Credit Memo page: what it is
/// for, "New credit memo", "View template" and the register of the
/// workspace's credit memos, newest first, from
/// `invoiceCredits.listCreditMemos` with no invoice. The search narrows the
/// loaded rows on the phone, as on the web. Read fresh every time (no
/// cache); a refusal shows denied only.
class CreditMemosScreen extends ConsumerStatefulWidget {
  const CreditMemosScreen({super.key});

  @override
  ConsumerState<CreditMemosScreen> createState() => _CreditMemosScreenState();
}

class _CreditMemosScreenState extends ConsumerState<CreditMemosScreen> {
  final _search = TextEditingController();
  final _scroll = ScrollController();
  final _chunks = ChunkedList<CreditMemo>();
  String _term = '';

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
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.creditMemoView)) {
      return const StateView(ViewState.denied);
    }
    final theme = Theme.of(context);
    final register = ref.watch(creditMemoRegisterProvider);
    final memos = register.isLoading ? null : register.value;
    final rows = [
      for (final memo in memos ?? const <CreditMemo>[])
        if (creditMemoMatches(memo, _term)) memo,
    ];
    _chunks.update(rows, resetKey: (_term, memos));
    final visible = _chunks.visible;

    return ActionFooterLayout(
      actions: const [_NewCreditMemoButton()],
      builder: (context, inline) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ListFilterBar(
            search: ListSearchField(
              controller: _search,
              labelText: 'Search credit memos',
              hintText: 'Search memo, invoice, or customer',
              maxLength: 100,
              onChanged: _setTerm,
              onSubmitted: _setTerm,
              onCleared: () => _setTerm(''),
            ),
            countText: rows.isEmpty
                ? null
                : countNoun(rows.length, 'credit memo'),
          ),
          Expanded(
            child: RefreshIndicator(
              color: BrandColors.accentInk(theme.colorScheme),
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
                  // RON-462: the web's two notes, closed until asked for.
                  ExpansionTile(
                    title: Text(
                      'How credit memos work',
                      style: theme.textTheme.titleSmall,
                    ),
                    tilePadding: EdgeInsets.zero,
                    childrenPadding: const EdgeInsets.only(
                      bottom: AppSpacing.s8,
                    ),
                    expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
                    shape: const Border(),
                    collapsedShape: const Border(),
                    children: [
                      Text(
                        'Create and post credit memos against issued '
                        'invoices. The original invoice never changes.',
                        style: theme.textTheme.bodyMedium,
                      ),
                      const SizedBox(height: AppSpacing.s4),
                      Text(
                        'Withholding-tax-only (CWT) corrections require '
                        'separate handling and must not reduce sales or '
                        'output VAT.',
                        style: AppTypography.helper(theme),
                      ),
                    ],
                  ),
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(48, 48),
                        foregroundColor: theme.colorScheme.onSurface,
                        side: AppSurfaces.hairline(theme.colorScheme),
                        shape: const StadiumBorder(),
                      ),
                      onPressed: () => context.push('/credit-memos/template'),
                      icon: const Icon(Icons.description_outlined, size: 18),
                      label: const Text('View template'),
                    ),
                  ),
                  // Large text or a short screen: the action leads the list.
                  ...inline,
                  const SizedBox(height: AppSpacing.s12),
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
                      else if (rows.isEmpty)
                        AppEmptyState(
                          kind: EmptyKind.noMatch,
                          message: 'No credit memos match your search.',
                          onClearFilters: () {
                            _search.clear();
                            _setTerm('');
                          },
                        ),
                    ],
                  ),
                  for (final (index, memo) in visible.indexed)
                    GroupSlice(
                      first: index == 0,
                      last: index == visible.length - 1,
                      child: _MemoRow(memo),
                    ),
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
}

/// The page's one primary action. Disabled, it says why in words.
class _NewCreditMemoButton extends ConsumerWidget {
  const _NewCreditMemoButton();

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

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (disabledReason(availability) case final reason?) ...[
          ReasonLine(reason),
          const SizedBox(height: AppSpacing.s8),
        ],
        FilledButton.icon(
          style: primaryActionStyle(),
          // RON-406: the form finds the invoice itself.
          onPressed: availability == ActionAvailability.enabled
              ? () => context.push('/credit-memos/new')
              : null,
          icon: Icon(action.icon),
          label: Text(action.label),
        ),
      ],
    );
  }
}

enum _RowAction { view, credits }

/// One credit memo, with the web register's columns. A tap opens the memo;
/// its menu also opens the original invoice's credits and refunds.
class _MemoRow extends StatelessWidget {
  const _MemoRow(this.memo);

  final CreditMemo memo;

  @override
  Widget build(BuildContext context) {
    final number = memo.documentNo ?? memo.returnNo;
    final customer = memo.customerName ?? '—';
    final at = memo.postedAt ?? memo.requestedAt;
    final date = at == null
        ? 'Date not recorded'
        : BusinessDate.todayInManila(at).label;
    // RON-407: the memo as its document.
    final path = '/credit-memos/memos/${memo.id}';
    void open() => context.go(path);
    return EntityRowTile(
      identifier: true,
      icon: Icons.description_outlined,
      title: number,
      subtitle: customer,
      thirdLine: 'Invoice ${memo.sourceInvoiceNo} · $date',
      wholeThirdLine: true,
      amount: memo.amount,
      status: memo.statusLabel,
      statusTone: creditMemoTone(memo),
      tags: [StatusPill(memo.kindLabel, tone: StatusTone.tag)],
      selected: isOpenBeside(context, path),
      semanticsLabel:
          'Credit memo $number, ${memo.customerName ?? 'no customer'}, '
          'original invoice ${memo.sourceInvoiceNo}, $date, '
          '${memo.kindLabel}, total ${formatMoney(memo.amount)}, '
          '${memo.statusLabel}.',
      onTap: open,
      trailing: PopupMenuButton<_RowAction>(
        useRootNavigator: true,
        tooltip: 'Actions for credit memo $number',
        icon: Icon(
          Icons.more_horiz,
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
        style: const ButtonStyle(
          minimumSize: WidgetStatePropertyAll(Size(48, 48)),
          tapTargetSize: MaterialTapTargetSize.padded,
        ),
        onSelected: (action) => switch (action) {
          _RowAction.view => open(),
          _RowAction.credits => context.go(
            '/credit-memos/invoices/${memo.salesInvoiceId}',
            extra: memo.sourceInvoiceNo,
          ),
        },
        itemBuilder: (context) => const [
          PopupMenuItem(value: _RowAction.view, child: Text('View')),
          PopupMenuItem(
            value: _RowAction.credits,
            child: Text('Credits and refunds'),
          ),
        ],
      ),
    );
  }
}
