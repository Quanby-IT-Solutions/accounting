import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/account/presentation/providers/account_provider.dart';
import 'package:mobile/features/account/presentation/widgets/image_section.dart';
import 'package:mobile/features/account/presentation/widgets/profile_section.dart';
import 'package:mobile/features/account_deletion/presentation/screens/delete_account_screen.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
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
      AsyncData(:final value) => ProfileSection(
        // A new workspace or user is a new form (P03).
        key: ValueKey((workspace, userId)),
        userId: userId,
        profile: value,
        canEdit: canEdit,
        layout: (context, section, footer, name) => ActionFooterLayout(
          actions: footer,
          builder: (context, inline) => SingleChildScrollView(
            padding: AppLayout.scrollPadding(context, const EdgeInsets.all(16)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _HeaderCard(name: name, email: value.email),
                if (!canEdit) ...[
                  const SizedBox(height: 8),
                  Text(
                    disabledReason(availability) ?? accountViewOnlyReason,
                    style: theme.textTheme.bodySmall,
                  ),
                ],
                const SizedBox(height: 16),
                _SoftCard(child: section),
                const SizedBox(height: 16),
                _SoftCard(
                  child: ImageSection(
                    slot: AccountImageSlot.avatar,
                    userId: userId,
                    saved: value.image,
                    canEdit: canEdit,
                  ),
                ),
                const SizedBox(height: 16),
                _SoftCard(
                  child: _SignatureLoader(userId: userId, canEdit: canEdit),
                ),
                const SizedBox(height: 16),
                const _AccountLinks(),
                ...inline,
              ],
            ),
          ),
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

/// One soft card around a block of the account screen.
class _SoftCard extends StatelessWidget {
  const _SoftCard({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => Material(
    color: Theme.of(context).colorScheme.surfaceContainer,
    borderRadius: AppRadii.cardRadius,
    child: Padding(padding: const EdgeInsets.all(16), child: child),
  );
}

/// Who is signed in: initials, name and email.
class _HeaderCard extends StatelessWidget {
  const _HeaderCard({required this.name, required this.email});

  final String name;
  final String email;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final initials = name
        .trim()
        .split(RegExp(r'\s+'))
        .where((part) => part.isNotEmpty)
        .take(2)
        .map((part) => part.characters.first.toUpperCase())
        .join();
    return _SoftCard(
      child: Row(
        children: [
          ExcludeSemantics(
            child: CircleAvatar(
              radius: 24,
              backgroundColor: theme.colorScheme.secondaryContainer,
              foregroundColor: theme.colorScheme.onSecondaryContainer,
              child: initials.isEmpty
                  ? const Icon(Icons.person_outline)
                  : Text(initials, textScaler: TextScaler.noScaling),
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (name.trim().isNotEmpty)
                  Text(name.trim(), style: AppTypography.rowTitle(theme)),
                Text(email, style: theme.textTheme.bodyMedium),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The `account` destination's actions as rows: Security (ACC-7), then
/// ACC-5's "Delete my account", which stays last and reads as destructive.
/// Same gating as DestinationActions.
class _AccountLinks extends ConsumerWidget {
  const _AccountLinks();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final revalidation = ref.watch(resumeRevalidationProvider);
    final error = Theme.of(context).colorScheme.error;
    bool isDelete(GatedActionSpec action) => action.route == deleteAccountRoute;
    final actions = [
      ...shellDestinations.firstWhere((d) => d.id == 'account').actions,
    ]..sort((a, b) => (isDelete(a) ? 1 : 0) - (isDelete(b) ? 1 : 0));
    final rows = <Widget>[
      for (final action in actions)
        if (actionAvailability(
              access,
              action.capability,
              revalidation: revalidation,
            )
            case final availability
            when availability != ActionAvailability.hidden)
          EntityRowTile(
            icon: action.icon,
            title: action.label,
            subtitle: disabledReason(availability),
            foreground: isDelete(action) ? error : null,
            showChevron: true,
            onTap: availability == ActionAvailability.enabled
                ? () => context.push(action.route!)
                : null,
          ),
    ];
    if (rows.isEmpty) return const SizedBox.shrink();
    return GroupedListCard(dividerIndent: 72, children: rows);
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
