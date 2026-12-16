import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/core/format/trim_number.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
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
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/refund_request.dart';
import 'package:mobile/features/credits/presentation/providers/credit_decision_provider.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/providers/credit_post_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/invoices/data/invoice_data_download.dart';
import 'package:mobile/features/invoices/presentation/providers/data_download_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/widgets/data_downloads_group.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/identifier_text.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';

const _refusedMessage =
    'This invoice’s credits are not in your current workspace, or your '
    'account does not have access to them.';

/// The writes on an invoice's credit screen, and the ticket that builds
/// each. An enabled one not built yet only says when it arrives.
const _creditWrites = [
  GatedActionSpec(
    'Request credit memo',
    Capability.creditMemoRequest,
    Icons.add,
    ticket: 'CRD-2',
  ),
  GatedActionSpec(
    'Record refund',
    Capability.creditRefundManage,
    Icons.payments_outlined,
    ticket: 'CRD-5',
  ),
];

/// One invoice's credit memo history and its separate refund history
/// (CRD-1 AC1), each row with its status and source invoice number. Every
/// write on the screen is disabled, with the reason, while either history
/// loads or after it failed (AC2, P11, RF-7).
class InvoiceCreditsScreen extends ConsumerWidget {
  const InvoiceCreditsScreen({
    super.key,
    required this.invoiceId,
    this.invoiceNo,
  });

  final int invoiceId;

  /// The number the list showed, when opened from it.
  final String? invoiceNo;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.creditMemoView)) {
      return const StateView(ViewState.denied, message: _refusedMessage);
    }
    final memos = ref.watch(invoiceCreditMemosProvider(invoiceId));
    final refunds = ref.watch(invoiceRefundsProvider(invoiceId));
    if (isCreditRefusal(memos.error) || isCreditRefusal(refunds.error)) {
      // Refused: neither history is shown (AC4).
      return const StateView(ViewState.denied, message: _refusedMessage);
    }
    final theme = Theme.of(context);
    final number =
        invoiceNo ??
        memos.value?.firstOrNull?.sourceInvoiceNo ??
        refunds.value?.firstOrNull?.sourceInvoiceNo;
    Future<void> reload() async {
      ref
        ..invalidate(invoiceCreditMemosProvider(invoiceId))
        ..invalidate(invoiceRefundsProvider(invoiceId));
      await Future.wait([
        ref.read(invoiceCreditMemosProvider(invoiceId).future),
        ref.read(invoiceRefundsProvider(invoiceId).future),
      ]).catchError((Object _) => const <List<Object>>[]);
    }

    final readiness = creditHistoryReadiness(memos, refunds);
    final request = _creditWrites.first;
    final pinned =
        actionAvailability(access, request.capability) !=
        ActionAvailability.hidden;
    final buyer = memos.value?.firstOrNull?.customerName;
    final title = number == null ? 'Invoice credits' : 'Invoice $number';
    // UIUX-P5: the invoice first, then its two histories as flat rows. The
    // request is the one primary action, at the bottom; "Record refund" is a
    // quiet action beside the history it adds to.
    return ActionFooterLayout(
      actions: [
        if (pinned)
          _CreditWrite(
            invoiceId: invoiceId,
            history: readiness,
            action: request,
            primary: true,
          ),
      ],
      builder: (context, inline) => RefreshIndicator(
        color: BrandColors.accentInk(Theme.of(context).colorScheme),
        onRefresh: reload,
        child: ListView(
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(16, 16, 16, 32),
          ),
          children: [
            ShellHeading(
              location: '/credit-memos/invoices/$invoiceId',
              title: title,
              child: const SizedBox.shrink(),
            ),
            Container(
              padding: const EdgeInsets.all(AppSpacing.s16),
              decoration: AppSurfaces.card(theme.colorScheme),
              child: Row(
                children: [
                  if (MediaQuery.textScalerOf(context).scale(1) <= 1.5) ...[
                    const AppAvatar(icon: Icons.receipt_long_outlined),
                    const SizedBox(width: AppSpacing.s12),
                  ],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        // The number is whole on one line (UIUX-P5).
                        Semantics(
                          header: true,
                          child: IdentifierText(
                            title,
                            style: AppTypography.subScreenTitle(theme),
                          ),
                        ),
                        if (buyer != null) ...[
                          const SizedBox(height: 2),
                          Text(buyer, style: theme.textTheme.bodyMedium),
                        ],
                        const SizedBox(height: 2),
                        Text(
                          'Credit memos and refunds for this invoice.',
                          style: AppTypography.helper(theme),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.s16),
            _Section<CreditMemo>(
              title: 'Credit memos',
              value: memos,
              empty: 'No credit memos for this invoice.',
              onRetry: () =>
                  ref.invalidate(invoiceCreditMemosProvider(invoiceId)),
              tile: (memo) => _MemoTile(memo: memo),
            ),
            const SizedBox(height: AppSpacing.s16),
            _Section<CreditRefund>(
              title: 'Refunds',
              value: refunds,
              empty: 'No refunds for this invoice.',
              onRetry: () => ref.invalidate(invoiceRefundsProvider(invoiceId)),
              tile: (refund) => _RefundTile(refund: refund),
              action: _CreditWrite(
                invoiceId: invoiceId,
                history: readiness,
                action: _creditWrites[1],
              ),
            ),
            ...inline,
          ],
        ),
      ),
    );
  }
}

/// One credit write, enabled only when granted, both histories are settled
/// and access is confirmed; otherwise disabled with the reason in words.
/// The [primary] one fills the bottom bar; the other is a quiet pill.
class _CreditWrite extends ConsumerWidget {
  const _CreditWrite({
    required this.invoiceId,
    required this.history,
    required this.action,
    this.primary = false,
  });

  final GatedActionSpec action;
  final bool primary;
  final int invoiceId;
  final HistoryReadiness history;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final availability = actionAvailability(
      access,
      action.capability,
      revalidation: ref.watch(resumeRevalidationProvider),
      history: history,
    );
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final VoidCallback? onPressed = availability != ActionAvailability.enabled
        ? null
        : action.ticket == 'CRD-2'
        // CRD-2: the request form for this invoice.
        ? () => context.push('/credit-memos/invoices/$invoiceId/request')
        : action.ticket == 'CRD-5'
        // CRD-5: the refund form; it lists the posted memos.
        ? () => context.push('/credit-memos/invoices/$invoiceId/refund')
        : () => ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              behavior: SnackBarBehavior.floating,
              content: Text('${action.label} is not available yet.'),
            ),
          );
    final reason = disabledReason(availability);
    if (primary) {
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
            onPressed: onPressed,
            icon: Icon(action.icon),
            label: Text(action.label),
          ),
        ],
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        FilledButton.tonalIcon(
          style: FilledButton.styleFrom(
            minimumSize: const Size(48, 48),
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s16),
          ),
          onPressed: onPressed,
          icon: Icon(action.icon, size: 18),
          label: Text(action.label),
        ),
        if (reason != null) ...[
          const SizedBox(height: AppSpacing.s4),
          ReasonLine(reason),
        ],
      ],
    );
  }
}

class _Section<T> extends StatelessWidget {
  const _Section({
    required this.title,
    required this.value,
    required this.empty,
    required this.onRetry,
    required this.tile,
    this.action,
  });

  final String title;
  final AsyncValue<List<T>> value;
  final String empty;
  final VoidCallback onRetry;
  final Widget Function(T) tile;

  /// The quiet write that adds to this history, under its label.
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final extra = action;
    Widget titled(Widget child) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        AppGroupLabel(title),
        child,
        if (extra != null) ...[const SizedBox(height: AppSpacing.s8), extra],
      ],
    );
    // A reload shows the loading state, not the earlier rows: the writes
    // are paused meanwhile, and nothing stale is listed.
    return value.when(
      skipLoadingOnRefresh: false,
      skipLoadingOnReload: false,
      loading: () => titled(const AppLoadingSkeleton(rows: 2)),
      error: (error, _) =>
          titled(AppErrorState(viewStateForError(error), onRetry: onRetry)),
      data: (rows) => titled(
        rows.isEmpty
            ? AppEmptyState(kind: EmptyKind.noData, message: empty)
            : GroupedListCard(
                dividerIndent: 68,
                children: [for (final row in rows) tile(row)],
              ),
      ),
    );
  }
}

String _instant(DateTime? value) =>
    value == null ? '—' : formatManilaInstant(value);

class _MemoTile extends StatelessWidget {
  const _MemoTile({required this.memo});

  final CreditMemo memo;

  @override
  Widget build(BuildContext context) {
    final amount = formatMoney(memo.amount);
    final pdf = memo.hasPdf ? 'PDF available' : 'No PDF until posted';
    void open() => context.push(
      '/credit-memos/invoices/${memo.salesInvoiceId}/memos/${memo.id}',
    );
    return EntityRowTile(
      onTap: open,
      showChevron: true,
      icon: memo.hasPdf
          ? Icons.picture_as_pdf_outlined
          : Icons.assignment_return_outlined,
      // The status stays in the title for the finders that read it there;
      // the pill under the amount says it again with its icon.
      title: '${memo.displayNo} · ${memo.status.label}',
      // UIUX-P5: the numbers are whole; the pill and amount sit under.
      identifier: true,
      wholeThirdLine: true,
      subtitle: memo.reason.trim().isEmpty
          ? memo.kindLabel
          : '${memo.kindLabel} · ${memo.reason}',
      thirdLine: 'Source invoice ${memo.sourceInvoiceNo}',
      amount: memo.amount,
      status: memo.status.label,
      semanticsLabel:
          'Credit memo ${memo.displayNo}, ${memo.status.label}, '
          '${memo.kindLabel}, $amount, source invoice '
          '${memo.sourceInvoiceNo}. $pdf. Open for details.',
    );
  }
}

class _RefundTile extends ConsumerWidget {
  const _RefundTile({required this.refund});

  final CreditRefund refund;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final memoNo = memoNumberFor(
      ref.watch(invoiceCreditMemosProvider(refund.salesInvoiceId)).value,
      refund.linkedReturnRef,
    );
    final amount = formatMoney(refund.amount);
    final linked = memoNo == null ? '' : ' · for $memoNo';
    // CRD-6: the refund's detail, with approve, reject and post.
    void open() => context.push(
      '/credit-memos/invoices/${refund.salesInvoiceId}/refunds/${refund.id}',
    );
    return EntityRowTile(
      onTap: open,
      showChevron: true,
      icon: Icons.payments_outlined,
      title: '${refund.refundNo} · ${refund.status.label}',
      identifier: true,
      wholeThirdLine: true,
      subtitle: '${refund.methodLabel}$linked',
      thirdLine: 'Source invoice ${refund.sourceInvoiceNo}',
      amount: refund.amount,
      status: refund.status.label,
      semanticsLabel:
          'Refund ${refund.refundNo}, ${refund.status.label}, '
          '${refund.methodLabel}, $amount, source invoice '
          '${refund.sourceInvoiceNo}'
          '${memoNo == null ? '' : ', for credit memo $memoNo'}. Open for details.',
    );
  }
}

/// One credit memo (CRD-1): its facts from the history just loaded. A
/// posted memo opens its PDF from `invoiceCredits.creditMemoPdf`; an
/// unposted memo has none (AC3).
class CreditMemoDetailScreen extends ConsumerWidget {
  const CreditMemoDetailScreen({
    super.key,
    required this.invoiceId,
    required this.memoId,
  });

  final int invoiceId;
  final int memoId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.creditMemoView)) {
      return const StateView(ViewState.denied, message: _refusedMessage);
    }
    final memos = ref.watch(invoiceCreditMemosProvider(invoiceId));
    final refunds = ref.watch(invoiceRefundsProvider(invoiceId));
    // A reload keeps the memo on screen; its decisions wait meanwhile.
    if (memos.hasValue && memos.isLoading) {
      final memo = memos.value!.where((m) => m.id == memoId).firstOrNull;
      if (memo != null) {
        return _MemoDetail(
          memo: memo,
          invoiceId: invoiceId,
          history: creditHistoryReadiness(memos, refunds),
        );
      }
    }
    return memos.when(
      loading: () => const StateView(ViewState.loading),
      error: (error, _) => isCreditRefusal(error)
          ? const StateView(ViewState.denied, message: _refusedMessage)
          : StateView(
              viewStateForError(error),
              onRetry: () =>
                  ref.invalidate(invoiceCreditMemosProvider(invoiceId)),
            ),
      data: (list) {
        final memo = list.where((m) => m.id == memoId).firstOrNull;
        if (memo == null) {
          return const StateView(ViewState.denied, message: _refusedMessage);
        }
        return _MemoDetail(
          memo: memo,
          invoiceId: invoiceId,
          history: creditHistoryReadiness(memos, refunds),
        );
      },
    );
  }
}

/// A record's facts as one hairline group; each row reads as one node.
class CreditFacts extends StatelessWidget {
  const CreditFacts(this.rows, {super.key});

  final List<(String, String)> rows;

  @override
  Widget build(BuildContext context) =>
      FactGroup([for (final (label, value) in rows) Fact(label, value)]);
}

/// Where a memo or refund stands, from its own status only.
StepTrack creditStepTrack(CreditStatus status, {required bool posted}) =>
    StepTrack(
      rejected: status == CreditStatus.rejected,
      reached: posted || status == CreditStatus.posted
          ? 3
          : status == CreditStatus.approved
          ? 2
          : 1,
    );

/// Whether "Request refund" is offered on [memo]: one that can take a
/// refund (or whose refunds are still loading), with the refund key.
bool _refundOffered(
  Access access,
  List<CreditRefund>? refunds,
  CreditMemo memo,
) =>
    memo.posted &&
    (refunds == null || canRefund(memo, refunds)) &&
    actionAvailability(access, Capability.creditRefundManage) !=
        ActionAvailability.hidden;

class _MemoDetail extends ConsumerWidget {
  const _MemoDetail({
    required this.memo,
    required this.invoiceId,
    required this.history,
  });

  final CreditMemo memo;
  final int invoiceId;
  final HistoryReadiness history;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final canPost =
        memo.status == CreditStatus.approved &&
        !memo.posted &&
        access != null &&
        actionAvailability(access, Capability.creditMemoPost) !=
            ActionAvailability.hidden;
    final canDecide =
        memo.status == CreditStatus.pending &&
        !memo.posted &&
        access != null &&
        actionAvailability(access, Capability.creditMemoApprove) !=
            ActionAvailability.hidden;
    final refundOffered =
        access != null &&
        _refundOffered(
          access,
          ref.watch(invoiceRefundsProvider(invoiceId)).value,
          memo,
        );
    final record = <(String, String)>[
      ('Status', memo.status.label),
      ('Posting', memo.posted ? 'Posted' : 'Not posted'),
      ('Type', memo.kindLabel),
      ('Source invoice', memo.sourceInvoiceNo),
      if (memo.customerName != null) ('Customer', memo.customerName!),
      ('Reason', memo.reason),
      ('Requested', _instant(memo.requestedAt)),
      if (memo.posted) ('Posted', _instant(memo.postedAt)),
      if (memo.documentNo != null) ('Credit memo document', memo.documentNo!),
      if (memo.documentNo != null && memo.documentNo != memo.returnNo)
        ('Request reference', memo.returnNo),
      if (memo.linkedRefundRef != null) ('Refund', memo.linkedRefundRef!),
    ];
    final line = <(String, String)>[
      ('Item', memo.itemName),
      if (!memo.priceReduction)
        ('Quantity returned', formatTrimmed(memo.quantityReturned)),
      if (!memo.priceReduction)
        ('Condition', _conditionLabel(memo.itemCondition)),
      if (!memo.priceReduction) ('Restock', memo.restock ? 'Yes' : 'No'),
      ('Amount', formatMoney(memo.amount)),
      ('Output VAT', formatMoney(memo.vat)),
    ];
    // UIUX-P5: status and figure first, where the request stands, then the
    // facts; the one decision this memo can take sits in the bottom bar.
    return ActionFooterLayout(
      actions: [
        if (canDecide)
          CreditMemoDecisions(
            invoiceId: invoiceId,
            memo: memo,
            history: history,
          ),
        if (canPost)
          CreditMemoPostAction(
            invoiceId: invoiceId,
            memo: memo,
            history: history,
          ),
        if (memo.hasPdf || refundOffered)
          _PostedMemoActions(
            invoiceId: invoiceId,
            memo: memo,
            history: history,
          ),
      ],
      builder: (context, inline) => ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          ShellHeading(
            location: '/credit-memos/invoices/$invoiceId/memos/${memo.id}',
            title: 'Credit memo ${memo.displayNo}',
            child: const SizedBox.shrink(),
          ),
          SummaryHeader(
            label: 'Credit memo ${memo.displayNo}',
            amount: memo.amount,
            status: memo.status.label,
            caption: [
              memo.kindLabel,
              'Invoice ${memo.sourceInvoiceNo}',
              ?memo.customerName,
            ].join(' · '),
          ),
          const SizedBox(height: AppSpacing.s16),
          creditStepTrack(memo.status, posted: memo.posted),
          const SizedBox(height: AppSpacing.s16),
          const AppGroupLabel('Credit memo'),
          CreditFacts(record),
          const SizedBox(height: AppSpacing.s16),
          const AppGroupLabel('Credited line'),
          CreditFacts(line),
          // CRD-7: a posted memo's data file, as on the web.
          if (memo.posted) ...[
            const SizedBox(height: AppSpacing.s16),
            CreditMemoDataDownload(memo: memo),
          ],
          if (!memo.hasPdf) ...[
            const SizedBox(height: AppSpacing.s16),
            const ReasonLine(
              'This credit memo has no PDF. Its document is issued when it '
              'is posted.',
              icon: Icons.description_outlined,
            ),
          ],
          ...inline,
        ],
      ),
    );
  }
}

/// CRD-7: a posted memo's JSON (`GET /invoice-credits/{id}/json`), with
/// `credit.memo.view` (the server's rule, as for its PDF). It waits while
/// access is being checked again (WSP-4).
class CreditMemoDataDownload extends ConsumerWidget {
  const CreditMemoDataDownload({super.key, required this.memo});

  final CreditMemo memo;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null || !memo.posted) return const SizedBox.shrink();
    final availability = actionAvailability(
      access,
      Capability.creditMemoView,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    return DataDownloadsGroup(
      record: 'memo-${memo.id}',
      items: [
        (
          DataDownloadRequest(
            kind: DataDownloadKind.creditMemoJson,
            id: memo.id,
            number: memo.displayNo,
          ),
          availability,
        ),
      ],
    );
  }
}

/// A posted memo's actions (UIUX-P5): its PDF is the primary one; "Request
/// refund" (CRD-5) sits beside it, outlined. The refund is offered only for
/// a memo that can take one (`canRefund`: posted, no active refund yet),
/// with `credit.refund.manage`; disabled with the reason while either
/// history refreshes or failed. A pending, approved or rejected memo has
/// none (AC2).
class _PostedMemoActions extends ConsumerWidget {
  const _PostedMemoActions({
    required this.invoiceId,
    required this.memo,
    required this.history,
  });

  final int invoiceId;
  final CreditMemo memo;
  final HistoryReadiness history;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final refunds = ref.watch(invoiceRefundsProvider(invoiceId)).value;
    final availability =
        access == null || !_refundOffered(access, refunds, memo)
        ? ActionAvailability.hidden
        : actionAvailability(
            access,
            Capability.creditRefundManage,
            revalidation: ref.watch(resumeRevalidationProvider),
            history: history,
          );
    final refund = availability == ActionAvailability.hidden
        ? null
        : OutlinedButton.icon(
            style: outlinedActionStyle(),
            onPressed: availability == ActionAvailability.enabled
                ? () => context.push(
                    '/credit-memos/invoices/$invoiceId/refund?memo=${memo.id}',
                  )
                : null,
            icon: const Icon(Icons.payments_outlined),
            label: const Text('Request refund'),
          );
    final pdf = !memo.hasPdf
        ? null
        : FilledButton.icon(
            style: primaryActionStyle(),
            onPressed: () => context.push('/credit-memos/memos/${memo.id}/pdf'),
            icon: const Icon(Icons.picture_as_pdf_outlined),
            label: const Text('Open credit memo PDF'),
          );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (disabledReason(availability) case final reason?) ...[
          ReasonLine(reason),
          const SizedBox(height: AppSpacing.s8),
        ],
        ActionPair(primary: pdf, other: refund),
      ],
    );
  }
}

/// A posted memo's PDF, full-screen, from `invoiceCredits.creditMemoPdf`:
/// every page, with share (which also saves to Files) and print. The bytes
/// shown are exactly the server's; a refusal shows denied, never a copy.
class CreditMemoPdfScreen extends ConsumerWidget {
  const CreditMemoPdfScreen({super.key, required this.memoId});

  final int memoId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final pdf = ref.watch(creditMemoPdfProvider(memoId));
    final ready = pdf.value;
    return Scaffold(
      appBar: AppCompactHeader.sub(
        leading: BackButton(
          onPressed: () =>
              context.canPop() ? context.pop() : context.go('/credit-memos'),
        ),
        title: 'Credit memo PDF',
        actions: [
          if (ready != null) ...[
            IconButton(
              tooltip: 'Share or save',
              icon: const Icon(Icons.ios_share),
              onPressed: () => ref
                  .read(pdfPlatformProvider)
                  .share(ready.bytes, ready.fileName),
            ),
            IconButton(
              tooltip: 'Print',
              icon: const Icon(Icons.print_outlined),
              onPressed: () => ref
                  .read(pdfPlatformProvider)
                  .print(ready.bytes, ready.fileName),
            ),
          ],
        ],
      ),
      body: SafeArea(
        child: pdf.when(
          loading: () => const StateView(ViewState.loading),
          error: (error, _) => isCreditRefusal(error)
              ? const StateView(
                  ViewState.denied,
                  message:
                      'This credit memo has no PDF available to your account '
                      'in this workspace.',
                )
              : StateView(
                  viewStateForError(error),
                  onRetry: () => ref.invalidate(creditMemoPdfProvider(memoId)),
                ),
          data: (file) => PdfPages(bytes: file.bytes),
        ),
      ),
    );
  }
}

/// Approve or reject a pending memo (CRD-3), each with a reason. Both take
/// their availability from `credit.memo.approve` and both histories, so
/// they are disabled, with the reason, while either refreshes or failed
/// (AC3, P11, RF-7).
class CreditMemoDecisions extends ConsumerWidget {
  const CreditMemoDecisions({
    super.key,
    required this.invoiceId,
    required this.memo,
    required this.history,
  });

  final int invoiceId;
  final CreditMemo memo;
  final HistoryReadiness history;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final availability = actionAvailability(
      access,
      Capability.creditMemoApprove,
      revalidation: ref.watch(resumeRevalidationProvider),
      history: history,
    );
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final provider = creditDecisionProvider(invoiceId, memo.id);
    final state = ref.watch(provider);
    ref.listen(provider, (previous, next) {
      if (next.phase == CreditDecisionPhase.done &&
          previous?.phase != CreditDecisionPhase.done) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            behavior: SnackBarBehavior.floating,
            content: Text(next.action!.doneMessage),
          ),
        );
      }
    });
    final theme = Theme.of(context);
    final enabled =
        availability == ActionAvailability.enabled && !state.sending;

    Future<void> run(CreditDecisionAction action) async {
      final notifier = ref.read(provider.notifier);
      // Try again after an unknown outcome sends the same decision.
      if (state.phase == CreditDecisionPhase.unknown &&
          state.action == action &&
          state.reason != null) {
        return notifier.decide(action, state.reason!);
      }
      final reason = await showDialog<String>(
        context: context,
        builder: (_) => _DecisionDialog(action: action, memo: memo),
      );
      if (reason != null) await notifier.decide(action, reason);
    }

    final unknown = state.phase == CreditDecisionPhase.unknown;
    // UIUX-P5: the bottom bar's pair, Approve filled and Reject outlined;
    // why either is off, or what went wrong, in words above them.
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (state.sending)
          const Padding(
            padding: EdgeInsets.only(bottom: AppSpacing.s8),
            child: LinearProgressIndicator(),
          ),
        if (disabledReason(availability) case final reason?)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.s8),
            child: ReasonLine(reason),
          ),
        if (state.failure case final failure?)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.s8),
            // An unknown outcome is neutral, never red (P08).
            child: unknown
                ? ReasonLine(failure.message, icon: Icons.help_outline)
                : ErrorLine(failure.message),
          ),
        ActionPair(
          primary: FilledButton.icon(
            style: primaryActionStyle(),
            onPressed:
                enabled &&
                    (!unknown || state.action == CreditDecisionAction.approve)
                ? () => run(CreditDecisionAction.approve)
                : null,
            icon: const Icon(Icons.check),
            label: Text(
              unknown && state.action == CreditDecisionAction.approve
                  ? 'Try again: approve'
                  : 'Approve',
            ),
          ),
          other: OutlinedButton.icon(
            style: outlinedActionStyle(foreground: theme.colorScheme.error),
            onPressed:
                enabled &&
                    (!unknown || state.action == CreditDecisionAction.reject)
                ? () => run(CreditDecisionAction.reject)
                : null,
            icon: const Icon(Icons.block),
            label: Text(
              unknown && state.action == CreditDecisionAction.reject
                  ? 'Try again: reject'
                  : 'Reject',
            ),
          ),
        ),
      ],
    );
  }
}

/// Asks for the reason; rejection is confirmed here and says what it does.
class _DecisionDialog extends StatefulWidget {
  const _DecisionDialog({required this.action, required this.memo});

  final CreditDecisionAction action;
  final CreditMemo memo;

  @override
  State<_DecisionDialog> createState() => _DecisionDialogState();
}

class _DecisionDialogState extends State<_DecisionDialog> {
  final _reason = TextEditingController();
  bool _tried = false;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final approve = widget.action == CreditDecisionAction.approve;
    final missing = _tried && _reason.text.trim().isEmpty;
    void confirm() {
      if (_reason.text.trim().isEmpty) {
        setState(() => _tried = true);
        return;
      }
      Navigator.of(context).pop(_reason.text.trim());
    }

    return AlertDialog(
      scrollable: true,
      title: Text(
        approve
            ? 'Approve ${widget.memo.displayNo}?'
            : 'Reject ${widget.memo.displayNo}?',
      ),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            approve
                ? 'Approval lets this credit memo be posted later; posting '
                      'is a separate step.'
                : 'Rejection ends this request and releases the value it '
                      'reserved. It cannot be approved afterwards.',
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _reason,
            autofocus: true,
            maxLines: 2,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: approve ? 'Approval reason' : 'Rejection reason',
              errorText: missing ? 'Enter a reason.' : null,
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          style: approve
              ? null
              : FilledButton.styleFrom(
                  backgroundColor: theme.colorScheme.error,
                  foregroundColor: theme.colorScheme.onError,
                ),
          onPressed: confirm,
          child: Text(approve ? 'Approve' : 'Reject'),
        ),
      ],
    );
  }
}

/// Post an approved memo (CRD-4): confirmed first, sent once with its
/// `operation_record` UUID, then the memo's PDF opens. Disabled, with the
/// reason, while either history refreshes or failed (P11, RF-7).
class CreditMemoPostAction extends ConsumerWidget {
  const CreditMemoPostAction({
    super.key,
    required this.invoiceId,
    required this.memo,
    required this.history,
  });

  final int invoiceId;
  final CreditMemo memo;
  final HistoryReadiness history;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final availability = actionAvailability(
      access,
      Capability.creditMemoPost,
      revalidation: ref.watch(resumeRevalidationProvider),
      history: history,
    );
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final provider = creditPostProvider(invoiceId, memo.id);
    final state = ref.watch(provider);
    ref.listen(provider, (previous, next) {
      final posted = next.memo;
      if (next.phase == CreditPostPhase.posted &&
          previous?.phase != CreditPostPhase.posted &&
          posted != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            behavior: SnackBarBehavior.floating,
            content: Text(
              posted.documentNo == null
                  ? 'Credit memo posted.'
                  : 'Credit memo posted as ${posted.documentNo}.',
            ),
          ),
        );
        // AC1: the memo PDF opens.
        context.push('/credit-memos/memos/${posted.id}/pdf');
      }
    });
    final unknown = state.phase == CreditPostPhase.unknown;
    final enabled =
        availability == ActionAvailability.enabled && !state.sending;

    Future<void> confirmAndPost() async {
      final notifier = ref.read(provider.notifier);
      if (unknown) return notifier.retry();
      final ok = await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
          scrollable: true,
          title: Text('Post ${memo.displayNo}?'),
          content: Text(
            'Posting issues a numbered credit memo for '
            '${formatMoney(memo.amount)} against invoice '
            '${memo.sourceInvoiceNo}, once. It cannot be undone. The original '
            'invoice stays unchanged.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialog).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialog).pop(true),
              child: const Text('Post'),
            ),
          ],
        ),
      );
      if (ok == true) await notifier.post();
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (disabledReason(availability) case final reason?)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.s8),
            child: ReasonLine(reason),
          ),
        if (state.failure case final failure?)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.s8),
            // An unknown outcome is neutral, never red (P08).
            child: unknown
                ? ReasonLine(failure.message, icon: Icons.help_outline)
                : ErrorLine(failure.message),
          ),
        FilledButton.icon(
          style: primaryActionStyle(),
          onPressed: enabled ? confirmAndPost : null,
          icon: state.sending
              ? const SizedBox.square(
                  dimension: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.task_alt),
          label: Text(
            state.sending
                ? 'Posting…'
                : unknown
                ? 'Check and try again'
                : 'Post credit memo',
          ),
        ),
      ],
    );
  }
}

/// UX-010: a memo has one number on screen, the one printed on its issued
/// document; before it is issued, the request's own.
extension CreditMemoNumber on CreditMemo {
  String get displayNo => documentNo ?? returnNo;
}

/// The number shown for the memo a refund names by [returnNo].
String? memoNumberFor(List<CreditMemo>? memos, String? returnNo) =>
    memos?.where((m) => m.returnNo == returnNo).firstOrNull?.displayNo ??
    returnNo;

/// UX-020: a stored value in words.
String _conditionLabel(String wire) {
  for (final condition in ItemCondition.values) {
    if (condition.wire == wire) return condition.label;
  }
  final words = wire.replaceAll('_', ' ');
  return words.isEmpty ? words : words[0].toUpperCase() + words.substring(1);
}
