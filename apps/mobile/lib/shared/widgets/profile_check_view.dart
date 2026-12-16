import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/core/theme/system_bars.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';

/// The wait after sign-in, while the profile and workspace load: the start
/// screen's loader (the reversed logo on black, its letters in a wave) with
/// the web's words under it. It fills the room it is given. With reduce
/// motion the logo is still.
class ProfileCheckView extends StatelessWidget {
  const ProfileCheckView({
    super.key,
    this.title = 'Checking your profile',
    this.message = 'Preparing your workspace and setup status.',
  });

  final String title;
  final String message;

  @override
  Widget build(BuildContext context) {
    final theme = FlexThemeConfig.dark(AppColorScheme.brand);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: systemBarsOn(BrandColors.launchBlack, Brightness.dark),
      child: Theme(
        data: theme,
        child: Material(
          color: BrandColors.launchBlack,
          child: SizedBox.expand(
            child: SafeArea(
              child: Semantics(
                container: true,
                liveRegion: true,
                label: '$title. $message',
                child: ExcludeSemantics(
                  child: Center(
                    // REL-2: scrolls when large text leaves too little height.
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.all(AppSpacing.s24),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 360),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const BrandLogo(
                              layout: BrandLogoLayout.horizontal,
                              width: 240,
                              wave: true,
                            ),
                            const SizedBox(height: AppSpacing.s24),
                            Text(
                              title,
                              style: AppTypography.subScreenTitle(theme),
                              textAlign: TextAlign.center,
                            ),
                            const SizedBox(height: AppSpacing.s8),
                            Text(
                              message,
                              style: theme.textTheme.bodyMedium?.copyWith(
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                              textAlign: TextAlign.center,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// [ProfileCheckView] over the whole login page, which stays in place under
/// it and takes no taps.
class ProfileCheckOverlay extends StatelessWidget {
  const ProfileCheckOverlay({super.key});

  @override
  Widget build(BuildContext context) =>
      const Positioned.fill(child: AbsorbPointer(child: ProfileCheckView()));
}
