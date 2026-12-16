import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/credits/presentation/widgets/all_credit_memos.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/identifier_text.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';
import 'package:mobile/shared/widgets/lists/counted_segments.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/lists/scroll_to_top_button.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// Whether [error] means the server refused (403 or 404), or the key is
/// missing: the denied state, nothing else shown.
bool isCreditRefusal(Object? error) =>
    error is CreditsNotGranted ||
    (error is DioException &&
        (error.response?.statusCode == 403 ||
            error.response?.statusCode == 404));

/// The Credit Memos tab (CRD-1, M15). Credit memos and refunds belong to an
/// invoice (`invoiceCredits.listCreditMemos` and `listRefunds` take its ID),
/// so the tab lists the issued invoices that can carry them, as the web's
/// Credit Memo page does; opening one shows its two histories. "All memos"
/// (RON-379) lists the workspace's credit memos instead. There is no list of
/// every refund: the server answers refunds for one invoice only.
class CreditMemosScreen extends ConsumerStatefulWidget {
  const CreditMemosScreen({super.key});

  @override
  ConsumerState<CreditMemosScreen> createState() => _CreditMemosScreenState();
}

class _CreditMemosScreenState extends ConsumerState<CreditMemosScreen> {
  final _search = TextEditingController();
  final _scroll = ScrollController();
  Timer? _debounce;

  /// Whether the tab shows every memo instead of the invoices.
  bool _allMemos = false;

  /// Pages in a row that added no issued invoice. After one, the next page
  /// loads by itself, at most [_maxEmptyPages] in a row; then the button
  /// shows (list UX spec, section 4).
  int _emptyStreak = 0;
  int? _rowsBeforeLoad;

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    _scroll.dispose();
    super.dispose();
  }

  CreditSourceInvoices get _notifier =>
      ref.read(creditSourceInvoicesProvider.notifier);

  void _setSearch(String value) {
    _debounce?.cancel();
    _emptyStreak = 0;
    ref.read(creditSourceSearchProvider.notifier).set(value);
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 400), () {
      if (!mounted) return;
      if (value.trim() != ref.read(creditSourceSearchProvider)) {
        _setSearch(value);
      }
    });
  }

  /// Asks for the next page, remembering how many rows were shown.
  void _loadMore({bool byUser = false}) {
    final current = ref.read(creditSourceInvoicesProvider).value;
    if (current == null ||
        !current.hasMore ||
        current.loadingMore ||
        current.moreError != null && !byUser) {
      return;
    }
    if (byUser) _emptyStreak = 0;
    _rowsBeforeLoad = current.rows.length;
    _notifier.loadMore();
  }

  /// After a page that adds no issued invoice, loads the next one by itself
  /// (infinite scroll cannot fire when nothing new shows), up to
  /// [_maxEmptyPages] in a row.
  void _onSources(
    AsyncValue<CreditSources>? previous,
    AsyncValue<CreditSources> next,
  ) {
    final state = next.value;
    if (state == null || next.isLoading || state.loadingMore) return;
    if (state.moreError != null) {
      _rowsBeforeLoad = null;
      return;
    }
    final before = _rowsBeforeLoad;
    final firstPage = previous?.value == null || previous!.isLoading;
    if (before == null && !firstPage) return;
    _rowsBeforeLoad = null;
    if (firstPage) _emptyStreak = 0;
    final added = state.rows.length - (before ?? 0);
    if (added > 0 || !state.hasMore) {
      _emptyStreak = 0;
      return;
    }
    _emptyStreak++;
    if (_emptyStreak > _maxEmptyPages) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _loadMore();
    });
  }

  /// UX-003: choose the invoice, then the same request form its own screen
  /// opens. The search typed in the sheet is put back afterwards.
  Future<void> _pickInvoice() async {
    final before = ref.read(creditSourceSearchProvider);
    final search = ref.read(creditSourceSearchProvider.notifier);
    final row = await showModalBottomSheet<RegisterRow>(
      context: context,
      useRootNavigator: true,
      useSafeArea: true,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) => const FractionallySizedBox(
        heightFactor: 0.9,
        child: _InvoicePicker(),
      ),
    );
    if (!mounted) return;
    search.set(before);
    if (row != null) {
      context.push('/credit-memos/invoices/${row.id}/request');
    }
  }

  bool _onScroll(ScrollNotification notification) {
    if (notification.metrics.axis == Axis.vertical &&
        notification.metrics.extentAfter < 400 &&
        _emptyStreak <= _maxEmptyPages) {
      _loadMore();
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.creditMemoView)) {
      return const StateView(ViewState.denied);
    }
    final theme = Theme.of(context);
    ref.listen(creditSourceInvoicesProvider, _onSources);
    final sources = ref.watch(creditSourceInvoicesProvider);
    void reload() => ref.invalidate(creditSourceInvoicesProvider);
    final views = CountedSegments<bool>(
      segments: const [(false, 'By invoice', null), (true, 'All memos', null)],
      selected: _allMemos,
      onChanged: (all) => setState(() => _allMemos = all),
    );
    if (_allMemos) {
      return AllCreditMemos(views: views, onRequest: _pickInvoice);
    }

    // Scrolls with the rows; the search stays pinned above.
    // The title is the shell's AppScreenTitle (UI/UX phase 0, C3).
    // UIUX-P5: the request is the first row, not a filled button over the
    // list; the sentence about the list sits under the list's own label.
    final header = <Widget>[
      _RequestAction(onPressed: _pickInvoice),
      // CRD-8 and CRD-9: the web's register and template, one tap away.
      const _RegisterLinks(),
      const AppGroupLabel('Issued invoices'),
      Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.s4,
          0,
          AppSpacing.s4,
          AppSpacing.s12,
        ),
        child: Text(
          'Choose an issued invoice to see its credit memos and refunds.',
          style: AppTypography.helper(theme),
        ),
      ),
    ];

    final data = sources.isLoading ? null : sources.value;
    final rows = data?.rows ?? const <RegisterRow>[];
    final String? count = data == null || (rows.isEmpty && !data.hasMore)
        ? null
        : data.hasMore
        ? 'Showing ${countNoun(rows.length, 'invoice')}'
        : 'Showing all ${countNoun(rows.length, 'invoice')}';

    final List<Widget> lead = sources.when(
      skipLoadingOnRefresh: false,
      loading: () => const [AppLoadingSkeleton()],
      error: (error, _) => [
        if (isCreditRefusal(error))
          const AppErrorState(ViewState.denied)
        else
          AppErrorState(viewStateForError(error), onRetry: reload),
      ],
      data: (state) => [
        if (state.rows.isEmpty && !state.hasMore)
          if (ref.watch(creditSourceSearchProvider).isEmpty)
            const AppEmptyState(
              kind: EmptyKind.noData,
              message: 'There are no issued invoices in this workspace yet.',
            )
          else
            AppEmptyState(
              kind: EmptyKind.noMatch,
              message: 'No issued invoices match this search.',
              onClearFilters: () {
                _search.clear();
                _setSearch('');
              },
            ),
      ],
    );
    final footer = data == null
        ? null
        : ListFooter(
            state: data.moreError != null
                ? ListFooterState.error
                : data.loadingMore
                ? ListFooterState.loading
                : data.hasMore
                ? ListFooterState.hasMore
                : rows.isEmpty
                ? ListFooterState.none
                : ListFooterState.end,
            loadMoreLabel: 'Show more invoices',
            endText: 'All ${rows.length} shown',
            onLoadMore: () => _loadMore(byUser: true),
            onRetry: () => _loadMore(byUser: true),
          );
    final itemCount =
        header.length + lead.length + rows.length + (footer == null ? 0 : 1);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ListFilterBar(
          top: [views],
          search: ListSearchField(
            controller: _search,
            labelText: 'Search invoices',
            onChanged: _onSearchChanged,
            onSubmitted: _setSearch,
            onCleared: () => _setSearch(''),
          ),
          countText: count,
        ),
        Expanded(
          child: ScrollToTopButton.overlay(
            controller: _scroll,
            list: NotificationListener<ScrollNotification>(
              onNotification: _onScroll,
              child: RefreshIndicator(
                color: BrandColors.accentInk(Theme.of(context).colorScheme),
                onRefresh: () {
                  _emptyStreak = 0;
                  return ref.refresh(creditSourceInvoicesProvider.future);
                },
                child: ListView.builder(
                  controller: _scroll,
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: EdgeInsets.fromLTRB(
                    16,
                    8,
                    16,
                    AppLayout.clearance(context),
                  ),
                  itemCount: itemCount,
                  itemBuilder: (context, index) {
                    if (index < header.length) return header[index];
                    index -= header.length;
                    if (index < lead.length) return lead[index];
                    index -= lead.length;
                    if (index < rows.length) {
                      return GroupSlice(
                        first: index == 0,
                        last: index == rows.length - 1,
                        child: _SourceTile(row: rows[index]),
                      );
                    }
                    return footer!;
                  },
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// Empty pages auto-loaded in a row before the button takes over.
const _maxEmptyPages = 3;

/// The tab's one write (UIUX-P5): a row that opens the invoice picker,
/// with the same availability as before. Disabled, it says why in words.
class _RequestAction extends ConsumerWidget {
  const _RequestAction({required this.onPressed});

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
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final enabled = availability == ActionAvailability.enabled;
    final reason = disabledReason(availability);
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s4, bottom: AppSpacing.s8),
      child: Material(
        color: AppSurfaces.cardFill(colors),
        shape: AppSurfaces.cardShape(colors),
        clipBehavior: Clip.antiAlias,
        child: MergeSemantics(
          child: Semantics(
            button: true,
            enabled: enabled,
            child: InkWell(
              onTap: enabled ? onPressed : null,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 64),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.s16,
                    vertical: AppSpacing.s12,
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: AppSizes.avatar,
                        height: AppSizes.avatar,
                        decoration: BoxDecoration(
                          color: enabled
                              ? colors.primary
                              : colors.surfaceContainer,
                          shape: BoxShape.circle,
                        ),
                        child: ExcludeSemantics(
                          child: Icon(
                            action.icon,
                            size: 20,
                            color: enabled
                                ? colors.onPrimary
                                : colors.onSurfaceVariant,
                          ),
                        ),
                      ),
                      const SizedBox(width: AppSpacing.s12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              action.label,
                              style: AppTypography.rowTitle(theme).copyWith(
                                color: enabled ? null : colors.onSurfaceVariant,
                              ),
                            ),
                            Text(
                              reason ??
                                  'Pick the invoice, then the line to credit.',
                              style: AppTypography.helper(theme),
                            ),
                          ],
                        ),
                      ),
                      if (enabled)
                        ExcludeSemantics(
                          child: Icon(
                            Icons.chevron_right,
                            size: 20,
                            color: colors.outline,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The credit memo register (CRD-8) and the credit memo template (CRD-9),
/// as on the web's Credit Memo page: two quiet pill buttons under the
/// request. Both only read; the server checks the grant again.
class _RegisterLinks extends StatelessWidget {
  const _RegisterLinks();

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final style = OutlinedButton.styleFrom(
      minimumSize: const Size(48, 48),
      foregroundColor: colors.onSurface,
      side: AppSurfaces.hairline(colors),
      shape: const StadiumBorder(),
    );
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s8),
      child: Wrap(
        spacing: AppSpacing.s8,
        runSpacing: AppSpacing.s8,
        children: [
          OutlinedButton.icon(
            style: style,
            onPressed: () => context.push('/credit-memos/register'),
            icon: const Icon(Icons.list_alt_outlined, size: 18),
            label: const Text('Credit memo register'),
          ),
          OutlinedButton.icon(
            style: style,
            onPressed: () => context.push('/credit-memos/template'),
            icon: const Icon(Icons.description_outlined, size: 18),
            label: const Text('View template'),
          ),
        ],
      ),
    );
  }
}

/// One issued invoice (UIUX-P5): the buyer and the total on the first line,
/// the number, the date and the status on the second. The number is never
/// cut (UX-002): it wraps with the date at large text.
class _SourceTile extends StatelessWidget {
  const _SourceTile({required this.row, this.onTap});

  final RegisterRow row;

  /// What tapping does; by default the invoice's histories open.
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final buyer = row.buyer ?? noBuyerName;
    final date = row.date?.label ?? 'No date';
    final total = formatMoney(row.total);
    final path = '/credit-memos/invoices/${row.id}';
    void open() => context.go(path, extra: row.number);
    // RON-379: open beside the list on a wide window (never in the picker).
    final selected = onTap == null && isOpenBeside(context, path);
    // Large text: one column, no avatar, so nothing is squeezed.
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final name = Text(
      buyer,
      maxLines: stacked ? 3 : 1,
      overflow: TextOverflow.ellipsis,
      style: AppTypography.rowTitle(theme),
    );
    // One line, never broken in the middle of the number (UIUX-P5).
    final number = IdentifierText(
      'Invoice ${row.number}',
      style: AppTypography.helper(theme),
    );
    final issued = Text(date, style: AppTypography.helper(theme));
    final amount = AmountText(
      row.total,
      alignment: stacked
          ? AlignmentDirectional.centerStart
          : AlignmentDirectional.centerEnd,
    );
    final status = StatusPill(row.statusLabel);
    final chevron = ExcludeSemantics(
      child: Icon(Icons.chevron_right, size: 20, color: colors.outline),
    );
    final Widget content = stacked
        ? Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    name,
                    number,
                    issued,
                    const SizedBox(height: AppSpacing.s8),
                    amount,
                    const SizedBox(height: AppSpacing.s4),
                    status,
                  ],
                ),
              ),
              chevron,
            ],
          )
        : Row(
            children: [
              row.buyer == null
                  ? const AppAvatar(icon: Icons.receipt_long_outlined)
                  : AppAvatar(name: buyer),
              const SizedBox(width: AppSpacing.s12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      children: [
                        Expanded(child: name),
                        const SizedBox(width: AppSpacing.s12),
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 140),
                          child: amount,
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.s4),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // The number, then the date under it: no
                        // bullet and nothing wrapped.
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            mainAxisSize: MainAxisSize.min,
                            children: [number, issued],
                          ),
                        ),
                        const SizedBox(width: AppSpacing.s12),
                        status,
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.s4),
              chevron,
            ],
          );
    final tap = onTap ?? open;
    return Semantics(
      container: true,
      button: true,
      selected: selected ? true : null,
      label:
          'Invoice ${row.number}, $buyer, $date, ${row.statusLabel}, '
          'total $total. Open its credit memos and refunds.',
      excludeSemantics: true,
      onTap: tap,
      child: Ink(
        color: selected ? colors.surfaceContainerHigh : null,
        child: InkWell(
          onTap: tap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 72),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.s16,
                AppSpacing.s12,
                AppSpacing.s12,
                AppSpacing.s12,
              ),
              child: content,
            ),
          ),
        ),
      ),
    );
  }
}

/// The issued invoices a credit memo can be requested on (UX-003): the
/// Credit Memos list's own source, without refunded ones.
class _InvoicePicker extends ConsumerStatefulWidget {
  const _InvoicePicker();

  @override
  ConsumerState<_InvoicePicker> createState() => _InvoicePickerState();
}

class _InvoicePickerState extends ConsumerState<_InvoicePicker> {
  late final _search = TextEditingController(
    text: ref.read(creditSourceSearchProvider),
  );
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _set(String value) {
    _debounce?.cancel();
    ref.read(creditSourceSearchProvider.notifier).set(value);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final sources = ref.watch(creditSourceInvoicesProvider);
    final List<Widget> body = sources.when(
      skipLoadingOnRefresh: false,
      loading: () => const [AppLoadingSkeleton()],
      error: (error, _) => [
        if (isCreditRefusal(error))
          const AppErrorState(ViewState.denied)
        else
          AppErrorState(
            viewStateForError(error),
            onRetry: () => ref.invalidate(creditSourceInvoicesProvider),
          ),
      ],
      data: (state) {
        final rows = [
          for (final row in state.rows)
            if (row.status != 'refunded') row,
        ];
        return [
          if (rows.isEmpty && !state.hasMore)
            const AppEmptyState(
              kind: EmptyKind.noData,
              message: 'No invoices can be credited yet.',
            ),
          for (final (index, row) in rows.indexed)
            GroupSlice(
              first: index == 0,
              last: index == rows.length - 1,
              child: _SourceTile(
                row: row,
                onTap: () => Navigator.of(context).pop(row),
              ),
            ),
          if (state.hasMore)
            TextButton(
              onPressed: state.loadingMore
                  ? null
                  : () => ref
                        .read(creditSourceInvoicesProvider.notifier)
                        .loadMore(),
              child: const Text('Show more invoices'),
            ),
        ];
      },
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
          child: Semantics(
            header: true,
            child: Text(
              'Choose an invoice',
              style: AppTypography.subScreenTitle(theme),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: ListSearchField(
            controller: _search,
            labelText: 'Search invoices',
            hintText: 'Invoice number or buyer',
            maxLength: 100,
            onChanged: (value) {
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 400), () {
                if (mounted) _set(value.trim());
              });
            },
            onSubmitted: (value) => _set(value.trim()),
            onCleared: () => _set(''),
          ),
        ),
        Expanded(
          child: ListView(
            padding: EdgeInsets.fromLTRB(
              16,
              12,
              16,
              16 + MediaQuery.viewInsetsOf(context).bottom,
            ),
            children: body,
          ),
        ),
      ],
    );
  }
}
