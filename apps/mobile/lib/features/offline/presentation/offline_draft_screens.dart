import 'dart:convert';
import 'dart:io';

import 'package:mobile/features/invoices/data/invoice_buyer.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/features/offline/presentation/queued_writes_section.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/data/invoice_benefit.dart';
import 'package:mobile/features/invoices/data/invoice_group_discount.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/data/invoice_withholding.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_benefit_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_sections.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_group_discount_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_line_sheets.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_tax_section.dart';
import 'package:mobile/features/invoices/presentation/providers/data_download_provider.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_document_type_section.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_draft_export.dart';
import 'package:mobile/features/offline/data/offline_estimate.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/features/offline/presentation/offline_draft_estimate.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_draft_slip.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/offline/presentation/saved_records_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/data/workspace_repository.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/quick_action.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'offline_draft_screens.g.dart';

/// The label of a line that is not a catalog item.
const typedLineText = 'Typed line (not a catalog item)';

/// Under the date preview, as the web words it.
const offlineDateHelpText =
    'This date uses this phone’s Philippine time. The server sets the final '
    'invoice date on issuance after synchronization.';

/// How an offline draft always reads (AC4): never issued, never an official
/// number.
const draftNotIssued = 'Draft – not issued';

/// The current workspace's offline drafts, newest first. Hand-written: the
/// generator can't name drift's generated row type.
final offlineDraftsProvider = FutureProvider.autoDispose<List<OfflineDraft>>((
  ref,
) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return const [];
  return ref.read(offlineDraftStoreProvider).list(CacheContext.of(workspace));
});

/// The drafts of [drafts] still to be sent: what "Sync now" sends, plus one
/// being sent right now.
int waitingDraftCount(List<OfflineDraft> drafts) => drafts
    .where(
      (d) => const {
        'captured',
        'pending',
        'unconfirmed',
        'syncing',
      }.contains(d.status),
    )
    .length;

/// While online with a live lease, saves the active customers and catalog items the offline editor offers, until the lease ends.
/// In "All branches" it first takes that lease and the branch list from the
/// server. Best effort: no answer leaves what is saved as it was.
@riverpod
Future<void> offlineCustomersRefresh(Ref ref) async {
  // Read once, not watched: stay alive until the refresh is done.
  final link = ref.keepAlive();
  try {
    await _refreshOfflineCustomers(ref);
  } finally {
    link.close();
  }
}

Future<void> _refreshOfflineCustomers(Ref ref) async {
  final workspace = ref.read(currentWorkspaceProvider);
  final access = await ref.read(accessProvider.future);
  if (workspace == null ||
      access == null ||
      !mayCaptureOffline(access, workspace)) {
    return;
  }
  try {
    // The lease itself, read from the store: a provider read here could see
    // it still loading and skip the refresh.
    final context = CacheContext.of(workspace);
    if (workspace.branchId == null) {
      await _keepAllBranches(ref, workspace, context);
    }
    final lease =
        (await ref.read(preparedSnapshotStoreProvider).check(context)).snapshot;
    if (lease == null) return;
    final customers = offlineCustomersOf(
      await ref.read(customersRepositoryProvider).load(),
    );
    await ref.read(workspaceCacheStoreProvider).write(
      context,
      offlineCustomersResource,
      [for (final c in customers) c.toJson()],
      expiresAt: lease.leaseExpiresAt,
    );
    ref.invalidate(offlineCustomersProvider);
    await _refreshOfflineItems(ref, context, lease.leaseExpiresAt);
  } catch (_) {
    // Offline or refused: keep what is saved.
  }
}

/// What "All branches" capture needs: the server's answer that this user
/// still has the invoice page (`GET /offline/context`, a lease of at most 24
/// hours) and the branches a draft may name. A refusal drops the lease; no
/// answer keeps it and marks the server unreachable.
Future<void> _keepAllBranches(
  Ref ref,
  Workspace workspace,
  CacheContext context,
) async {
  final store = ref.read(preparedSnapshotStoreProvider);
  try {
    final answer = await ref
        .read(offlinePreparationRepositoryProvider)
        .context();
    final prepared = answer.context;
    if (prepared.userId != workspace.userId ||
        prepared.companyId != workspace.companyId ||
        prepared.branchId != null) {
      return;
    }
    if (!prepared.allowedRoutes.contains(GrantRoutes.salesInvoice)) {
      await store.remove(context);
    } else {
      final directory = await ref
          .read(workspaceRepositoryProvider)
          .loadBranches();
      if (directory.companyId != workspace.companyId) return;
      // The branches first: a lease is never kept without them. A refused
      // write means the workspace changed meanwhile.
      final saved = await ref
          .read(workspaceCacheStoreProvider)
          .write(context, offlineBranchesResource, [
            for (final branch in directory.branches)
              OfflineBranch(id: branch.id, name: branch.label).toJson(),
          ], expiresAt: prepared.expiresAt);
      if (!saved) return;
      await store.save(context, prepared, answer.json);
      ref.invalidate(offlineBranchesProvider);
    }
  } on DioException catch (error) {
    final status = error.response?.statusCode;
    if (status != 401 && status != 403) return;
    await store.remove(context);
  } on WorkspaceUnavailable {
    await store.remove(context);
  }
  ref.invalidate(offlineLeaseProvider);
}

/// RON-313: the items and their tax treatments, saved beside the customers.
Future<void> _refreshOfflineItems(
  Ref ref,
  CacheContext context,
  DateTime expiresAt,
) async {
  final catalog = await ref.read(catalogRepositoryProvider).load();
  final taxes = await ref.read(invoiceTaxRepositoryProvider).load();
  await ref.read(workspaceCacheStoreProvider).write(
    context,
    offlineItemsResource,
    [for (final item in offlineItemsOf(catalog, taxes)) item.toJson()],
    expiresAt: expiresAt,
  );
  ref.invalidate(offlineItemsProvider);
  // The treatments a line may pick, with the seller's VAT registration,
  // which limits them (INV-9).
  final seller = await ref
      .read(invoiceEditorRepositoryProvider)
      .sellerTemplate(context.companyId);
  await ref
      .read(workspaceCacheStoreProvider)
      .write(
        context,
        offlineTaxesResource,
        OfflineTaxes(
          sellerType: seller.sellerVatRegistrationType,
          options: taxes,
        ).toJson(),
        expiresAt: expiresAt,
      );
  ref.invalidate(offlineTaxesProvider);
}

/// RON-316: the web's "Download unsynced drafts": a JSON file of what waits on
/// this phone, shared and then deleted from the export folder.
Future<void> downloadUnsyncedDrafts(BuildContext context, WidgetRef ref) async {
  final workspace = ref.read(currentWorkspaceProvider);
  if (workspace == null) return;
  final messenger = ScaffoldMessenger.maybeOf(context);
  final platform = ref.read(jsonSharePlatformProvider);
  final directory = ref.read(csvExportDirectoryProvider);
  File? file;
  try {
    final json = unsyncedDraftsJson(
      companyId: workspace.companyId,
      exportedAt: DateTime.now(),
      drafts: await ref
          .read(offlineDraftStoreProvider)
          .list(CacheContext.of(workspace)),
      queued: await ref.read(queuedWritesProvider.future),
    );
    file = File('${(await directory(workspace)).path}/$unsyncedDraftsFileName');
    await file.writeAsString(json, flush: true);
    // A switch meanwhile: nothing of the other workspace is shared (P03).
    if (ref.context.mounted &&
        ref.read(currentWorkspaceProvider) == workspace) {
      await platform.share(file, unsyncedDraftsFileName);
    }
  } catch (_) {
    messenger?.showSnackBar(
      const SnackBar(
        behavior: SnackBarBehavior.floating,
        content: Text(
          'The drafts couldn’t be downloaded. They are still on this phone.',
        ),
      ),
    );
  } finally {
    try {
      if (file != null && file.existsSync()) await file.delete();
    } catch (_) {}
  }
}

/// Whether preparing this phone is what stands between the user and an
/// offline draft: the grant and a concrete branch are already there.
bool _canPrepare(WidgetRef ref) {
  final branch = ref.watch(currentWorkspaceProvider)?.branchHeader;
  return branch != null &&
      branch != 'all' &&
      (ref.watch(accessProvider).value?.can(Capability.invoiceDraftWrite) ??
          false);
}

/// The route of the queue's own "Prepare for offline" action (OFF-1).
const _preparePath = '/more/offline-queue/prepare';

/// [queueableAvailability], except that "New offline draft" is on in "All
/// branches" when [captureInAllBranches].
ActionAvailability _queueAvailability(
  Access access,
  GatedActionSpec action,
  RevalidationState revalidation, {
  required bool captureInAllBranches,
}) {
  final availability = queueableAvailability(
    access,
    action.capability,
    revalidation,
  );
  if (!captureInAllBranches ||
      action.route != '/more/offline-queue/new' ||
      availability != ActionAvailability.allBranches) {
    return availability;
  }
  return revalidation.phase == RevalidationPhase.checking
      ? ActionAvailability.checking
      : ActionAvailability.enabled;
}

/// Why the queue's other actions wait until this phone is prepared.
const _prepareFirst = 'Prepare this phone first.';

const _gettingReady =
    'This phone gets ready by itself while you are online. Keep the app open '
    'for a moment.';

/// More → Offline Queue (OFF-2 lists, OFF-3 syncs; RON-380): the phone's
/// offline state in one card, the counts, "Sync now" as the main action, this
/// workspace's offline drafts, each "Draft – not issued", and the capture
/// action floating over the page's end.
class OfflineQueueScreen extends ConsumerStatefulWidget {
  const OfflineQueueScreen(this.destination, {super.key});

  final Destination destination;

  @override
  ConsumerState<OfflineQueueScreen> createState() => _OfflineQueueScreenState();
}

class _OfflineQueueScreenState extends ConsumerState<OfflineQueueScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      await ref.read(offlineCustomersRefreshProvider.future);
      // OFF-3: sync on open (foreground only).
      if (mounted) await _sync();
    });
  }

  Future<void> _sync() async {
    await ref.read(offlineSyncProvider.notifier).run();
    if (mounted) {
      ref.invalidate(offlineDraftsProvider);
    }
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!widget.destination.visible(access)) {
      return const StateView(ViewState.denied);
    }
    // A new lease (OFF-1 prepared while this page sits below it) saves the
    // customers again. Not in "All branches": there the refresh takes the
    // lease itself, so hearing it here would never stop.
    ref.listen(offlineLeaseProvider, (previous, next) {
      final current = ref.read(currentWorkspaceProvider);
      if (current != null && current.branchId == null) return;
      final before = previous?.value?.snapshot?.revision;
      final now = next.value?.snapshot?.revision;
      if (now != null && now != before) {
        ref.invalidate(offlineCustomersRefreshProvider);
        ref.read(offlineCustomersRefreshProvider.future);
      }
    });
    final theme = Theme.of(context);
    final lease = ref.watch(offlineLeaseProvider);
    final ready = ref.watch(offlineCaptureReadyProvider);
    final canPrepare = _canPrepare(ref);
    final unprepared = canPrepare && !lease.isLoading && !ready;
    // "All branches" captures a draft for a chosen branch with no connection.
    final workspace = ref.watch(currentWorkspaceProvider);
    final allBranches =
        workspace != null &&
        workspace.branchId == null &&
        mayCaptureOffline(access, workspace);
    final prepared = ref.watch(offlineCapturePreparedProvider);
    final unreachable = ref.watch(serverUnreachableProvider);
    final drafts = ref.watch(offlineDraftsProvider);
    final sync = ref.watch(offlineSyncProvider);
    final pending =
        drafts.value
            ?.where(
              (d) => const {
                'captured',
                'pending',
                'unconfirmed',
              }.contains(d.status),
            )
            .length ??
        0;

    // Each action's availability: the grant and the resume check (WSP-4),
    // which offline does not turn off. Unfinished setup does not stop a
    // draft, as on the web's offline form; posting stays gated and the server
    // checks the draft when it syncs.
    final revalidation = ref.watch(resumeRevalidationProvider);
    // The app prepares by itself; the button is only a retry when that
    // failed (or nothing is preparing).
    final auto = ref.watch(autoPreparationProvider);
    final preparesItself = auto == AutoPreparation.on;
    final shown = [
      for (final action in widget.destination.actions.where((a) => !a.overflow))
        if (_queueAvailability(
              access,
              action,
              revalidation,
              captureInAllBranches: allBranches && ready,
            )
            case final availability
            when availability != ActionAvailability.hidden &&
                // All branches is never prepared by hand.
                !((preparesItself || allBranches) &&
                    action.route == _preparePath))
          (action, availability),
    ];
    final prepare = shown.where((e) => e.$1.route == _preparePath).firstOrNull;
    final others = shown.where((e) => e.$1.route != _preparePath).toList();
    // An unprepared phone can always open the preparation; the other
    // actions wait for it (UX-013).
    final prepareEnabled =
        prepare != null &&
        (unprepared || prepare.$2 == ActionAvailability.enabled);
    // Every reason an action is disabled, each said once.
    final reasons = <String>{
      if (prepare != null && !prepareEnabled) ?disabledReason(prepare.$2),
      for (final (_, availability) in others)
        ?((allBranches &&
                    unreachable &&
                    availability == ActionAvailability.allBranches
                ? offlineGoOnlineOnce
                : disabledReason(availability)) ??
            (unprepared
                ? (preparesItself ? _gettingReady : _prepareFirst)
                : null)),
    };

    void open(GatedActionSpec action) {
      final route = action.route;
      if (route != null) {
        context.push(route);
        return;
      }
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          content: Text('${action.label} is not available yet.'),
        ),
      );
    }

    final expires = lease.value?.snapshot?.leaseExpiresAt;
    final (
      IconData icon,
      String title,
      OfflineTone tone,
      String? line,
    ) = lease.isLoading
        ? (
            Icons.hourglass_empty,
            'Checking this phone…',
            OfflineTone.neutral,
            null,
          )
        : ready
        ? (
            Icons.cloud_done_outlined,
            'Ready for offline',
            OfflineTone.ready,
            expires == null
                ? 'Drafts can be captured without a connection.'
                : 'Until ${formatManilaInstant(expires)}, Philippine time.',
          )
        : allBranches && prepared
        ? (
            Icons.cloud_done_outlined,
            'Ready for offline',
            OfflineTone.ready,
            'With no connection you can capture a draft for a branch you '
                'choose.'
                '${expires == null ? '' : ' Until ${formatManilaInstant(expires)}, Philippine time.'}',
          )
        : lease.value?.expired == true
        ? (
            Icons.timer_off_outlined,
            'Offline preparation ended',
            OfflineTone.caution,
            allBranches
                ? 'Go online once, then try again.'
                : preparesItself
                ? 'It renews by itself when you are online.'
                : 'Prepare again while online to capture drafts offline.',
          )
        : canPrepare
        ? (
            Icons.cloud_off_outlined,
            preparesItself
                ? 'Getting ready for offline'
                : 'Not prepared for offline',
            OfflineTone.neutral,
            preparesItself
                ? _gettingReady
                : 'This phone isn’t prepared for offline yet.',
          )
        : allBranches
        ? (
            Icons.cloud_off_outlined,
            'Offline capture is off',
            OfflineTone.neutral,
            'Go online once, then try again. This phone saves the branches, '
                'customers and items while the server can be reached.',
          )
        : (
            Icons.cloud_off_outlined,
            'Offline capture is off',
            OfflineTone.neutral,
            'New drafts can’t be captured offline in this workspace. Drafts '
                'already on this phone stay listed.',
          );

    Widget? prepareButton;
    if (prepare != null) {
      final label = Text(prepare.$1.label);
      final iconOf = Icon(prepare.$1.icon);
      final onPressed = prepareEnabled ? () => open(prepare.$1) : null;
      const size = Size(48, AppSizes.controlSmall);
      // Filled while it is what the phone needs; quiet once prepared.
      prepareButton = ready
          ? FilledButton.tonalIcon(
              style: FilledButton.styleFrom(minimumSize: size),
              onPressed: onPressed,
              icon: iconOf,
              label: label,
            )
          : FilledButton.icon(
              style: FilledButton.styleFrom(minimumSize: size),
              onPressed: onPressed,
              icon: iconOf,
              label: label,
            );
    }

    // RON-380: at large text the floating actions take their place in the
    // page instead of covering it.
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    final captures = [
      for (final (action, availability) in others)
        QuickAction(
          icon: Icons.add,
          label: action.label,
          primary: true,
          shape: large ? QuickActionShape.bar : QuickActionShape.floating,
          onPressed: availability == ActionAvailability.enabled && !unprepared
              ? () => open(action)
              : null,
        ),
    ];
    final counted = drafts.value;

    final page = ListView(
      padding: AppLayout.scrollPadding(
        context,
        EdgeInsets.fromLTRB(
          16,
          16,
          16,
          large || captures.isEmpty ? 32 : AppSizes.control + AppSpacing.s32,
        ),
      ),
      children: [
        OfflineStatusCard(
          icon: icon,
          title: title,
          tone: tone,
          lines: [?line],
          live: true,
          tinted: tone == OfflineTone.ready,
          action: prepareButton,
          // The way to the lease's facts, while no button already opens them.
          link: ready && !allBranches && prepareButton == null
              ? TextButton(
                  style: TextButton.styleFrom(
                    minimumSize: const Size(48, AppSizes.controlSmall),
                    foregroundColor: BrandColors.status(
                      theme.colorScheme,
                      StatusHue.positive,
                    ).$2,
                  ),
                  onPressed: () => context.push(_preparePath),
                  child: const Text(
                    'Details',
                    semanticsLabel: 'Offline preparation details',
                  ),
                )
              : null,
        ),
        if (counted != null) ...[
          const SizedBox(height: AppSpacing.s12),
          OfflineCountCards([
            (
              label: 'Waiting',
              count: waitingDraftCount(counted),
              tone: OfflineTone.neutral,
            ),
            (
              label: 'Failed',
              count: counted.where((d) => d.status == 'failed').length,
              tone: OfflineTone.danger,
            ),
            (
              label: 'Synced',
              count: counted.where((d) => d.status == 'synced').length,
              tone: OfflineTone.ready,
            ),
          ]),
        ],
        const SizedBox(height: AppSpacing.s12),
        QuickAction(
          icon: Icons.sync,
          label: sync.running
              ? 'Syncing…'
              : pending == 0
              ? 'Nothing to sync'
              : 'Sync now ($pending)',
          shape: QuickActionShape.bar,
          onPressed: sync.running || pending == 0 ? null : _sync,
        ),
        if (large)
          for (final capture in captures) ...[
            const SizedBox(height: AppSpacing.s12),
            capture,
          ],
        for (final reason in reasons) ...[
          const SizedBox(height: AppSpacing.s12),
          Text(reason, style: AppTypography.helper(theme)),
        ],
        if (sync.lastRun case final run? when run.sent > 0) ...[
          const SizedBox(height: AppSpacing.s12),
          Semantics(
            liveRegion: true,
            child: Text(
              'Last sync: ${run.synced} synced, ${run.failed} '
              'failed, ${run.unconfirmed} unconfirmed.',
              style: theme.textTheme.bodyMedium,
            ),
          ),
        ],
        const SizedBox(height: AppSpacing.s24),
        const QueuedWritesSection(),
        AppGroupLabel(
          'Offline drafts',
          trailing: large
              ? null
              : Expanded(
                  child: Text(
                    _draftsOnly,
                    textAlign: TextAlign.end,
                    style: AppTypography.helper(theme),
                  ),
                ),
        ),
        if (large)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s4,
              0,
              AppSpacing.s4,
              AppSpacing.s8,
            ),
            child: Text(_draftsOnly, style: AppTypography.helper(theme)),
          ),
        drafts.when(
          loading: () => const LinearProgressIndicator(),
          error: (_, _) => const OfflineNote(
            'The offline drafts could not be read on this phone.',
            icon: Icons.error_outline,
          ),
          data: (list) {
            return list.isEmpty
                ? const AppEmptyState(
                    kind: EmptyKind.noData,
                    icon: Icons.edit_note,
                    // UIUX-P4 (P4): what this is, then what to do next.
                    title: 'Nothing waiting to sync',
                    message: 'No offline drafts for this workspace.',
                  )
                : OfflineChunkedCard<OfflineDraft>(
                    items: list,
                    rowBuilder: (draft) => OfflineDraftTile(draft: draft),
                  );
          },
        ),
        if ((drafts.value?.any(isUnsynced) ?? false) ||
            (ref.watch(queuedWritesProvider).value?.isNotEmpty ?? false))
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton.icon(
              style: TextButton.styleFrom(
                minimumSize: const Size(48, AppSizes.controlSmall),
              ),
              onPressed: () => downloadUnsyncedDrafts(context, ref),
              icon: const Icon(Icons.download_outlined),
              label: const Text('Download unsynced drafts'),
            ),
          ),
        // RON-335: the web's saved workspace.
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(
            style: TextButton.styleFrom(
              minimumSize: const Size(48, AppSizes.controlSmall),
            ),
            onPressed: () => context.push(savedRecordsPath),
            icon: const Icon(Icons.folder_open_outlined),
            label: const Text('Saved records'),
          ),
        ),
        // What the list is, under it (UIUX-P5 rule 1).
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s4,
            AppSpacing.s12,
            AppSpacing.s4,
            0,
          ),
          child: Text(
            // RON-358: offline never prints an official number; the server
            // gives it when the draft syncs.
            'Drafts captured offline wait here. They are drafts only: '
            'nothing is issued on this phone, and a provisional slip carries '
            'no official number. Syncing sends each one once, in capture '
            'order; the server gives the invoice number then, and each '
            'becomes a server draft to review and post online.',
            style: AppTypography.helper(theme),
          ),
        ),
      ],
    );
    if (large || captures.isEmpty) return page;
    return Stack(
      children: [
        Positioned.fill(child: page),
        PositionedDirectional(
          end: AppSpacing.s16,
          // Above the floating navigation, which covers the page's end.
          bottom: AppSpacing.s16 + MediaQuery.paddingOf(context).bottom,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            mainAxisSize: MainAxisSize.min,
            children: captures,
          ),
        ),
      ],
    );
  }
}

/// Beside the list's label (RON-380): what every row is.
const _draftsOnly = 'Drafts only · not issued';

/// How each offline draft status reads (OFF-3 AC5): its own words, always a
/// draft. `issued` (RON-344) is an official invoice made on this phone with a
/// reserved number, listed apart from the drafts.
String offlineStatusLabel(String status) => switch (status) {
  'captured' || 'pending' => 'Waiting to sync',
  'syncing' => 'Syncing',
  'issued' => 'Issued on this phone',
  'synced' => 'Synced: server draft',
  'failed' => 'Failed',
  'unconfirmed' => 'Unconfirmed',
  'discarded' => 'Discarded',
  _ => 'Unknown state',
};

/// The status as the row's pill: one word and its icon (UIUX-P5). The full
/// words stay in what a screen reader hears ([offlineStatusLabel]).
(String, StatusTone) offlineStatusPill(String status) => switch (status) {
  'captured' => ('Captured', StatusTone.neutral),
  'pending' => ('Waiting', StatusTone.outlined),
  'syncing' => ('Syncing', StatusTone.outlined),
  'issued' => ('Issued', StatusTone.info),
  'synced' => ('Synced', StatusTone.strong),
  'failed' => ('Failed', StatusTone.danger),
  'unconfirmed' => ('Unconfirmed', StatusTone.outlined),
  'discarded' => ('Discarded', StatusTone.neutral),
  _ => ('Unknown', StatusTone.neutral),
};

/// One offline draft as a flat row (RON-380): its OFF reference, the customer saved
/// on this phone, the capture time (device time, Philippine) and line
/// count, its sync state as a pill and the permanent "Draft – not issued"
/// tag (OFF-2 AC4, OFF-3). A synced draft shows its server record and
/// reference and opens its server draft for review; a failed one keeps its
/// reason and can be edited as a new draft. Never an official number, and
/// no amount: nothing is priced or summed on this phone.
class OfflineDraftTile extends ConsumerWidget {
  const OfflineDraftTile({super.key, required this.draft});

  final OfflineDraft draft;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final payload = jsonDecode(draft.payloadJson);
    final lines = payload is Map && payload['lineItems'] is List
        ? (payload['lineItems'] as List).length
        : 0;
    final customerId = payload is Map ? payload['customerId'] : null;
    // A buyer typed offline is named from the draft itself.
    final typed = payload is Map ? payload[offlineBuyerKey] : null;
    final customer = typed is Map
        ? '${typed['name']}'
        : customerId == null
        ? noBuyerName
        : ref
              .watch(offlineCustomersProvider)
              .value
              ?.where((c) => c.id == customerId)
              .firstOrNull
              ?.name;
    final captured = formatManilaInstant(draft.capturedAt);
    // Kept loaded for the slip's estimate (RON-341).
    ref
      ..watch(offlineItemsProvider)
      ..watch(offlineTaxesProvider);
    // Every row names its branch; All branches looks the name up.
    final workspace = ref.watch(currentWorkspaceProvider);
    final branch = workspace == null
        ? null
        : workspace.branchId != null
        ? workspace.branchName
        : ref
                  .watch(offlineBranchesProvider)
                  .value
                  ?.where((b) => '${b.id}' == draft.branchId)
                  .firstOrNull
                  ?.name ??
              'Branch ${draft.branchId}';
    final state = offlineStatusLabel(draft.status);
    final synced = draft.status == 'synced' && draft.serverRecordId != null;
    final mapping = synced
        ? ' #${draft.serverRecordId}, reference ${draft.serverSerial ?? '—'}'
        : '';
    final error = draft.lastError;
    final summary =
        '$draftNotIssued. ${draft.offReference}. $state$mapping. '
        '${customer == null ? '' : '$customer. '}'
        '${draft.officialNumber == null ? '' : '${draft.offReference} to ${draft.officialNumber}. '}'
        '${draft.numberChangedLine == null ? '' : '${draft.numberChangedLine}. '}'
        'Captured '
        '$captured (device time). $lines ${lines == 1 ? 'line' : 'lines'}.'
        '${branch == null ? '' : ' $branch.'}'
        '${error == null ? '' : ' $error'}';
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final (word, tone) = offlineStatusPill(draft.status);
    final pill = StatusPill(word, tone: tone);
    final details = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Text(
                draft.offReference,
                style: AppTypography.rowTitle(
                  theme,
                ).copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
              ),
            ),
            if (!stacked) ...[const SizedBox(width: AppSpacing.s12), pill],
          ],
        ),
        const SizedBox(height: AppSpacing.s4),
        Text.rich(
          TextSpan(
            children: [
              if (customer != null)
                TextSpan(
                  text: customer,
                  style: TextStyle(
                    fontWeight: FontWeight.w600,
                    color: theme.colorScheme.onSurface,
                  ),
                ),
              TextSpan(
                text:
                    '${customer == null ? '' : ' · '}Captured $captured '
                    '(device time) · $lines ${lines == 1 ? 'line' : 'lines'}',
              ),
            ],
          ),
          style: AppTypography.helper(theme),
        ),
        if (branch != null) Text(branch, style: AppTypography.helper(theme)),
        if (synced) ...[
          const SizedBox(height: AppSpacing.s4),
          Text(
            'Server draft #${draft.serverRecordId} · reference '
            '${draft.serverSerial ?? '—'}',
            style: AppTypography.helper(theme),
          ),
          if (draft.officialNumber case final number?) ...[
            const SizedBox(height: AppSpacing.s4),
            Text(
              '${draft.offReference} \u2192 $number',
              style: AppTypography.helper(theme),
            ),
          ],
          if (draft.numberChangedLine case final changed?) ...[
            const SizedBox(height: AppSpacing.s4),
            Text(changed, style: theme.textTheme.bodyMedium),
          ],
        ],
        if (error != null) ...[
          const SizedBox(height: AppSpacing.s8),
          // A refusal on the danger wash; an unknown outcome stays neutral.
          OfflineNote(
            error,
            icon: draft.status == 'failed'
                ? Icons.error_outline
                : Icons.info_outline,
            tone: draft.status == 'failed'
                ? OfflineTone.danger
                : OfflineTone.neutral,
          ),
        ],
        const SizedBox(height: AppSpacing.s8),
        Wrap(
          spacing: AppSpacing.s8,
          runSpacing: AppSpacing.s8,
          children: [
            if (stacked) pill,
            const StatusPill(draftNotIssued, tone: StatusTone.tag),
          ],
        ),
      ],
    );
    // Compact, so two actions share a line where they fit (RON-380).
    final compact = OutlinedButton.styleFrom(
      minimumSize: const Size(48, AppSizes.controlSmall),
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s12),
    );
    Widget action(String label, IconData icon, VoidCallback onPressed) =>
        OutlinedButton.icon(
          style: compact,
          onPressed: onPressed,
          icon: Icon(icon),
          label: Text(label),
        );
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            container: true,
            label: summary,
            excludeSemantics: true,
            child: details,
          ),
          const SizedBox(height: AppSpacing.s12),
          Wrap(
            spacing: AppSpacing.s8,
            runSpacing: AppSpacing.s8,
            children: [
              if (synced)
                // The server draft's detail (INV-2, owner decision): its
                // INV-8 entry says whether it can be edited and posted
                // here; offline drafts are posted on the web for now.
                action(
                  'Review draft',
                  Icons.rate_review_outlined,
                  () => context.push('/invoices/${draft.serverRecordId}'),
                ),
              if (draft.status == 'failed')
                // A new operation (new UUID and reference); this one stays
                // recorded as failed (AC5).
                action(
                  'Edit as new draft',
                  Icons.edit_outlined,
                  () => context.push(
                    // RON-339: the source draft's operation, so its `edited`
                    // event is kept with the new capture.
                    Uri(
                      path: '/more/offline-queue/new',
                      queryParameters: {'from': draft.operationUuid},
                    ).toString(),
                    extra: draft.payloadJson,
                  ),
                ),
              // RON-339: a provisional slip, made on the phone with no
              // network; never an invoice.
              if (draft.status != 'discarded' && draft.status != 'issued')
                action(
                  'Provisional slip',
                  Icons.print_outlined,
                  () => _slipActions(context, ref, draft),
                ),
              // OFF-9 (web parity): an unsynced draft can be removed from
              // this phone after a confirmation, never while a sync runs.
              if (canRemoveOfflineDraft(draft.status))
                OutlinedButton(
                  style: compact,
                  onPressed: ref.watch(offlineSyncProvider).running
                      ? null
                      : () => removeOfflineDraft(context, ref, draft),
                  child: const Text('Remove local draft'),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Print or share [draft]'s provisional slip (RON-339).
Future<void> _slipActions(
  BuildContext context,
  WidgetRef ref,
  OfflineDraft draft,
) async {
  final share = await showModalBottomSheet<bool>(
    context: context,
    showDragHandle: true,
    builder: (sheet) => SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Text(
              'Provisional slip: not an official invoice. It shows the draft '
              'reference and an estimate only.',
            ),
          ),
          ListTile(
            leading: const Icon(Icons.print_outlined),
            title: const Text('Print slip'),
            onTap: () => Navigator.of(sheet).pop(false),
          ),
          ListTile(
            leading: const Icon(Icons.ios_share),
            title: const Text('Share slip'),
            onTap: () => Navigator.of(sheet).pop(true),
          ),
        ],
      ),
    ),
  );
  if (share == null || !context.mounted) return;
  await printOfflineDraftSlip(context, ref, draft, share: share);
}

/// OFF-9: whether a draft in [status] may be removed from the phone: the
/// web's rule (anything not synced), and not while it is being sent.
bool canRemoveOfflineDraft(String status) =>
    status != 'synced' && status != 'syncing' && status != 'issued';

/// The web's confirmation (`offline-device-queue.tsx`), without its queued
/// dependent changes: the phone queues none.
const removeOfflineDraftQuestion =
    'Remove this unsynced draft from this phone? This cannot be undone. Sync '
    'first to preserve it on the server.';

/// Asks, then removes [draft] from this phone (OFF-9). Never asks the
/// server; refused while a sync runs.
Future<void> removeOfflineDraft(
  BuildContext context,
  WidgetRef ref,
  OfflineDraft draft,
) async {
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: const Text('Remove local draft?'),
      content: Text(
        draft.status == 'unconfirmed'
            ? '$removeOfflineDraftQuestion The server may already have it as '
                  'a draft.'
            : removeOfflineDraftQuestion,
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(true),
          child: const Text('Remove'),
        ),
      ],
    ),
  );
  if (confirmed != true || !context.mounted) return;
  final workspace = ref.read(currentWorkspaceProvider);
  // A sync that started meanwhile may be sending it: leave it.
  if (workspace == null || ref.read(offlineSyncProvider).running) return;
  final messenger = ScaffoldMessenger.maybeOf(context);
  var removed = false;
  try {
    removed = await ref
        .read(offlineDraftStoreProvider)
        .remove(CacheContext.of(workspace), draft.id);
  } catch (_) {}
  if (context.mounted) ref.invalidate(offlineDraftsProvider);
  messenger?.showSnackBar(
    SnackBar(
      behavior: SnackBarBehavior.floating,
      content: Text(
        removed
            ? 'Local draft removed from this phone.'
            : 'The draft couldn’t be removed. It may have synced meanwhile.',
      ),
    ),
  );
}

/// Captures one draft offline (OFF-2, M24, F6) with the web's offline form
/// (RON-313): the cached customer, the document and sale type, due date,
/// catalog or typed lines and notes, saved to the encrypted `offline_draft`
/// table with its operation UUID and OFF reference before anything is
/// confirmed. No network is used.
class OfflineDraftScreen extends ConsumerStatefulWidget {
  const OfflineDraftScreen({
    super.key,
    this.prefill,
    this.editedFrom,
    this.doneLabel = 'Back to Offline Queue',
  });

  /// RON-339: the operation UUID of the draft [prefill] came from; its
  /// `edited` event is recorded with the new capture.
  final String? editedFrom;

  /// The button under a saved draft.
  final String doneLabel;

  /// A failed draft's stored payload, to edit as a new draft (OFF-3 AC5).
  final String? prefill;

  @override
  ConsumerState<OfflineDraftScreen> createState() => _OfflineDraftScreenState();
}

/// The dropdown value of a buyer typed here rather than picked.
const _newBuyer = -1;

/// RON-405: the dropdown value of a sale with no buyer.
const _noBuyer = 0;

/// The words of that choice.
const noBuyerText = 'No buyer details';

/// The words of the dropdown's typed buyer.
const newBuyerText = 'New buyer (type the name)';

/// What stays online, said once under the form.
const offlineTotalsText =
    'Payments and collections are recorded online only, and documents are '
    'scanned online only.';

/// Adds a typed line to the catalog when the draft syncs.
const addToCatalogText = 'Add to Products and Services when synced';

class _LineFields {
  final description = TextEditingController();
  final quantity = TextEditingController(text: '1');
  final unitPrice = TextEditingController();
  final discount = TextEditingController();

  /// A catalog line's printed description; blank keeps the item's name.
  final printed = TextEditingController();

  /// The picked catalog item, or `null` for a typed line.
  OfflineItem? item;
  String unit = '';
  int? taxConfigId;
  bool vatInclusive = true;
  bool excluded = false;

  /// A typed line that becomes a catalog item of [newType] at sync.
  bool addToCatalog = false;
  String newType = newItemTypes.first;

  String get label {
    final picked = item;
    if (picked == null) return description.text;
    return printed.text.trim().isEmpty ? picked.name : printed.text;
  }

  OfflineLine get line => OfflineLine(
    description: label,
    quantity: quantity.text,
    unitPrice: unitPrice.text,
    itemId: item?.id,
    unit: unit,
    taxConfigId: taxConfigId,
    discountAmount: discount.text,
    vatInclusive: vatInclusive,
    excludedFromBenefit: excluded,
  );

  /// This line as the online editor holds it, with [saved] as its catalog
  /// record (which says whether it is food and what benefit it may get).
  LinePick pickOf(OfflineItem? saved) {
    final picked = saved ?? item;
    return LinePick(
      picked?.catalogItem ??
          LinePick.freeText(description: description.text).item,
      quantity: quantity.text,
      unitPrice: unitPrice.text,
      taxConfigId: taxConfigId?.toString(),
      discountAmount: discount.text,
      vatInclusive: vatInclusive,
      carry: {if (excluded) 'excludeFromStatutoryBenefit': true},
      description: label,
      unit: unit,
    );
  }

  /// Picks [picked] with its saved price, or goes back to a typed line.
  void pick(OfflineItem? picked) {
    item = picked;
    addToCatalog = false;
    unitPrice.text = picked?.unitPrice ?? '';
    unit = picked?.unit ?? '';
    taxConfigId = picked?.taxConfigId;
    printed.clear();
  }

  void dispose() {
    description.dispose();
    quantity.dispose();
    unitPrice.dispose();
    discount.dispose();
    printed.dispose();
  }
}

class _OfflineDraftScreenState extends ConsumerState<OfflineDraftScreen> {
  final _lines = <_LineFields>[];
  int? _customerId;

  /// The branch chosen in "All branches"; never assumed.
  int? _branchId;
  int? _initialBranch;

  /// Opened with no connection: in "All branches" the form then stays usable
  /// if the connection returns while typing.
  bool _startedOffline = false;
  final _notes = TextEditingController();
  final _terms = TextEditingController();
  final _withholding = TextEditingController();

  /// The CWT split by tax class, one field per class.
  final _allocation = <String, TextEditingController>{};

  /// Holds what the online editor's sections and body builder read: the
  /// buyer, benefit, group discount, reference and the rest. It never asks
  /// the server.
  late final InvoiceDraftController _draft = InvoiceDraftController(
    send: (_) async => throw StateError('Offline drafts are not previewed.'),
    workspace: ref.read(currentWorkspaceProvider),
    previews: false,
  );

  SaleType get _saleType => _draft.saleType;
  InvoiceDocumentType get _documentType => _draft.documentType;
  String get _dueDate => _draft.dueDate;

  @override
  void initState() {
    super.initState();
    final decoded = widget.prefill == null ? null : jsonDecode(widget.prefill!);
    final payload = decoded is Map ? decoded : null;
    if (payload != null) {
      final customer = payload['customerId'];
      if (customer is int) _customerId = customer;
      if (payload[offlineBuyerKey] case final Map typed) {
        _customerId = _newBuyer;
        _draft.setBuyer(
          BuyerPick(
            name: '${typed['name'] ?? ''}',
            tin: '${typed['tin'] ?? ''}',
            address: '${typed['address'] ?? ''}',
          ),
        );
      }
      _initialCustomer = _customerId;
      final branch = payload['branchId'];
      if (branch is int) _branchId = _initialBranch = branch;
      _prefillLines(payload);
      _prefillDetails(payload);
    }
    if (_lines.isEmpty) _lines.add(_LineFields());
    // The saved buyer and items arrive after the form opens.
    ref.listenManual(
      offlineCustomersProvider,
      (_, _) => _syncBuyer(),
      fireImmediately: true,
    );
    ref.listenManual(
      offlineItemsProvider,
      (_, _) => _syncLines(),
      fireImmediately: true,
    );
    // The benefit and group discount are set once the lines are in.
    if (payload != null) _prefillBenefits(payload);
    _draft.addListener(_onDraft);
    _initialDetails =
        _documentType != InvoiceDocumentType.salesInvoice ||
        _saleType != SaleType.cash ||
        _dueDate.isNotEmpty;
    _initial = _entered;
  }

  void _onDraft() {
    if (mounted) setState(() {});
  }

  void _prefillLines(Map payload) {
    final group = payload['groupBeneficiaries'] != null;
    for (final line in payload['lineItems'] as List? ?? const []) {
      if (line is! Map) continue;
      final fields = _LineFields();
      String text(String key) => '${line[key] ?? ''}';
      fields.description.text = text('description');
      fields.quantity.text = text('quantity');
      fields.unitPrice.text = text('unitPrice');
      final discount = text('discountAmount');
      // A catalog line with no discount was stored as "0".
      if (discount != '0') fields.discount.text = discount;
      fields.unit = text('unit');
      final tax = line['taxConfigId'];
      if (tax is int) fields.taxConfigId = tax;
      fields.vatInclusive = line['vatInclusive'] != false;
      fields.excluded = line['excludeFromStatutoryBenefit'] == true;
      // What the failed draft held, even if the item is no longer saved.
      if (line['productServiceId'] case final int id) {
        fields.item = OfflineItem(
          id: id,
          name: fields.description.text,
          unit: fields.unit,
          unitPrice: fields.unitPrice.text,
          taxConfigId: fields.taxConfigId,
          // A group discount is only kept on food lines.
          isFood: group,
        );
        fields.printed.text = fields.description.text;
      }
      _lines.add(fields);
    }
    for (final entry in offlineNewItems(payload)) {
      final index = entry['line'] as int;
      if (index >= _lines.length) continue;
      _lines[index]
        ..addToCatalog = true
        ..newType = '${entry['type']}';
    }
  }

  /// The entries outside the buyer and lines, as the draft stored them.
  void _prefillDetails(Map payload) {
    String text(String key) => '${payload[key] ?? ''}';
    _draft.setDocumentType(
      InvoiceDocumentType.fromWire(payload['documentType']),
    );
    if (payload['salesType'] == SaleType.charge.wire) {
      _draft.setSaleType(SaleType.charge);
    }
    _draft.setDueDate(text('dueDate'));
    _terms.text = text('terms');
    _draft.setTerms(_terms.text);
    _notes.text = '${payload[offlineNotesKey] ?? payload['notes'] ?? ''}';
    _draft.setNotes(_notes.text);
    _withholding.text = text('withholdingTax');
    _draft.setWithholdingTax(_withholding.text);
    if (payload['withholdingTaxAllocation'] case final Map split) {
      for (final MapEntry(:key, :value) in split.entries) {
        _draft.setAllocation('$key', '$value');
      }
    }
    _draft.setBuyerEmail(text('buyerEmail'));
    _draft.setSendToBuyerOnPost(payload['sendToBuyerOnPost'] == true);
    _draft.setReferenceInvoiceNo(text('referenceInvoiceNo'));
    _draft.setOwnBilling(payload['ownBilling'] == true);
  }

  /// The statutory benefit and shared-bill discount of the stored draft.
  /// The verification ticks are not copied: they are given again for the
  /// new capture.
  void _prefillBenefits(Map payload) {
    final type = payload['beneficiaryIdType'];
    if (type is String) {
      _draft.setBeneficiaryType(type);
      _draft.setBeneficiaryIdNo('${payload['beneficiaryIdNo'] ?? ''}');
      _draft.setBeneficiaryName('${payload['discountBeneficiaryName'] ?? ''}');
      _draft.setBeneficiaryAddress(
        '${payload['discountBeneficiaryAddress'] ?? ''}',
      );
      final verification = payload['statutoryBenefitVerification'];
      if (verification is Map) {
        for (final key in const [
          BenefitKey.evidenceReference,
          BenefitKey.bnpcRemainingWeekly,
          BenefitKey.lpgLastPurchase,
          BenefitKey.keroseneRemaining,
          BenefitKey.soloIncome,
          BenefitKey.soloChildBirth,
        ]) {
          Object? value = verification;
          for (final part in key.split('.')) {
            value = value is Map ? value[part] : null;
          }
          if (value is String) _draft.setBenefitText(key, value);
        }
        _draft.askReverification();
      }
    }
    final rows = payload['groupBeneficiaries'];
    if (rows is List) {
      String text(Object? value) => value == null ? '' : '$value';
      _draft.setGroupHeadCount(text(payload['groupHeadCount']));
      _draft.setGroupMode(
        GroupDiscountMode.fromWire(payload['groupDiscountMode']),
      );
      for (final row in rows) {
        if (row is! Map) continue;
        _draft.addGroupBeneficiary();
        _draft.setGroupBeneficiary(
          _draft.groupDiscount.rows.length - 1,
          GroupBeneficiaryRow(
            classification: text(row['classification']),
            name: text(row['name']),
            idNo: text(row['idNo']),
            signature: text(row['signature']),
            exclusiveShare: text(row['exclusiveShare']),
          ),
        );
      }
    }
  }

  /// Gives the controller the lines as typed, each with its saved item.
  void _syncLines() {
    final saved = ref.read(offlineItemsProvider).value ?? const <OfflineItem>[];
    _draft.setOfflineLines([
      for (final fields in _lines)
        fields.pickOf(
          saved.where((item) => item.id == fields.item?.id).firstOrNull,
        ),
    ]);
  }

  /// Gives the controller the buyer the dropdown shows: the picked customer
  /// (none until one is picked, RON-405). A typed buyer is set by its own
  /// fields.
  void _syncBuyer() {
    if (_customerId == _newBuyer) return;
    final id = _customerId;
    if (id == null) {
      if (_draft.buyer.customer != null) _draft.setBuyer(BuyerPick.empty);
      return;
    }
    final customers = ref.read(offlineCustomersProvider).value ?? const [];
    final customer = customers.where((c) => c.id == id).firstOrNull;
    final current = _draft.buyer.customer;
    if (current?.id == '$id' && current?.name == (customer?.name ?? '')) return;
    _draft.setBuyer(
      BuyerPick(
        name: customer?.name ?? '',
        // Not saved any more: the ID stays, with nothing to say about it.
        customer: customer?.record ?? Customer({'id': '$id'}),
      ),
    );
  }

  void _chooseCustomer(int? picked) {
    final id = picked == _noBuyer ? null : picked;
    setState(() => _customerId = id);
    if (id == _newBuyer || id == null) {
      _draft.setBuyer(BuyerPick.empty);
    } else {
      _syncBuyer();
    }
  }

  /// What was on the form when it opened, to know whether leaving loses
  /// input (U2).
  late final String _initial;
  late final bool _initialDetails;
  int? _initialCustomer;
  final _scroll = ScrollController();

  String get _entered {
    final benefit = _draft.benefit;
    return jsonEncode([
      for (final l in _lines)
        [
          l.item?.id,
          l.description.text,
          l.printed.text,
          l.quantity.text,
          l.unitPrice.text,
          l.discount.text,
          l.unit,
          l.taxConfigId,
          l.vatInclusive,
          l.excluded,
          if (l.addToCatalog) l.newType,
        ],
      _documentType.wire,
      _saleType.wire,
      _dueDate,
      _draft.terms,
      _notes.text,
      _draft.withholdingTax,
      _enteredSplit,
      if (_customerId == _newBuyer)
        [_draft.buyer.name, _draft.buyer.tin, _draft.buyer.address],
      _draft.buyerEmail,
      _draft.sendToBuyerOnPost,
      _draft.referenceInvoiceNo,
      _draft.ownBilling,
      [benefit.type, benefit.idNo, benefit.name, benefit.address],
      benefit.texts,
      benefit.flags,
      _draft.groupDiscount.key,
    ]);
  }

  /// The CWT split as typed, classes with an entry only.
  Map<String, String> get _enteredSplit => {
    for (final (type, _) in withholdingClasses)
      if (_draft.allocationFor(type).trim().isNotEmpty)
        type: _draft.allocationFor(type),
  };

  /// The `offline/sync` payload of the entries, with the phone-only notes.
  /// Also what the estimate is worked out from. Every line must be priceable
  /// ([_priceable]).
  Map<String, Object?> _payload({
    required String companyId,
    required int branchId,
    required int? customerId,
    required DateTime capturedAt,
    required List<OfflineLine> lines,
  }) {
    // The rest of the body as the online save builds it.
    final extras = _draft.offlineBody(companyId, branchId);
    final notes = '${extras['notes'] ?? ''}';
    for (final key in const [
      'companyId',
      'branchId',
      'customerId',
      'transactionDate',
      'documentType',
      'salesType',
      'dueDate',
      'notes',
      'lineItems',
    ]) {
      extras.remove(key);
    }
    final saleType = _draft.saleType;
    return offlinePayload(
      companyId: companyId,
      branchId: branchId,
      customerId: customerId,
      capturedAt: capturedAt,
      lines: lines,
      saleType: saleType,
      documentType: _documentType,
      dueDate: saleType == SaleType.charge ? _dueDate : '',
      notes: notes,
      extras: {
        ...extras,
        // The notes as typed, without the lines added for the buyer.
        if (notes != _notes.text.trim()) offlineNotesKey: _notes.text,
      },
    );
  }

  /// Whether [line] has the numbers an estimate needs.
  bool _priceable(OfflineLine line) => OfflineLine(
    description: 'Line',
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    discountAmount: line.discountAmount,
  ).valid;

  /// The split that applies to [result]'s priced lines, as the online form
  /// works it out from the server's.
  WithholdingAllocation _split(OfflineTotalsResult? result, String sellerType) {
    if (result is! OfflineTotals || sellerType == 'non_vat') {
      return const WithholdingAllocation();
    }
    return resolveWithholdingAllocation(_draft.withholdingTax, [
      for (final line in result.lines)
        (taxType: line.taxType ?? '', revenueAmount: line.revenueAmount),
    ], _enteredSplit);
  }

  /// The split to save: the one that applies, or, with no estimate to check
  /// it against, the amounts as entered (the server checks them).
  Map<String, String>? _splitToSave(
    OfflineTotalsResult? result,
    String sellerType,
  ) {
    if (result is OfflineTotals) return _split(result, sellerType).allocation;
    final entered = {
      for (final MapEntry(:key, :value) in _enteredSplit.entries)
        if (invoiceMoneyCents(value) case final cents? when cents > BigInt.zero)
          key: invoiceMoney(cents),
    };
    return entered.isEmpty ? null : entered;
  }

  /// The new catalog items as the payload holds them, without the keys that
  /// make each save happen once (given at capture).
  List<Map<String, Object?>> get _newItems => [
    for (final (index, line) in _lines.indexed)
      if (line.item == null && line.addToCatalog)
        {'line': index, 'type': line.newType},
  ];

  /// [saved] with the items the lines hold that are no longer saved.
  List<OfflineItem> _withPicked(List<OfflineItem> saved) => [
    ...saved,
    for (final line in _lines)
      if (line.item case final picked?
          when !saved.any((item) => item.id == picked.id))
        picked,
  ];

  Future<void> _pickType() async {
    final picked = await showDocumentTypeSheet(
      context,
      allowed: InvoiceDocumentType.values,
      current: _documentType,
    );
    if (picked != null && mounted) _draft.setDocumentType(picked);
  }

  Future<void> _pickDueDate() async {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final current = DateTime.tryParse(_dueDate);
    final picked = await showDatePicker(
      context: context,
      initialDate: current != null && !current.isBefore(today)
          ? current
          : today,
      firstDate: today,
      lastDate: DateTime(today.year + 5, 12, 31),
      helpText: 'Due date',
    );
    if (picked != null && mounted) {
      _draft.setDueDate(previewRequestDate(picked));
    }
  }

  bool get _dirty =>
      _saved == null &&
      (_entered != _initial ||
          _customerId != _initialCustomer ||
          _branchId != _initialBranch);

  void _refuse(OfflineDraftProblem problem, [String? message]) {
    setState(() {
      _saving = false;
      _problem = message ?? problem.message;
    });
    // The banner is at the top of the form.
    if (_scroll.hasClients) {
      _scroll.animateTo(
        0,
        duration: AppMotion.of(context, AppMotion.durationStandard),
        curve: AppMotion.enterCurve,
      );
    }
  }

  String? _problem;
  bool _saving = false;
  OfflineDraft? _saved;

  @override
  void dispose() {
    for (final line in _lines) {
      line.dispose();
    }
    _notes.dispose();
    _terms.dispose();
    _withholding.dispose();
    for (final field in _allocation.values) {
      field.dispose();
    }
    _draft
      ..removeListener(_onDraft)
      ..dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_saving) return;
    final workspace = ref.read(currentWorkspaceProvider);
    final access = ref.read(accessProvider).value;
    // AC5: refused locally without the key, or without a live lease for
    // exactly this user, company and branch.
    final allBranches = workspace != null && workspace.branchId == null;
    final leaseEnds = ref
        .read(offlineLeaseProvider)
        .value
        ?.snapshot
        ?.leaseExpiresAt;
    if (workspace == null ||
        access == null ||
        !mayCaptureOffline(access, workspace) ||
        // The lease can end while the form is open.
        (leaseEnds != null &&
            !leaseEnds.isAfter(ref.read(offlineClockProvider)())) ||
        !(allBranches
            ? _startedOffline && ref.read(offlineCapturePreparedProvider)
            : ref.read(offlineCaptureReadyProvider))) {
      _refuse(
        allBranches
            ? OfflineDraftProblem.notReadyAllBranches
            : OfflineDraftProblem.notReady,
      );
      return;
    }
    final branchId = workspace.branchId ?? _branchId;
    if (branchId == null) {
      _refuse(OfflineDraftProblem.branch);
      return;
    }
    _syncBuyer();
    // RON-405: the same buyer rule as the online form.
    if (_draft.buyerRefusalText case final refusal?) {
      _refuse(OfflineDraftProblem.buyerName, refusal);
      return;
    }
    // A new buyer left blank is a sale with no buyer.
    final typed =
        _customerId == _newBuyer && _draft.buyer.name.trim().isNotEmpty;
    final customer = _customerId == _newBuyer ? null : _customerId;
    _syncLines();
    final lines = [for (final l in _lines) l.line];
    if (lines.any((l) => !l.valid)) {
      _refuse(OfflineDraftProblem.lines);
      return;
    }
    final withholding = _draft.withholdingTax.trim();
    if (withholding.isNotEmpty && invoiceMoneyCents(withholding) == null) {
      _refuse(OfflineDraftProblem.amounts);
      return;
    }
    final taxes = ref.read(offlineTaxesProvider).value ?? const OfflineTaxes();
    final items = ref.read(offlineItemsProvider).value ?? const <OfflineItem>[];
    final result = estimateOfflineTotals(
      {
        ..._payload(
          companyId: workspace.companyId,
          branchId: branchId,
          customerId: customer,
          capturedAt: DateTime.now().toUtc(),
          lines: lines,
        ),
        offlineItemsKey: _newItems,
      },
      taxes,
      _withPicked(items),
    );
    if (_split(result, taxes.sellerType).error case final error?) {
      _refuse(OfflineDraftProblem.amounts, error);
      return;
    }
    final split = _splitToSave(result, taxes.sellerType);
    final benefit = _draft.benefit;
    if (benefit.selected &&
        [
          benefit.idNo,
          benefit.name,
          benefit.address,
        ].any((value) => value.trim().isEmpty)) {
      _refuse(OfflineDraftProblem.beneficiary);
      return;
    }
    if (_draft.groupSaveBlock case final block?) {
      _refuse(OfflineDraftProblem.beneficiary, block);
      return;
    }
    setState(() {
      _saving = true;
      _problem = null;
    });
    final own = CacheContext.of(workspace);
    // Stored under the branch the draft is for.
    final context = CacheContext(
      env: own.env,
      userId: own.userId,
      companyId: own.companyId,
      branch: '$branchId',
      generation: own.generation,
    );
    final store = ref.read(offlineDraftStoreProvider);
    try {
      if (await store.unsynced(context) >= maxUnsyncedDrafts) {
        if (mounted) _refuse(OfflineDraftProblem.tooMany);
        return;
      }
      final capturedAt = DateTime.now().toUtc();
      final createdAt = canonicalInstant(capturedAt);
      final uuid = newOperationUuid();
      final newItems = [
        for (final entry in _newItems)
          {
            ...entry,
            // Fixed now: a resend finds or saves the same item.
            'sku':
                'MAN-${capturedAt.millisecondsSinceEpoch}-'
                '${(entry['line'] as int) + 1}',
            'key': newIdempotencyKey(),
          },
      ];
      final payload = {
        ..._payload(
          companyId: workspace.companyId,
          branchId: branchId,
          customerId: customer,
          capturedAt: capturedAt,
          lines: lines,
        ),
        'withholdingTaxAllocation': ?split,
        if (typed)
          offlineBuyerKey: offlineBuyer(
            name: _draft.buyer.name,
            tin: _draft.buyer.tin,
            address: _draft.buyer.address,
            capturedAt: capturedAt,
            key: newIdempotencyKey(),
          ),
        if (newItems.isNotEmpty) offlineItemsKey: newItems,
      };
      final json = canonicalJson(payload);
      if (utf8.encode(json).length > maxPayloadBytes) {
        if (mounted) _refuse(OfflineDraftProblem.tooLarge);
        return;
      }
      final from = widget.editedFrom;
      final saved = await store.capture(
        context,
        operationUuid: uuid,
        offReference: formatOfflineReference(createdAt, uuid),
        capturedAt: DateTime.parse(createdAt),
        payloadJson: json,
        editedFrom: from == null ? null : await store.find(own, from),
      );
      if (!mounted) return;
      ref.invalidate(offlineDraftsProvider);
      setState(() {
        _saving = false;
        _saved = saved;
      });
    } catch (_) {
      if (!mounted) return;
      _refuse(OfflineDraftProblem.notReady);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final workspace = ref.watch(currentWorkspaceProvider);
    final allBranches = workspace != null && workspace.branchId == null;
    var ready = ref.watch(offlineCaptureReadyProvider);
    if (allBranches) {
      if (ref.watch(serverUnreachableProvider)) _startedOffline = true;
      ready = _startedOffline && ref.watch(offlineCapturePreparedProvider);
    }
    final branches = allBranches
        ? ref.watch(offlineBranchesProvider).value ?? const <OfflineBranch>[]
        : const <OfflineBranch>[];
    final lease = ref.watch(offlineLeaseProvider);
    final customers = ref.watch(offlineCustomersProvider).value ?? const [];
    final items = ref.watch(offlineItemsProvider).value ?? const [];
    final taxes = ref.watch(offlineTaxesProvider).value ?? const OfflineTaxes();
    final allowedTaxes = allowedTaxOptions(taxes.options, taxes.sellerType);
    final nonVat = taxes.sellerType == 'non_vat';
    final saved = _saved;
    if (saved != null) {
      return ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          OfflineStatusCard(
            icon: Icons.check_circle_outline,
            tone: OfflineTone.ready,
            title: 'Saved offline',
            live: true,
            lines: [
              'It is saved on this phone only. It will be sent '
                  '${ref.watch(autoPreparationProvider) == AutoPreparation.off ? 'when you sync online' : 'by itself when you are online'}, '
                  'and reviewed and posted online. No invoice number is given '
                  'here.',
            ],
          ),
          const SizedBox(height: AppSpacing.s16),
          GroupedListCard(children: [OfflineDraftTile(draft: saved)]),
          const SizedBox(height: AppSpacing.s24),
          FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size(48, AppSizes.control),
            ),
            onPressed: () => context.canPop()
                ? context.pop()
                : context.go('/more/offline-queue'),
            child: Text(widget.doneLabel),
          ),
        ],
      );
    }
    if (lease.isLoading) return const StateView(ViewState.loading);
    if (!ready && allBranches) {
      final access = ref.watch(accessProvider).value;
      final may = access != null && mayCaptureOffline(access, workspace);
      return StateView(
        ViewState.denied,
        // Online, creating stays off in All branches (P04).
        message: may && !ref.watch(serverUnreachableProvider)
            ? allBranchesReason
            : may
            ? offlineGoOnlineOnce
            : 'Offline capture is off: your account can’t create invoices in '
                  'this workspace.',
      );
    }
    if (!ready) {
      const off =
          'Offline capture is off: prepare this phone for this workspace '
          'while online first (More → Offline Queue → Prepare for offline).';
      // A missing grant or "All branches" is a real refusal; otherwise the
      // phone only needs preparing (UX-013).
      if (!_canPrepare(ref)) {
        return const StateView(ViewState.denied, message: off);
      }
      // At the top of the screen with the page's margins, like every
      // other state (UIUX-P5): not a card floating in the middle.
      final preparesItself =
          ref.watch(autoPreparationProvider) == AutoPreparation.on;
      return Align(
        alignment: Alignment.topCenter,
        child: SingleChildScrollView(
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(16, 16, 16, 32),
          ),
          child: AppEmptyState(
            kind: EmptyKind.noData,
            icon: Icons.install_mobile,
            title: preparesItself
                ? 'Getting ready for offline'
                : 'Prepare this phone first',
            message: preparesItself ? _gettingReady : off,
            actionLabel: preparesItself ? null : 'Prepare for offline',
            onAction: preparesItself
                ? null
                : () => context.push('/more/offline-queue/prepare'),
          ),
        ),
      );
    }
    final selected = _customerId;
    final typedBuyer = selected == _newBuyer;
    final buyer = _draft.buyer;
    final problem = _problem;
    void edited(String _) => setState(_syncLines);
    final canAddItems = canCreateItemInline(ref.watch(accessProvider).value);
    // RON-341: the estimate of what is entered, as the sync will price it.
    final typedLines = [for (final l in _lines) l.line];
    final known = _withPicked(items);
    Map<String, Object?>? entry;
    OfflineTotalsResult? estimate;
    if (workspace != null && typedLines.every(_priceable)) {
      entry = {
        ..._payload(
          companyId: workspace.companyId,
          branchId: workspace.branchId ?? _branchId ?? 0,
          customerId: typedBuyer ? null : selected,
          capturedAt: DateTime.now().toUtc(),
          lines: typedLines,
        ),
        offlineItemsKey: _newItems,
      };
      estimate = estimateOfflineTotals(entry, taxes, known);
    }
    final split = _split(estimate, taxes.sellerType);
    final toSave = _splitToSave(estimate, taxes.sellerType);
    // Priced again with the split, so the card and slip show it.
    if (entry != null && toSave != null && split.error == null) {
      entry['withholdingTaxAllocation'] = toSave;
      estimate = estimateOfflineTotals(entry, taxes, known);
    }
    final slip = entry == null
        ? null
        : offlineSlipOf(
            {
              ...entry,
              if (typedBuyer && buyer.name.trim().isNotEmpty)
                offlineBuyerKey: {'name': buyer.name},
            },
            offReference: 'Not saved yet',
            capturedAt: DateTime.now(),
            sellerName: workspace!.companyName,
            customerName: customers
                .where((c) => c.id == selected)
                .firstOrNull
                ?.name,
            taxes: taxes,
            items: known,
          );
    Widget section(
      String title,
      String? subtitle,
      List<Widget> children, {
      bool open = false,
    }) => Padding(
      // Keyed: a section that appears must not take another's open state.
      key: ValueKey('offline-section-$title'),
      padding: const EdgeInsets.only(bottom: AppSpacing.s16),
      child: Card(
        margin: EdgeInsets.zero,
        child: ExpansionTile(
          shape: const Border(),
          collapsedShape: const Border(),
          initiallyExpanded: open,
          title: Text(title),
          subtitle: subtitle == null ? null : Text(subtitle),
          childrenPadding: const EdgeInsets.fromLTRB(
            AppSpacing.s16,
            AppSpacing.s8,
            AppSpacing.s16,
            AppSpacing.s16,
          ),
          expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
          children: children,
        ),
      ),
    );
    const amount = TextInputType.numberWithOptions(decimal: true);
    // One line: its number, what was sold, then quantity and price side by
    // side, as a flat row of the Lines group.
    Widget lineRow(int index, _LineFields fields) => Padding(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            header: true,
            child: Text(
              'Line ${index + 1}',
              style: AppTypography.groupLabel(theme),
            ),
          ),
          const SizedBox(height: AppSpacing.s12),
          if (items.isNotEmpty || fields.item != null) ...[
            DropdownButtonFormField<String>(
              key: ValueKey('offline-item-$index-${_lines.length}'),
              isExpanded: true,
              initialValue: '${fields.item?.id ?? ''}',
              decoration: InputDecoration(labelText: 'Item, line ${index + 1}'),
              items: [
                const DropdownMenuItem(value: '', child: Text(typedLineText)),
                for (final item in items)
                  DropdownMenuItem(
                    value: '${item.id}',
                    child: Text(item.label, overflow: TextOverflow.ellipsis),
                  ),
                // A picked item that is no longer saved stays picked.
                if (fields.item case final picked?
                    when !items.any((item) => item.id == picked.id))
                  DropdownMenuItem(
                    value: '${picked.id}',
                    child: Text(picked.label, overflow: TextOverflow.ellipsis),
                  ),
              ],
              onChanged: (value) => setState(() {
                if (value == '${fields.item?.id ?? ''}') return;
                fields.pick(
                  items.where((item) => '${item.id}' == value).firstOrNull,
                );
                _syncLines();
              }),
            ),
            const SizedBox(height: AppSpacing.s12),
          ],
          if (fields.item == null) ...[
            TextField(
              controller: fields.description,
              onChanged: edited,
              decoration: InputDecoration(
                labelText: 'Description, line ${index + 1}',
              ),
            ),
            const SizedBox(height: AppSpacing.s12),
            if (canAddItems || fields.addToCatalog) ...[
              CheckboxListTile(
                key: ValueKey('offline-new-item-$index'),
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                value: fields.addToCatalog,
                title: const Text(addToCatalogText),
                onChanged: (value) => setState(() {
                  fields.addToCatalog = value == true;
                  // As the online new item: it starts with a treatment.
                  if (fields.addToCatalog) {
                    fields.taxConfigId ??= int.tryParse(
                      defaultTaxOption(taxes.options, taxes.sellerType)?.id ??
                          '',
                    );
                  }
                  _syncLines();
                }),
              ),
              if (fields.addToCatalog)
                Semantics(
                  container: true,
                  label: 'Item type, line ${index + 1}',
                  child: Wrap(
                    spacing: AppSpacing.s8,
                    runSpacing: AppSpacing.s8,
                    children: [
                      for (final type in newItemTypes)
                        ChoiceChip(
                          label: Text(type),
                          selected: fields.newType == type,
                          materialTapTargetSize: MaterialTapTargetSize.padded,
                          onSelected: (_) => setState(() {
                            fields.newType = type;
                            _syncLines();
                          }),
                        ),
                    ],
                  ),
                ),
              const SizedBox(height: AppSpacing.s12),
            ],
          ],
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: fields.quantity,
                  onChanged: edited,
                  keyboardType: amount,
                  decoration: InputDecoration(
                    labelText: 'Quantity, line ${index + 1}',
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.s8),
              Expanded(
                child: TextField(
                  controller: fields.unitPrice,
                  onChanged: edited,
                  keyboardType: amount,
                  decoration: InputDecoration(
                    labelText: 'Unit price, line ${index + 1}',
                  ),
                ),
              ),
            ],
          ),
          ExpansionTile(
            key: ObjectKey(fields),
            shape: const Border(),
            collapsedShape: const Border(),
            tilePadding: EdgeInsets.zero,
            childrenPadding: const EdgeInsets.only(top: AppSpacing.s8),
            expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
            title: Text('Unit, discount and tax, line ${index + 1}'),
            children: [
              if (fields.item != null) ...[
                TextField(
                  controller: fields.printed,
                  onChanged: edited,
                  decoration: InputDecoration(
                    labelText: 'Printed description, line ${index + 1}',
                    hintText: fields.item?.name,
                  ),
                ),
                const SizedBox(height: AppSpacing.s12),
              ],
              DropdownButtonFormField<String>(
                key: ValueKey('offline-unit-$index-${fields.unit}'),
                isExpanded: true,
                initialValue: fields.unit,
                decoration: InputDecoration(
                  labelText: 'Unit, line ${index + 1}',
                ),
                items: [
                  const DropdownMenuItem(value: '', child: Text('No unit')),
                  for (final unit in {
                    ...invoiceUnitOptions,
                    if (fields.unit.isNotEmpty) fields.unit,
                  })
                    DropdownMenuItem(value: unit, child: Text(unit)),
                ],
                onChanged: (unit) => setState(() {
                  fields.unit = unit ?? '';
                  _syncLines();
                }),
              ),
              const SizedBox(height: AppSpacing.s12),
              TextField(
                controller: fields.discount,
                onChanged: edited,
                keyboardType: amount,
                decoration: InputDecoration(
                  labelText: 'Discount, line ${index + 1}',
                  helperText:
                      'An ordinary discount on this line, not a statutory '
                      'benefit.',
                  helperMaxLines: 4,
                ),
              ),
              const SizedBox(height: AppSpacing.s12),
              if (allowedTaxes.isEmpty && fields.taxConfigId == null)
                Text(
                  'Tax treatments are saved on this phone while online. Until '
                  'then the item\u2019s tax setting is used.',
                  style: AppTypography.helper(theme),
                )
              else
                DropdownButtonFormField<int?>(
                  key: ValueKey('offline-tax-$index-${fields.taxConfigId}'),
                  isExpanded: true,
                  initialValue: fields.taxConfigId,
                  decoration: InputDecoration(
                    labelText: 'Tax treatment, line ${index + 1}',
                  ),
                  items: [
                    const DropdownMenuItem<int?>(
                      value: null,
                      child: Text(itemTaxSettingLabel),
                    ),
                    for (final tax in allowedTaxes)
                      if (int.tryParse(tax.id) case final id?)
                        DropdownMenuItem<int?>(
                          value: id,
                          child: Text(
                            taxOptionLabel(tax, nonVatSeller: nonVat),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    // A stored treatment that is no longer saved stays.
                    if (fields.taxConfigId case final stored?
                        when !allowedTaxes.any((t) => t.id == '$stored'))
                      DropdownMenuItem<int?>(
                        value: stored,
                        child: const Text('Saved tax treatment'),
                      ),
                  ],
                  onChanged: (id) => setState(() {
                    fields.taxConfigId = id;
                    _syncLines();
                  }),
                ),
              if (!nonVat)
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Price includes VAT'),
                  value: fields.vatInclusive,
                  onChanged: (value) => setState(() {
                    fields.vatInclusive = value;
                    _syncLines();
                  }),
                ),
              if (_draft.benefit.selected)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  value: fields.excluded,
                  onChanged: (value) => setState(() {
                    fields.excluded = value == true;
                    _syncLines();
                  }),
                  title: const Text(
                    'Exclude whole line from statutory benefits (companion or '
                    'other use)',
                  ),
                ),
            ],
          ),
        ],
      ),
    );
    final sections = <Widget>[
      if (problem != null) ...[
        FormErrorBanner(message: problem),
        const SizedBox(height: AppSpacing.s16),
      ],
      ShellHeading(
        child: Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.s12),
          child: Semantics(
            header: true,
            child: Text('New offline draft', style: theme.textTheme.titleLarge),
          ),
        ),
      ),
      // Always in view at the top: what this form makes (P12).
      const OfflineNote(
        'Saved on this phone without a connection; prices and taxes are '
        'checked when it is reviewed online.',
        title: 'Offline draft – not issued',
        icon: Icons.cloud_off_outlined,
      ),
      const SizedBox(height: AppSpacing.s16),
      if (allBranches) ...[
        const OfflineSectionTitle('Branch'),
        if (branches.isEmpty)
          const OfflineNote(offlineGoOnlineOnce)
        else
          DropdownButtonFormField<int>(
            isExpanded: true,
            initialValue: branches.any((b) => b.id == _branchId)
                ? _branchId
                : null,
            decoration: const InputDecoration(labelText: 'Branch (required)'),
            items: [
              for (final b in branches)
                DropdownMenuItem(
                  value: b.id,
                  child: Text(b.name, overflow: TextOverflow.ellipsis),
                ),
            ],
            onChanged: (id) => setState(() => _branchId = id),
          ),
        const SizedBox(height: AppSpacing.s16),
      ],
      const OfflineSectionTitle('Customer'),
      DropdownButtonFormField<int>(
        key: ValueKey('offline-customer-${customers.length}'),
        isExpanded: true,
        initialValue: selected ?? _noBuyer,
        decoration: InputDecoration(
          labelText: _saleType == SaleType.cash
              ? 'Customer (optional)'
              : 'Customer',
          helperText: _saleType == SaleType.cash
              ? buyerOptionalHelpText
              : buyerRequiredHelpText,
          helperMaxLines: 6,
        ),
        items: [
          const DropdownMenuItem(value: _noBuyer, child: Text(noBuyerText)),
          for (final c in customers)
            // A copy saved before RON-405 may still hold the walk-in record.
            if (!c.walkIn || c.id == selected)
              DropdownMenuItem(
                value: c.id,
                child: Text(c.name, overflow: TextOverflow.ellipsis),
              ),
          if (selected != null &&
              selected != _newBuyer &&
              !customers.any((c) => c.id == selected))
            DropdownMenuItem(
              value: selected,
              child: Text('Saved customer #$selected'),
            ),
          const DropdownMenuItem(
            value: _newBuyer,
            child: Text(newBuyerText, overflow: TextOverflow.ellipsis),
          ),
        ],
        onChanged: _chooseCustomer,
      ),
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          EditorReasons([?_draft.buyerRefusalText]),
          if (typedBuyer) ...[
            const SizedBox(height: AppSpacing.s12),
            SyncedTextField(
              key: const ValueKey('offline-buyer-name'),
              value: buyer.name,
              onChanged: (v) => _draft.setBuyer(_draft.buyer.typed(v)),
              decoration: const InputDecoration(labelText: 'Buyer name'),
            ),
            const SizedBox(height: AppSpacing.s12),
            SyncedTextField(
              key: const ValueKey('offline-buyer-tin'),
              value: buyer.tin,
              onChanged: (v) => _draft.setBuyer(_draft.buyer.withTin(v)),
              decoration: const InputDecoration(
                labelText: 'TIN (optional)',
                hintText: '000-000-000-000',
              ),
            ),
            const SizedBox(height: AppSpacing.s12),
            SyncedTextField(
              key: const ValueKey('offline-buyer-address'),
              value: buyer.address,
              onChanged: (v) => _draft.setBuyer(_draft.buyer.withAddress(v)),
              decoration: const InputDecoration(
                labelText: 'Business address (optional)',
              ),
            ),
            const SizedBox(height: AppSpacing.s8),
            Text(
              'A new name is saved as a customer when the draft syncs.',
              style: AppTypography.helper(theme),
            ),
          ],
        ],
      ),
      const SizedBox(height: AppSpacing.s8),
      section(
        'Buyer email',
        null,
        [
          SyncedTextField(
            key: const ValueKey('offline-buyer-email'),
            value: _draft.buyerEmail,
            onChanged: _draft.setBuyerEmail,
            keyboardType: TextInputType.emailAddress,
            decoration: InputDecoration(
              labelText: 'Buyer email (optional)',
              hintText: buyer.customer?.text('email').trim().isNotEmpty ?? false
                  ? buyer.customer!.text('email')
                  : null,
              helperText:
                  'Used for e-invoice delivery. A saved customer email is used '
                  'when this is blank.',
              helperMaxLines: 4,
            ),
          ),
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            value: _draft.sendToBuyerOnPost,
            onChanged: (v) => _draft.setSendToBuyerOnPost(v == true),
            title: const Text(
              'Email the buyer when this invoice is first issued online',
            ),
          ),
        ],
        open: _draft.buyerEmail.isNotEmpty || _draft.sendToBuyerOnPost,
      ),
      const OfflineSectionTitle('Lines'),
      GroupedListCard(
        children: [
          for (final (index, fields) in _lines.indexed) lineRow(index, fields),
          Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s8,
              vertical: AppSpacing.s4,
            ),
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton.icon(
                style: TextButton.styleFrom(
                  minimumSize: const Size(48, AppSizes.controlSmall),
                ),
                onPressed: () => setState(() {
                  _lines.add(_LineFields());
                  _syncLines();
                }),
                icon: const Icon(Icons.add),
                label: const Text('Add line'),
              ),
            ),
          ),
        ],
      ),
      const SizedBox(height: AppSpacing.s16),
      // Under the lines, so the form still opens on who buys what; closed
      // while it holds the usual cash sales invoice.
      Card(
        key: const ValueKey('offline-invoice-details'),
        margin: EdgeInsets.zero,
        child: ExpansionTile(
          shape: const Border(),
          collapsedShape: const Border(),
          initiallyExpanded: _initialDetails,
          title: const Text('Invoice details'),
          subtitle: Text(
            [
              _documentType.label,
              _saleType.label,
              if (_dueDate.isNotEmpty) 'due $_dueDate',
            ].join(' \u00b7 '),
          ),
          childrenPadding: const EdgeInsets.fromLTRB(
            AppSpacing.s16,
            0,
            AppSpacing.s16,
            AppSpacing.s16,
          ),
          expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            InvoiceDocumentTypeTile(type: _documentType, onChange: _pickType),
            const SizedBox(height: AppSpacing.s12),
            Semantics(
              container: true,
              label: 'Sale type',
              child: Wrap(
                spacing: AppSpacing.s8,
                runSpacing: AppSpacing.s8,
                children: [
                  for (final type in SaleType.values)
                    ChoiceChip(
                      label: Text(type.label),
                      selected: _saleType == type,
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      onSelected: (_) => _draft.setSaleType(type),
                    ),
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.s12),
            FactRow(
              'Invoice date preview (Philippines)',
              BusinessDate.todayInManila().toIso(),
            ),
            const SizedBox(height: AppSpacing.s4),
            Text(offlineDateHelpText, style: AppTypography.helper(theme)),
            if (_draft.showsChargeFields) ...[
              const SizedBox(height: AppSpacing.s8),
              Wrap(
                spacing: AppSpacing.s8,
                runSpacing: AppSpacing.s8,
                children: [
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, AppSizes.controlSmall),
                    ),
                    onPressed: _pickDueDate,
                    icon: const Icon(Icons.event_outlined),
                    label: Text(
                      _dueDate.isEmpty
                          ? 'Set due date (optional)'
                          : 'Due date $_dueDate',
                    ),
                  ),
                  if (_dueDate.isNotEmpty)
                    TextButton(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(48, AppSizes.controlSmall),
                      ),
                      onPressed: () => _draft.setDueDate(''),
                      child: const Text('Clear due date'),
                    ),
                ],
              ),
              const SizedBox(height: AppSpacing.s12),
              TextField(
                controller: _terms,
                onChanged: _draft.setTerms,
                maxLength: invoiceTermsMaxLength,
                decoration: const InputDecoration(
                  labelText: 'Terms (optional)',
                  hintText: 'For example, Net 30',
                ),
              ),
            ],
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.s16),
      section('Withholding tax', null, [
        TextField(
          key: const ValueKey('offline-withholding'),
          controller: _withholding,
          onChanged: _draft.setWithholdingTax,
          keyboardType: amount,
          decoration: const InputDecoration(
            labelText: 'Creditable withholding tax (CWT, optional)',
            helperText: withholdingHelpText,
            helperMaxLines: 4,
          ),
        ),
        if (split.applies) ...[
          const SizedBox(height: AppSpacing.s12),
          Text(
            withholdingAllocationTitle,
            style: AppTypography.rowTitle(theme),
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(
            withholdingAllocationHelpText,
            style: AppTypography.helper(theme),
          ),
          for (final (type, label) in split.classes) ...[
            const SizedBox(height: AppSpacing.s12),
            TextField(
              key: ValueKey('offline-withholding-$type'),
              controller: _allocation.putIfAbsent(
                type,
                () => TextEditingController(text: _draft.allocationFor(type)),
              ),
              onChanged: (value) => _draft.setAllocation(type, value),
              keyboardType: amount,
              decoration: InputDecoration(labelText: 'CWT on $label'),
            ),
          ],
          if (split.error case final error?) ...[
            const SizedBox(height: AppSpacing.s8),
            FormErrorBanner(message: error),
          ],
        ],
      ], open: _draft.withholdingTax.isNotEmpty),
      section(
        'Statutory benefit',
        _draft.benefit.selected ? 'Beneficiary entered' : null,
        [InvoiceBenefitSection(controller: _draft)],
        open: _draft.benefit.selected,
      ),
      if (_draft.showsGroupDiscount)
        section('Group bill discount', null, [
          InvoiceGroupDiscountSection(controller: _draft),
        ], open: !_draft.groupDiscount.isEmpty),
      section(
        'Reference and billing',
        null,
        [InvoiceReferenceSection(controller: _draft)],
        open: _draft.referenceInvoiceNo.isNotEmpty || _draft.ownBilling,
      ),
      TextField(
        controller: _notes,
        onChanged: _draft.setNotes,
        minLines: 2,
        maxLines: 6,
        inputFormatters: [
          LengthLimitingTextInputFormatter(offlineNotesMaxLength),
        ],
        decoration: const InputDecoration(labelText: 'Notes (optional)'),
      ),
      // Once every line can be priced; an empty form stays short.
      if (estimate != null) ...[
        const SizedBox(height: AppSpacing.s16),
        OfflineEstimateCard(
          key: const ValueKey('offline-estimate'),
          result: estimate,
          untaxed: taxes.options.isEmpty
              ? const []
              : untaxedLines(entry!, known),
          nonVatSeller: nonVat,
        ),
      ],
      const SizedBox(height: AppSpacing.s8),
      OfflineDraftLayout(key: const ValueKey('offline-layout'), slip: slip),
      const SizedBox(height: AppSpacing.s8),
      Text(offlineTotalsText, style: AppTypography.helper(theme)),
    ];
    return UnsavedChangesGuard(
      dirty: _dirty,
      formName: 'offline draft',
      child: ActionFooterLayout(
        actions: [
          FilledButton.icon(
            style: FilledButton.styleFrom(
              minimumSize: const Size(48, AppSizes.control),
            ),
            onPressed: _saving ? null : _save,
            icon: _saving
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.save_outlined),
            label: Text(_saving ? 'Saving…' : 'Save offline draft'),
          ),
        ],
        builder: (context, inline) => ListView(
          controller: _scroll,
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(16, 16, 16, 24),
          ),
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          children: [...sections, ...inline],
        ),
      ),
    );
  }
}
