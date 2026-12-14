import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';

/// Shown while the launch's session check runs.
///
/// If the check gets no answer (timeout, no connection, server error), the
/// screen offers a retry instead of sending the user to /login: a bad network
/// is not a sign-out (P01). The stored session stays on the device.
class StartupScreen extends ConsumerWidget {
  const StartupScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authStateProvider);
    final failed =
        sessionStatusOf(auth) == SessionStatus.temporarilyUnavailable;

    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Scaffold(
      // REL-2: scrolls when large text leaves too little height.
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(AppSpacing.s24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 360),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // UIUX-P5: the mark alone, centred, with one quiet line
                  // of progress under its clear space.
                  const Center(child: BrandLogo(layout: BrandLogoLayout.icon)),
                  const SizedBox(height: AppSpacing.s24),
                  if (!failed)
                    Center(
                      child: AppMotion.reduced(context)
                          ? Semantics(
                              label: 'Loading',
                              excludeSemantics: true,
                              child: Text(
                                'Loading…',
                                style: AppTypography.helper(theme),
                              ),
                            )
                          : SizedBox(
                              width: 96,
                              child: ClipRRect(
                                borderRadius: BorderRadius.circular(
                                  AppRadii.circle,
                                ),
                                child: const LinearProgressIndicator(
                                  minHeight: 4,
                                  semanticsLabel: 'Loading',
                                ),
                              ),
                            ),
                    )
                  else
                    // BRAND-1: neutral ink beside the logo, never red. A
                    // failed check is not a sign-out (P01).
                    Semantics(
                      container: true,
                      liveRegion: true,
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Center(
                            child: Container(
                              width: 56,
                              height: 56,
                              decoration: BoxDecoration(
                                color: colors.surfaceContainer,
                                shape: BoxShape.circle,
                              ),
                              child: ExcludeSemantics(
                                child: Icon(
                                  Icons.cloud_off_outlined,
                                  color: colors.onSurfaceVariant,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: AppSpacing.s16),
                          Text(
                            'Could not check your session',
                            style: AppTypography.subScreenTitle(theme),
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: AppSpacing.s8),
                          Text(
                            'Check your connection and try again. Your '
                            'sign-in on this device was kept.',
                            style: theme.textTheme.bodyMedium?.copyWith(
                              color: colors.onSurfaceVariant,
                            ),
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: AppSpacing.s24),
                          AppButton(
                            onPressed: () => ref
                                .read(authStateProvider.notifier)
                                .retrySessionCheck(),
                            child: const Text('Retry'),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
