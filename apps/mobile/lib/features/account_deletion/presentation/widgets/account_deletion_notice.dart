import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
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
    return Padding(
      padding: const EdgeInsets.only(bottom: 24),
      child: Semantics(
        container: true,
        liveRegion: true,
        child: Card(
          margin: EdgeInsets.zero,
          color: theme.colorScheme.secondaryContainer,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  accountDeletionReceivedMessage,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: theme.colorScheme.onSecondaryContainer,
                  ),
                ),
                Align(
                  alignment: Alignment.centerRight,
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
      ),
    );
  }
}
