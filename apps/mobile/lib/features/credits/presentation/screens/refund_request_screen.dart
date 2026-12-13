import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/refund_request.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/providers/refund_request_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/app_styles.dart';

const _deniedMessage =
    'Your account can’t request refunds for this invoice in this workspace.';
const refundRequestedMessage =
    'Refund recorded. Approval and posting are separate steps; no money is '
    'moved by this app.';

/// Request a refund linked to a posted credit memo (CRD-5, M15, F5). The
/// maximum, the memo's remaining credit and the refundable tender come from
/// the server; the invoice's outstanding balance from `salesInvoices.get`.
/// The refund is a record: it never moves money through a bank or card.
class RefundRequestScreen extends ConsumerWidget {
  const RefundRequestScreen({super.key, required this.invoiceId, this.memoId});

  final int invoiceId;

  /// The memo picked on its detail, when opened from there.
  final int? memoId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.creditRefundManage)) {
      return const StateView(ViewState.denied, message: _deniedMessage);
    }
    final memos = ref.watch(invoiceCreditMemosProvider(invoiceId));
    final refunds = ref.watch(invoiceRefundsProvider(invoiceId));
    final invoice = ref.watch(refundSourceInvoiceProvider(invoiceId));
    for (final error in [memos.error, refunds.error, invoice.error]) {
      if (isCreditRefusal(error)) {
        return const StateView(ViewState.denied, message: _deniedMessage);
      }
    }
    if (!memos.hasValue || !refunds.hasValue || !invoice.hasValue) {
      if (memos.hasError || refunds.hasError || invoice.hasError) {
        return StateView(
          ViewState.failed,
          onRetry: () => ref
            ..invalidate(invoiceCreditMemosProvider(invoiceId))
            ..invalidate(invoiceRefundsProvider(invoiceId))
            ..invalidate(refundSourceInvoiceProvider(invoiceId)),
        );
      }
      return const StateView(ViewState.loading);
    }
    final eligible = [
      for (final memo in memos.requireValue)
        if (canRefund(memo, refunds.requireValue)) memo,
    ];
    return _RefundForm(
      invoiceId: invoiceId,
      outstanding: invoice.requireValue.balance,
      eligible: eligible,
      initialMemoId: memoId,
      history: creditHistoryReadiness(memos, refunds),
    );
  }
}

class _RefundForm extends ConsumerStatefulWidget {
  const _RefundForm({
    required this.invoiceId,
    required this.outstanding,
    required this.eligible,
    required this.initialMemoId,
    required this.history,
  });

  final int invoiceId;
  final String outstanding;
  final List<CreditMemo> eligible;
  final int? initialMemoId;
  final HistoryReadiness history;

  @override
  ConsumerState<_RefundForm> createState() => _RefundFormState();
}

class _RefundFormState extends ConsumerState<_RefundForm> {
  final _amount = TextEditingController();
  final _reason = TextEditingController();
  int? _memoId;
  RefundMethod _method = RefundMethod.cash;
  bool _showProblems = false;

  @override
  void initState() {
    super.initState();
    final ids = widget.eligible.map((m) => m.id);
    _memoId = ids.contains(widget.initialMemoId)
        ? widget.initialMemoId
        : ids.firstOrNull;
    for (final c in [_amount, _reason]) {
      c.addListener(() => setState(() {}));
    }
  }

  @override
  void dispose() {
    _amount.dispose();
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final invoiceId = widget.invoiceId;
    final request = ref.watch(refundRequestProvider(invoiceId));
    ref.listen(refundRequestProvider(invoiceId), (previous, next) {
      if (next.phase == RefundRequestPhase.requested &&
          previous?.phase != RefundRequestPhase.requested) {
        final messenger = ScaffoldMessenger.of(context);
        context.canPop()
            ? context.pop()
            : context.go('/credit-memos/invoices/$invoiceId');
        messenger.showSnackBar(
          const SnackBar(
            behavior: SnackBarBehavior.floating,
            content: Text(refundRequestedMessage),
          ),
        );
      }
    });
    final access = ref.watch(accessProvider).value!;
    final availability = actionAvailability(
      access,
      Capability.creditRefundManage,
      revalidation: ref.watch(resumeRevalidationProvider),
      history: widget.history,
    );
    final memo = widget.eligible.where((m) => m.id == _memoId).firstOrNull;
    final cap = memo == null
        ? null
        : ref.watch(refundCapProvider(invoiceId, memo.returnNo));
    final draft = memo == null || cap?.value == null
        ? null
        : RefundDraft(
            invoiceId: invoiceId,
            memo: memo,
            cap: cap!.requireValue,
            method: _method,
            amount: _amount.text,
            reason: _reason.text,
          );
    final problems = draft?.problems ?? const <RefundDraftProblem>[];
    final locked = request.locked;

    void submit() {
      if (draft == null) return;
      if (problems.isNotEmpty) {
        setState(() => _showProblems = true);
        return;
      }
      ref.read(refundRequestProvider(invoiceId).notifier).submit(draft);
    }

    Widget fact(String label, String value) => Semantics(
      container: true,
      label: '$label $value',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          children: [
            Expanded(child: Text(label)),
            Flexible(
              child: Text(
                value,
                textAlign: TextAlign.end,
                style: theme.textTheme.titleSmall,
              ),
            ),
          ],
        ),
      ),
    );

    final unknown = request.phase == RefundRequestPhase.unknown;
    return ActionFooterLayout(
      actions: [
        if (!unknown && widget.eligible.isNotEmpty)
          FilledButton.icon(
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(52),
            ),
            onPressed:
                availability != ActionAvailability.enabled ||
                    locked ||
                    draft == null
                ? null
                : submit,
            icon: request.sending
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.payments_outlined),
            label: Text(request.sending ? 'Requesting…' : 'Request refund'),
          ),
      ],
      builder: (context, inline) => ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          ShellHeading(
            child: Semantics(
              header: true,
              child: Text(
                'Request refund',
                style: theme.textTheme.headlineSmall,
              ),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'This records returned tender against a posted credit memo. It '
            'never moves money through a bank or card provider.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 16),
          if (widget.eligible.isEmpty)
            const _Message(
              'No posted credit memo on this invoice can take a refund. A '
              'pending, approved or rejected memo, or one that already has a '
              'refund, has none.',
            )
          else ...[
            FormSection(
              title: 'Credit memo',
              children: [
                DropdownButtonFormField<int>(
                  initialValue: _memoId,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'Posted credit memo',
                    border: OutlineInputBorder(),
                  ),
                  items: [
                    for (final m in widget.eligible)
                      DropdownMenuItem(
                        value: m.id,
                        child: Text(
                          '${m.documentNo ?? m.returnNo} · ${formatMoney(m.amount)}',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ],
                  onChanged: locked
                      ? null
                      : (id) => setState(() => _memoId = id),
                ),
                Card(
                  margin: EdgeInsets.zero,
                  color: theme.colorScheme.surface,
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: switch (cap) {
                      AsyncValue(:final value?) => Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            'From the server',
                            style: theme.textTheme.labelLarge,
                          ),
                          const SizedBox(height: 6),
                          fact('Maximum refund', formatMoney(value.maximum)),
                          fact(
                            'Credit remaining on the memo',
                            formatMoney(value.creditRemaining),
                          ),
                          fact(
                            'Refundable tender (withholding excluded)',
                            formatMoney(value.refundableTender),
                          ),
                          fact(
                            'Invoice outstanding',
                            formatMoney(widget.outstanding),
                          ),
                        ],
                      ),
                      AsyncValue(hasError: true) => Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const _Message(
                            'The refund maximum could not be loaded.',
                            error: true,
                          ),
                          TextButton(
                            onPressed: () => ref.invalidate(
                              refundCapProvider(invoiceId, memo!.returnNo),
                            ),
                            child: const Text('Retry'),
                          ),
                        ],
                      ),
                      _ => const Text('Loading the refund maximum…'),
                    },
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            FormSection(
              title: 'Refund',
              children: [
                DropdownButtonFormField<RefundMethod>(
                  initialValue: _method,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'Refund method',
                    border: OutlineInputBorder(),
                  ),
                  items: [
                    for (final m in RefundMethod.values)
                      DropdownMenuItem(value: m, child: Text(m.label)),
                  ],
                  onChanged: locked
                      ? null
                      : (m) => setState(() => _method = m ?? RefundMethod.cash),
                ),
                TextField(
                  controller: _amount,
                  enabled: !locked,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  decoration: InputDecoration(
                    labelText: 'Refund amount',
                    border: const OutlineInputBorder(),
                    errorText:
                        _showProblems &&
                            problems.contains(RefundDraftProblem.amount)
                        ? RefundDraftProblem.amount.message
                        : null,
                    errorMaxLines: 3,
                  ),
                ),
                TextField(
                  controller: _reason,
                  enabled: !locked,
                  maxLines: 2,
                  decoration: InputDecoration(
                    labelText: 'Reason',
                    border: const OutlineInputBorder(),
                    errorText:
                        _showProblems &&
                            problems.contains(RefundDraftProblem.reason)
                        ? RefundDraftProblem.reason.message
                        : null,
                  ),
                ),
                if (_showProblems &&
                    problems.contains(RefundDraftProblem.nothing))
                  _Message(RefundDraftProblem.nothing.message, error: true),
              ],
            ),
            const SizedBox(height: 16),
            if (unknown) ...[
              const _Message(refundUnknownMessage, error: true),
              const SizedBox(height: 8),
              OutlinedButton(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, 48),
                ),
                onPressed: availability == ActionAvailability.enabled
                    ? () => ref
                          .read(refundRequestProvider(invoiceId).notifier)
                          .retry()
                    : null,
                child: const Text('Try again'),
              ),
            ],
            if (disabledReason(availability) case final reason?)
              _Message(reason),
            if (request.failure case final failure?)
              _Message(failure.message, error: true),
          ],
          ...inline,
        ],
      ),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message(this.text, {this.error = false});

  final String text;
  final bool error;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Semantics(
        liveRegion: true,
        child: Text(
          text,
          style: error
              ? theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.error,
                )
              : theme.textTheme.bodyMedium,
        ),
      ),
    );
  }
}
