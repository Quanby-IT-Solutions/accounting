import 'package:flutter/material.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// INV-8: Save and Save & Post for a saved draft, and what happened.

const saveDraftLabel = 'Save Draft';
const saveCorrectedDraftLabel = 'Save corrected draft';
const saveAndPostLabel = 'Save & Post';
const sendingLabel = 'Sending\u2026';
const recoveredDraftText =
    'The server saved this invoice as a draft but did not post it. It stays '
    'the same record: Save & Post posts it, and never creates a second '
    'invoice.';
const unsavedEditsText = 'You have changes that are not saved yet.';
const editNeedsPreviewText =
    'Save & Post is available once the server preview is ready.';
const editOfflineText =
    'You\u2019re offline. Save Draft keeps these changes on this phone and '
    'sends them when you reconnect. Posting needs a connection.';
const editQueuedText =
    'Saved on this phone, will sync. The server still has the earlier draft, '
    'so post it after the change is sent (Invoices \u2192 Waiting changes).';
const updateRefusedText =
    'The server did not save these changes. The draft keeps what was last '
    'saved, and your entries are still here. Check the reasons below.';
const postRefusedText =
    'The server did not post this draft. It is still the same saved record, '
    'with your entries. Fix the reasons below and Save & Post again.';
const editDeniedText =
    'The server refused this: your account can\u2019t edit or post invoices '
    'here. The draft is unchanged.';
const editUnknownText =
    'The answer was lost, so this change may or may not have reached the '
    'server. The record and your entries are kept. Try again sends the same '
    'request, which the server applies only once.';

/// The saved draft's line, e.g. "Draft #41 · saved, not posted".
String savedDraftLabel(int id) => 'Draft #$id \u00b7 saved, not posted';

class InvoiceDraftEditSection extends StatelessWidget {
  const InvoiceDraftEditSection({
    super.key,
    required this.controller,
    required this.canPost,
    this.onOpenRegister,
    this.part = SubmitPart.all,
    this.amountDue,
    this.onCancel,
    this.numbersBlocked,
  });

  /// Why it can't be posted: no invoice number is left.
  final String? numbersBlocked;

  /// RON-419: leaves the form, asking first while it has changes.
  final VoidCallback? onCancel;

  /// The server's current amount due, shown above the buttons; `null`
  /// while there is no current preview.
  final String? amountDue;

  final SubmitPart part;

  final InvoiceDraftController controller;

  /// Whether the account holds `invoice.post.write`.
  final bool canPost;
  final VoidCallback? onOpenRegister;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final id = controller.recordId;
    if (id == null) return const SizedBox.shrink();
    final phase = controller.submitPhase;
    final sending = phase == SubmitPhase.sending;
    final postFailed = controller.lastWrite == WriteOperation.invoicePost;
    final actions = part != SubmitPart.body;
    final messages = part != SubmitPart.footer;
    final helper = AppTypography.helper(theme);
    final due = amountDue;
    return Semantics(
      container: true,
      liveRegion: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (messages) ...[
            Text(savedDraftLabel(id), style: theme.textTheme.titleSmall),
            if (controller.correctingDraft) ...[
              const SizedBox(height: AppSpacing.s8),
              Text(
                'Before posting, complete: '
                '${controller.loadedDraft!.incompleteFields.join(', ')}. Save '
                'the corrected draft first.',
                key: const ValueKey('invoice-correcting'),
                style: helper,
              ),
            ],
            if (controller.recovered) ...[
              const SizedBox(height: AppSpacing.s8),
              const EditorCallout(
                hue: StatusHue.caution,
                icon: Icons.info_outline,
                children: [
                  Text(recoveredDraftText, key: ValueKey('invoice-recovered')),
                ],
              ),
            ],
            const SizedBox(height: AppSpacing.s8),
          ],
          if (phase == SubmitPhase.unknown && messages)
            OutcomeUnknownCard(
              key: const ValueKey('invoice-edit-unknown'),
              title: 'Outcome unknown',
              message: editUnknownText,
              retryLabel: 'Try again',
              onRetry: controller.retryWrite,
              onOpenRegister: onOpenRegister,
            )
          else if (phase != SubmitPhase.unknown && actions) ...[
            if (due != null)
              HiddenWithKeyboard(
                label: 'Amount due ${formatMoney(due)}',
                child: Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.s8),
                  child: EditorFooterTotal(due, inline: true),
                ),
              ),
            if (controller.correctingDraft)
              FilledButton(
                style: primaryActionStyle,
                key: const ValueKey('invoice-save-corrected'),
                onPressed: canPost && controller.canSaveDraft
                    ? controller.saveDraft
                    : null,
                child: Text(sending ? sendingLabel : saveCorrectedDraftLabel),
              )
            else ...[
              FilledButton(
                style: primaryActionStyle,
                key: const ValueKey('invoice-save-post'),
                onPressed:
                    canPost &&
                        numbersBlocked == null &&
                        controller.canSaveAndPost
                    ? controller.saveAndPost
                    : null,
                child: Text(sending ? sendingLabel : saveAndPostLabel),
              ),
              const SizedBox(height: AppSpacing.s8),
              OutlinedButton(
                key: const ValueKey('invoice-save-draft'),
                onPressed: canPost && controller.canSaveDraft
                    ? controller.saveDraft
                    : null,
                child: const Text(saveDraftLabel),
              ),
            ],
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
          ],
          if (actions && !canPost)
            _reason(
              'Your account can\u2019t post invoices in this workspace.',
              helper,
            )
          else if (actions && controller.savedOnPhone)
            _reason(editQueuedText, helper)
          else if (actions && controller.canSaveOffline)
            _reason(editOfflineText, helper)
          else if (actions && numbersBlocked != null)
            _reason(numbersBlocked!, helper)
          else if (actions &&
              !sending &&
              phase != SubmitPhase.unknown &&
              !controller.canSaveAndPost)
            _reason(controller.saveBlock ?? editNeedsPreviewText, helper)
          else if (actions && controller.hasUnsavedEdits && !sending)
            _reason(unsavedEditsText, helper),
          if (messages && phase == SubmitPhase.refused)
            EditorCallout(
              children: [
                Text(
                  controller.submitErrors.contains(recordSaveFailedText)
                      ? recordSaveFailedText
                      : postFailed
                      ? postRefusedText
                      : updateRefusedText,
                ),
                for (final reason in controller.submitErrors)
                  if (reason != recordSaveFailedText)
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
              children: [Text(editDeniedText)],
            ),
        ],
      ),
    );
  }

  static Widget _reason(String text, TextStyle style) => Padding(
    padding: const EdgeInsets.only(top: AppSpacing.s8),
    child: Text(text, style: style),
  );
}
