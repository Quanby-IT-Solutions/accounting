/// The saves waiting on this phone, in Invoices, the Offline Queue and Setup.
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// Nothing at all while nothing is queued.
class QueuedWritesSection extends ConsumerWidget {
  const QueuedWritesSection({super.key});

  Future<void> _sendAgain(WidgetRef ref, QueuedWrite item) async {
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    final context = CacheContext.of(workspace);
    final sync = ref.read(queuedWriteSyncProvider.notifier);
    await ref
        .read(queuedWriteStoreProvider)
        .setStatus(context.env, context.userId, item.key, QueuedStatus.waiting);
    await sync.run();
  }

  Future<void> _discard(
    BuildContext context,
    WidgetRef ref,
    QueuedWrite item,
  ) async {
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    final store = ref.read(queuedWriteStoreProvider);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(
          item.isPost ? 'Cancel this posting?' : 'Discard this change?',
        ),
        content: Text(
          item.isPost
              ? 'The invoice stays a draft, and you can post it again later.'
              : '“${item.title}” is removed from this phone. It is not sent '
                    'again.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(item.isPost ? 'Keep' : 'Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(item.isPost ? 'Cancel posting' : 'Discard'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    final of = CacheContext.of(workspace);
    await store.remove(of.env, of.userId, item.key);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final items = ref.watch(queuedWritesProvider).value ?? const [];
    if (items.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final running = ref.watch(queuedWriteSyncProvider);
    const tap = Size(48, AppSpacing.s48);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const OfflineSectionTitle('Waiting changes'),
        for (final item in items)
          Container(
            margin: const EdgeInsets.only(bottom: AppSpacing.s8),
            padding: const EdgeInsets.all(AppSpacing.s16),
            decoration: AppSurfaces.card(theme.colorScheme),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(item.title, style: AppTypography.rowTitle(theme)),
                const SizedBox(height: AppSpacing.s4),
                Text(item.label, style: AppTypography.helper(theme)),
                const SizedBox(height: AppSpacing.s4),
                Text(item.message, style: theme.textTheme.bodyMedium),
                Wrap(
                  spacing: AppSpacing.s8,
                  children: [
                    if (item.status != QueuedStatus.sending)
                      TextButton(
                        style: TextButton.styleFrom(minimumSize: tap),
                        onPressed: running
                            ? null
                            : () => unawaited(_sendAgain(ref, item)),
                        child: Text(
                          item.status == QueuedStatus.waiting
                              ? 'Send now'
                              : 'Send again',
                        ),
                      ),
                    TextButton(
                      style: TextButton.styleFrom(minimumSize: tap),
                      onPressed: running
                          ? null
                          : () => unawaited(_discard(context, ref, item)),
                      child: const Text('Discard'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        const SizedBox(height: AppSpacing.s16),
      ],
    );
  }
}
