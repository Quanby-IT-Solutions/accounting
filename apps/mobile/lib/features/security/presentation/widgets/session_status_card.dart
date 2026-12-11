import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/security/data/security_repository.dart';
import 'package:mobile/features/security/presentation/providers/security_overview_provider.dart';

/// Signed in since and expiry (AC4). A check that got no answer says so and
/// offers Retry; it never reads as signed out (P01).
class SessionStatusCard extends ConsumerWidget {
  const SessionStatusCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final overview = ref.watch(securityOverviewProvider);
    final theme = Theme.of(context);
    final SecurityOverview? value = overview.value;
    final failed =
        !overview.isLoading &&
        overview.hasError &&
        overview.error is! SessionEnded;
    String time(DateTime? instant) => instant == null
        ? 'not reported'
        : '${formatManilaInstant(instant)} (Manila)';

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: Text('This session', style: theme.textTheme.titleMedium),
            ),
            const SizedBox(height: 8),
            if (value != null) ...[
              Text('Signed in since ${time(value.signedInSince)}'),
              Text('Expires ${time(value.expiresAt)}'),
            ] else if (overview.isLoading)
              const LinearProgressIndicator(
                semanticsLabel: 'Checking your session',
              ),
            if (failed) ...[
              const SizedBox(height: 8),
              Semantics(
                liveRegion: true,
                child: Text(
                  'Your session could not be checked: the server did not '
                  'answer properly. You are still signed in.',
                  style: theme.textTheme.bodyMedium,
                ),
              ),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(
                  onPressed: () => ref.invalidate(securityOverviewProvider),
                  child: const Text('Retry'),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
