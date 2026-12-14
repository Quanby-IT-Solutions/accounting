import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// "N details need attention" (RON-318, the web's readiness summary). It opens
/// to the messages; [onShow] brings a field into view, and is `null` for one
/// the screen has no field for.
class CompanyAttentionList extends StatelessWidget {
  const CompanyAttentionList({
    super.key,
    required this.issues,
    required this.onShow,
  });

  final Map<String, String> issues;
  final VoidCallback? Function(String key) onShow;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (fill, ink) = BrandColors.status(
      theme.colorScheme,
      StatusHue.caution,
    );
    final count = issues.length;
    final text = theme.textTheme.bodySmall?.copyWith(color: ink);
    return Material(
      color: fill,
      shape: RoundedRectangleBorder(borderRadius: AppRadii.tileRadius),
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        key: const ValueKey('company-attention'),
        shape: const Border(),
        collapsedShape: const Border(),
        iconColor: ink,
        collapsedIconColor: ink,
        leading: Icon(Icons.error_outline, color: ink),
        title: Text(
          '$count ${count == 1 ? 'detail needs' : 'details need'} attention',
          style: theme.textTheme.titleSmall?.copyWith(color: ink),
        ),
        expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
        childrenPadding: const EdgeInsets.fromLTRB(
          AppSpacing.s16,
          0,
          AppSpacing.s16,
          AppSpacing.s12,
        ),
        children: [
          Text(
            'Complete these company details for setup and live invoicing. '
            'Optional COR references can remain empty. Invoice numbering and '
            'other setup steps are configured separately.',
            style: text,
          ),
          for (final entry in issues.entries)
            if (onShow(entry.key) case final VoidCallback show)
              Semantics(
                button: true,
                child: InkWell(
                  key: ValueKey('attention-${entry.key}'),
                  onTap: show,
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 48),
                    child: Row(
                      children: [
                        Expanded(child: Text(entry.value, style: text)),
                        const SizedBox(width: AppSpacing.s8),
                        Icon(Icons.chevron_right, color: ink),
                      ],
                    ),
                  ),
                ),
              )
            else
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.s8),
                child: Text(entry.value, style: text),
              ),
        ],
      ),
    );
  }
}
