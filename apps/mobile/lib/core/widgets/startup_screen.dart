import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';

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
    final theme = Theme.of(context);
    final auth = ref.watch(authStateProvider);
    final failed =
        sessionStatusOf(auth) == SessionStatus.temporarilyUnavailable;

    return Scaffold(
      // REL-2: scrolls when large text leaves too little height.
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.receipt_long_rounded,
                size: 64,
                color: colorScheme.primary,
              ),
              const SizedBox(height: 32),
              if (failed) ...[
                Text(
                  'Could not check your session',
                  style: theme.textTheme.titleMedium,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 8),
                Text(
                  'Check your connection and try again. Your sign-in on this device was kept.',
                  style: theme.textTheme.bodyMedium,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: () =>
                      ref.read(authStateProvider.notifier).retrySessionCheck(),
                  child: const Text('Retry'),
                ),
              ] else
                SizedBox.square(
                  dimension: 24,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.5,
                    semanticsLabel: 'Loading',
                    color: colorScheme.primary,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
