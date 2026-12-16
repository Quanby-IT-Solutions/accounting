import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_scan_sheet.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';

/// RON-378: a new invoice in three steps. They only arrange the editor's
/// sections: the entries, the preview and the send stay in one
/// [InvoiceDraftController], and every step can be opened at any time.
enum InvoiceStep {
  buyer('Buyer'),
  items('Items'),
  review('Review');

  const InvoiceStep(this.label);
  final String label;
}

/// Whether the server named something to correct on [step].
bool stepNeedsAttention(InvoiceDraftController draft, InvoiceStep step) =>
    switch (step) {
      InvoiceStep.buyer =>
        draft.buyerRefusalText != null ||
            draft.buyerErrors.isNotEmpty ||
            chargePreviewFields.any(
              (field) => draft.chargeFieldErrors(field).isNotEmpty,
            ),
      InvoiceStep.items =>
        [for (var i = 0; i < draft.lines.length; i++) lineNeedsFix(draft, i)]
                .contains(true) ||
            extrasNeedAttention(draft),
      InvoiceStep.review => false,
    };

/// Whether the server refused line [index]'s quantity, price or the line.
bool lineNeedsFix(InvoiceDraftController draft, int index) =>
    draft.lineErrors(index).isNotEmpty ||
    linePreviewFields.any(
      (field) => draft.lineFieldErrors(index, field).isNotEmpty,
    );

/// Whether "Tax, discounts and notes" holds something to correct.
bool extrasNeedAttention(InvoiceDraftController draft) =>
    draft.withholdingErrors.isNotEmpty ||
    draft.allocationErrors.isNotEmpty ||
    draft.withholdingAllocation.error != null ||
    draft.benefitErrors.isNotEmpty ||
    draft.reverificationRequired ||
    draft.groupSaveBlock != null ||
    [
      for (var i = 0; i < draft.lines.length; i++)
        for (final field in const ['taxConfigId', 'discountAmount'])
          ...draft.lineFieldErrors(i, field),
    ].isNotEmpty;

/// The steps, with the scan (and, once a record is saved, Save draft) at
/// the end of the line. Done steps are filled with a check, the current one
/// is filled with its number, the others are outlined. At large text only
/// the current step is named, under the circles.
class InvoiceStepHeader extends StatelessWidget {
  const InvoiceStepHeader({
    super.key,
    required this.current,
    required this.needsAttention,
    required this.onStep,
    required this.onScan,
    this.onSaveDraft,
    this.showSaveDraft = false,
  });

  final InvoiceStep current;
  final bool Function(InvoiceStep step) needsAttention;
  final ValueChanged<InvoiceStep> onStep;

  /// Null while the entries can't change.
  final VoidCallback? onScan;

  /// Only a record the server already saved can be saved as a draft.
  final bool showSaveDraft;
  final VoidCallback? onSaveDraft;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    Widget line(bool done) => Expanded(
      child: Padding(
        padding: const EdgeInsets.only(top: AppSpacing.s16 + 3),
        child: AnimatedContainer(
          duration: AppMotion.of(context, AppMotion.durationStandard),
          curve: AppMotion.standard,
          height: 2,
          color: done ? colors.primary : colors.outlineVariant,
        ),
      ),
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.s8,
        AppSpacing.s4,
        AppSpacing.s8,
        AppSpacing.s4,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final step in InvoiceStep.values) ...[
                if (step.index > 0) line(step.index <= current.index),
                _StepButton(
                  step: step,
                  current: current,
                  attention: needsAttention(step),
                  showLabel: !large,
                  onTap: () => onStep(step),
                ),
              ],
              const SizedBox(width: AppSpacing.s8),
              IconButton.filledTonal(
                key: const ValueKey('invoice-step-scan'),
                tooltip: scanDocumentLabel,
                onPressed: onScan,
                icon: const Icon(Icons.document_scanner_outlined, size: 20),
              ),
            ],
          ),
          if (large)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s8),
              // The circles already say it to a screen reader.
              child: ExcludeSemantics(
                child: Text(
                  current.label,
                  style: theme.textTheme.labelLarge?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
          if (showSaveDraft)
            Align(
              alignment: AlignmentDirectional.centerEnd,
              child: TextButton(
                key: const ValueKey('invoice-step-save-draft'),
                onPressed: onSaveDraft,
                child: const Text('Save draft'),
              ),
            ),
        ],
      ),
    );
  }
}

class _StepButton extends StatelessWidget {
  const _StepButton({
    required this.step,
    required this.current,
    required this.attention,
    required this.showLabel,
    required this.onTap,
  });

  final InvoiceStep step;
  final InvoiceStep current;
  final bool attention;
  final bool showLabel;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final here = step == current;
    final done = step.index < current.index;
    final (wash, danger) = BrandColors.status(colors, StatusHue.danger);
    final filled = here || done;
    final ink = attention
        ? danger
        : filled
        ? colors.onPrimary
        : colors.onSurfaceVariant;
    final state = [
      if (here) 'current step',
      if (done) 'done',
      if (attention) 'needs a correction',
    ];
    return Semantics(
      container: true,
      button: true,
      selected: here,
      label: [
        'Step ${step.index + 1} of ${InvoiceStep.values.length}',
        step.label,
        ...state,
      ].join(', '),
      onTap: onTap,
      excludeSemantics: true,
      child: InkWell(
        key: ValueKey('invoice-step-${step.name}'),
        borderRadius: AppRadii.mediumRadius,
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            minWidth: AppSpacing.s48 + AppSpacing.s8,
            minHeight: AppSpacing.s48,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SizedBox(height: AppSpacing.s8),
              AnimatedContainer(
                duration: AppMotion.of(context, AppMotion.durationStandard),
                curve: AppMotion.standard,
                width: AppSpacing.s24,
                height: AppSpacing.s24,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: attention
                      ? wash
                      : filled
                      ? colors.primary
                      : colors.surface,
                  border: Border.all(
                    color: attention
                        ? danger
                        : filled
                        ? colors.primary
                        : colors.outline,
                  ),
                ),
                child: attention
                    ? Icon(Icons.priority_high, size: 14, color: ink)
                    : done
                    ? Icon(Icons.check, size: 14, color: ink)
                    : MediaQuery.withNoTextScaling(
                        child: Text(
                          '${step.index + 1}',
                          style: theme.textTheme.labelMedium?.copyWith(
                            height: 1,
                            fontWeight: FontWeight.w700,
                            color: ink,
                          ),
                        ),
                      ),
              ),
              if (showLabel) ...[
                const SizedBox(height: AppSpacing.s4),
                Text(
                  step.label,
                  style: theme.textTheme.labelMedium?.copyWith(
                    fontWeight: here ? FontWeight.w700 : FontWeight.w500,
                    color: filled ? colors.onSurface : colors.onSurfaceVariant,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Who is being invoiced and how, on the steps after Buyer, with the way
/// back to change it.
class InvoiceBuyerSummary extends StatelessWidget {
  const InvoiceBuyerSummary({
    super.key,
    required this.controller,
    required this.onChange,
  });

  final InvoiceDraftController controller;

  /// Null while the entries can't change.
  final VoidCallback? onChange;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final name = controller.buyer.name.trim();
    final charge = controller.saleType == SaleType.charge;
    final sale = [
      charge ? 'Charge sale' : 'Cash sale',
      if (charge && controller.terms.trim().isNotEmpty) controller.terms.trim(),
      if (charge && controller.dueDate.isNotEmpty) 'Due ${controller.dueDate}',
    ].join(' · ');
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    final words = MergeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            name.isEmpty ? noBuyerName : name,
            style: AppTypography.rowTitle(theme),
          ),
          Text(sale, style: AppTypography.helper(theme)),
        ],
      ),
    );
    final change = TextButton(
      key: const ValueKey('invoice-summary-change'),
      onPressed: onChange,
      child: Text(
        name.isEmpty ? 'Choose' : 'Change',
        semanticsLabel: name.isEmpty
            ? 'Choose the buyer'
            : 'Change the buyer or sale',
      ),
    );
    return Container(
      key: const ValueKey('invoice-buyer-summary'),
      decoration: AppSurfaces.card(colors),
      padding: const EdgeInsetsDirectional.fromSTEB(
        AppSpacing.s16,
        AppSpacing.s8,
        AppSpacing.s4,
        AppSpacing.s8,
      ),
      // At large text Change goes under the words, so a name isn't broken
      // inside a word.
      child: large
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                words,
                Align(alignment: AlignmentDirectional.centerEnd, child: change),
              ],
            )
          : Row(
              children: [
                name.isEmpty || controller.buyer.locked
                    ? const AppAvatar(icon: Icons.storefront_outlined)
                    : AppAvatar(name: name),
                const SizedBox(width: AppSpacing.s12),
                Expanded(child: words),
                change,
              ],
            ),
    );
  }
}

/// "Tax, discounts and notes": everything optional about the lines, put
/// away behind one row with the server's VAT. It opens by itself when the
/// server asks for a correction in it.
class InvoiceExtras extends StatefulWidget {
  const InvoiceExtras({
    super.key,
    required this.controller,
    required this.children,
  });

  final InvoiceDraftController controller;
  final List<Widget> children;

  @override
  State<InvoiceExtras> createState() => _InvoiceExtrasState();
}

class _InvoiceExtrasState extends State<InvoiceExtras> {
  bool _open = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final draft = widget.controller;
    // Stays open once it had to: a corrected entry must not close the
    // section under the user's hands.
    if (extrasNeedAttention(draft)) _open = true;
    final preview = draft.previewStale ? null : draft.preview;
    final vat = preview == null
        ? null
        : [
            for (final (label, value) in preview.totals)
              if (label == 'VAT') value,
          ].firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Material(
          color: AppSurfaces.cardFill(colors),
          shape: AppSurfaces.cardShape(colors),
          clipBehavior: Clip.antiAlias,
          child: Semantics(
            button: true,
            expanded: _open,
            child: InkWell(
              key: const ValueKey('invoice-extras'),
              onTap: () => setState(() => _open = !_open),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: AppSizes.control),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.s16,
                    vertical: AppSpacing.s8,
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Wrap(
                          alignment: WrapAlignment.spaceBetween,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: AppSpacing.s12,
                          children: [
                            Text(
                              'Tax, discounts and notes',
                              style: AppTypography.rowTitle(theme),
                            ),
                            if (vat != null)
                              Text(
                                'VAT ${moneyOrTyped(vat)}',
                                style: AppTypography.helper(theme),
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(width: AppSpacing.s8),
                      ExcludeSemantics(
                        child: Icon(
                          _open ? Icons.expand_less : Icons.expand_more,
                          size: 20,
                          color: colors.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
        // Kept while closed, so nothing typed or ticked inside is lost.
        Visibility(
          visible: _open,
          maintainState: true,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: widget.children,
          ),
        ),
      ],
    );
  }
}

/// The pinned bar of a step: the server's amount due, Back, and the next
/// step or, on Review, [submit]. A figure on its own line is put away while
/// the keyboard is up (UX-001).
class InvoiceStepActions extends StatelessWidget {
  const InvoiceStepActions({
    super.key,
    required this.step,
    required this.amountDue,
    required this.onStep,
    required this.submit,
  });

  final InvoiceStep step;

  /// Null while there is no current preview.
  final String? amountDue;
  final ValueChanged<InvoiceStep> onStep;

  /// The editor's own send buttons and the reason they are off.
  final Widget submit;

  @override
  Widget build(BuildContext context) {
    final due = amountDue;
    final last = step == InvoiceStep.review;
    final back = step == InvoiceStep.buyer
        ? null
        : OutlinedButton(
            key: const ValueKey('invoice-step-back'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(0, AppSizes.control),
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s20),
            ),
            onPressed: () => onStep(InvoiceStep.values[step.index - 1]),
            child: const Text('Back'),
          );
    final next = last
        ? submit
        : FilledButton(
            key: const ValueKey('invoice-step-next'),
            style: FilledButton.styleFrom(
              minimumSize: const Size(0, AppSizes.control),
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s20),
            ),
            onPressed: () => onStep(InvoiceStep.values[step.index + 1]),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Flexible(
                  child: Text(
                    InvoiceStep.values[step.index + 1].label,
                    semanticsLabel:
                        'Next, ${InvoiceStep.values[step.index + 1].label}',
                  ),
                ),
                const SizedBox(width: AppSpacing.s8),
                const Icon(Icons.arrow_forward, size: 18),
              ],
            ),
          );
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    // Review's button is the widest: the figure goes above it.
    final beside = due != null && !last && !large;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (due != null && !beside)
          HiddenWithKeyboard(
            label: 'Amount due ${moneyOrTyped(due)}',
            child: Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.s8),
              child: EditorFooterTotal(due, inline: true),
            ),
          ),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (beside) ...[
              Expanded(child: EditorFooterTotal(due)),
              const SizedBox(width: AppSpacing.s8),
            ],
            if (back != null) ...[back, const SizedBox(width: AppSpacing.s8)],
            if (beside) next else Expanded(child: next),
          ],
        ),
      ],
    );
  }
}
