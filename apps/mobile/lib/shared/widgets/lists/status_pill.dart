import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// How a [StatusPill] is coloured. The text always says the status, and a
/// status tone carries its own icon, so it is never colour only (spec 2.5;
/// UIUX-P4 P1).
enum StatusTone {
  /// Draft: a grey wash.
  neutral,

  /// Posted, Approved: a green wash, as the web (RON-464).
  info,

  /// Paid: a green wash.
  strong,

  /// Partially paid, Pending: an amber wash.
  outlined,

  /// Rejected, Failed: a red wash. Voided and Cancelled are grey.
  danger,

  /// Refunded (grey, as the web) and returned records (violet).
  accent,

  /// Tags such as "Not in sales totals": neutral outline.
  tag,
}

/// The tone for the app's usual status words; unknown ones are neutral.
StatusTone statusToneFor(String status) =>
    switch (status.trim().toLowerCase()) {
      // UIUX-P4: a live record reads as done (a check), not as waiting.
      'posted' || 'approved' || 'issued' || 'active' => StatusTone.info,
      'paid' || 'partially paid' => StatusTone.strong,
      'pending' || 'unconfirmed' || 'syncing' => StatusTone.outlined,
      'synced' => StatusTone.strong,
      'failed' => StatusTone.danger,
      'voided' || 'cancelled' || 'canceled' || 'rejected' => StatusTone.danger,
      'refunded' => StatusTone.accent,
      _ => StatusTone.neutral,
    };

/// The web greys a record that no longer counts (RON-464).
const _greyStatuses = {'voided', 'cancelled', 'canceled', 'refunded'};

/// The icon that goes with a status tone; a [StatusTone.tag] is a label,
/// not a status, and has none.
IconData? statusIconFor(StatusTone tone) => switch (tone) {
  StatusTone.neutral => LucideIcons.circleDashed,
  StatusTone.info => LucideIcons.circleCheck,
  StatusTone.strong => LucideIcons.checkCheck,
  StatusTone.outlined => LucideIcons.circleDotDashed,
  StatusTone.danger => LucideIcons.ban,
  StatusTone.accent => LucideIcons.undo2,
  StatusTone.tag => null,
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
    final tone = this.tone ?? statusToneFor(label);
    final icon = statusIconFor(tone);
    // UIUX-P5: a soft wash and a dark ink of one hue per meaning (Wave,
    // Qonto, Shopify). The word and the icon still carry the status.
    (Color, Color, Color?) tint(StatusHue hue) {
      final (fill, ink) = BrandColors.status(c, hue);
      return (fill, ink, null);
    }

    final grey =
        tone != StatusTone.tag &&
        _greyStatuses.contains(label.trim().toLowerCase());
    final (Color fill, Color text, Color? border) = switch (tone) {
      _ when grey => tint(StatusHue.neutral),
      StatusTone.neutral => tint(StatusHue.neutral),
      StatusTone.info => tint(StatusHue.positive),
      StatusTone.strong => tint(StatusHue.positive),
      StatusTone.outlined => tint(StatusHue.caution),
      StatusTone.danger => tint(StatusHue.danger),
      StatusTone.accent => tint(StatusHue.accent),
      StatusTone.tag => (Colors.transparent, c.onSurfaceVariant, c.outline),
    };
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 24),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: fill,
          borderRadius: AppRadii.smallRadius,
          border: border == null ? null : Border.all(color: border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[
              ExcludeSemantics(child: Icon(icon, size: 13, color: text)),
              const SizedBox(width: 4),
            ],
            Flexible(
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
          ],
        ),
      ),
    );
  }
}
