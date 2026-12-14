import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// "Continue with Google" (ACC-8), drawn to Google's sign-in button rules in
/// the neutral style: Google's unmodified "G" mark at 18 dp on the left, the
/// approved words, a hairline outline on the page colour. Every colour is a
/// theme role (BRAND-1); the mark is the same file the web shows.
class GoogleSignInButton extends StatelessWidget {
  const GoogleSignInButton({
    super.key,
    required this.onPressed,
    this.isLoading = false,
  });

  /// Google's own "G" (from the web's `public/brand/google-g.png`).
  static const markAsset = 'assets/third_party/google_g.png';

  static const label = 'Continue with Google';

  final VoidCallback? onPressed;
  final bool isLoading;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Semantics(
      button: true,
      enabled: onPressed != null && !isLoading,
      label: label,
      excludeSemantics: true,
      child: OutlinedButton(
        onPressed: isLoading ? null : onPressed,
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(48, AppSizes.control),
          shape: const StadiumBorder(),
          side: BorderSide(color: scheme.outline),
          backgroundColor: scheme.surface,
          foregroundColor: scheme.onSurface,
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.s24,
            vertical: AppSpacing.s12,
          ),
        ),
        child: isLoading
            ? SizedBox.square(
                dimension: 24,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: scheme.onSurface,
                ),
              )
            : Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Image.asset(
                    markAsset,
                    width: 18,
                    height: 18,
                    fit: BoxFit.contain,
                    excludeFromSemantics: true,
                  ),
                  const SizedBox(width: AppSpacing.s12),
                  Flexible(
                    child: Text(
                      label,
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodyLarge?.copyWith(
                        fontWeight: FontWeight.w600,
                        color: onPressed == null
                            ? scheme.onSurfaceVariant
                            : scheme.onSurface,
                      ),
                    ),
                  ),
                ],
              ),
      ),
    );
  }
}
