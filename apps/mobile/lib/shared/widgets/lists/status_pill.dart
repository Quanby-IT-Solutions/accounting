import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// How a [StatusPill] is coloured; the text always says the status, so it
/// is never colour only (spec 2.5).
enum StatusTone {
  /// Draft, Pending: surfaceContainerHigh / onSurfaceVariant.
  neutral,

  /// Posted, Approved: secondaryContainer.
  info,

  /// Paid: solid primary.
  strong,

  /// Partially paid: accent-ink outline and text (neutral in the brand).
  outlined,

  /// Voided, Cancelled, Rejected: errorContainer.
  danger,

  /// Refunded: tertiaryContainer.
  accent,

  /// Tags such as "Not in sales totals": neutral outline.
  tag,
}

/// The tone for the app's usual status words; unknown ones are neutral.
StatusTone statusToneFor(String status) =>
    switch (status.trim().toLowerCase()) {
      'posted' || 'approved' || 'issued' => StatusTone.info,
      'paid' => StatusTone.strong,
      'partially paid' => StatusTone.outlined,
      'voided' || 'cancelled' || 'canceled' || 'rejected' => StatusTone.danger,
      'refunded' => StatusTone.accent,
      _ => StatusTone.neutral,
    };

class StatusPill extends StatelessWidget {
  const StatusPill(this.label, {super.key, this.tone});

  final String label;

  /// Defaults to [statusToneFor] the label.
  final StatusTone? tone;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final c = theme.colorScheme;
    final (Color fill, Color text, Color? border) = switch (tone ??
        statusToneFor(label)) {
      StatusTone.neutral => (c.surfaceContainerHigh, c.onSurfaceVariant, null),
      StatusTone.info => (c.secondaryContainer, c.onSecondaryContainer, null),
      StatusTone.strong => (c.primary, c.onPrimary, null),
      StatusTone.outlined => (
        Colors.transparent,
        BrandColors.accentInk(c),
        BrandColors.accentInk(c),
      ),
      StatusTone.danger => (c.errorContainer, c.onErrorContainer, null),
      StatusTone.accent => (c.tertiaryContainer, c.onTertiaryContainer, null),
      StatusTone.tag => (Colors.transparent, c.onSurfaceVariant, c.outline),
    };
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 24),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
        decoration: BoxDecoration(
          color: fill,
          borderRadius: BorderRadius.circular(AppRadii.circle),
          border: border == null ? null : Border.all(color: border),
        ),
        child: Text(
          label,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: theme.textTheme.labelMedium?.copyWith(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: text,
          ),
        ),
      ),
    );
  }
}
