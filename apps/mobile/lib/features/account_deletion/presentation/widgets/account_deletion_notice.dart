import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/account_deletion/presentation/providers/account_deletion_providers.dart';

const accountDeletionReceivedMessage =
    'Your account deletion request was received. Your login is closed and the '
    'data kept on this phone was removed. Invoice records are kept, as BIR '
    'rules require.';

/// The message on the sign-in screen after a deletion request (ACC-5).
class AccountDeletionNotice extends ConsumerWidget {
  const AccountDeletionNotice({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!ref.watch(accountDeletionNoticeProvider)) {
      return const SizedBox.shrink();
    }
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    // UIUX-P5: a calm notice, an icon and words on a neutral wash.
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s24),
      child: Semantics(
        container: true,
        liveRegion: true,
        child: Container(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s12,
            AppSpacing.s12,
            AppSpacing.s4,
            AppSpacing.s4,
          ),
          decoration: BoxDecoration(
            color: colors.surfaceContainer,
            borderRadius: AppRadii.mediumRadius,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ExcludeSemantics(
                    child: Icon(
                      Icons.info_outline,
                      size: 20,
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(width: AppSpacing.s8),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.only(right: AppSpacing.s8),
                      child: Text(
                        accountDeletionReceivedMessage,
                        style: theme.textTheme.bodyMedium,
                      ),
                    ),
                  ),
                ],
              ),
              Align(
                alignment: AlignmentDirectional.centerEnd,
                child: TextButton(
                  onPressed: () => ref
                      .read(accountDeletionNoticeProvider.notifier)
                      .dismiss(),
                  child: const Text('Dismiss'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
