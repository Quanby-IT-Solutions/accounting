/// The offline drafts in the Invoices tab (RON-417).
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/data/offline_draft_export.dart';
import 'package:mobile/features/offline/data/offline_issue.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_issue_actions.dart';
import 'package:mobile/features/offline/presentation/offline_post.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/offline/presentation/queued_writes_section.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/shared/widgets/display/quick_action.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';

/// Why "New invoice" is off with no connection on a phone that was never
/// prepared for this workspace.
const offlineNotReadyHere =
    'You’re offline, and this phone isn’t ready to create invoices offline. '
    'Go online once, then try again.';

/// What waits on this phone, above the register: the drafts not synced yet,
/// "Sync now", and the saves waiting beside them. Nothing at all while
/// nothing waits.
///
/// Read from the phone only. These rows are never part of the server's
/// pages, filters or counts, and a synced draft is left to the server's list.
class WaitingToSyncGroup extends ConsumerWidget {
  const WaitingToSyncGroup({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final loaded = ref.watch(offlineDraftsProvider);
    final drafts = [
      ...?loaded.value?.where(
        (d) => isUnsynced(d) && d.status != offlineIssuedStatus,
      ),
    ];
    final issued = [
      ...?ref
          .watch(offlineIssuedInvoicesProvider)
          .value
          ?.where((i) => i.state != 'synced'),
    ];
    final writes = ref.watch(queuedWritesProvider).value ?? const [];
    final sync = ref.watch(offlineSyncProvider);
    final toSend =
        syncableDraftCount(drafts) +
        issued
            .where(
              (i) => const {
                'issued',
                'syncing',
                'unconfirmed',
              }.contains(i.state),
            )
            .length;
    final workspace = ref.watch(currentWorkspaceProvider);
    final access = ref.watch(accessProvider).value;
    final notReady =
        workspace != null &&
        access != null &&
        ref.watch(serverUnreachableProvider) &&
        mayCaptureOffline(access, workspace) &&
        !ref.watch(offlineLeaseProvider).isLoading &&
        !ref.watch(offlineCaptureReadyProvider);

    final children = <Widget>[
      if (notReady)
        const OfflineNote(offlineNotReadyHere, icon: Icons.cloud_off_outlined),
      // A phone that can't read its drafts says so: they may still be there.
      if (loaded.hasError)
        const OfflineNote(
          'The offline drafts could not be read on this phone.',
          icon: Icons.error_outline,
        ),
      if (drafts.isNotEmpty || issued.isNotEmpty)
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const AppGroupLabel('Waiting to sync'),
            if (toSend > 0 || sync.running) ...[
              QuickAction(
                icon: Icons.sync,
                label: sync.running ? 'Syncing…' : 'Sync now ($toSend)',
                shape: QuickActionShape.bar,
                onPressed: sync.running
                    ? null
                    : () async {
                        await syncWaiting(ref);
                        if (context.mounted) {
                          ref
                            ..invalidate(offlineDraftsProvider)
                            ..invalidate(offlineIssuedInvoicesProvider)
                            ..invalidate(offlineNumberStockProvider);
                        }
                      },
              ),
              const SizedBox(height: AppSpacing.s12),
            ],
            if (drafts.isNotEmpty)
              OfflineChunkedCard<OfflineDraft>(
                items: drafts,
                rowBuilder: (draft) => OfflineDraftTile(draft: draft),
              ),
            if (issued.isNotEmpty) ...[
              if (drafts.isNotEmpty) const SizedBox(height: AppSpacing.s12),
              const AppGroupLabel('Issued on this phone'),
              OfflineChunkedCard<OfflineIssuedInvoice>(
                items: issued,
                rowBuilder: (row) => OfflineIssuedTile(row: row),
              ),
            ],
          ],
        ),
      if (writes.isNotEmpty) const QueuedWritesSection(),
      if (drafts.isNotEmpty || writes.isNotEmpty)
        const DownloadUnsyncedDraftsButton(),
    ];
    if (children.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (index, child) in children.indexed) ...[
            if (index > 0) const SizedBox(height: AppSpacing.s12),
            child,
          ],
        ],
      ),
    );
  }
}
