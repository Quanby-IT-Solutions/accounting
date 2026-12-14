import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/shared/widgets/app_button.dart';

/// What a dedicated onboarding reviewer sees (ACC-9). The web sends them to
/// `/accounting/onboarding-applications`; the server lets them do nothing
/// else, and the app has no review screen, so it says where review is done.
class OnboardingReviewNoticeScreen extends ConsumerWidget {
  const OnboardingReviewNoticeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => AuthShell(
    children: [
      const AuthStatus(
        icon: Icons.fact_check_outlined,
        title: 'Review applications on the web',
        message:
            'This account reviews onboarding applications. Review them in '
            'invoices.ph on the web.',
        detail: 'This account has no workspace to open in the app.',
      ),
      const SizedBox(height: AppSpacing.s32),
      AppButton(
        isSecondary: true,
        onPressed: () => signOutWithDraftCheck(context, ref),
        child: const Text('Sign out'),
      ),
    ],
  );
}
