import 'package:flutter/material.dart';
import 'package:mobile/features/auth/domain/password_policy.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// The password rules, ticked as [password] meets them. They stay visible
/// beside any error (UIUX P6). The server still decides.
class PasswordChecklist extends StatelessWidget {
  const PasswordChecklist({super.key, required this.password});

  final String password;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final check in passwordChecks(password))
          Semantics(
            label: '${check.label}: ${check.met ? 'met' : 'not met'}',
            excludeSemantics: true,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Row(
                children: [
                  Icon(
                    check.met
                        ? Icons.check_circle
                        : Icons.radio_button_unchecked,
                    size: 18,
                    color: check.met
                        ? BrandColors.accentInk(theme.colorScheme)
                        : theme.colorScheme.outline,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(check.label, style: theme.textTheme.bodySmall),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}
