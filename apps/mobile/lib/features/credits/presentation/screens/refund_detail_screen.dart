import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/providers/refund_decision_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/features/credits/presentation/screens/invoice_credits_screen.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/app_styles.dart';

const _refusedMessage =
    'This refund is not in your current workspace, or your account does not '
    'have access to it.';

/// One linked refund (CRD-6): its facts from the refund history just
/// loaded, with Approve, Reject and Post where the server allows them. Every
/// action takes `credit.refund.manage` and both histories, so it is disabled,
/// with the reason, while either refreshes or failed (P11, RF-7). A refund
/// is a record: nothing here moves money.
class RefundDetailScreen extends ConsumerWidget {
  const RefundDetailScreen({
    super.key,
    required this.invoiceId,
    required this.refundId,
  });

  final int invoiceId;
  final int refundId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.creditMemoView)) {
      return const StateView(ViewState.denied, message: _refusedMessage);
    }
    final memos = ref.watch(invoiceCreditMemosProvider(invoiceId));
    final refunds = ref.watch(invoiceRefundsProvider(invoiceId));
    final history = creditHistoryReadiness(memos, refunds);
    // A reload keeps the refund on screen; its actions wait meanwhile.
    if (refunds.hasValue && refunds.isLoading) {
      final refund = refunds.value!.where((r) => r.id == refundId).firstOrNull;
      if (refund != null) {
        return _RefundDetail(
          refund: refund,
          invoiceId: invoiceId,
          history: history,
        );
      }
    }
    return refunds.when(
      loading: () => const StateView(ViewState.loading),
      error: (error, _) => isCreditRefusal(error)
          ? const StateView(ViewState.denied, message: _refusedMessage)
          : StateView(
              viewStateForError(error),
              onRetry: () => ref.invalidate(invoiceRefundsProvider(invoiceId)),
            ),
      data: (list) {
        final refund = list.where((r) => r.id == refundId).firstOrNull;
        if (refund == null) {
          return const StateView(ViewState.denied, message: _refusedMessage);
        }
        return _RefundDetail(
          refund: refund,
          invoiceId: invoiceId,
          history: history,
        );
      },
    );
  }
}

class _RefundDetail extends ConsumerWidget {
  const _RefundDetail({
    required this.refund,
    required this.invoiceId,
    required this.history,
  });

  final CreditRefund refund;
  final int invoiceId;
  final HistoryReadiness history;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final managed =
        access != null &&
        actionAvailability(access, Capability.creditRefundManage) !=
            ActionAvailability.hidden;
    final canPost = canPostRefund(refund) && managed;
    final canDecide = canRejectRefund(refund) && managed;
    final requested = refund.requestedAt;
    final memoNo = memoNumberFor(
      ref.watch(invoiceCreditMemosProvider(invoiceId)).value,
      refund.linkedReturnRef,
    );
    final rows = <(String, String)>[
      ('Status', refund.status.label),
      ('Posting', refund.posted ? 'Posted' : 'Not posted'),
      ('Method', refund.methodLabel),
      ('Amount', formatMoney(refund.amount)),
      ('Source invoice', refund.sourceInvoiceNo),
      if (memoNo != null) ('Credit memo', memoNo),
      ('Reason', refund.reason),
      ('Requested', requested == null ? '—' : formatManilaInstant(requested)),
    ];
    // UIUX-P5: status and figure first, where the refund stands, its facts,
    // then the decisions in the bottom bar: the step forward filled, Reject
    // outlined.
    return ActionFooterLayout(
      actions: [
        if (canPost)
          RefundPostAction(
            invoiceId: invoiceId,
            refund: refund,
            history: history,
          ),
        if (canDecide)
          Padding(
            padding: EdgeInsets.only(top: canPost ? AppSpacing.s8 : 0),
            child: RefundDecisions(
              invoiceId: invoiceId,
              refund: refund,
              history: history,
              // The post action above already says why both are off.
              showReason: !canPost,
            ),
          ),
      ],
      builder: (context, inline) => ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          ShellHeading(
            location: '/credit-memos/invoices/$invoiceId/refunds/${refund.id}',
            title: 'Refund ${refund.refundNo}',
            child: const SizedBox.shrink(),
          ),
          SummaryHeader(
            label: 'Refund ${refund.refundNo}',
            amount: refund.amount,
            status: refund.status.label,
            caption: [
              refund.methodLabel,
              'Invoice ${refund.sourceInvoiceNo}',
              if (memoNo != null) 'for $memoNo',
            ].join(' · '),
          ),
          const SizedBox(height: AppSpacing.s16),
          creditStepTrack(refund.status, posted: refund.posted),
          const SizedBox(height: AppSpacing.s16),
          const AppGroupLabel('Refund'),
          CreditFacts(rows),
          const SizedBox(height: AppSpacing.s16),
          const ReasonLine(
            'A refund is a record. This app never moves money through a bank '
            'or card provider.',
          ),
          ...inline,
        ],
      ),
    );
  }
}

/// Why the actions are off, and what went wrong, in words above them. An
/// unknown outcome is neutral, never red (P08).
Widget _messages(
  ActionAvailability availability,
  String? failure, {
  bool unknown = false,
  bool showReason = true,
}) => Column(
  crossAxisAlignment: CrossAxisAlignment.stretch,
  mainAxisSize: MainAxisSize.min,
  children: [
    if (disabledReason(availability) case final reason? when showReason)
      Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.s8),
        child: ReasonLine(reason),
      ),
    if (failure != null)
      Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.s8),
        child: unknown
            ? ReasonLine(failure, icon: Icons.help_outline)
            : ErrorLine(failure),
      ),
  ],
);

/// Approve (pending only) and Reject (pending or approved), each with a
/// required reason in a dialog (AC1, AC2).
class RefundDecisions extends ConsumerWidget {
  const RefundDecisions({
    super.key,
    required this.invoiceId,
    required this.refund,
    required this.history,
    this.showReason = true,
  });

  final int invoiceId;
  final CreditRefund refund;
  final HistoryReadiness history;

  /// Off when another action beside it already gives the same reason.
  final bool showReason;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final availability = actionAvailability(
      access,
      Capability.creditRefundManage,
      revalidation: ref.watch(resumeRevalidationProvider),
      history: history,
    );
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final provider = refundDecisionProvider(invoiceId, refund.id);
    final state = ref.watch(provider);
    ref.listen(provider, (previous, next) {
      if (next.phase == RefundDecisionPhase.done &&
          previous?.phase != RefundDecisionPhase.done) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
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
    final unknown = state.phase == RefundDecisionPhase.unknown;

    Future<void> run(RefundDecisionAction action) async {
      final notifier = ref.read(provider.notifier);
      if (unknown && state.action == action && state.reason != null) {
        return notifier.decide(action, state.reason!);
      }
      final reason = await showDialog<String>(
        context: context,
        builder: (_) => _ReasonDialog(action: action, refund: refund),
      );
      if (reason != null) await notifier.decide(action, reason);
    }

    bool allowed(RefundDecisionAction action) =>
        enabled && (!unknown || state.action == action);
    String label(RefundDecisionAction action, String text) =>
        unknown && state.action == action ? 'Try again: $text' : text;

    final reject = OutlinedButton.icon(
      style: outlinedActionStyle(foreground: theme.colorScheme.error),
      onPressed: allowed(RefundDecisionAction.reject)
          ? () => run(RefundDecisionAction.reject)
          : null,
      icon: const Icon(Icons.block),
      label: Text(label(RefundDecisionAction.reject, 'Reject')),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (state.sending)
          const Padding(
            padding: EdgeInsets.only(bottom: AppSpacing.s8),
            child: LinearProgressIndicator(),
          ),
        _messages(
          availability,
          state.failure?.message,
          unknown: unknown,
          showReason: showReason,
        ),
        ActionPair(
          primary: canApproveRefund(refund)
              ? FilledButton.icon(
                  style: primaryActionStyle(),
                  onPressed: allowed(RefundDecisionAction.approve)
                      ? () => run(RefundDecisionAction.approve)
                      : null,
                  icon: const Icon(Icons.check),
                  label: Text(label(RefundDecisionAction.approve, 'Approve')),
                )
              : null,
          other: reject,
        ),
      ],
    );
  }
}

class _ReasonDialog extends StatefulWidget {
  const _ReasonDialog({required this.action, required this.refund});

  final RefundDecisionAction action;
  final CreditRefund refund;

  @override
  State<_ReasonDialog> createState() => _ReasonDialogState();
}

class _ReasonDialogState extends State<_ReasonDialog> {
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
    final approve = widget.action == RefundDecisionAction.approve;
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
            ? 'Approve ${widget.refund.refundNo}?'
            : 'Reject ${widget.refund.refundNo}?',
      ),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            approve
                ? 'Approval lets this refund be posted; posting is a separate '
                      'step.'
                : 'Rejection ends this refund request. Its credit memo can '
                      'take a new refund request afterwards.',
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

/// Post an approved refund (AC1, AC3): confirmed first, then sent once with
/// its `operation_record` UUID.
class RefundPostAction extends ConsumerWidget {
  const RefundPostAction({
    super.key,
    required this.invoiceId,
    required this.refund,
    required this.history,
  });

  final int invoiceId;
  final CreditRefund refund;
  final HistoryReadiness history;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final availability = actionAvailability(
      access,
      Capability.creditRefundManage,
      revalidation: ref.watch(resumeRevalidationProvider),
      history: history,
    );
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final provider = refundPostProvider(invoiceId, refund.id);
    final state = ref.watch(provider);
    ref.listen(provider, (previous, next) {
      if (next.phase == RefundPostPhase.posted &&
          previous?.phase != RefundPostPhase.posted) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            const SnackBar(
              behavior: SnackBarBehavior.floating,
              content: Text('Refund posted. No money is moved by this app.'),
            ),
          );
      }
    });
    final unknown = state.phase == RefundPostPhase.unknown;
    final enabled =
        availability == ActionAvailability.enabled && !state.sending;

    Future<void> confirmAndPost() async {
      final notifier = ref.read(provider.notifier);
      if (unknown) return notifier.retry();
      final ok = await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
          scrollable: true,
          title: Text('Post ${refund.refundNo}?'),
          content: Text(
            'Posting records a ${refund.methodLabel.toLowerCase()} refund of '
            '${formatMoney(refund.amount)} against invoice '
            '${refund.sourceInvoiceNo}, once. It cannot be undone. Sales and '
            'VAT are not reduced again; the credit memo already did that.',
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
        _messages(availability, state.failure?.message, unknown: unknown),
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
                : 'Post refund',
          ),
        ),
      ],
    );
  }
}
