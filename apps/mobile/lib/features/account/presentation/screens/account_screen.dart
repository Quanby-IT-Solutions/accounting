import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/theme_provider.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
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
import 'package:mobile/features/security/presentation/providers/security_overview_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/shared/widgets/theme_mode_toggle.dart';

const accountViewOnlyReason =
    'Your account can view these details but not change them.';

/// Setup › Account: the signed-in user's own profile, photo and signature
/// (ACC-6, M03). It offers no way to pick another user.
class AccountScreen extends ConsumerStatefulWidget {
  const AccountScreen({super.key, this.appearance});

  /// The row of the Appearance group ([ThemeRow]); no group without it.
  final Widget? appearance;

  @override
  ConsumerState<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends ConsumerState<AccountScreen> {
  /// The photo's controls, which the badge on the avatar scrolls to.
  final _photo = GlobalKey();

  void _showPhoto() {
    final target = _photo.currentContext;
    if (target == null) return;
    Scrollable.ensureVisible(
      target,
      alignment: 0.1,
      duration: AppMotion.of(context, AppMotion.durationPage),
      curve: Curves.easeOutCubic,
    );
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    final userId = ref.watch(currentUserProvider)?.id;
    if (access == null || workspace == null || userId == null) {
      return const StateView(ViewState.loading);
    }
    final profile = ref.watch(accountProfileProvider);

    // `account.profile.manage` is not cut by a read-only workspace in the
    // capability table, so that is checked here (ACC-6 AC4, G08).
    var availability = queueableAvailability(
      access,
      Capability.accountProfileManage,
      ref.watch(resumeRevalidationProvider),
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
        // UIUX-P5 (the account screens of Revolut and Monzo): who you are
        // first, centred; then the details in labelled hairline groups.
        layout: (context, section, footer, name) => ActionFooterLayout(
          actions: footer,
          builder: (context, inline) => SingleChildScrollView(
            padding: AppLayout.scrollPadding(
              context,
              const EdgeInsets.fromLTRB(
                AppSpacing.s16,
                AppSpacing.s8,
                AppSpacing.s16,
                AppSpacing.s24,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _Identity(
                  name: name,
                  email: value.email,
                  onEditPhoto: canEdit ? _showPhoto : null,
                ),
                if (!canEdit) ...[
                  const SizedBox(height: AppSpacing.s16),
                  _ViewOnly(
                    disabledReason(availability) ?? accountViewOnlyReason,
                  ),
                ],
                const SizedBox(height: AppSpacing.s16),
                section,
                const SizedBox(height: AppSpacing.s16),
                const AppGroupLabel('Photo and signature'),
                _HairlineCard(
                  key: _photo,
                  child: ImageSection(
                    slot: AccountImageSlot.avatar,
                    userId: userId,
                    saved: value.image,
                    canEdit: canEdit,
                  ),
                ),
                const SizedBox(height: AppSpacing.s16),
                _HairlineCard(
                  child: _SignatureLoader(userId: userId, canEdit: canEdit),
                ),
                const SizedBox(height: AppSpacing.s16),
                _AccountLinks(appearance: widget.appearance),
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

/// Setup › Account › Appearance: the theme in use, and the sheet that changes
/// it (RON-381).
class ThemeRow extends ConsumerWidget {
  const ThemeRow({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mode = ref.watch(themeModeProvider);
    final (icon, name) = switch (mode) {
      ThemeMode.system => (Icons.brightness_auto_outlined, 'System'),
      ThemeMode.light => (Icons.light_mode_outlined, 'Light'),
      ThemeMode.dark => (Icons.dark_mode_outlined, 'Dark'),
    };
    return EntityRowTile(
      icon: icon,
      title: 'Theme',
      subtitle: name,
      showChevron: true,
      onTap: () => ThemeModeListTile.showThemeModeSheet(context, ref, mode),
    );
  }
}

/// One hairline card around a block of the account screen.
class _HairlineCard extends StatelessWidget {
  const _HairlineCard({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Material(
      color: AppSurfaces.cardFill(colors),
      shape: AppSurfaces.cardShape(colors),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: child,
      ),
    );
  }
}

/// Who is signed in: a large avatar, then the name and email, centred. The
/// badge on the avatar leads to the photo's controls (RON-381).
class _Identity extends StatelessWidget {
  const _Identity({
    required this.name,
    required this.email,
    required this.onEditPhoto,
  });

  /// Null without the right to change the photo: no badge.
  final VoidCallback? onEditPhoto;

  final String name;
  final String email;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final shown = name.trim();
    final avatar = shown.isEmpty
        ? const AppAvatar(icon: Icons.person_outline, size: 88)
        : AppAvatar(name: shown, size: 88);
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (onEditPhoto == null)
          avatar
        else
          // Wider than the avatar, so the badge's whole target can be hit.
          SizedBox(
            width: 88 + 2 * AppSpacing.s12,
            height: 88 + AppSpacing.s8,
            child: Stack(
              alignment: Alignment.topCenter,
              children: [
                avatar,
                Positioned(
                  right: 0,
                  bottom: 0,
                  child: IconButton(
                    tooltip: 'Change photo',
                    onPressed: onEditPhoto,
                    iconSize: 16,
                    style: ButtonStyle(
                      fixedSize: const WidgetStatePropertyAll(Size.square(32)),
                      minimumSize: const WidgetStatePropertyAll(
                        Size.square(32),
                      ),
                      padding: const WidgetStatePropertyAll(EdgeInsets.zero),
                      tapTargetSize: MaterialTapTargetSize.padded,
                      backgroundColor: WidgetStatePropertyAll(
                        AppSurfaces.cardFill(colors),
                      ),
                      foregroundColor: WidgetStatePropertyAll(colors.onSurface),
                      side: WidgetStatePropertyAll(
                        AppSurfaces.hairline(colors),
                      ),
                    ),
                    icon: const Icon(Icons.edit_outlined),
                  ),
                ),
              ],
            ),
          ),
        const SizedBox(height: AppSpacing.s12),
        if (shown.isNotEmpty)
          Text(
            shown,
            textAlign: TextAlign.center,
            style: AppTypography.sectionTitle(theme).copyWith(fontSize: 22),
          ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          email,
          textAlign: TextAlign.center,
          style: theme.textTheme.bodyMedium?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
      ],
    );
  }
}

/// Why nothing here can be changed: a lock and the reason in words.
class _ViewOnly extends StatelessWidget {
  const _ViewOnly(this.reason);

  final String reason;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.s12),
      decoration: BoxDecoration(
        color: colors.surfaceContainer,
        borderRadius: AppRadii.mediumRadius,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(
            child: Icon(
              Icons.lock_outline,
              size: 20,
              color: colors.onSurfaceVariant,
            ),
          ),
          const SizedBox(width: AppSpacing.s8),
          Expanded(child: Text(reason, style: theme.textTheme.bodyMedium)),
        ],
      ),
    );
  }
}

/// The `account` destination's actions as rows: Security (ACC-7) with
/// whether two-factor is on, then the Appearance group, then ACC-5's "Delete
/// my account", which stays last and reads as destructive. Same gating as
/// DestinationActions.
class _AccountLinks extends ConsumerWidget {
  const _AccountLinks({required this.appearance});

  final Widget? appearance;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final revalidation = ref.watch(resumeRevalidationProvider);
    final error = Theme.of(context).colorScheme.error;
    bool isDelete(GatedActionSpec action) => action.route == deleteAccountRoute;
    final actions = shellDestinations
        .firstWhere((d) => d.id == 'account')
        .actions;
    final twoFactor = ref.watch(twoFactorStateProvider);
    List<Widget> rows({required bool delete}) => [
      for (final action in actions)
        if (isDelete(action) == delete)
          if (queueableAvailability(access, action.capability, revalidation)
              case final availability
              when availability != ActionAvailability.hidden)
            EntityRowTile(
              icon: action.icon,
              title: action.label,
              subtitle:
                  disabledReason(availability) ??
                  switch (twoFactor) {
                    _ when delete => null,
                    true => 'Two-factor sign-in is on',
                    false => 'Two-factor sign-in is off',
                    null => 'Two-factor sign-in and password',
                  },
              status: delete || twoFactor == null
                  ? null
                  : twoFactor
                  ? 'On'
                  : 'Off',
              statusTone: twoFactor == true
                  ? StatusTone.strong
                  : StatusTone.neutral,
              foreground: delete ? error : null,
              showChevron: true,
              onTap: availability == ActionAvailability.enabled
                  ? () => context.push(action.route!)
                  : null,
            ),
    ];
    final security = rows(delete: false);
    final last = rows(delete: true);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (security.isNotEmpty) ...[
          const AppGroupLabel('Account'),
          GroupedListCard(dividerIndent: 72, children: security),
          const SizedBox(height: AppSpacing.s16),
        ],
        if (appearance case final row?) ...[
          const AppGroupLabel('Appearance'),
          GroupedListCard(dividerIndent: 72, children: [row]),
          const SizedBox(height: AppSpacing.s16),
        ],
        if (last.isNotEmpty) GroupedListCard(dividerIndent: 72, children: last),
      ],
    );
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
          Semantics(
            header: true,
            child: Text(
              AccountImageSlot.signature.title,
              style: AppTypography.rowTitle(Theme.of(context)),
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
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
