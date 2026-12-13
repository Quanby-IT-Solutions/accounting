import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

/// The top of a record's screen (UIUX-P5; Square Invoices, Zoho Books,
/// QuickBooks): its status, the one figure the screen is about, and a
/// caption, on a soft wash of the status's own hue. Read as one node.
class SummaryHeader extends StatelessWidget {
  const SummaryHeader({
    super.key,
    required this.label,
    required this.amount,
    this.status,
    this.statusTone,
    this.caption,
    this.tags = const [],
    this.progress,
    this.semanticsLabel,
    this.centered = false,
  });

  /// What the figure is ("Total due").
  final String label;

  /// A decimal string from the server.
  final String amount;
  final String? status;
  final StatusTone? statusTone;

  /// One line under the figure ("Balance ₱720.00 of ₱1,120.00").
  final String? caption;

  /// Pills beside the status ([StatusPill] with [StatusTone.tag]).
  final List<Widget> tags;

  /// 0 to 1: how much of the figure is settled. Drawing only.
  final double? progress;
  final String? semanticsLabel;

  /// Centres the figure (a receipt or a result); left-aligned otherwise.
  final bool centered;

  static StatusHue _hue(StatusTone tone) => switch (tone) {
    StatusTone.neutral || StatusTone.tag => StatusHue.neutral,
    StatusTone.info => StatusHue.info,
    StatusTone.strong => StatusHue.positive,
    StatusTone.outlined => StatusHue.caution,
    StatusTone.danger => StatusHue.danger,
    StatusTone.accent => StatusHue.accent,
  };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final state = status;
    final tone = statusTone ?? (state == null ? null : statusToneFor(state));
    final (wash, ink) = BrandColors.status(
      colors,
      tone == null ? StatusHue.neutral : _hue(tone),
    );
    final note = caption;
    final done = progress;
    final cross = centered
        ? CrossAxisAlignment.center
        : CrossAxisAlignment.start;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.s20),
      decoration: BoxDecoration(
        color: wash.withValues(alpha: 0.55),
        borderRadius: AppRadii.heroRadius,
      ),
      child: Column(
        crossAxisAlignment: cross,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (state != null || tags.isNotEmpty) ...[
            Wrap(
              spacing: AppSpacing.s8,
              runSpacing: AppSpacing.s8,
              alignment: centered ? WrapAlignment.center : WrapAlignment.start,
              children: [
                if (state != null) StatusPill(state, tone: tone),
                ...tags,
              ],
            ),
            const SizedBox(height: AppSpacing.s16),
          ],
          Semantics(
            container: true,
            label: semanticsLabel,
            excludeSemantics: semanticsLabel != null,
            child: Column(
              crossAxisAlignment: cross,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(label, style: AppTypography.helper(theme)),
                const SizedBox(height: AppSpacing.s4),
                AmountText(
                  amount,
                  style: AppTypography.moneyHero(theme).copyWith(fontSize: 36),
                  alignment: centered
                      ? Alignment.center
                      : AlignmentDirectional.centerStart,
                ),
              ],
            ),
          ),
          if (done != null) ...[
            const SizedBox(height: AppSpacing.s12),
            ClipRRect(
              borderRadius: BorderRadius.circular(AppRadii.circle),
              child: LinearProgressIndicator(
                value: done.clamp(0, 1).toDouble(),
                minHeight: 6,
                color: ink,
                backgroundColor: colors.surface,
              ),
            ),
          ],
          if (note != null) ...[
            const SizedBox(height: AppSpacing.s8),
            Text(
              note,
              textAlign: centered ? TextAlign.center : TextAlign.start,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: colors.onSurfaceVariant,
              ),
            ),
          ],
        ],
      ),
    );
  }
}
