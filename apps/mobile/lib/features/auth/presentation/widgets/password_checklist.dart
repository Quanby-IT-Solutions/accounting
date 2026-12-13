import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/auth/domain/password_policy.dart';

/// The password rules, directly under the field they describe (UIUX-P5,
/// after Mailchimp's live checklist). A rule that is met changes its icon
/// (hollow circle to check) and gains the word "Met": never colour alone,
/// and never red, since an unmet rule is not an error. The server still
/// decides.
class PasswordChecklist extends StatelessWidget {
  const PasswordChecklist({super.key, required this.password});

  final String password;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      for (final check in passwordChecks(password))
        // UX-024: nothing is ticked until something is typed.
        RequirementRow(
          label: check.label,
          met: check.met && password.isNotEmpty,
        ),
    ],
  );
}

/// One requirement and whether it is met, read as "label: met" or
/// "label: not met".
class RequirementRow extends StatelessWidget {
  const RequirementRow({super.key, required this.label, required this.met});

  final String label;
  final bool met;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final done = BrandColors.status(colors, StatusHue.positive).$2;
    return Semantics(
      label: '$label: ${met ? 'met' : 'not met'}',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.s4),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              met ? Icons.check_circle : Icons.circle_outlined,
              size: 20,
              color: met ? done : colors.onSurfaceVariant,
            ),
            const SizedBox(width: AppSpacing.s8),
            Expanded(
              child: Text(
                label,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: met ? colors.onSurface : colors.onSurfaceVariant,
                ),
              ),
            ),
            if (met) ...[
              const SizedBox(width: AppSpacing.s8),
              Text(
                'Met',
                style: theme.textTheme.labelLarge?.copyWith(
                  color: done,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
