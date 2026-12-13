import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/security/data/security_repository.dart';
import 'package:mobile/features/security/presentation/providers/security_overview_provider.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

/// Signed in since and expiry (AC4). A check that got no answer says so and
/// offers Retry; it never reads as signed out (P01).
class SessionStatusCard extends ConsumerWidget {
  const SessionStatusCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final overview = ref.watch(securityOverviewProvider);
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final SecurityOverview? value = overview.value;
    final failed =
        !overview.isLoading &&
        overview.hasError &&
        overview.error is! SessionEnded;
    String time(DateTime? instant) => instant == null
        ? 'not reported'
        : '${formatManilaInstant(instant)} (Manila)';

    Widget fact(IconData icon, String text) => Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ExcludeSemantics(
          child: Icon(icon, size: 20, color: colors.onSurfaceVariant),
        ),
        const SizedBox(width: AppSpacing.s12),
        Expanded(child: Text(text, style: theme.textTheme.bodyMedium)),
      ],
    );

    // UIUX-P5: each fact is an icon and its sentence; a check that got no
    // answer is neutral, never red.
    return FormSection(
      title: 'This session',
      children: [
        if (value != null) ...[
          fact(Icons.login, 'Signed in since ${time(value.signedInSince)}'),
          fact(Icons.schedule, 'Expires ${time(value.expiresAt)}'),
        ] else if (overview.isLoading)
          const LinearProgressIndicator(
            semanticsLabel: 'Checking your session',
          ),
        if (failed)
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Semantics(
                liveRegion: true,
                child: fact(
                  Icons.cloud_off_outlined,
                  'Your session could not be checked: the server did not '
                  'answer properly. You are still signed in.',
                ),
              ),
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(
                  onPressed: () => ref.invalidate(securityOverviewProvider),
                  child: const Text('Retry'),
                ),
              ),
            ],
          ),
      ],
    );
  }
}
