import 'package:flutter/material.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// INV-8: Save and Save & Post for a saved draft, and what happened.

const saveDraftLabel = 'Save draft';
const saveAndPostLabel = 'Save & Post';
const sendingLabel = 'Sending\u2026';
const recoveredDraftText =
    'The server saved this invoice as a draft but did not post it. It stays '
    'the same record: Save & Post posts it, and never creates a second '
    'invoice.';
const unsavedEditsText = 'You have changes that are not saved yet.';
const editNeedsPreviewText =
    'Save & Post is available once the server preview is ready.';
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
  });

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
    return Semantics(
      container: true,
      liveRegion: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (messages) ...[
            Text(savedDraftLabel(id), style: theme.textTheme.titleSmall),
            if (controller.recovered) ...[
              const SizedBox(height: 4),
              Text(
                recoveredDraftText,
                key: const ValueKey('invoice-recovered'),
              ),
            ],
            const SizedBox(height: 8),
          ],
          if (phase == SubmitPhase.unknown && messages)
            Card(
              key: const ValueKey('invoice-edit-unknown'),
              color: theme.colorScheme.errorContainer,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Outcome unknown', style: theme.textTheme.titleMedium),
                    const SizedBox(height: 4),
                    const Text(editUnknownText),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      children: [
                        FilledButton(
                          onPressed: controller.retryWrite,
                          child: const Text('Try again'),
                        ),
                        if (onOpenRegister != null)
                          OutlinedButton(
                            onPressed: onOpenRegister,
                            child: const Text('Open invoice register'),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            )
          else if (phase != SubmitPhase.unknown && actions) ...[
            FilledButton(
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
              ),
              key: const ValueKey('invoice-save-post'),
              onPressed: canPost && controller.canSaveAndPost
                  ? controller.saveAndPost
                  : null,
              child: Text(sending ? sendingLabel : saveAndPostLabel),
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              key: const ValueKey('invoice-save-draft'),
              onPressed: canPost && controller.canSaveDraft
                  ? controller.saveDraft
                  : null,
              child: const Text(saveDraftLabel),
            ),
          ],
          if (actions && !canPost)
            Text(
              'Your account can\u2019t post invoices in this workspace.',
              style: theme.textTheme.bodySmall,
            )
          else if (actions &&
              !sending &&
              phase != SubmitPhase.unknown &&
              !controller.canSaveAndPost)
            Text(editNeedsPreviewText, style: theme.textTheme.bodySmall)
          else if (actions && controller.hasUnsavedEdits && !sending)
            Text(unsavedEditsText, style: theme.textTheme.bodySmall),
          if (messages && phase == SubmitPhase.refused) ...[
            Text(
              controller.submitErrors.contains(recordSaveFailedText)
                  ? recordSaveFailedText
                  : postFailed
                  ? postRefusedText
                  : updateRefusedText,
            ),
            for (final reason in controller.submitErrors)
              if (reason != recordSaveFailedText)
                Text(
                  reason,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: theme.colorScheme.error,
                  ),
                ),
          ],
          if (messages && phase == SubmitPhase.denied)
            const Text(editDeniedText),
        ],
      ),
    );
  }
}
