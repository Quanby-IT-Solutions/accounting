import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/security/presentation/providers/security_overview_provider.dart';
import 'package:mobile/features/security/presentation/widgets/change_password_card.dart';
import 'package:mobile/features/security/presentation/widgets/session_status_card.dart';
import 'package:mobile/features/security/presentation/widgets/two_factor_card.dart';

/// The Security section of the account screen (ACC-7): session status,
/// two-factor and password. Self-contained and not scrolling, so the Account
/// screen can mount it. Shows nothing without `account.profile.manage`.
class SecuritySection extends ConsumerWidget {
  const SecuritySection({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Only a server answer ends the session (P01).
    ref.listen(securityOverviewProvider, (_, next) {
      if (next.isLoading || next.error is! SessionEnded) return;
      // Already signed out: nothing left to say.
      if (ref.read(currentUserProvider) == null) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          behavior: SnackBarBehavior.floating,
          content: Text('Your session ended. Sign in again.'),
        ),
      );
      ref.read(authStateProvider.notifier).handleRevoked();
    });

    final access = ref.watch(accessProvider).value;
    if (access == null || !access.can(Capability.accountProfileManage)) {
      return const SizedBox.shrink();
    }
    final availability = actionAvailability(
      access,
      Capability.accountProfileManage,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    final enabled = availability == ActionAvailability.enabled;
    final overview = ref.watch(securityOverviewProvider);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ShellHeading(
          child: Semantics(
            header: true,
            child: Text(
              'Security',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
          ),
        ),
        if (disabledReason(availability) case final reason?) ...[
          const SizedBox(height: AppSpacing.s8),
          // UIUX-P5: disabled with the reason, as an icon and words.
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ExcludeSemantics(
                child: Icon(
                  Icons.lock_outline,
                  size: 20,
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(width: AppSpacing.s8),
              Expanded(
                child: Text(
                  reason,
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
              ),
            ],
          ),
        ],
        const SizedBox(height: AppSpacing.s16),
        const SessionStatusCard(),
        if (overview.value case final value?) ...[
          const SizedBox(height: AppSpacing.s16),
          TwoFactorCard(isOn: value.twoFactorEnabled, enabled: enabled),
        ],
        const SizedBox(height: AppSpacing.s16),
        ChangePasswordCard(enabled: enabled),
      ],
    );
  }
}
