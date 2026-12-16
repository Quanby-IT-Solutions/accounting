import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/data_download_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/data/saved_records.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/offline/presentation/offline_tour.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// RON-335: browse the saved records, download a copy, refresh them and clear
/// this device.
const savedRecordsPath = '/more/offline-queue/records';

/// Rows shown at once, as on the web.
const savedRowsShown = 200;

/// The current workspace's saved copies.
final savedCopiesProvider = FutureProvider.autoDispose<List<SavedCopy>>((
  ref,
) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = ref.watch(accessProvider).value;
  if (workspace == null || access == null) return const [];
  return ref
      .read(savedRecordsProvider)
      .list(CacheContext.of(workspace), access);
});

const _refreshNeedsConnection =
    'Connect and sign in before refreshing saved data.';

/// The first of these a row has names it.
const _titleKeys = [
  'referenceNo',
  'formNumber',
  'manualSerial',
  'provisionalNumber',
  'invoiceNo',
  'name',
  'customerName',
  'description',
  'brandName',
  'legalName',
  'code',
  'terminalCode',
  'deviceId',
];

class SavedRecordsScreen extends ConsumerStatefulWidget {
  const SavedRecordsScreen({super.key});

  @override
  ConsumerState<SavedRecordsScreen> createState() => _SavedRecordsScreenState();
}

class _SavedRecordsScreenState extends ConsumerState<SavedRecordsScreen> {
  final _search = TextEditingController();
  String? _selected;
  bool _busy = false;
  String? _message;

  @override
  void initState() {
    super.initState();
    // Nothing saved yet and a connection: save now, as the web does on a
    // connected visit.
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted || connectionMonitor.value == false) return;
      try {
        await ref.read(accessProvider.future);
        final copies = await ref.read(savedCopiesProvider.future);
        if (mounted && copies.isEmpty) await _refresh();
      } catch (_) {
        // The screen shows what is saved.
      }
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    final workspace = ref.read(currentWorkspaceProvider);
    final access = ref.read(accessProvider).value;
    if (_busy || workspace == null || access == null) return;
    if (connectionMonitor.value == false) {
      setState(() => _message = _refreshNeedsConnection);
      return;
    }
    setState(() {
      _busy = true;
      _message = null;
    });
    String? message;
    try {
      final unavailable = await ref
          .read(savedRecordsProvider)
          .refresh(workspace, access);
      if (unavailable > 0) {
        message =
            '$unavailable data source(s) could not be refreshed. Saved times '
            'show which data is older.';
      }
    } catch (_) {
      message = 'The saved copies could not be refreshed. Try again.';
    }
    if (!mounted) return;
    ref.invalidate(savedCopiesProvider);
    setState(() {
      _busy = false;
      _message = message;
    });
  }

  Future<void> _download(SavedCopy copy) async {
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    final platform = ref.read(jsonSharePlatformProvider);
    final directory = ref.read(csvExportDirectoryProvider);
    final name = savedCopyFileName(copy.dataset);
    File? file;
    try {
      file = File('${(await directory(workspace)).path}/$name');
      await file.writeAsString(savedCopyJson(copy), flush: true);
      // A switch meanwhile: nothing of the other workspace is shared (P03).
      if (mounted && ref.read(currentWorkspaceProvider) == workspace) {
        await platform.share(file, name);
      }
    } catch (_) {
      if (mounted) {
        setState(() => _message = 'The copy couldn’t be downloaded.');
      }
    } finally {
      try {
        if (file != null && file.existsSync()) await file.delete();
      } catch (_) {}
    }
  }

  /// The web's "Clear this device". Unsynced work is never removed without
  /// being counted and confirmed twice.
  Future<void> _clear() async {
    final workspace = ref.read(currentWorkspaceProvider);
    if (_busy || workspace == null) return;
    if (ref.read(offlineSyncProvider).running ||
        ref.read(queuedWriteSyncProvider)) {
      setState(() => _message = 'Wait for the sync to finish, then try again.');
      return;
    }
    final userId = workspace.userId;
    final env = cacheEnvironment;
    final queuedStore = ref.read(queuedWriteStoreProvider);
    final int waiting;
    try {
      waiting =
          await ref
              .read(workspaceCacheStoreProvider)
              .unsyncedDrafts(env, userId) +
          await queuedStore.count(env, userId);
    } catch (_) {
      // Unknown is not "none": nothing is removed.
      if (mounted) {
        setState(
          () => _message =
              'This phone’s drafts couldn’t be counted, so nothing was '
              'removed.',
        );
      }
      return;
    }
    if (!mounted) return;
    final keep = await _askClear(waiting);
    if (keep == null || !mounted) return;
    // Asked again: a sync may have started while the question was open.
    if (ref.read(offlineSyncProvider).running ||
        ref.read(queuedWriteSyncProvider)) {
      setState(() => _message = 'Wait for the sync to finish, then try again.');
      return;
    }
    setState(() {
      _busy = true;
      _message = null;
    });
    String message;
    try {
      final purge = ref.read(workspacePurgeProvider);
      // RON-344: invoices issued on the phone and not yet synced are never
      // removed, whatever was chosen.
      final issued = await ref
          .read(workspaceCacheStoreProvider)
          .unsyncedIssued(env, userId);
      if (keep) {
        await purge.purgeUserKeepingDrafts(userId, env: env);
      } else {
        await purge.purgeUser(userId, env: env);
        await queuedStore.clear(env, userId);
      }
      await ref.read(offlineSessionStoreProvider).clear();
      message = issued > 0
          ? 'Saved copies were removed. Invoices issued on this phone are '
                'still here until they reach the server.'
          : keep && waiting > 0
          ? 'Saved copies were removed. Your unsynced drafts are still on '
                'this phone.'
          : 'This phone’s saved workspace was removed.';
    } catch (_) {
      message = 'This phone could not be cleared. Try again.';
    }
    if (!mounted) return;
    ref
      ..invalidate(savedCopiesProvider)
      ..invalidate(offlineDraftsProvider)
      ..invalidate(offlineLeaseProvider)
      ..invalidate(offlineCustomersProvider)
      ..invalidate(offlineItemsProvider)
      ..invalidate(offlineBranchesProvider)
      ..invalidate(queuedWritesProvider);
    setState(() {
      _busy = false;
      _selected = null;
      _search.clear();
      _message = message;
    });
  }

  /// `true` keeps unsynced work (or there is none), `false` removes it too,
  /// `null` cancels.
  Future<bool?> _askClear(int waiting) async {
    if (waiting == 0) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          scrollable: true,
          title: const Text('Clear this device?'),
          content: const Text(
            'Remove this phone’s saved workspace: saved records, saved '
            'documents and the offline preparation. Nothing on the server '
            'changes.',
          ),
          actions: [
            TextButton(
              autofocus: true,
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text('Clear'),
            ),
          ],
        ),
      );
      return ok == true ? true : null;
    }
    final noun = waiting == 1 ? '1 change' : '$waiting changes';
    final choice = await showDialog<bool>(
      context: context,
      builder: (context) {
        const tall = Size.fromHeight(AppSizes.controlSmall);
        return AlertDialog(
          scrollable: true,
          title: Text('$noun not synced'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Unsynced drafts and changes are only on this phone. Download '
                'them first if you may need them. The download holds this '
                'workspace’s drafts only.',
              ),
              const SizedBox(height: AppSpacing.s16),
              OutlinedButton(
                style: OutlinedButton.styleFrom(minimumSize: tall),
                onPressed: () => downloadUnsyncedDrafts(context, ref),
                child: const Text('Download unsynced drafts'),
              ),
              const SizedBox(height: AppSpacing.s8),
              FilledButton(
                autofocus: true,
                style: FilledButton.styleFrom(minimumSize: tall),
                onPressed: () => Navigator.of(context).pop(true),
                child: const Text('Clear, keep unsynced'),
              ),
              const SizedBox(height: AppSpacing.s8),
              TextButton(
                style: TextButton.styleFrom(
                  minimumSize: tall,
                  foregroundColor: Theme.of(context).colorScheme.error,
                ),
                onPressed: () => Navigator.of(context).pop(false),
                child: const Text('Remove everything…'),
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
    if (choice != false || !mounted) return choice;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) {
        final scheme = Theme.of(context).colorScheme;
        return AlertDialog(
          scrollable: true,
          title: Text('Discard $noun?'),
          content: const Text(
            'They never reached the server and can’t be recovered.',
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
              child: const Text('Discard and clear'),
            ),
          ],
        );
      },
    );
    return confirmed == true ? false : null;
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    final queue = shellDestinations.firstWhere((d) => d.id == 'offline-queue');
    if (!queue.visible(access)) return const StateView(ViewState.denied);
    // Another workspace starts from its own views (P03).
    ref.listen(currentWorkspaceProvider, (_, _) {
      _selected = null;
      _search.clear();
      _message = null;
    });
    final theme = Theme.of(context);
    final saved = ref.watch(savedCopiesProvider);
    final copies = saved.value ?? const <SavedCopy>[];
    final copy =
        copies.where((c) => c.dataset.id == _selected).firstOrNull ??
        copies.firstOrNull;
    final query = _search.text.trim().toLowerCase();
    final all = copy == null
        ? const <Map<String, Object?>>[]
        : rowsOfCopy(copy);
    final found = query.isEmpty
        ? all
        : all
              .where((r) => jsonEncode(r).toLowerCase().contains(query))
              .toList();
    final shown = found.take(savedRowsShown).toList();
    final columns = savedColumns(all);
    final totals = copy == null ? null : savedTotals(copy);
    const size = Size(48, AppSizes.controlSmall);

    final header = <Widget>[
      ShellHeading(
        child: Semantics(
          header: true,
          child: Text('Saved records', style: theme.textTheme.headlineSmall),
        ),
      ),
      const Text(
        'Copies saved on this phone. Open the live screens for current '
        'records.',
      ),
      const SizedBox(height: AppSpacing.s12),
      Wrap(
        spacing: AppSpacing.s8,
        runSpacing: AppSpacing.s8,
        children: [
          FilledButton.icon(
            style: FilledButton.styleFrom(minimumSize: size),
            onPressed: _busy ? null : _refresh,
            icon: const Icon(Icons.refresh),
            label: Text(_busy ? 'Working…' : 'Refresh saved copies'),
          ),
          TextButton.icon(
            style: TextButton.styleFrom(minimumSize: size),
            onPressed: () => showOfflineTour(context),
            icon: const Icon(Icons.help_outline),
            label: const Text('Take offline tour'),
          ),
        ],
      ),
      if (_message case final message?) ...[
        const SizedBox(height: AppSpacing.s8),
        Semantics(liveRegion: true, child: Text(message)),
      ],
      const SizedBox(height: AppSpacing.s16),
      if (saved.isLoading)
        const LinearProgressIndicator()
      else if (copy == null)
        const Text('No saved records on this device yet.')
      else ...[
        DropdownButtonFormField<String>(
          key: ValueKey('${copy.dataset.id}|${copies.length}'),
          initialValue: copy.dataset.id,
          isExpanded: true,
          decoration: const InputDecoration(
            labelText: 'Saved records view',
            border: OutlineInputBorder(),
          ),
          items: [
            for (final c in copies)
              DropdownMenuItem(
                value: c.dataset.id,
                child: Text(c.dataset.label),
              ),
          ],
          onChanged: (value) => setState(() {
            _selected = value;
            _search.clear();
          }),
        ),
        const SizedBox(height: AppSpacing.s12),
        TextField(
          controller: _search,
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(
            labelText: 'Search saved records',
            prefixIcon: Icon(Icons.search),
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        Text(
          'Saved ${formatManilaInstant(copy.savedAt)}, Philippine time · '
          'Read-only copy',
          style: AppTypography.helper(theme),
        ),
        if (copy.dataset.monthly)
          Text(
            'Period: ${_monthOf(copy.savedAt)}',
            style: AppTypography.helper(theme),
          ),
        Text(
          '${found.length} record${found.length == 1 ? '' : 's'}'
          '${found.length > savedRowsShown ? ' · Showing the first $savedRowsShown; use search or download the copy.' : ''}',
          style: AppTypography.helper(theme),
        ),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(
            style: TextButton.styleFrom(minimumSize: size),
            onPressed: () => _download(copy),
            icon: const Icon(Icons.download_outlined),
            label: const Text('Download copy'),
          ),
        ),
        // The server's totals of the saved report, never added up here.
        if (totals != null && query.isEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('Totals', style: theme.textTheme.titleSmall),
                  for (final MapEntry(:key, :value) in totals.entries)
                    // `count` is a number of records, not an amount.
                    FactRow(savedLabel(key), savedValue(key, value)),
                ],
              ),
            ),
          ),
      ],
    ];

    final footer = <Widget>[
      const SizedBox(height: AppSpacing.s24),
      Text(
        'Saved copies may be out of date. Download unsynced drafts before '
        'clearing this device.',
        style: AppTypography.helper(theme),
      ),
      Align(
        alignment: AlignmentDirectional.centerStart,
        child: TextButton.icon(
          style: TextButton.styleFrom(
            minimumSize: size,
            foregroundColor: theme.colorScheme.error,
          ),
          onPressed: _busy ? null : _clear,
          icon: const Icon(Icons.delete_outline),
          label: const Text('Clear this device'),
        ),
      ),
    ];

    return ListView.builder(
      padding: AppLayout.scrollPadding(
        context,
        const EdgeInsets.all(AppSpacing.s16),
      ),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      itemCount: header.length + shown.length + footer.length,
      itemBuilder: (context, index) {
        if (index < header.length) return header[index];
        final row = index - header.length;
        if (row < shown.length) {
          return _SavedRow(
            key: ValueKey('${copy!.dataset.id}|$query|$row'),
            row: shown[row],
            columns: columns,
          );
        }
        return footer[row - shown.length];
      },
    );
  }
}

/// `Dec 1, 2026 to Dec 15, 2026`: what a monthly view saved on [savedAt] holds.
String _monthOf(DateTime savedAt) {
  final day = BusinessDate.todayInManila(savedAt);
  return '${day.startOfMonth.label} to ${day.label}';
}

/// One saved record: what names it, the web's table columns, and on request
/// everything else it holds, each as a label and its value.
class _SavedRow extends StatelessWidget {
  const _SavedRow({super.key, required this.row, required this.columns});

  final Map<String, Object?> row;
  final List<String> columns;

  static String? _text(Object? value) {
    if (value == null || value is Map || value is List) return null;
    final text = '$value'.trim();
    return text.isEmpty ? null : text;
  }

  static bool _empty(Object? value) =>
      value == null ||
      value == '' ||
      value is Map && value.isEmpty ||
      value is List && value.isEmpty;

  /// Nested values under their own headings, a few levels deep.
  static List<Widget> _facts(
    ThemeData theme,
    Iterable<MapEntry<Object?, Object?>> entries, [
    int depth = 0,
  ]) {
    final widgets = <Widget>[];
    for (final entry in entries) {
      final key = '${entry.key}';
      final value = entry.value;
      if (_empty(value)) continue;
      final label = savedLabel(key);
      final nested = value is Map
          ? [(label, value)]
          : value is List && value.any((v) => v is Map || v is List)
          ? [
              for (final (i, item) in value.indexed)
                ('$label ${i + 1}', item is Map ? item : {'value': item}),
            ]
          : null;
      if (nested == null) {
        widgets.add(
          FactRow(
            label,
            value is List
                ? value.map((v) => savedValue(key, v)).join(', ')
                : savedValue(key, value),
          ),
        );
        continue;
      }
      if (depth >= 3) continue;
      for (final (heading, map) in nested) {
        widgets
          ..add(
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s8),
              child: Text(heading, style: theme.textTheme.titleSmall),
            ),
          )
          ..addAll(_facts(theme, map.entries, depth + 1));
      }
    }
    return widgets;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final titleKey = _titleKeys.where((k) => _text(row[k]) != null).firstOrNull;
    final title = titleKey == null ? 'Record' : _text(row[titleKey])!;
    final facts = [
      for (final column in columns)
        if (column != titleKey)
          FactRow(savedLabel(column), savedValue(column, row[column])),
    ];
    final more = _facts(
      theme,
      row.entries.where((e) => e.key != titleKey && !columns.contains(e.key)),
    );
    final summary = facts.isEmpty
        ? null
        : Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: facts,
          );
    return Card(
      margin: const EdgeInsets.only(top: AppSpacing.s8),
      clipBehavior: Clip.antiAlias,
      child: more.isEmpty
          ? ListTile(title: Text(title), subtitle: summary)
          : ExpansionTile(
              title: Text(title),
              subtitle: summary,
              childrenPadding: const EdgeInsets.all(AppSpacing.s16),
              expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
              children: more,
            ),
    );
  }
}
