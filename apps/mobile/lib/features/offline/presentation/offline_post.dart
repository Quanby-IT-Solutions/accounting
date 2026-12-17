/// Posting an invoice with no connection (owner, 2026-12-17): the phone keeps
/// the post and the server gives the invoice number once online. No number is
/// ever made or shown here.
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/data/number_limit.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

const offlinePostLabel = 'Post invoice';
const offlinePostedText =
    'Posted offline. The invoice number is given once online.';
const offlinePostConfirmText =
    'The post is saved on this phone. Once online, the draft is sent and '
    'posted by itself, in the order you posted your invoices, and then it '
    'gets its invoice number.\n\n'
    'It is not an issued invoice until then. Its date is the day it is '
    'posted online.';

/// Whether this account may post here: never in All branches (P04).
bool mayPostOffline(Access? access, Workspace? workspace) =>
    workspace?.branchId != null &&
    access != null &&
    access.can(Capability.invoicePostWrite);

/// Sends the drafts, then the saves and posts that wait for them.
Future<void> syncWaiting(WidgetRef ref) async {
  final drafts = ref.read(offlineSyncProvider.notifier);
  final writes = ref.read(queuedWriteSyncProvider.notifier);
  await drafts.run();
  await writes.run();
}

/// "Post invoice" for a draft on this phone ([path] names it), or that it was
/// posted offline and how to take that back.
class OfflinePostAction extends ConsumerWidget {
  const OfflinePostAction({
    super.key,
    required this.path,
    required this.title,
    this.documentType,
    this.wide = false,
  });

  final String path;

  /// The queue's name for it.
  final String title;

  /// The invoice type, which decides the series its number comes from.
  final String? documentType;

  /// The page's own action rather than one of a row's.
  final bool wide;

  Future<void> _post(BuildContext context, WidgetRef ref) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: const Text('Post this invoice offline?'),
        content: const Text(offlinePostConfirmText),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            key: const ValueKey('offline-post-confirm'),
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Post'),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null ||
        !mayPostOffline(ref.read(accessProvider).value, workspace)) {
      return;
    }
    final messenger = ScaffoldMessenger.maybeOf(context);
    final store = ref.read(queuedWriteStoreProvider);
    final cache = CacheContext.of(workspace);
    final at = formatManilaInstant(ref.read(offlineClockProvider)());
    var saved = false;
    try {
      // One post per invoice: a refused one gives way.
      await store.removePosts(cache, path);
      saved = await store.add(
        cache.env,
        cache.userId,
        QueuedWrite(
          key: newOperationUuid(),
          operation: WriteOperation.invoicePost.id,
          label: 'Posted offline $at. The invoice number is given once online.',
          title: title,
          method: 'POST',
          path: path,
          body: const {},
          companyId: cache.companyId,
          branch: cache.branch,
          status: QueuedStatus.waiting,
          documentType: documentType,
        ),
      );
    } catch (_) {}
    messenger?.showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        content: Text(
          saved
              ? offlinePostedText
              : 'The post couldn’t be saved on this phone. It is still a '
                    'draft.',
        ),
      ),
    );
    if (saved && context.mounted && connectionMonitor.value != false) {
      unawaited(syncWaiting(ref));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final workspace = ref.watch(currentWorkspaceProvider);
    final queued = ref
        .watch(queuedWritesProvider)
        .value
        ?.where((w) => w.isPost && w.path == path)
        .firstOrNull;
    final note = queued == null
        ? null
        : OfflineNote(
            queued.status == QueuedStatus.failed
                ? queued.message
                : offlinePostedText,
            icon: queued.status == QueuedStatus.failed
                ? Icons.error_outline
                : Icons.schedule_send_outlined,
            tone: queued.status == QueuedStatus.failed
                ? OfflineTone.danger
                : OfflineTone.neutral,
          );
    final size = wide
        ? const Size.fromHeight(AppSizes.control)
        : const Size(48, AppSizes.controlSmall);
    final numbersBlocked = watchKeptNumberLimit(
      ref,
      documentType,
      except: path,
    ).blocked;
    final may = mayPostOffline(ref.watch(accessProvider).value, workspace);
    final Widget? button;
    if (queued != null && queued.status != QueuedStatus.failed) {
      button = TextButton(
        style: TextButton.styleFrom(
          minimumSize: const Size(48, AppSizes.controlSmall),
        ),
        // Once sent, the server may have posted it.
        onPressed: queued.status != QueuedStatus.waiting
            ? null
            : () => unawaited(
                ref
                    .read(queuedWriteStoreProvider)
                    .removePosts(CacheContext.of(workspace!), path),
              ),
        child: const Text('Cancel posting'),
      );
    } else if (may) {
      button = OutlinedButton.icon(
        key: const ValueKey('offline-post'),
        style: OutlinedButton.styleFrom(
          minimumSize: size,
          shape: const StadiumBorder(),
        ),
        onPressed: numbersBlocked != null
            ? null
            : () => unawaited(_post(context, ref)),
        icon: const Icon(Icons.send_outlined),
        label: const Text(offlinePostLabel),
      );
    } else {
      button = null;
    }
    if (note == null && button == null) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: wide
          ? CrossAxisAlignment.stretch
          : CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        ?note,
        if (note != null && button != null)
          const SizedBox(height: AppSpacing.s8),
        ?button,
        if (button is OutlinedButton && numbersBlocked != null) ...[
          const SizedBox(height: AppSpacing.s8),
          OfflineNote(
            numbersBlocked,
            key: const ValueKey('number-limit'),
            icon: Icons.error_outline,
            tone: OfflineTone.danger,
          ),
        ],
      ],
    );
  }
}
