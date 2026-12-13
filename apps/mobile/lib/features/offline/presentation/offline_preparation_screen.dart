import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'offline_preparation_screen.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The current workspace's offline lease, checked now (expired is deleted).
@Riverpod(retry: _noRetry)
Future<LeaseCheck> offlineLease(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return const LeaseCheck(null);
  return ref
      .watch(preparedSnapshotStoreProvider)
      .check(CacheContext.of(workspace));
}

/// Whether offline capture (OFF-2) may run now: signed in, with
/// `invoice.draft.write` in a concrete branch, and a live lease for exactly
/// this user, company and branch. Off when the lease expired or the session
/// ended, until prepared again online (AC3, P12).
@riverpod
bool offlineCaptureReady(Ref ref) {
  final signedIn = ref.watch(authStateProvider).value != null;
  final access = ref.watch(accessProvider).value;
  final workspace = ref.watch(currentWorkspaceProvider);
  final lease = ref.watch(offlineLeaseProvider).value?.snapshot;
  return signedIn &&
      access != null &&
      access.can(Capability.invoiceDraftWrite) &&
      workspace != null &&
      workspace.branchHeader != 'all' &&
      lease != null &&
      lease.userId == workspace.userId &&
      lease.companyId == workspace.companyId &&
      lease.branchId == workspace.branchHeader;
}

enum OfflinePrepareFailure {
  denied(
    'Your account can’t prepare offline capture in this workspace: it needs '
    'the invoice page with write access.',
  ),
  allBranches(
    'Choose a branch before preparing offline capture. All branches can’t '
    'issue invoices.',
  ),
  signIn('Your session has ended. Sign in again, then prepare.'),
  setup('Set up your company before preparing offline capture.'),
  mismatch(
    'The server prepared a different account, company or branch than the one '
    'open here. Nothing was stored; check the workspace and try again.',
  ),
  paused('Checking your session and workspace. Try again when it finishes.'),
  failed('Offline capture could not be prepared. Check your connection.');

  const OfflinePrepareFailure(this.message);
  final String message;
}

class OfflinePrepareState {
  const OfflinePrepareState({this.preparing = false, this.failure});

  final bool preparing;
  final OfflinePrepareFailure? failure;
}

/// Prepares the current workspace online (AC1): `GET /offline/prepare`, then
/// the answer is stored as this context's `prepared_snapshot` only when it
/// names exactly this user, company and concrete branch.
@riverpod
class OfflinePreparation extends _$OfflinePreparation {
  @override
  OfflinePrepareState build() {
    ref.watch(currentWorkspaceProvider);
    return const OfflinePrepareState();
  }

  Future<void> prepare() async {
    if (state.preparing) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    if (workspace.branchHeader == 'all') {
      state = const OfflinePrepareState(
        failure: OfflinePrepareFailure.allBranches,
      );
      return;
    }
    state = const OfflinePrepareState(preparing: true);
    void fail(OfflinePrepareFailure failure) {
      if (!ref.mounted) return;
      state = OfflinePrepareState(failure: failure);
    }

    try {
      final answer = await ref
          .read(offlinePreparationRepositoryProvider)
          .prepare();
      final prepared = answer.context;
      if (prepared.userId != workspace.userId ||
          prepared.companyId != workspace.companyId ||
          '${prepared.branchId}' != workspace.branchHeader) {
        return fail(OfflinePrepareFailure.mismatch);
      }
      await ref
          .read(preparedSnapshotStoreProvider)
          .save(CacheContext.of(workspace), prepared, answer.json);
      if (!ref.mounted) return;
      ref.invalidate(offlineLeaseProvider);
      state = const OfflinePrepareState();
    } on DioException catch (error) {
      if (error.error is WritesPaused) {
        return fail(OfflinePrepareFailure.paused);
      }
      return fail(switch (error.response?.statusCode) {
        401 => OfflinePrepareFailure.signIn,
        403 => OfflinePrepareFailure.denied,
        409 when workspace.branchHeader == 'all' =>
          OfflinePrepareFailure.allBranches,
        409 =>
          '${error.response?.data}'.contains('Set up')
              ? OfflinePrepareFailure.setup
              : OfflinePrepareFailure.allBranches,
        _ => OfflinePrepareFailure.failed,
      });
    } on MalformedOfflineContext {
      return fail(OfflinePrepareFailure.failed);
    } catch (_) {
      return fail(OfflinePrepareFailure.failed);
    }
  }
}

/// Prepare this phone for offline capture (OFF-1, M24, F6): online, for one
/// user, company and concrete branch. Shows who, which company and branch,
/// and when the lease ends; after it ends, or when the session ends, capture
/// is off until prepared again.
class OfflinePreparationScreen extends ConsumerWidget {
  const OfflinePreparationScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    final theme = Theme.of(context);
    final lease = ref.watch(offlineLeaseProvider);
    final state = ref.watch(offlinePreparationProvider);
    var availability = actionAvailability(
      access,
      Capability.invoiceDraftWrite,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    // The server also asks for the invoice page; without the key it still
    // decides and audits (AC4), so the button stays, with the reason.
    final noKey = availability == ActionAvailability.hidden;
    if (noKey) availability = ActionAvailability.enabled;
    final enabled =
        availability == ActionAvailability.enabled && !state.preparing;
    final prepared = lease.value?.snapshot;
    final ready = ref.watch(offlineCaptureReadyProvider);

    final status = ready
        ? 'Offline capture is ready.'
        : lease.value?.expired == true
        ? 'The offline preparation expired. Prepare again while online.'
        : 'Offline capture is off: this phone is not prepared for this '
              'workspace.';

    return ActionFooterLayout(
      actions: [
        if (state.failure case final failure?)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Semantics(
              liveRegion: true,
              child: Text(
                failure.message,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            ),
          ),
        if (disabledReason(availability) case final reason?)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Semantics(
              liveRegion: true,
              child: Text(reason, style: theme.textTheme.bodySmall),
            ),
          ),
        FilledButton.icon(
          style: FilledButton.styleFrom(minimumSize: const Size(48, 52)),
          onPressed: enabled
              ? () => ref.read(offlinePreparationProvider.notifier).prepare()
              : null,
          icon: state.preparing
              ? const SizedBox.square(
                  dimension: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.offline_pin_outlined),
          label: Text(
            state.preparing
                ? 'Preparing…'
                : prepared == null
                ? 'Prepare for offline'
                : 'Prepare again',
          ),
        ),
      ],
      builder: (context, inline) => ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 24),
        ),
        children: [
          if (!ready) ...[
            ClipRRect(
              borderRadius: AppRadii.tileRadius,
              child: AppOfflineBanner(message: status),
            ),
            const SizedBox(height: 16),
          ],
          Material(
            color: theme.colorScheme.surfaceContainer,
            borderRadius: AppRadii.cardRadius,
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (ready) ...[
                    Semantics(
                      liveRegion: true,
                      child: Text(status, style: theme.textTheme.titleMedium),
                    ),
                    const SizedBox(height: 8),
                  ],
                  Text(
                    'Prepare while online to keep drafting invoices during '
                    'an outage. Only drafts can be captured offline; nothing '
                    'is issued on this phone. The preparation lasts 24 hours '
                    'or until your session ends, whichever is earlier.',
                    style: theme.textTheme.bodyMedium,
                  ),
                ],
              ),
            ),
          ),
          if (prepared != null) ...[
            const SizedBox(height: 16),
            OfflineFactsCard([
              ('User', _snapshotName(prepared) ?? workspace.userId),
              ('Company', workspace.companyName),
              ('Branch', workspace.branchName),
              (
                'Expires',
                '${formatManilaInstant(prepared.leaseExpiresAt)}, '
                    'Philippine time',
              ),
              ('Revision', '${prepared.revision}'),
            ]),
          ],
          ...inline,
        ],
      ),
    );
  }
}

/// The display name the server gave, from the stored snapshot.
String? _snapshotName(PreparedSnapshot snapshot) {
  try {
    final json = jsonDecode(snapshot.snapshotJson);
    final name = json is Map ? json['name'] : null;
    return name is String && name.trim().isNotEmpty ? name : null;
  } on FormatException {
    return null;
  }
}
