import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:flutter/material.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// INV-6: Create & Post, its outcomes, and the posted invoice.

const createAndPostLabel = 'Create & Post';
const postingLabel = 'Posting\u2026';
const postNotGrantedReason =
    'Your account can\u2019t post invoices in this workspace.';
const postNeedsPreviewText =
    'Create & Post is available once the server preview is ready.';
const createRefusedText =
    'The server did not post this invoice. Nothing was saved. Check the '
    'reasons below.';
const createDeniedText =
    'The server refused this invoice: your account can\u2019t post invoices '
    'here. Nothing was saved.';
const outcomeUnknownTitle = 'Outcome unknown';
const outcomeUnknownText =
    'The answer was lost, so this invoice may or may not have been posted. '
    'Your entries are kept. Check the invoice register before trying again; '
    'Try again sends the same request, which the server posts only once.';
const tryAgainLabel = 'Try again';

/// Which part of a submit section to build: everything, the actions pinned
/// in the screen's footer, or what stays in the scrolling form.
enum SubmitPart { all, footer, body }

/// The editor's last section: the Create & Post button and what happened.
class InvoiceSubmitSection extends StatelessWidget {
  const InvoiceSubmitSection({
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
    final phase = controller.submitPhase;
    final sending = phase == SubmitPhase.sending;
    final enabled = canPost && controller.canCreateAndPost;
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
            FilledButton(
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
              ),
              key: const ValueKey('invoice-create-post'),
              onPressed: enabled ? controller.createAndPost : null,
              child: sending
                  ? const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        SizedBox.square(
                          dimension: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                        SizedBox(width: 8),
                        Text(postingLabel),
                      ],
                    )
                  : const Text(createAndPostLabel),
            ),
          if (actions && !canPost)
            _FooterReason(postNotGrantedReason)
          else if (actions &&
              phase == SubmitPhase.editing &&
              !controller.canCreateAndPost)
            _FooterReason(postNeedsPreviewText),
          if (messages && phase == SubmitPhase.refused) ...[
            Text(
              controller.submitErrors.contains(recordSaveFailedText)
                  ? recordSaveFailedText
                  : createRefusedText,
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
          if (messages && phase == SubmitPhase.denied) Text(createDeniedText),
        ],
      ),
    );
  }
}

/// Why Create & Post is off; put away while the keyboard is up (UX-001).
class _FooterReason extends StatelessWidget {
  const _FooterReason(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => HiddenWithKeyboard(
    label: text,
    child: Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Text(text, style: Theme.of(context).textTheme.bodySmall),
    ),
  );
}

class _UnknownCard extends StatelessWidget {
  const _UnknownCard({required this.controller, this.onOpenRegister});

  final InvoiceDraftController controller;
  final VoidCallback? onOpenRegister;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final id = controller.operationId;
    return Card(
      key: const ValueKey('invoice-outcome-unknown'),
      color: theme.colorScheme.errorContainer,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(outcomeUnknownTitle, style: theme.textTheme.titleMedium),
            const SizedBox(height: 4),
            Text(outcomeUnknownText),
            if (id != null) ...[
              const SizedBox(height: 4),
              Text('Record ID: $id', style: theme.textTheme.bodySmall),
            ],
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              children: [
                FilledButton(
                  onPressed: controller.retryCreate,
                  child: const Text(tryAgainLabel),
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
    );
  }
}

/// The success screen after Create & Post: the server's official number
/// and date, with a link to the invoice (INV-2).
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
    return ListView(
      key: const ValueKey('invoice-posted'),
      padding: AppLayout.scrollPadding(
        context,
        const EdgeInsets.fromLTRB(16, 24, 16, 32),
      ),
      children: [
        Icon(
          Icons.check_circle,
          size: 48,
          color: BrandColors.accentInk(theme.colorScheme),
        ),
        const SizedBox(height: 12),
        Semantics(
          header: true,
          liveRegion: true,
          child: Text(
            'Invoice posted',
            textAlign: TextAlign.center,
            style: theme.textTheme.headlineSmall,
          ),
        ),
        const SizedBox(height: 16),
        ListTile(
          title: const Text('Official number'),
          subtitle: Text(invoice.number),
        ),
        if (invoice.transactionDate.isNotEmpty)
          ListTile(
            title: const Text('Invoice date'),
            subtitle: Text(invoice.transactionDate),
          ),
        if (invoice.totalAmountDue.isNotEmpty)
          ListTile(
            title: const Text('Total due'),
            subtitle: Text(invoice.totalAmountDue),
          ),
        // INV-7 AC3: a charge invoice is a receivable; nothing is paid.
        if (invoice.isCharge) ...[
          const ListTile(
            key: ValueKey('invoice-posted-charge'),
            title: Text('Sale'),
            subtitle: Text('Charge sale'),
          ),
          if (invoice.dueDate.isNotEmpty)
            ListTile(
              title: const Text('Due date'),
              subtitle: Text(invoice.dueDate),
            ),
          if (invoice.terms.isNotEmpty)
            ListTile(title: const Text('Terms'), subtitle: Text(invoice.terms)),
          if (invoice.balanceDue.isNotEmpty)
            ListTile(
              key: const ValueKey('invoice-posted-balance'),
              title: const Text('Balance due'),
              subtitle: Text(
                '${invoice.balanceDue} \u00b7 Paid '
                '${invoice.amountPaid.isEmpty ? '0.00' : invoice.amountPaid}',
              ),
            ),
        ],
        const SizedBox(height: 16),
        FilledButton(onPressed: onOpen, child: const Text('Open invoice')),
        const SizedBox(height: 8),
        OutlinedButton(onPressed: onNew, child: const Text('New invoice')),
      ],
    );
  }
}
