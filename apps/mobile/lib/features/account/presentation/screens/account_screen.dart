import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/account/presentation/providers/account_provider.dart';
import 'package:mobile/features/account/presentation/widgets/image_section.dart';
import 'package:mobile/features/account/presentation/widgets/profile_section.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

const accountViewOnlyReason =
    'Your account can view these details but not change them.';

/// More › Account: the signed-in user's own profile, photo and signature
/// (ACC-6, M03). It offers no way to pick another user.
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    final userId = ref.watch(currentUserProvider)?.id;
    if (access == null || workspace == null || userId == null) {
      return const StateView(ViewState.loading);
    }
    final profile = ref.watch(accountProfileProvider);
    final theme = Theme.of(context);

    // `account.profile.manage` is not cut by a read-only workspace in the
    // capability table, so that is checked here (ACC-6 AC4, G08).
    var availability = actionAvailability(
      access,
      Capability.accountProfileManage,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    if (access.readOnly) availability = ActionAvailability.readOnly;
    final canEdit = availability == ActionAvailability.enabled;

    return switch (profile) {
      AsyncData(:final value) => SingleChildScrollView(
        // A new workspace or user is a new form (P03).
        key: ValueKey((workspace, userId)),
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: Text('Account', style: theme.textTheme.headlineSmall),
            ),
            const SizedBox(height: 4),
            Text(value.email, style: theme.textTheme.bodyMedium),
            if (!canEdit) ...[
              const SizedBox(height: 8),
              Text(
                disabledReason(availability) ?? accountViewOnlyReason,
                style: theme.textTheme.bodySmall,
              ),
            ],
            const SizedBox(height: 24),
            ImageSection(
              slot: AccountImageSlot.avatar,
              userId: userId,
              saved: value.image,
              canEdit: canEdit,
            ),
            const SizedBox(height: 32),
            ProfileSection(userId: userId, profile: value, canEdit: canEdit),
            const SizedBox(height: 32),
            _SignatureLoader(userId: userId, canEdit: canEdit),
            // Sibling tickets add their actions to the `account`
            // destination (a `route:` each): ACC-7's Security, then ACC-5's
            // "Delete my account", which stays last.
            DestinationActions(
              shellDestinations.firstWhere((d) => d.id == 'account'),
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
      AsyncError(:final error) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(accountProfileProvider),
      ),
      _ => const StateView(ViewState.loading),
    };
  }
}

/// The signature section once the saved signature has loaded. A failed load
/// offers Retry and leaves the rest of the screen usable.
class _SignatureLoader extends ConsumerWidget {
  const _SignatureLoader({required this.userId, required this.canEdit});

  final String userId;
  final bool canEdit;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return switch (ref.watch(accountSignatureProvider)) {
      AsyncData(:final value) => ImageSection(
        slot: AccountImageSlot.signature,
        userId: userId,
        saved: value,
        canEdit: canEdit,
      ),
      AsyncError() => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Your signature could not be loaded.'),
          TextButton(
            onPressed: () => ref.invalidate(accountSignatureProvider),
            child: const Text('Retry signature'),
          ),
        ],
      ),
      _ => const Center(
        child: CircularProgressIndicator(semanticsLabel: 'Loading signature'),
      ),
    };
  }
}
