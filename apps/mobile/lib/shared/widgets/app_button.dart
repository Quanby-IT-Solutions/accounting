import 'package:flutter/material.dart';

import '../../core/theme/app_styles.dart';

import 'package:mobile/core/theme/brand_colors.dart';

class AppButton extends StatelessWidget {
  final VoidCallback? onPressed;
  final Widget child;
  final bool isSecondary;
  final bool isLoading;

  /// Error-filled, for actions that can't be taken back.
  final bool isDestructive;

  const AppButton({
    super.key,
    required this.onPressed,
    required this.child,
    this.isSecondary = false,
    this.isLoading = false,
    this.isDestructive = false,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    final color = isDestructive
        ? theme.colorScheme.error
        : isSecondary
        ? theme.colorScheme.surfaceContainerHigh
        : theme.colorScheme.primary;
    final onColor = isDestructive
        ? theme.colorScheme.onError
        : isSecondary
        ? theme.colorScheme.onSurface
        : theme.colorScheme.onPrimary;

    return Semantics(
      button: true,
      enabled: onPressed != null && !isLoading,
      child: FilledButton(
        onPressed: isLoading ? null : onPressed,
        style: FilledButton.styleFrom(
          // At least 52 dp; taller when large text wraps.
          minimumSize: const Size(48, 52),
          backgroundColor: color,
          foregroundColor: onColor,
          // While loading the button keeps its colour under the spinner.
          disabledBackgroundColor: isLoading
              ? color
              : theme.colorScheme.surfaceContainerHighest,
          disabledForegroundColor: isLoading
              ? onColor
              : theme.colorScheme.onSurfaceVariant,
          shape: RoundedRectangleBorder(borderRadius: AppRadii.fieldRadius),
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.s24,
            vertical: AppSpacing.s12,
          ),
          elevation: 0,
        ),
        child: isLoading
            ? SizedBox(
                height: 24,
                width: 24,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: onColor,
                ),
              )
            : DefaultTextStyle(
                style: theme.textTheme.bodyLarge!.copyWith(
                  color: onPressed == null
                      ? theme.colorScheme.onSurfaceVariant
                      : onColor,
                  fontWeight: FontWeight.w600,
                ),
                textAlign: TextAlign.center,
                child: child,
              ),
      ),
    );
  }
}

class AppTextButton extends StatelessWidget {
  final VoidCallback? onPressed;
  final Widget child;

  const AppTextButton({
    super.key,
    required this.onPressed,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return TextButton(
      onPressed: onPressed,
      style: TextButton.styleFrom(
        foregroundColor: BrandColors.accentInk(theme.colorScheme),
        minimumSize: const Size(48, 48), // Accessibility minimum
        shape: RoundedRectangleBorder(borderRadius: AppRadii.smallRadius),
        textStyle: theme.textTheme.bodyLarge?.copyWith(
          fontWeight: FontWeight.w600,
        ),
      ),
      child: child,
    );
  }
}
