import 'dart:convert';
import 'dart:io';

import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/features/offline/presentation/queued_writes_section.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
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
import 'package:mobile/features/invoices/presentation/widgets/invoice_form.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_line_sheets.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/features/invoices/presentation/providers/data_download_provider.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_document_type_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_numbering_section.dart';
import 'package:mobile/features/offline/data/number_limit.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_draft_export.dart';
import 'package:mobile/features/offline/data/offline_estimate.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/features/offline/presentation/offline_draft_estimate.dart';
import 'package:mobile/features/offline/data/offline_invoice_face.dart';
import 'package:mobile/features/offline/data/offline_issue.dart'
    hide offlineDocumentTypeOf;
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_issue_actions.dart';
import 'package:mobile/features/offline/presentation/offline_number_pool_screen.dart';
import 'package:mobile/features/offline/presentation/offline_draft_slip.dart';
import 'package:mobile/features/offline/presentation/offline_invoice_view.dart';
import 'package:mobile/features/offline/presentation/offline_post.dart';
import 'package:mobile/features/setup/presentation/widgets/template_live_preview.dart';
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
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'offline_draft_screens.g.dart';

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

/// The drafts of [drafts] "Sync now" sends.
int syncableDraftCount(List<OfflineDraft> drafts) => drafts
    .where(
      (d) => const {'captured', 'pending', 'unconfirmed'}.contains(d.status),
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
  // RON-344 / RON-457: the seller details an official invoice prints. Apart,
  // so a failure here never loses the customers, items and taxes just saved.
  try {
    await refreshOfflineInvoiceFace(ref, context, expiresAt);
  } catch (_) {
    // Offline or refused: keep what is saved.
  }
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

/// "Download unsynced drafts", under the drafts it saves.
class DownloadUnsyncedDraftsButton extends ConsumerWidget {
  const DownloadUnsyncedDraftsButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Align(
    alignment: AlignmentDirectional.centerStart,
    child: TextButton.icon(
      style: TextButton.styleFrom(
        minimumSize: const Size(48, AppSizes.controlSmall),
      ),
      onPressed: () => downloadUnsyncedDrafts(context, ref),
      icon: const Icon(Icons.download_outlined),
      label: const Text('Download unsynced drafts'),
    ),
  );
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

/// The Offline Queue (OFF-2 lists, OFF-3 syncs; RON-380), for a user without
/// the Invoices tab; everyone else has the same drafts there (RON-417,
/// `WaitingToSyncGroup`). The phone's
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
    await syncWaiting(ref);
    if (mounted) {
      ref
        ..invalidate(offlineDraftsProvider)
        ..invalidate(offlineIssuedInvoicesProvider)
        ..invalidate(offlineNumberStockProvider);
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
    // RON-344 / RON-457: issued invoices are listed apart from the drafts.
    final issuedInvoices = ref.watch(offlineIssuedInvoicesProvider).value;
    final pending =
        syncableDraftCount(drafts.value ?? const []) +
        (issuedInvoices
                ?.where(
                  (i) => const {
                    'issued',
                    'syncing',
                    'unconfirmed',
                  }.contains(i.state),
                )
                .length ??
            0);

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

    // RON-343 / RON-456: how many reserved official numbers are left on this phone.
    final stock = ref.watch(offlineNumberStockProvider).value;
    final numbersLine = stock == null ? null : offlineNumberLine(stock);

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
          lines: [?line, ?numbersLine],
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
          data: (all) {
            // RON-344 / RON-457: an issued invoice is not a draft any more.
            final list = [
              for (final d in all)
                if (d.status != offlineIssuedStatus) d,
            ];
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
        if (issuedInvoices != null && issuedInvoices.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.s24),
          const AppGroupLabel('Issued on this phone'),
          OfflineChunkedCard<OfflineIssuedInvoice>(
            items: issuedInvoices,
            rowBuilder: (row) => OfflineIssuedTile(row: row),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s4,
              AppSpacing.s12,
              AppSpacing.s4,
              0,
            ),
            child: Text(
              'Official invoices issued here with a reserved number. They '
              'can’t be edited, removed or cancelled on this phone. Each is '
              'sent once when you sync, and the server tells you if it needs '
              'a review.',
              style: AppTypography.helper(theme),
            ),
          ),
        ],
        if ((drafts.value?.any(isUnsynced) ?? false) ||
            (ref.watch(queuedWritesProvider).value?.isNotEmpty ?? false))
          const DownloadUnsyncedDraftsButton(),
        // RON-456: open the Offline invoice number pool screen.
        if (access.can(Capability.invoiceDraftWrite))
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton.icon(
              style: TextButton.styleFrom(
                minimumSize: const Size(48, AppSizes.controlSmall),
              ),
              onPressed: () => context.push(offlineNumberPoolPath),
              icon: const Icon(Icons.confirmation_number_outlined),
              label: const Text('Offline invoice number pool'),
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
            // RON-457: with reserved numbers on the phone, a draft can be
            // issued offline; otherwise drafts sync as server drafts.
            (ref.watch(offlineIssueStateProvider).value?.offered ?? false)
                ? 'Drafts captured offline wait here. A draft stays a draft '
                      'until you choose Issue invoice using a reserved official '
                      'number. Syncing sends each draft and issued invoice '
                      'once, in order.'
                : 'Drafts captured offline wait here. Reserve a block in '
                      'Offline invoice number pool while online to issue '
                      'official invoices offline; otherwise syncing sends each '
                      'draft once as a server draft.',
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
  'captured' || 'pending' => ('Waiting', StatusTone.outlined),
  'syncing' => ('Syncing', StatusTone.outlined),
  'issued' => ('Issued', StatusTone.info),
  'synced' => ('Synced', StatusTone.strong),
  'failed' => ('Failed', StatusTone.danger),
  'unconfirmed' => ('Unconfirmed', StatusTone.outlined),
  'discarded' => ('Discarded', StatusTone.neutral),
  _ => ('Unknown', StatusTone.neutral),
};

/// What to do with a draft that did not sync, where its own message
/// ([OfflineDraft.lastError]) doesn't say (RON-417).
String? offlineNextStep(OfflineDraft draft) {
  final failure = OfflineSyncFailure.fromMessage(draft.lastError);
  return switch (draft.status) {
    'failed' when failure == OfflineSyncFailure.denied =>
      'Ask an administrator for invoice access, then edit it as a new draft.',
    'failed' when failure == null =>
      'Edit it as a new draft to fix it, or remove it from this phone.',
    'unconfirmed' when draft.lastError == null =>
      OfflineSyncFailure.unconfirmed.message,
    _ => null,
  };
}

/// The details of one draft on this phone.
String offlineDraftRoute(String operationUuid) =>
    '/more/offline-queue/draft/$operationUuid';

/// One offline draft as a flat row (RON-380): its OFF reference, the customer saved
/// on this phone, the capture time (device time, Philippine) and line
/// count, its sync state as a pill and the permanent "Draft – not issued"
/// tag (OFF-2 AC4, OFF-3). A synced draft shows its server record and
/// reference and opens its server draft for review; a failed one keeps its
/// reason and can be edited as a new draft. Never an official number, and
/// no amount: nothing is priced or summed on this phone.
class OfflineDraftTile extends ConsumerWidget {
  const OfflineDraftTile({
    super.key,
    required this.draft,
    this.opensDetails = true,
  });

  final OfflineDraft draft;

  /// Off on the details screen itself.
  final bool opensDetails;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // RON-470: once this draft is issued on this phone, it is the locked
    // issued invoice (print or share only), even where a screen still holds
    // the draft as it was saved.
    final issuedRow = issuedOfflineInvoiceFor(ref, draft.operationUuid);
    if (issuedRow != null) return OfflineIssuedTile(row: issuedRow);
    if (draft.status == offlineIssuedStatus) {
      // Issued, but its invoice isn't read yet: never the draft controls.
      return const SizedBox.shrink();
    }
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
        ? ' #${draft.serverRecordId}. $offlineSavedAsDraftText'
        : '';
    final error = draft.lastError;
    final next = offlineNextStep(draft);
    final summary =
        '$draftNotIssued. ${draft.offReference}. $state$mapping'
        '${synced ? '' : '.'} '
        '${customer == null ? '' : '$customer. '}'
        'Captured '
        '$captured (device time). $lines ${lines == 1 ? 'line' : 'lines'}.'
        '${branch == null ? '' : ' $branch.'}'
        '${error == null ? '' : ' $error'}'
        '${next == null ? '' : ' $next'}';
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
            'Server draft #${draft.serverRecordId} · '
            '$offlineSavedAsDraftText',
            style: AppTypography.helper(theme),
          ),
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
        if (next != null) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(next, style: theme.textTheme.bodyMedium),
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
    void openDetails() => context.push(offlineDraftRoute(draft.operationUuid));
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
          // The whole row opens the details; a screen reader uses the button.
          InkWell(
            onTap: opensDetails ? openDetails : null,
            excludeFromSemantics: true,
            child: Semantics(
              container: true,
              label: summary,
              excludeSemantics: true,
              child: details,
            ),
          ),
          const SizedBox(height: AppSpacing.s12),
          Wrap(
            spacing: AppSpacing.s8,
            runSpacing: AppSpacing.s8,
            children: [
              if (opensDetails)
                action('View details', Icons.visibility_outlined, openDetails),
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
              // RON-344 / RON-457: issue an official invoice using the next
              // reserved number from this phone's pool.
              OfflineIssueAction(draft: draft, indent: 0),
              // Owner, 2026-12-17: the draft on the invoice layout, to look
              // at only; it replaced the provisional slip. The details page
              // shows it already.
              if (opensDetails && draft.status != 'issued')
                action(
                  viewInvoiceLabel,
                  Icons.article_outlined,
                  () => openPaper(
                    context,
                    OfflineDraftPaper(draft: draft),
                    title: viewInvoiceLabel,
                  ),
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
          // Not a draft that failed: it must be made again first.
          if (const {
            'captured',
            'pending',
            'syncing',
            'unconfirmed',
          }.contains(draft.status)) ...[
            const SizedBox(height: AppSpacing.s8),
            OfflinePostAction(
              path: queuedDraftPostPath(draft.operationUuid),
              title: 'Post ${draft.offReference}',
              documentType: offlineDocumentTypeOf(draft),
            ),
          ],
        ],
      ),
    );
  }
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
    if (removed) {
      await ref
          .read(queuedWriteStoreProvider)
          .removePosts(
            CacheContext.of(workspace),
            queuedDraftPostPath(draft.operationUuid),
          );
    }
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

/// Captures one draft offline (OFF-2, M24, F6) with the online form's own
/// sections ([InvoiceForm], RON-419), saved to the encrypted `offline_draft`
/// table with its operation UUID and OFF reference before anything is
/// confirmed. No network is used.
class OfflineDraftScreen extends ConsumerStatefulWidget {
  const OfflineDraftScreen({
    super.key,
    this.prefill,
    this.editedFrom,
    this.entries,
    this.doneLabel = 'Done',
  });

  /// The online form's entries, continued here when its connection is gone.
  final InvoiceDraftController? entries;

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

/// What the form makes (the web's words for its offline draft).
const offlineFormHelpText =
    'Save a draft with a local reference. Reconnect to synchronize it, then '
    'review and post it online for sales reporting.';
const offlineNumberHelpText =
    'No invoice number is given offline. The next invoice number is given '
    'when the draft is posted online.';
const saveOnDeviceLabel = 'Save on this device';

/// What stays online, said once under the form.
const offlineTotalsText = 'Payments and collections are recorded online only.';

/// Adds a typed line to the catalog when the draft syncs.
const addToCatalogText = 'Add to Products and Services when synced';

class _OfflineDraftScreenState extends ConsumerState<OfflineDraftScreen> {
  /// The branch chosen in "All branches"; never assumed.
  int? _branchId;
  int? _initialBranch;

  /// Opened with no connection: in "All branches" the form then stays usable
  /// if the connection returns while typing.
  bool _startedOffline = false;

  /// The typed lines that become catalog items at sync: their type, by
  /// [InvoiceDraftController.lineKey].
  final _newItemTypes = <int, String>{};

  /// Every entry, as the online form holds it. It never asks the server.
  late final InvoiceDraftController _draft = InvoiceDraftController(
    form: true,
    send: (_) async => throw StateError('Offline drafts are not previewed.'),
    workspace: ref.read(currentWorkspaceProvider),
    previews: false,
  );

  @override
  void initState() {
    super.initState();
    final decoded = widget.prefill == null ? null : jsonDecode(widget.prefill!);
    final payload = decoded is Map ? decoded : null;
    if (payload != null) {
      if (payload[offlineBuyerKey] case final Map typed) {
        _draft.setBuyer(
          BuyerPick(
            name: '${typed['name'] ?? ''}',
            tin: '${typed['tin'] ?? ''}',
            address: '${typed['address'] ?? ''}',
          ),
        );
      } else if (payload['customerId'] case final int id) {
        _draft.setBuyer(_notSaved(id));
      }
      final branch = payload['branchId'];
      if (branch is int) _branchId = _initialBranch = branch;
      _prefillLines(payload);
      _prefillDetails(payload);
    }
    if (widget.entries case final entries?) {
      // Entries not saved yet: leaving asks first.
      _initial = _entered;
      _draft.takeEntries(entries);
    }
    // The saved buyer, items and tax treatments arrive after the form opens.
    ref
      ..listenManual(
        offlineCustomersProvider,
        (_, next) => _read(() => _readCustomers(next.value)),
        fireImmediately: true,
      )
      ..listenManual(
        offlineItemsProvider,
        (_, next) => _read(() => _readItems(next.value)),
        fireImmediately: true,
      )
      ..listenManual(
        offlineTaxesProvider,
        (_, next) => _read(() => _readTaxes(next.value)),
        fireImmediately: true,
      );
    // The benefit and group discount are set once the lines are in.
    if (payload != null) _prefillBenefits(payload);
    _draft.addListener(_onDraft);
    if (widget.entries == null) _initial = _entered;
  }

  void _onDraft() {
    if (mounted) setState(() {});
  }

  /// What was read from the phone is not an entry: an untouched form stays
  /// untouched.
  void _read(VoidCallback apply) {
    final clean = _initial != null && !_dirty;
    apply();
    if (clean) _initial = _entered;
  }

  /// A stored customer who is not saved on this phone (any more): the ID
  /// stays, with nothing else to say about it.
  static BuyerPick _notSaved(int id) => BuyerPick(
    customer: Customer({
      'id': '$id',
      'customerNo': 'Saved customer #$id',
      'type': 'not on this phone',
    }),
  );

  void _readCustomers(List<OfflineCustomer>? customers) {
    final id = _draft.buyer.customerId;
    if (id == null) return;
    for (final customer in customers ?? const <OfflineCustomer>[]) {
      if ('${customer.id}' == id) {
        _draft.setBuyer(_draft.buyer.pick(customer.record));
      }
    }
  }

  void _readItems(List<OfflineItem>? items) {
    final saved = {
      for (final item in items ?? const <OfflineItem>[]) '${item.id}': item,
    };
    _draft.refreshItems((id) => saved[id]?.catalogItem);
  }

  void _readTaxes(OfflineTaxes? taxes) {
    if (taxes == null) return;
    final (:allowed, :nonVatDefault, :vatDefault) = sellerTaxes(
      taxes.options,
      taxes.sellerType,
    );
    _draft.setAllowedTaxes(
      allowed,
      nonVatDefault: nonVatDefault,
      vatDefault: vatDefault,
    );
  }

  void _prefillLines(Map payload) {
    final group = payload['groupBeneficiaries'] != null;
    final picks = <LinePick>[];
    for (final line in payload['lineItems'] as List? ?? const []) {
      if (line is! Map) continue;
      String text(String key) => '${line[key] ?? ''}';
      final id = line['productServiceId'];
      final tax = line['taxConfigId'];
      final discount = text('discountAmount');
      picks.add(
        LinePick(
          // What the failed draft held, even if the item is no longer saved.
          id is int
              ? OfflineItem(
                  id: id,
                  name: text('description'),
                  unit: text('unit'),
                  unitPrice: text('unitPrice'),
                  // A group discount is only kept on food lines.
                  isFood: group,
                ).catalogItem
              : LinePick.freeText(description: text('description')).item,
          quantity: text('quantity'),
          unitPrice: text('unitPrice'),
          taxConfigId: tax is int ? '$tax' : null,
          // A catalog line with no discount was stored as "0".
          discountAmount: discount == '0' ? '' : discount,
          vatInclusive: line['vatInclusive'] != false,
          carry: {
            if (line['excludeFromStatutoryBenefit'] == true)
              'excludeFromStatutoryBenefit': true,
          },
          description: text('description'),
          unit: text('unit'),
        ),
      );
    }
    _draft.setOfflineLines(picks);
    for (final entry in offlineNewItems(payload)) {
      final index = entry['line'] as int;
      if (index < 0 || index >= picks.length) continue;
      _newItemTypes[_draft.lineKey(index)] = '${entry['type']}';
    }
  }

  /// The entries outside the buyer and lines, as the draft stored them.
  void _prefillDetails(Map payload) {
    String text(String key) => '${payload[key] ?? ''}';
    _draft
      ..setDocumentType(InvoiceDocumentType.fromWire(payload['documentType']))
      ..setSaleType(
        payload['salesType'] == SaleType.charge.wire
            ? SaleType.charge
            : SaleType.cash,
      )
      ..setSalesChannel(InvoiceSalesChannel.fromWire(payload['salesChannel']))
      ..setDueDate(text('dueDate'))
      // The form has no terms field; stored ones are kept.
      ..setTerms(text('terms'))
      ..setNotes('${payload[offlineNotesKey] ?? payload['notes'] ?? ''}')
      ..setWithholdingTax(text('withholdingTax'))
      ..setBuyerEmail(text('buyerEmail'))
      ..setSendToBuyerOnPost(payload['sendToBuyerOnPost'] == true)
      ..setReferenceInvoiceNo(text('referenceInvoiceNo'))
      ..setOwnBilling(payload['ownBilling'] == true);
    if (payload['withholdingTaxAllocation'] case final Map split) {
      for (final MapEntry(:key, :value) in split.entries) {
        _draft.setAllocation('$key', '$value');
      }
    }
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
      } else {
        _draft.setApplyBenefits(false);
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

  /// What was on the form when it opened, to know whether leaving loses
  /// input (U2).
  String? _initial;
  final _scroll = ScrollController();

  String get _entered {
    final benefit = _draft.benefit;
    final buyer = _draft.buyer;
    return jsonEncode([
      for (final line in _lines)
        [
          line.itemId,
          line.description,
          line.quantity,
          line.unitPrice,
          line.discountAmount,
          line.unit,
          line.taxConfigId,
          line.vatInclusive,
          line.excludedFromBenefit,
        ],
      _newItems,
      _draft.documentType.wire,
      _draft.saleType.wire,
      _draft.salesChannel.wire,
      _draft.dueDate,
      _draft.terms,
      _draft.notes,
      _draft.withholdingTax,
      _enteredSplit,
      buyer.customerId ?? [buyer.name, buyer.tin, buyer.address],
      _draft.buyerEmail,
      _draft.sendToBuyerOnPost,
      _draft.referenceInvoiceNo,
      _draft.ownBilling,
      _draft.applyBenefits,
      [benefit.type, benefit.idNo, benefit.name, benefit.address],
      benefit.texts,
      benefit.flags,
      _draft.groupDiscount.key,
    ]);
  }

  bool get _dirty =>
      _saved == null && (_entered != _initial || _branchId != _initialBranch);

  /// The lines as the offline payload stores them.
  List<OfflineLine> get _lines => [
    for (final line in _draft.lines)
      OfflineLine(
        description: line.label,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        itemId: line.isFreeText ? null : int.tryParse(line.itemId),
        unit: line.unit.trim().isEmpty ? 'unit' : line.unit,
        taxConfigId: int.tryParse(line.taxConfigId ?? ''),
        discountAmount: line.discountAmount,
        vatInclusive: line.vatInclusive,
        excludedFromBenefit: line.excludedFromBenefit,
      ),
  ];

  int? get _customerId => int.tryParse(_draft.buyer.customerId ?? '');

  bool get _typedBuyer =>
      _draft.buyer.customer == null && _draft.buyer.name.trim().isNotEmpty;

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
      customerId: _customerId,
      capturedAt: capturedAt,
      lines: lines,
      saleType: saleType,
      documentType: _draft.documentType,
      dueDate: saleType == SaleType.charge ? _draft.dueDate : '',
      notes: notes,
      extras: {
        ...extras,
        // The notes as typed, without the lines added for the buyer.
        if (notes != _draft.notes.trim()) offlineNotesKey: _draft.notes,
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
    for (final (index, line) in _draft.lines.indexed)
      if (_newItemTypes[_draft.lineKey(index)] case final type?
          when line.isFreeText)
        {'line': index, 'type': type},
  ];

  /// [saved] with the items the lines hold that are no longer saved.
  List<OfflineItem> _withPicked(List<OfflineItem> saved) => [
    ...saved,
    for (final line in _draft.lines)
      if (int.tryParse(line.itemId) case final id?
          when !saved.any((item) => item.id == id))
        OfflineItem(
          id: id,
          name: line.item.name,
          unit: line.item.unit,
          unitPrice: line.item.unitPrice,
          taxConfigId: int.tryParse(line.taxConfigId ?? ''),
          isFood: isFoodItem(line.item),
          type: line.item.type,
        ),
  ];

  /// The issuing scope isn't saved offline, so every type is offered; the
  /// server checks it at sync.
  Future<void> _pickType() async {
    final picked = await showDocumentTypeSheet(
      context,
      allowed: InvoiceDocumentType.values,
      current: _draft.documentType,
    );
    if (picked == null || !mounted) return;
    _draft.setDocumentType(
      picked,
      keepLine: (line) =>
          line.item.type.isEmpty || itemMatchesDocumentType(line.item, picked),
    );
  }

  Future<void> _pickDueDate() async {
    final picked = await pickInvoiceDueDate(context, _draft.dueDate);
    if (picked != null && mounted) _draft.setDueDate(picked);
  }

  Future<void> _pickCustomer() async {
    final saved = ref.read(offlineCustomersProvider).value ?? const [];
    final picked = await pickCustomer(
      context,
      ref,
      // Only active customers are kept on the phone.
      saved: [
        for (final customer in saved)
          Customer({...customer.record.record, 'status': 'Active'}),
      ],
    );
    if (picked != null && mounted) _draft.setBuyer(_draft.buyer.pick(picked));
  }

  Future<void> _pickItem(int index) async {
    final key = _draft.lineKey(index);
    final type = _draft.documentType;
    final saved = ref.read(offlineItemsProvider).value ?? const <OfflineItem>[];
    final offered = [
      for (final item in saved)
        // An item saved before its type was kept is still offered.
        if (item.type.isEmpty ||
            itemMatchesDocumentType(item.catalogItem, type))
          item,
    ];
    final choice = await pickLineItem(
      context,
      ref,
      exclude: {
        for (final (i, line) in _draft.lines.indexed)
          if (i != index && !line.isFreeText) line.itemId,
      },
      saved: Catalog(
        [
          for (final item in offered)
            CatalogItem({...item.catalogItem.record, 'status': 'Active'}),
        ],
        [for (final item in offered) item.type],
      ),
    );
    if (choice == null || !mounted) return;
    final at = [
      for (var i = 0; i < _draft.lines.length; i++)
        if (_draft.lineKey(i) == key) i,
    ].firstOrNull;
    if (at == null) return;
    final item = saved
        .where((item) => '${item.id}' == choice.item?.id)
        .firstOrNull;
    if (item != null) _newItemTypes.remove(key);
    _draft.linkItem(
      at,
      item?.catalogItem,
      taxConfigId: item?.taxConfigId?.toString(),
    );
  }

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
    _draft
      ..removeListener(_onDraft)
      ..dispose();
    _scroll.dispose();
    super.dispose();
  }

  /// Cancel: as Back, which asks while there are entries to lose.
  Future<void> _cancel() async {
    final navigator = Navigator.of(context);
    if (navigator.canPop()) {
      await navigator.maybePop();
      return;
    }
    if (_dirty &&
        !await confirmDiscardChanges(context, formName: 'offline draft')) {
      return;
    }
    if (mounted) context.go('/more/offline-queue');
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
    // Owner, 2026-12-17: nothing new once the last allowed number is used.
    if (!allBranches) {
      final kept = ref.read(keptNumberingProvider).value ?? const {};
      final type = _draft.documentType.wire;
      final limit = numberLimitOf(
        type,
        numbering: kept[type],
        kept: kept,
        queued: ref.read(queuedWritesProvider).value ?? const [],
      );
      if (limit.blocked case final blocked?) {
        _refuse(OfflineDraftProblem.notReady, blocked);
        return;
      }
    }
    // RON-405, RON-419: the same rules as the online form.
    if (_draft.saveBlock case final block?) {
      _refuse(OfflineDraftProblem.lines, block);
      return;
    }
    final typed = _typedBuyer;
    final lines = _lines;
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
    if (_draft.applyBenefits &&
        benefit.selected &&
        [
          benefit.idNo,
          benefit.name,
          benefit.address,
        ].any((value) => value.trim().isEmpty)) {
      _refuse(OfflineDraftProblem.beneficiary);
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
    final items = ref.watch(offlineItemsProvider).value ?? const [];
    final savedTaxes = ref.watch(offlineTaxesProvider);
    final taxes = savedTaxes.value ?? const OfflineTaxes();
    final saved = _saved;
    if (saved != null) {
      // RON-470: issued from this screen, the saved draft is now an issued
      // invoice: the header says so instead of "Saved offline".
      final issuedRow = issuedOfflineInvoiceFor(ref, saved.operationUuid);
      final issuedNow =
          issuedRow != null || saved.status == offlineIssuedStatus;
      return ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          OfflineStatusCard(
            icon: Icons.check_circle_outline,
            tone: OfflineTone.ready,
            title: issuedNow ? 'Issued on this phone' : 'Saved offline',
            live: true,
            lines: [
              if (issuedNow)
                '${issuedRow == null ? 'This invoice is' : 'Invoice ${issuedRow.invoiceNo} is'} '
                    'issued on this phone. It is locked: it can’t be edited, '
                    'removed or posted here. It reaches the server when you '
                    'sync.'
              else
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
          'while online first (Invoices → More actions → '
          'Prepare for offline).';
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
    final problem = _problem;
    final buyer = _draft.buyer;
    final canAddItems = canCreateItemInline(ref.watch(accessProvider).value);
    // RON-341: the estimate of what is entered, as the sync will price it.
    final lines = _lines;
    final known = _withPicked(items);
    final waiting =
        _draft.totalsWaitFor ??
        (lines.every(_priceable)
            ? null
            : 'Enter a valid quantity, price and tax treatment for every '
                  'line.');
    Map<String, Object?>? entry;
    OfflineTotalsResult? estimate;
    if (workspace != null && waiting == null) {
      entry = {
        ..._payload(
          companyId: workspace.companyId,
          branchId: workspace.branchId ?? _branchId ?? 0,
          capturedAt: DateTime.now().toUtc(),
          lines: lines,
        ),
        offlineItemsKey: _newItems,
      };
      estimate = estimateOfflineTotals(entry, taxes, known);
    }
    final split = _split(estimate, taxes.sellerType);
    final toSave = _splitToSave(estimate, taxes.sellerType);
    // Priced again with the split, so the totals and slip show it.
    if (entry != null && toSave != null && split.error == null) {
      entry['withholdingTaxAllocation'] = toSave;
      estimate = estimateOfflineTotals(entry, taxes, known);
    }
    final slip = entry == null
        ? null
        : offlineSlipOf(
            {
              ...entry,
              if (_typedBuyer) offlineBuyerKey: {'name': buyer.name},
            },
            offReference: 'Not saved yet',
            capturedAt: DateTime.now(),
            sellerName: workspace!.companyName,
            customerName: buyer.customer == null || buyer.name.isEmpty
                ? null
                : buyer.name,
            taxes: taxes,
            items: known,
          );
    final form = InvoiceForm(
      controller: _draft,
      companyName: workspace?.companyName ?? '',
      taxes: InvoiceFormTaxes(
        sellerType: taxes.sellerType,
        options: taxes.options,
        loading: savedTaxes.isLoading && !savedTaxes.hasValue,
        emptyText: offlineNoTaxesText,
      ),
      totals: InvoiceFormTotals(
        estimate: true,
        note: estimateConfirmedText,
        preview: estimate is OfflineTotals ? estimate.preview : null,
        waiting: waiting,
        errors: [
          if (estimate case OfflineTotalsRefused(:final message))
            '$noEstimateText $message',
        ],
        allocation: split,
      ),
      onPickCustomer: _pickCustomer,
      onPickItem: _pickItem,
      onChangeDocumentType: _pickType,
      onPickDueDate: _pickDueDate,
      numbering: allBranches
          ? null
          : NumberLimitNote(
              watchKeptNumberLimit(ref, _draft.documentType.wire),
            ),
      invoiceNumberHelp: offlineNumberHelpText,
      invoiceDateHelp: offlineDateHelpText,
      newBuyerNote: 'A new name is saved as a customer when the draft syncs.',
      sendNote: 'Nothing is sent from this phone while it is offline.',
      branch: !allBranches
          ? null
          : branches.isEmpty
          ? const OfflineNote(offlineGoOnlineOnce)
          : DropdownButtonFormField<int>(
              key: const ValueKey('invoice-branch'),
              isExpanded: true,
              initialValue: branches.any((b) => b.id == _branchId)
                  ? _branchId
                  : null,
              decoration: const InputDecoration(
                labelText: 'Issuing branch (required)',
              ),
              items: [
                for (final b in branches)
                  DropdownMenuItem(
                    value: b.id,
                    child: Text(b.name, overflow: TextOverflow.ellipsis),
                  ),
              ],
              onChanged: (id) => setState(() => _branchId = id),
            ),
      lineExtra: (index) {
        final key = _draft.lineKey(index);
        final type = _newItemTypes[key];
        if (!canAddItems && type == null) return null;
        return _NewItemFields(
          index: index,
          type: type,
          onChanged: (type) => setState(() {
            if (type == null) {
              _newItemTypes.remove(key);
              return;
            }
            _newItemTypes[key] = type;
            // As the online new item: it starts with a treatment.
            if (_draft.lines[index].taxConfigId == null) {
              _draft.setLineTax(
                index,
                defaultTaxOption(taxes.options, taxes.sellerType)?.id,
              );
            }
          }),
        );
      },
      preview: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          OfflineDraftLayout(key: const ValueKey('offline-layout'), slip: slip),
          const SizedBox(height: AppSpacing.s8),
          Text(offlineTotalsText, style: AppTypography.helper(theme)),
        ],
      ),
    );
    return UnsavedChangesGuard(
      dirty: _dirty,
      formName: 'offline draft',
      child: ActionFooterLayout(
        actions: [
          FilledButton.icon(
            key: const ValueKey('offline-save'),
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
            label: Text(_saving ? 'Saving…' : saveOnDeviceLabel),
          ),
          HiddenWithKeyboard(
            child: Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s4),
              child: TextButton(
                key: const ValueKey('invoice-cancel'),
                onPressed: _saving ? null : _cancel,
                child: const Text('Cancel'),
              ),
            ),
          ),
        ],
        builder: (context, inline) => SingleChildScrollView(
          controller: _scroll,
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(16, 16, 16, 24),
          ),
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (problem != null) ...[
                FormErrorBanner(message: problem),
                const SizedBox(height: AppSpacing.s16),
              ],
              ShellHeading(
                child: Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.s12),
                  child: Semantics(
                    header: true,
                    child: Text(
                      'New offline draft',
                      style: theme.textTheme.titleLarge,
                    ),
                  ),
                ),
              ),
              // Always in view at the top: what this form makes (P12).
              const OfflineNote(
                offlineFormHelpText,
                title: 'Offline draft – not issued',
                icon: Icons.cloud_off_outlined,
              ),
              const SizedBox(height: AppSpacing.s16),
              IgnorePointer(ignoring: _saving, child: form),
              ...inline,
            ],
          ),
        ),
      ),
    );
  }
}

/// Under a typed line: whether it becomes a catalog item when the draft
/// syncs, and of which type (`null` for not).
class _NewItemFields extends StatelessWidget {
  const _NewItemFields({
    required this.index,
    required this.type,
    required this.onChanged,
  });

  final int index;
  final String? type;
  final ValueChanged<String?> onChanged;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      CheckboxListTile(
        key: ValueKey('offline-new-item-$index'),
        contentPadding: EdgeInsets.zero,
        controlAffinity: ListTileControlAffinity.leading,
        value: type != null,
        title: const Text(addToCatalogText),
        onChanged: (value) =>
            onChanged(value == true ? newItemTypes.first : null),
      ),
      if (type != null)
        Semantics(
          container: true,
          label: 'Item type, line ${index + 1}',
          child: Wrap(
            spacing: AppSpacing.s8,
            runSpacing: AppSpacing.s8,
            children: [
              for (final option in newItemTypes)
                ChoiceChip(
                  label: Text(option),
                  selected: type == option,
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  onSelected: (_) => onChanged(option),
                ),
            ],
          ),
        ),
    ],
  );
}
