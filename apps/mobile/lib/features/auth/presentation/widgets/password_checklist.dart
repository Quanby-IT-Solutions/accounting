import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/auth/domain/password_policy.dart';

/// The password rules, directly under the field they describe (UIUX-P5):
/// one sentence, then a chip per rule. A rule that is met changes its icon
/// (hollow circle to check): never colour alone, and never red, since an
/// unmet rule is not an error. The server still decides.
class PasswordChecklist extends StatelessWidget {
  const PasswordChecklist({super.key, required this.password});

  final String password;

  static const hint =
      'Use $minPasswordLength–$maxPasswordLength characters with an '
      'uppercase letter, a lowercase letter, a number and a special '
      'character. Avoid common passwords.';

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final [atLeast, atMost, ...others] = passwordChecks(password);
    // The two length rules share a chip; its spoken name keeps both.
    final checks = [
      ('$minPasswordLength–$maxPasswordLength characters', [atLeast, atMost]),
      for (final (index, check) in others.indexed)
        (_shortNames[index], [check]),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          hint,
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        Wrap(
          spacing: AppSpacing.s8,
          runSpacing: AppSpacing.s8,
          children: [
            for (final (name, rules) in checks)
              _RuleChip(
                name: name,
                label: rules.map((rule) => rule.label).join('. '),
                // UX-024: nothing is ticked until something is typed.
                met: password.isNotEmpty && rules.every((rule) => rule.met),
              ),
          ],
        ),
      ],
    );
  }
}

/// The chips after the length one, in [passwordChecks]' order.
const _shortNames = [
  'Uppercase',
  'Lowercase',
  'Number',
  'Special character',
  'Not common',
];

/// One rule as a chip, read as its full sentence with "met" or "not met".
class _RuleChip extends StatelessWidget {
  const _RuleChip({required this.name, required this.label, required this.met});

  final String name;
  final String label;
  final bool met;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final (fill, done) = BrandColors.status(colors, StatusHue.positive);
    final ink = met ? done : colors.onSurfaceVariant;
    return Semantics(
      container: true,
      label: '$label: ${met ? 'met' : 'not met'}',
      excludeSemantics: true,
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s12,
          vertical: AppSpacing.s4,
        ),
        decoration: ShapeDecoration(
          color: met ? fill : null,
          shape: StadiumBorder(
            side: BorderSide(color: met ? done : colors.outlineVariant),
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              met ? Icons.check_circle : Icons.circle_outlined,
              size: 14,
              color: ink,
            ),
            const SizedBox(width: AppSpacing.s4),
            Flexible(
              child: Text(
                name,
                style: theme.textTheme.bodySmall?.copyWith(color: ink),
              ),
            ),
          ],
        ),
      ),
    );
  }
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
