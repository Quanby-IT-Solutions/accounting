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
          // UX-024: nothing is ticked or crossed until something is typed.
          if (check.met && password.isNotEmpty case final met)
            Semantics(
              label: '${check.label}: ${met ? 'met' : 'not met'}',
              excludeSemantics: true,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(
                  children: [
                    Icon(
                      met
                          ? Icons.check_circle
                          : password.isEmpty
                          ? Icons.radio_button_unchecked
                          : Icons.cancel_outlined,
                      size: 18,
                      color: met
                          ? BrandColors.accentInk(theme.colorScheme)
                          : password.isEmpty
                          ? theme.colorScheme.onSurfaceVariant
                          : theme.colorScheme.error,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        check.label,
                        style: theme.textTheme.bodySmall,
                      ),
                    ),
                  ],
                ),
              ),
            ),
      ],
    );
  }
}
