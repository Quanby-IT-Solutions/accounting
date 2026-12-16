/// The screens a platform administrator with no company can open, as on the
/// web's account-level administration (`(workspace)/layout.tsx`: client
/// workspaces, release log, incident and operations reports; and the
/// onboarding review page). No workspace is resolved and no workspace header
/// is sent; the server checks every request.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

const platformToolsPath = '/platform';

const chooseForIncidentsText = 'Choose a workspace to review its incidents';
const chooseForOperationsText =
    'Choose a workspace to report on its operations';
const clientWithoutBranchText =
    'This client has no branch you can open yet. Finish its setup on the web, '
    'or open another client.';

class PlatformToolsScreen extends ConsumerWidget {
  const PlatformToolsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final account = ref.watch(noCompanyProvider);
    final helper = AppTypography.helper(Theme.of(context));
    ListTile link(String label, IconData icon, String path) => ListTile(
      leading: Icon(icon),
      title: Text(label),
      trailing: const Icon(Icons.chevron_right),
      onTap: () => context.go('$platformToolsPath/$path'),
    );
    return Scaffold(
      appBar: AppBar(
        title: const Text('Platform tools'),
        actions: [
          TextButton(
            onPressed: () => signOutWithDraftCheck(context, ref),
            child: const Text('Sign out'),
          ),
          const SizedBox(width: AppSpacing.s8),
        ],
      ),
      body: SafeArea(
        child: account == null
            ? const StateView(ViewState.loading)
            : ListView(
                padding: const EdgeInsets.all(AppSpacing.s16),
                children: [
                  Text(
                    account.clientWithoutBranch
                        ? clientWithoutBranchText
                        : 'Your account has no company. Open a client '
                              'workspace to work in its books.',
                    style: helper,
                  ),
                  const SizedBox(height: AppSpacing.s16),
                  GroupedListCard(
                    children: [
                      link(
                        'Client Workspaces',
                        Icons.business_center_outlined,
                        'client-workspaces',
                      ),
                      link(
                        'Release Log',
                        Icons.rocket_launch_outlined,
                        'release-log',
                      ),
                      link(
                        'Incident Reports',
                        Icons.warning_amber_outlined,
                        'incident-reports',
                      ),
                      link(
                        'Operations Report',
                        Icons.monitor_heart_outlined,
                        'operations-report',
                      ),
                      if (account.canReviewOnboarding)
                        link(
                          'Onboarding Applications',
                          Icons.how_to_reg_outlined,
                          'onboarding-applications',
                        ),
                    ],
                  ),
                ],
              ),
      ),
    );
  }
}

/// The web's answer for a company report without a company.
class ChooseWorkspaceNotice extends StatelessWidget {
  const ChooseWorkspaceNotice(this.message, {super.key});

  final String message;

  @override
  Widget build(BuildContext context) => Center(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(AppSpacing.s24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: AppSpacing.s16),
          TextButton(
            onPressed: () => context.go('$platformToolsPath/client-workspaces'),
            child: const Text('Client Workspaces'),
          ),
        ],
      ),
    ),
  );
}
