import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/shared/widgets/lists/chunked_list.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// A memo's place in the register (CRD-8), worded as on the web: posted
/// once posted, otherwise its approval status.
String registerStatusLabel(CreditMemo memo) => memo.posted
    ? 'Posted'
    : switch (memo.status) {
        CreditStatus.pending => 'Pending approval',
        CreditStatus.approved => 'Approved',
        CreditStatus.rejected => 'Rejected',
        CreditStatus.posted => 'Posted',
      };

StatusTone _tone(CreditMemo memo) => memo.posted
    ? StatusTone.info
    : switch (memo.status) {
        CreditStatus.pending => StatusTone.outlined,
        CreditStatus.approved || CreditStatus.posted => StatusTone.info,
        CreditStatus.rejected => StatusTone.danger,
      };

/// The credit memo register (CRD-8, the web's Credit Memo page): every
/// credit memo of the branch workspace, or of the company in All branches,
/// newest first, from `invoiceCredits.listCreditMemos` with no invoice. A
/// search narrows it by memo, invoice or customer on the phone, as on the
/// web. Read fresh every time (no cache); a refusal shows denied only.
/// A row opens its original invoice's credits (CRD-1).
class CreditMemoRegisterScreen extends ConsumerStatefulWidget {
  const CreditMemoRegisterScreen({super.key});

  @override
  ConsumerState<CreditMemoRegisterScreen> createState() =>
      _CreditMemoRegisterScreenState();
}

class _CreditMemoRegisterScreenState
    extends ConsumerState<CreditMemoRegisterScreen> {
  final _search = TextEditingController();
  final _chunks = ChunkedList<CreditMemo>();
  String _term = '';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _setTerm(String value) => setState(() => _term = value.trim());

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.creditMemoView)) {
      return const StateView(ViewState.denied);
    }
    final register = ref.watch(creditMemoRegisterProvider);
    final memos = register.isLoading ? null : register.value;
    final rows = memos == null
        ? const <CreditMemo>[]
        : [
            for (final memo in memos)
              if (creditMemoMatches(memo, _term)) memo,
          ];
    _chunks.update(rows, resetKey: (_term, memos));
    final count = memos == null || memos.isEmpty
        ? null
        : _term.isEmpty
        ? countNoun(memos.length, 'credit memo')
        : '${countNoun(rows.length, 'match', 'matches')} of ${memos.length}';

    final List<Widget> lead = register.when(
      skipLoadingOnRefresh: false,
      loading: () => const [AppLoadingSkeleton()],
      error: (error, _) => [
        if (isCreditRefusal(error))
          const AppErrorState(ViewState.denied)
        else
          AppErrorState(
            viewStateForError(error),
            onRetry: () => ref.invalidate(creditMemoRegisterProvider),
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
    );
    final visible = _chunks.visible;
    final footer = rows.isEmpty
        ? null
        : ListFooter(
            state: _chunks.hasMore
                ? ListFooterState.hasMore
                : ListFooterState.end,
            loadMoreLabel: 'Show more credit memos',
            endText: 'All ${rows.length} shown',
            onLoadMore: () => setState(_chunks.showMore),
            onRetry: () => setState(_chunks.showMore),
          );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ListFilterBar(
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
              physics: const AlwaysScrollableScrollPhysics(),
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: EdgeInsets.fromLTRB(
                16,
                8,
                16,
                AppLayout.clearance(context),
              ),
              children: [
                ...lead,
                for (final (index, memo) in visible.indexed)
                  GroupSlice(
                    first: index == 0,
                    last: index == visible.length - 1,
                    child: _RegisterRow(memo: memo),
                  ),
                ?footer,
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _RegisterRow extends StatelessWidget {
  const _RegisterRow({required this.memo});

  final CreditMemo memo;

  @override
  Widget build(BuildContext context) {
    final reference = memo.documentNo ?? memo.returnNo;
    final customer = memo.customerName ?? 'No customer';
    final requested = memo.requestedAt == null
        ? 'Date not recorded'
        : BusinessDate.todayInManila(memo.requestedAt).label;
    final kind = memo.priceReduction ? 'Price reduction' : 'Quantity return';
    final status = registerStatusLabel(memo);
    void open() => context.push(
      '/credit-memos/invoices/${memo.salesInvoiceId}',
      extra: memo.sourceInvoiceNo,
    );
    return EntityRowTile(
      identifier: true,
      icon: Icons.receipt_long_outlined,
      title: reference,
      subtitle: customer,
      thirdLine: 'Invoice ${memo.sourceInvoiceNo} · $requested',
      wholeThirdLine: true,
      amount: memo.amount,
      status: status,
      statusTone: _tone(memo),
      tags: [StatusPill(kind, tone: StatusTone.tag)],
      semanticsLabel:
          'Credit memo $reference, $customer, original invoice '
          '${memo.sourceInvoiceNo}, requested $requested, $kind, '
          'credit ${formatMoney(memo.amount)}, $status. '
          'Open the original invoice.',
      onTap: open,
    );
  }
}

/// The credit memo template (CRD-9, the web's "View template"): the server's
/// layout with example data, every page, with share (which also saves to
/// Files) and print. Not a real credit memo; never cached.
class CreditMemoTemplateScreen extends ConsumerWidget {
  const CreditMemoTemplateScreen({super.key});

  static const fileName = 'credit-memo-template.pdf';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final allowed = access?.can(Capability.creditMemoView) ?? false;
    final pdf = allowed ? ref.watch(creditMemoTemplatePdfProvider) : null;
    final ready = pdf?.value;
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppCompactHeader.sub(
        leading: BackButton(
          onPressed: () =>
              context.canPop() ? context.pop() : context.go('/credit-memos'),
        ),
        title: 'Credit memo template',
        actions: [
          if (ready != null) ...[
            IconButton(
              tooltip: 'Share or save',
              icon: const Icon(Icons.ios_share),
              onPressed: () =>
                  ref.read(pdfPlatformProvider).share(ready, fileName),
            ),
            IconButton(
              tooltip: 'Print',
              icon: const Icon(Icons.print_outlined),
              onPressed: () =>
                  ref.read(pdfPlatformProvider).print(ready, fileName),
            ),
          ],
        ],
      ),
      body: SafeArea(
        child: access == null
            ? const StateView(ViewState.loading)
            : !allowed || pdf == null
            ? const StateView(ViewState.denied)
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.s16,
                      AppSpacing.s8,
                      AppSpacing.s16,
                      AppSpacing.s8,
                    ),
                    child: Text(
                      'The credit memo layout, shown with example data. '
                      'It is not a credit memo.',
                      style: AppTypography.helper(theme),
                    ),
                  ),
                  Expanded(
                    child: pdf.when(
                      loading: () => const StateView(ViewState.loading),
                      error: (error, _) => isCreditRefusal(error)
                          ? const StateView(ViewState.denied)
                          : StateView(
                              viewStateForError(error),
                              message:
                                  'Could not load the credit memo template.',
                              onRetry: () =>
                                  ref.invalidate(creditMemoTemplatePdfProvider),
                            ),
                      data: (bytes) => PdfPages(bytes: bytes),
                    ),
                  ),
                ],
              ),
      ),
    );
  }
}
