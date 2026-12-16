import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// What to do with unsynced offline drafts at sign-out (OFF-4, PRD D3).
enum SignOutDraftChoice { keep, discard }

String _drafts(int count, {bool queued = false}) {
  final noun = queued ? 'offline change' : 'offline draft';
  return count == 1 ? '1 $noun' : '$count ${noun}s';
}

/// The signed-in user's queued customer and product saves on this phone.
Future<int> queuedWritesOfSignedInUser(WidgetRef ref) async {
  try {
    final userId = (await ref.read(authStateProvider.future))?.user.id;
    if (userId == null) return 0;
    return await ref
        .read(queuedWriteStoreProvider)
        .count(cacheEnvironment, userId);
  } catch (_) {
    return 0;
  }
}

/// The signed-in user's invoices issued on this phone (RON-344) that the
/// server hasn't recorded. They carry a printed official number: sign-out
/// always keeps them. 0 when none or they can't be counted.
Future<int> unsyncedIssuedOfSignedInUser(WidgetRef ref) async {
  try {
    final userId = (await ref.read(authStateProvider.future))?.user.id;
    if (userId == null) return 0;
    return await ref
        .read(workspaceCacheStoreProvider)
        .unsyncedIssued(cacheEnvironment, userId);
  } catch (_) {
    return 0;
  }
}

/// The signed-in user's unsynced offline drafts on this phone, or 0 when
/// there are none or they can't be counted (then sign-out keeps them anyway:
/// keeping is the default).
Future<int> unsyncedDraftsOfSignedInUser(WidgetRef ref) async {
  try {
    final userId = (await ref.read(authStateProvider.future))?.user.id;
    if (userId == null) return 0;
    return await ref
        .read(workspaceCacheStoreProvider)
        .unsyncedDrafts(cacheEnvironment, userId);
  } catch (_) {
    return 0;
  }
}

/// Asks what to do with [count] unsynced drafts. "Keep for me" is the
/// default; "Discard" needs a second confirmation. `null` cancels sign-out.
Future<SignOutDraftChoice?> askSignOutDrafts(
  BuildContext context,
  int count, {
  bool queued = false,
  int issued = 0,
}) async {
  final first = await showDialog<SignOutDraftChoice>(
    context: context,
    builder: (context) {
      final theme = Theme.of(context);
      const tall = Size.fromHeight(AppSizes.controlSmall);
      return AlertDialog(
        scrollable: true,
        icon: const Icon(Icons.cloud_off_outlined),
        // The count first: what is at stake.
        title: Text('${_drafts(count, queued: queued)} not synced'),
        content: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              issued > 0
                  ? 'They are on this phone and haven’t reached the server. '
                        '${issued == 1 ? '1 is an official invoice' : '$issued are official invoices'} '
                        'already issued with a number, so everything stays '
                        'encrypted on this phone, hidden from anyone else who '
                        'signs in, and is sent when you sign in again. '
                        'Issued invoices are never discarded.'
                  : 'They are on this phone and haven’t reached the server. '
                        'Keep them for you: they stay encrypted on this '
                        'phone, hidden from anyone else who signs in, and '
                        'come back when you sign in again. Discarding '
                        'deletes them for good.',
            ),
            const SizedBox(height: AppSpacing.s24),
            // The default: filled, first, focused.
            FilledButton(
              autofocus: true,
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(AppSizes.control),
              ),
              onPressed: () =>
                  Navigator.of(context).pop(SignOutDraftChoice.keep),
              child: const Text('Keep for me'),
            ),
            const SizedBox(height: AppSpacing.s8),
            if (issued == 0)
              TextButton(
                style: TextButton.styleFrom(
                  minimumSize: tall,
                  foregroundColor: theme.colorScheme.error,
                ),
                onPressed: () =>
                    Navigator.of(context).pop(SignOutDraftChoice.discard),
                child: const Text('Discard…'),
              ),
            TextButton(
              style: TextButton.styleFrom(minimumSize: tall),
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Cancel'),
            ),
          ],
        ),
      );
    },
  );
  if (first != SignOutDraftChoice.discard || !context.mounted) return first;
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) {
      final scheme = Theme.of(context).colorScheme;
      return AlertDialog(
        scrollable: true,
        icon: Icon(Icons.warning_amber_outlined, color: scheme.error),
        title: Text('Discard ${_drafts(count, queued: queued)}?'),
        content: const Text(
          'They never reached the server and can’t be recovered. Nothing '
          'about them is sent.',
        ),
        actions: [
          TextButton(
            autofocus: true,
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Go back'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: scheme.error,
              foregroundColor: scheme.onError,
            ),
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Discard drafts'),
          ),
        ],
      );
    },
  );
  return confirmed == true ? SignOutDraftChoice.discard : null;
}

/// Every "Sign out" button (OFF-4): with unsynced drafts, asks first and
/// keeps them unless discarding was confirmed twice; without, signs out.
Future<void> signOutWithDraftCheck(BuildContext context, WidgetRef ref) async {
  final drafts = await unsyncedDraftsOfSignedInUser(ref);
  final queued = await queuedWritesOfSignedInUser(ref);
  final count = drafts + queued;
  final issued = await unsyncedIssuedOfSignedInUser(ref);
  if (count == 0) {
    await ref.read(authStateProvider.notifier).signOut();
    return;
  }
  if (!context.mounted) return;
  final choice = await askSignOutDrafts(
    context,
    count,
    queued: queued > 0,
    issued: issued,
  );
  if (choice == null) return;
  await ref
      .read(authStateProvider.notifier)
      .signOut(discardDrafts: choice == SignOutDraftChoice.discard);
}
