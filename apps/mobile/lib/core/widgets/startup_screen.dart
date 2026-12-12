import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Shown while the launch's session check runs.
///
/// If the check gets no answer (timeout, no connection, server error), the
/// screen offers a retry instead of sending the user to /login: a bad network
/// is not a sign-out (P01). The stored session stays on the device.
class StartupScreen extends ConsumerWidget {
  const StartupScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colorScheme = Theme.of(context).colorScheme;
    final auth = ref.watch(authStateProvider);
    final failed =
        sessionStatusOf(auth) == SessionStatus.temporarilyUnavailable;

    return Scaffold(
      // REL-2: scrolls when large text leaves too little height.
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 360),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ExcludeSemantics(
                    child: Container(
                      width: 96,
                      height: 96,
                      decoration: BoxDecoration(
                        color: colorScheme.surfaceContainer,
                        borderRadius: AppRadii.heroRadius,
                      ),
                      child: Icon(
                        Icons.receipt_long_rounded,
                        size: 56,
                        color: colorScheme.primary,
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                  if (failed)
                    AppErrorState(
                      ViewState.failed,
                      title: 'Could not check your session',
                      message:
                          'Check your connection and try again. Your sign-in on this device was kept.',
                      onRetry: () => ref
                          .read(authStateProvider.notifier)
                          .retrySessionCheck(),
                    )
                  else
                    // One "Loading" node; still under reduced motion.
                    const AppLoadingSkeleton(rows: 2),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
