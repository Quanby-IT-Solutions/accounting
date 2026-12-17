import 'dart:async';

import 'package:flutter/material.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

/// RON-419: Save as Draft, its outcomes, and the saved or posted invoice.
/// A new invoice is saved without a number; posting it gives it one.

const saveAsDraftLabel = 'Save as Draft';
const savingLabel = 'Saving\u2026';
const saveNeedsPreviewText =
    'The draft is saved once the server has worked out the totals.';
const saveRefusedTotalsText = 'Check the reasons shown in the form.';
const continueOfflineLabel = 'Continue offline';
const continueOfflineText =
    'You\u2019re offline. Your entries are kept. Continue to save this invoice '
    'on this device.';
const createRefusedText =
    'The server did not save this invoice. Check the reasons below.';
const createDeniedText =
    'The server refused this invoice: your account can\u2019t create invoices '
    'here. Nothing was saved.';
const outcomeUnknownTitle = 'Outcome unknown';
const outcomeUnknownText =
    'The answer was lost, so this draft may or may not have been saved. '
    'Your entries are kept. Check the invoice register before trying again; '
    'Try again sends the same request, which the server saves only once.';
const tryAgainLabel = 'Try again';

/// Reasons that say by themselves that nothing was sent.
const _unsentReasons = {recordSaveFailedText, noConnectionText};

/// Which part of a submit section to build: everything, the actions pinned
/// in the screen's footer, or what stays in the scrolling form.
enum SubmitPart { all, footer, body }

/// The form's last section: the Save as Draft button and what happened.
/// UIUX-P5: in the footer the server's amount due sits at the left of the
/// 56 dp button; the reason it is off stays under it, in words.
class InvoiceSubmitSection extends StatelessWidget {
  const InvoiceSubmitSection({
    super.key,
    required this.controller,
    this.onCancel,
    this.onOpenRegister,
    this.part = SubmitPart.all,
    this.amountDue,
    this.offlineReason,
    this.onContinueOffline,
    this.numbersBlocked,
  });

  /// Why no new invoice can be created: no invoice number is left.
  final String? numbersBlocked;

  /// With no connection, why nothing can be saved here; `null` online.
  final String? offlineReason;

  /// With no connection, takes the entries to the offline form.
  final VoidCallback? onContinueOffline;

  final SubmitPart part;
  final InvoiceDraftController controller;

  /// Leaves the form, asking first while it has entries.
  final VoidCallback? onCancel;
  final VoidCallback? onOpenRegister;

  /// The server's current amount due, shown beside the button; `null`
  /// while there is no current preview.
  final String? amountDue;

  @override
  Widget build(BuildContext context) {
    final phase = controller.submitPhase;
    final sending = phase == SubmitPhase.sending;
    final saving = sending || controller.saveWaiting;
    // Why a press can't save yet; `null` when it can, or only waits for the
    // totals.
    final blocked =
        numbersBlocked ??
        (controller.canCreateAndPost
            ? null
            : controller.saveBlock ??
                  controller.withholdingAllocation.error ??
                  offlineReason ??
                  (controller.phase == PreviewPhase.refused
                      ? saveRefusedTotalsText
                      : null));
    void press() {
      if (blocked == null) {
        unawaited(controller.pressSave());
        return;
      }
      ScaffoldMessenger.maybeOf(context)
        ?..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(behavior: SnackBarBehavior.floating, content: Text(blocked)),
        );
    }

    final actions = part != SubmitPart.body;
    final messages = part != SubmitPart.footer;
    // Nothing to say: no empty live region (it breaks the semantics pass
    // while a route above the form pops).
    if (!actions &&
        phase != SubmitPhase.unknown &&
        phase != SubmitPhase.refused &&
        phase != SubmitPhase.denied) {
      return const SizedBox.shrink();
    }
    final goOffline = sending ? null : onContinueOffline;
    final due = goOffline == null ? amountDue : null;
    final button = goOffline != null
        ? FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size(0, AppSizes.control),
            ),
            key: const ValueKey('invoice-continue-offline'),
            onPressed: goOffline,
            child: const Text(continueOfflineLabel),
          )
        : FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size(0, AppSizes.control),
            ),
            key: const ValueKey('invoice-save-as-draft'),
            // Never greyed out while it can be pressed (owner, 2026-12-17).
            onPressed: saving ? null : press,
            child: saving
                ? const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      SizedBox.square(
                        dimension: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                      SizedBox(width: 8),
                      Text(savingLabel),
                    ],
                  )
                : const Text(saveAsDraftLabel),
          );
    return Semantics(
      container: true,
      liveRegion: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (phase == SubmitPhase.unknown) ...[
            if (messages)
              _UnknownCard(
                controller: controller,
                onOpenRegister: onOpenRegister,
              ),
          ] else if (actions)
            due == null
                ? button
                : TotalBesideAction(amount: due, action: button),
          if (actions && goOffline != null && phase != SubmitPhase.unknown)
            const _FooterReason(continueOfflineText)
          else if (actions &&
              phase == SubmitPhase.editing &&
              (blocked != null || !controller.canCreateAndPost))
            _FooterReason(blocked ?? saveNeedsPreviewText),
          if (actions && phase != SubmitPhase.unknown)
            if (onCancel case final cancel?)
              HiddenWithKeyboard(
                child: Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.s4),
                  child: TextButton(
                    key: const ValueKey('invoice-cancel'),
                    onPressed: sending ? null : cancel,
                    child: const Text('Cancel'),
                  ),
                ),
              ),
          if (messages && phase == SubmitPhase.refused)
            EditorCallout(
              children: [
                Text(
                  controller.submitErrors
                          .where(_unsentReasons.contains)
                          .firstOrNull ??
                      createRefusedText,
                ),
                for (final reason in controller.submitErrors)
                  if (!_unsentReasons.contains(reason))
                    Padding(
                      padding: const EdgeInsets.only(top: AppSpacing.s4),
                      child: Text(
                        reason,
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ),
              ],
            ),
          if (messages && phase == SubmitPhase.denied)
            const EditorCallout(
              icon: Icons.lock_outline,
              children: [Text(createDeniedText)],
            ),
        ],
      ),
    );
  }
}

/// The server's amount due at the left of [action]. While the keyboard is
/// up the figure is put away and the action takes the whole bar (UX-001).
class TotalBesideAction extends StatelessWidget {
  const TotalBesideAction({
    super.key,
    required this.amount,
    required this.action,
  });

  final String amount;
  final Widget action;

  @override
  Widget build(BuildContext context) => ViewHeightBuilder(
    child: action,
    builder: (context, _, action) {
      final keyboard =
          MediaQueryData.fromView(View.of(context)).viewInsets.bottom > 0;
      if (keyboard) {
        // Still read by a screen reader, as before.
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              label: 'Amount due ${formatMoney(amount)}',
              child: const SizedBox.shrink(),
            ),
            action,
          ],
        );
      }
      return Row(
        children: [
          Expanded(child: EditorFooterTotal(amount)),
          const SizedBox(width: AppSpacing.s12),
          Flexible(child: action),
        ],
      );
    },
  );
}

/// Why Save as Draft is off; put away while the keyboard is up (UX-001).
class _FooterReason extends StatelessWidget {
  const _FooterReason(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => HiddenWithKeyboard(
    label: text,
    child: Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s8),
      child: Text(text, style: AppTypography.helper(Theme.of(context))),
    ),
  );
}

/// An answer that was lost (P08): its own neutral state, never red.
class _UnknownCard extends StatelessWidget {
  const _UnknownCard({required this.controller, this.onOpenRegister});

  final InvoiceDraftController controller;
  final VoidCallback? onOpenRegister;

  @override
  Widget build(BuildContext context) {
    final id = controller.operationId;
    return OutcomeUnknownCard(
      key: const ValueKey('invoice-outcome-unknown'),
      title: outcomeUnknownTitle,
      message: outcomeUnknownText,
      detail: id == null ? null : 'Record ID: $id',
      retryLabel: tryAgainLabel,
      onRetry: controller.retryCreate,
      onOpenRegister: onOpenRegister,
    );
  }
}

/// The editor's unknown-outcome note: what is known, Try again (the same
/// request) and the way to the register.
class OutcomeUnknownCard extends StatelessWidget {
  const OutcomeUnknownCard({
    super.key,
    required this.title,
    required this.message,
    required this.retryLabel,
    required this.onRetry,
    this.detail,
    this.onOpenRegister,
  });

  final String title;
  final String message;
  final String? detail;
  final String retryLabel;
  final VoidCallback onRetry;
  final VoidCallback? onOpenRegister;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final note = detail;
    return EditorCallout(
      hue: StatusHue.neutral,
      icon: Icons.help_outline,
      children: [
        Text(title, style: AppTypography.rowTitle(theme)),
        const SizedBox(height: AppSpacing.s4),
        Text(message),
        if (note != null) ...[
          const SizedBox(height: AppSpacing.s4),
          Text(note, style: theme.textTheme.bodySmall),
        ],
        const SizedBox(height: AppSpacing.s8),
        Wrap(
          spacing: AppSpacing.s8,
          runSpacing: AppSpacing.s8,
          children: [
            FilledButton(onPressed: onRetry, child: Text(retryLabel)),
            if (onOpenRegister != null)
              OutlinedButton(
                onPressed: onOpenRegister,
                child: const Text('Open invoice register'),
              ),
          ],
        ),
      ],
    );
  }
}

/// RON-419: after Save as Draft: the saved draft, which has no number yet.
class InvoiceSavedDraftView extends StatelessWidget {
  const InvoiceSavedDraftView({
    super.key,
    required this.id,
    required this.onOpen,
    required this.onNew,
  });

  final int id;
  final VoidCallback onOpen;
  final VoidCallback onNew;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ActionFooterLayout(
      actions: [
        FilledButton(
          style: primaryActionStyle,
          onPressed: onOpen,
          child: const Text('Open draft'),
        ),
        const SizedBox(height: AppSpacing.s8),
        OutlinedButton(onPressed: onNew, child: const Text('New invoice')),
      ],
      builder: (context, inline) => ListView(
        key: const ValueKey('invoice-saved-draft'),
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 24, 16, 32),
        ),
        children: [
          const Center(child: AppAvatar(icon: Icons.check, size: 56)),
          const SizedBox(height: AppSpacing.s12),
          Semantics(
            header: true,
            liveRegion: true,
            child: Text(
              'Saved as draft $id',
              textAlign: TextAlign.center,
              style: theme.textTheme.headlineSmall,
            ),
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(
            savedDraftHelpText,
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          ...inline,
        ],
      ),
    );
  }
}

const savedDraftHelpText =
    'It has no invoice number yet. The next invoice number is given when you '
    'post it.';

/// The success screen after Save & Post (UIUX-P5: a result, centred):
/// the server's official number, the total it posted, then the facts, with
/// the way to the invoice (INV-2) pinned at the bottom.
class InvoicePostedView extends StatelessWidget {
  const InvoicePostedView({
    super.key,
    required this.invoice,
    required this.onOpen,
    required this.onNew,
  });

  final PostedInvoice invoice;
  final VoidCallback onOpen;
  final VoidCallback onNew;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final facts = [
      if (invoice.transactionDate.isNotEmpty)
        FactRow('Invoice date', invoice.transactionDate),
      // INV-7 AC3: a charge invoice is a receivable; nothing is paid.
      if (invoice.isCharge) ...[
        const FactRow(
          'Sale',
          'Charge sale',
          key: ValueKey('invoice-posted-charge'),
        ),
        if (invoice.dueDate.isNotEmpty) FactRow('Due date', invoice.dueDate),
        if (invoice.terms.isNotEmpty) FactRow('Terms', invoice.terms),
        if (invoice.balanceDue.isNotEmpty)
          FactRow(
            'Balance due',
            '${invoice.balanceDue} \u00b7 Paid '
                '${invoice.amountPaid.isEmpty ? '0.00' : invoice.amountPaid}',
            key: const ValueKey('invoice-posted-balance'),
          ),
      ],
    ];
    return ActionFooterLayout(
      actions: [
        FilledButton(
          style: primaryActionStyle,
          onPressed: onOpen,
          child: const Text('Open invoice'),
        ),
        const SizedBox(height: AppSpacing.s8),
        OutlinedButton(onPressed: onNew, child: const Text('New invoice')),
      ],
      builder: (context, inline) => ListView(
        key: const ValueKey('invoice-posted'),
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 24, 16, 32),
        ),
        children: [
          const Center(child: AppAvatar(icon: Icons.check, size: 56)),
          const SizedBox(height: AppSpacing.s12),
          Semantics(
            header: true,
            liveRegion: true,
            child: Text(
              'Invoice posted',
              textAlign: TextAlign.center,
              style: theme.textTheme.headlineSmall,
            ),
          ),
          const SizedBox(height: AppSpacing.s4),
          Semantics(
            container: true,
            label: 'Official number',
            child: Text(
              invoice.number,
              textAlign: TextAlign.center,
              style: theme.textTheme.titleMedium?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ),
          if (invoice.totalAmountDue.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.s24),
            SummaryHeader(
              label: 'Total due',
              amount: invoice.totalAmountDue,
              status: 'Posted',
              statusTone: StatusTone.info,
              centered: true,
            ),
          ],
          if (facts.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.s16),
            EditorGroup(
              title: 'Details',
              children: [
                for (final (index, fact) in facts.indexed) ...[
                  if (index > 0) const SizedBox(height: AppSpacing.s12),
                  fact,
                ],
              ],
            ),
          ],
          ...inline,
        ],
      ),
    );
  }
}
