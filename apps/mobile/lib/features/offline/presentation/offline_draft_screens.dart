import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'offline_draft_screens.g.dart';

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

/// While online with a live lease, saves the customers the offline editor
/// offers (walk-in first, then active), until the lease ends. Best effort:
/// no answer leaves the saved list as it was.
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
      workspace.branchId == null ||
      access == null ||
      !access.can(Capability.invoiceDraftWrite)) {
    return;
  }
  try {
    // The lease itself, read from the store: a provider read here could see
    // it still loading and skip the refresh.
    final context = CacheContext.of(workspace);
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
  } catch (_) {
    // Offline or refused: keep what is saved.
  }
}

/// More → Offline Queue (OFF-2 lists, OFF-3 syncs): the actions and this
/// workspace's offline drafts, each "Draft – not issued".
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
    if (mounted) ref.invalidate(offlineDraftsProvider);
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!widget.destination.visible(access)) {
      return const StateView(ViewState.denied);
    }
    // A new lease (OFF-1 prepared while this page sits below it) saves the
    // customers again.
    ref.listen(offlineLeaseProvider, (previous, next) {
      final before = previous?.value?.snapshot?.revision;
      final now = next.value?.snapshot?.revision;
      if (now != null && now != before) {
        ref.invalidate(offlineCustomersRefreshProvider);
        ref.read(offlineCustomersRefreshProvider.future);
      }
    });
    final theme = Theme.of(context);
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
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
      children: [
        Semantics(
          header: true,
          child: Text(
            widget.destination.label,
            style: theme.textTheme.headlineSmall,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          'Drafts captured offline wait here. They are drafts only: nothing '
          'is issued on this phone. Syncing sends each one once, in capture '
          'order; each becomes a server draft to review and post online.',
          style: theme.textTheme.bodyMedium,
        ),
        DestinationActions(widget.destination),
        const SizedBox(height: 12),
        FilledButton.tonalIcon(
          style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed: sync.running || pending == 0 ? null : _sync,
          icon: sync.running
              ? const SizedBox.square(
                  dimension: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.sync),
          label: Text(
            sync.running
                ? 'Syncing…'
                : pending == 0
                ? 'Nothing to sync'
                : 'Sync now ($pending)',
          ),
        ),
        if (sync.lastRun case final run? when run.sent > 0)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Semantics(
              liveRegion: true,
              child: Text(
                'Last sync: ${run.synced} synced, ${run.failed} failed, '
                '${run.unconfirmed} unconfirmed.',
                style: theme.textTheme.bodyMedium,
              ),
            ),
          ),
        const SizedBox(height: 16),
        drafts.when(
          loading: () => const LinearProgressIndicator(),
          error: (_, _) => Text(
            'The offline drafts could not be read on this phone.',
            style: theme.textTheme.bodyMedium,
          ),
          data: (list) => list.isEmpty
              ? Text(
                  'No offline drafts for this workspace.',
                  style: theme.textTheme.bodyMedium,
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (final draft in list) OfflineDraftTile(draft: draft),
                  ],
                ),
        ),
      ],
    );
  }
}

/// How each offline draft status reads (OFF-3 AC5): its own words, always a
/// draft. Never "issued" (P12).
String offlineStatusLabel(String status) => switch (status) {
  'captured' || 'pending' => 'Waiting to sync',
  'syncing' => 'Syncing',
  'synced' => 'Synced: server draft',
  'failed' => 'Failed',
  'unconfirmed' => 'Unconfirmed',
  'discarded' => 'Discarded',
  _ => 'Unknown state',
};

/// One offline draft: "Draft – not issued", its OFF reference, capture time
/// (device time, Philippine), line count and sync state (OFF-2 AC4, OFF-3).
/// A synced draft shows its server record and reference and opens its
/// server draft for review; a failed one can be edited as a new draft. Never an official
/// number.
class OfflineDraftTile extends StatelessWidget {
  const OfflineDraftTile({super.key, required this.draft});

  final OfflineDraft draft;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final payload = jsonDecode(draft.payloadJson);
    final lines = payload is Map && payload['lineItems'] is List
        ? (payload['lineItems'] as List).length
        : 0;
    final captured = formatManilaInstant(draft.capturedAt);
    final state = offlineStatusLabel(draft.status);
    final mapping = draft.status == 'synced' && draft.serverRecordId != null
        ? ' #${draft.serverRecordId}, reference ${draft.serverSerial ?? '—'}'
        : '';
    final error = draft.lastError;
    final summary =
        '$draftNotIssued. ${draft.offReference}. $state$mapping. Captured '
        '$captured (device time). $lines ${lines == 1 ? 'line' : 'lines'}.'
        '${error == null ? '' : ' $error'}';
    return Card(
      child: Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              container: true,
              label: summary,
              excludeSemantics: true,
              child: ListTile(
                leading: Icon(switch (draft.status) {
                  'synced' => Icons.cloud_done_outlined,
                  'failed' => Icons.error_outline,
                  'unconfirmed' => Icons.help_outline,
                  _ => Icons.edit_note,
                }),
                title: const Text(draftNotIssued),
                subtitle: Text(
                  '${draft.offReference}\n$state$mapping\nCaptured '
                  '$captured (device time) · $lines '
                  '${lines == 1 ? 'line' : 'lines'}'
                  '${error == null ? '' : '\n$error'}',
                ),
                isThreeLine: true,
              ),
            ),
            if (draft.status == 'synced' && draft.serverRecordId != null)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  // The server draft's detail (INV-2, owner decision): its
                  // INV-8 entry says whether it can be edited and posted
                  // here; offline drafts are posted on the web for now.
                  onPressed: () =>
                      context.push('/invoices/${draft.serverRecordId}'),
                  icon: const Icon(Icons.rate_review_outlined),
                  label: const Text('Review draft'),
                ),
              ),
            if (draft.status == 'failed')
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  // A new operation (new UUID and reference); this one stays
                  // recorded as failed (AC5).
                  onPressed: () => context.push(
                    '/more/offline-queue/new',
                    extra: draft.payloadJson,
                  ),
                  icon: const Icon(Icons.edit_outlined),
                  label: Text(
                    'Edit as new draft',
                    style: theme.textTheme.labelLarge,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Captures one draft offline (OFF-2, M24, F6): the cached customer and
/// typed lines, saved to the encrypted `offline_draft` table with its
/// operation UUID and OFF reference before anything is confirmed. No network
/// is used.
class OfflineDraftScreen extends ConsumerStatefulWidget {
  const OfflineDraftScreen({super.key, this.prefill});

  /// A failed draft's stored payload, to edit as a new draft (OFF-3 AC5).
  final String? prefill;

  @override
  ConsumerState<OfflineDraftScreen> createState() => _OfflineDraftScreenState();
}

class _LineFields {
  final description = TextEditingController();
  final quantity = TextEditingController(text: '1');
  final unitPrice = TextEditingController();

  OfflineLine get line => OfflineLine(
    description: description.text,
    quantity: quantity.text,
    unitPrice: unitPrice.text,
  );

  void dispose() {
    description.dispose();
    quantity.dispose();
    unitPrice.dispose();
  }
}

class _OfflineDraftScreenState extends ConsumerState<OfflineDraftScreen> {
  final _lines = <_LineFields>[];
  int? _customerId;

  @override
  void initState() {
    super.initState();
    final payload = widget.prefill == null ? null : jsonDecode(widget.prefill!);
    if (payload is Map) {
      final customer = payload['customerId'];
      if (customer is int) _customerId = customer;
      for (final line in payload['lineItems'] as List? ?? const []) {
        if (line is! Map) continue;
        final fields = _LineFields();
        fields.description.text = '${line['description'] ?? ''}';
        fields.quantity.text = '${line['quantity'] ?? ''}';
        fields.unitPrice.text = '${line['unitPrice'] ?? ''}';
        _lines.add(fields);
      }
    }
    if (_lines.isEmpty) _lines.add(_LineFields());
  }

  OfflineDraftProblem? _problem;
  bool _saving = false;
  OfflineDraft? _saved;

  @override
  void dispose() {
    for (final line in _lines) {
      line.dispose();
    }
    super.dispose();
  }

  Future<void> _save(List<OfflineCustomer> customers) async {
    if (_saving) return;
    final workspace = ref.read(currentWorkspaceProvider);
    final access = ref.read(accessProvider).value;
    // AC5: refused locally without the key, or without a live lease for
    // exactly this user, company and branch.
    if (workspace == null ||
        access == null ||
        !access.can(Capability.invoiceDraftWrite) ||
        !ref.read(offlineCaptureReadyProvider)) {
      setState(() => _problem = OfflineDraftProblem.notReady);
      return;
    }
    if (customers.isEmpty) {
      setState(() => _problem = OfflineDraftProblem.noCustomers);
      return;
    }
    final customer = _customerId ?? customers.first.id;
    final lines = [for (final l in _lines) l.line];
    if (lines.any((l) => !l.valid)) {
      setState(() => _problem = OfflineDraftProblem.lines);
      return;
    }
    setState(() {
      _saving = true;
      _problem = null;
    });
    final context = CacheContext.of(workspace);
    final store = ref.read(offlineDraftStoreProvider);
    try {
      if (await store.unsynced(context) >= maxUnsyncedDrafts) {
        setState(() {
          _saving = false;
          _problem = OfflineDraftProblem.tooMany;
        });
        return;
      }
      final capturedAt = DateTime.now().toUtc();
      final createdAt = canonicalInstant(capturedAt);
      final uuid = newOperationUuid();
      final payload = offlinePayload(
        companyId: workspace.companyId,
        branchId: workspace.branchId!,
        customerId: customer,
        capturedAt: capturedAt,
        lines: lines,
      );
      final json = canonicalJson(payload);
      if (utf8.encode(json).length > maxPayloadBytes) {
        setState(() {
          _saving = false;
          _problem = OfflineDraftProblem.tooLarge;
        });
        return;
      }
      final saved = await store.capture(
        context,
        operationUuid: uuid,
        offReference: formatOfflineReference(createdAt, uuid),
        capturedAt: DateTime.parse(createdAt),
        payloadJson: json,
      );
      if (!mounted) return;
      ref.invalidate(offlineDraftsProvider);
      setState(() {
        _saving = false;
        _saved = saved;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _problem = OfflineDraftProblem.notReady;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final ready = ref.watch(offlineCaptureReadyProvider);
    final lease = ref.watch(offlineLeaseProvider);
    final customers = ref.watch(offlineCustomersProvider).value ?? const [];
    final saved = _saved;
    if (saved != null) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: [
          Semantics(
            header: true,
            child: Text('Saved offline', style: theme.textTheme.headlineSmall),
          ),
          const SizedBox(height: 12),
          OfflineDraftTile(draft: saved),
          const SizedBox(height: 12),
          Text(
            'It is saved on this phone only. It will be sent when you sync '
            'online, and reviewed and posted online. No invoice number is '
            'given here.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 16),
          FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () => context.canPop()
                ? context.pop()
                : context.go('/more/offline-queue'),
            child: const Text('Back to Offline Queue'),
          ),
        ],
      );
    }
    if (lease.isLoading) return const StateView(ViewState.loading);
    if (!ready) {
      return const StateView(
        ViewState.denied,
        message:
            'Offline capture is off: prepare this phone for this workspace '
            'while online first (More → Offline Queue → Prepare for '
            'offline).',
      );
    }
    final selected = _customerId ?? customers.firstOrNull?.id;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
      children: [
        Semantics(
          header: true,
          child: Text(
            'New offline draft',
            style: theme.textTheme.headlineSmall,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          '$draftNotIssued. Saved on this phone without a connection; '
          'prices and taxes are checked when it is reviewed online.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 16),
        if (customers.isEmpty)
          Text(
            OfflineDraftProblem.noCustomers.message,
            style: theme.textTheme.bodyMedium,
          )
        else
          DropdownButtonFormField<int>(
            isExpanded: true,
            initialValue: selected,
            decoration: const InputDecoration(
              labelText: 'Customer',
              border: OutlineInputBorder(),
            ),
            items: [
              for (final c in customers)
                DropdownMenuItem(
                  value: c.id,
                  child: Text(c.walkIn ? '${c.name} (walk-in)' : c.name),
                ),
            ],
            onChanged: (id) => setState(() => _customerId = id),
          ),
        const SizedBox(height: 16),
        for (final (index, fields) in _lines.indexed) ...[
          Semantics(
            header: true,
            child: Text('Line ${index + 1}', style: theme.textTheme.titleSmall),
          ),
          const SizedBox(height: 4),
          TextField(
            controller: fields.description,
            decoration: InputDecoration(
              labelText: 'Description, line ${index + 1}',
              border: const OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: fields.quantity,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  decoration: InputDecoration(
                    labelText: 'Quantity, line ${index + 1}',
                    border: const OutlineInputBorder(),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: fields.unitPrice,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  decoration: InputDecoration(
                    labelText: 'Unit price, line ${index + 1}',
                    border: const OutlineInputBorder(),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
        ],
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(
            style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () => setState(() => _lines.add(_LineFields())),
            icon: const Icon(Icons.add),
            label: const Text('Add line'),
          ),
        ),
        const SizedBox(height: 16),
        FilledButton.icon(
          style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed: _saving ? null : () => _save(customers),
          icon: _saving
              ? const SizedBox.square(
                  dimension: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.save_outlined),
          label: Text(_saving ? 'Saving…' : 'Save offline draft'),
        ),
        if (_problem case final problem?)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Semantics(
              liveRegion: true,
              child: Text(
                problem.message,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            ),
          ),
      ],
    );
  }
}
