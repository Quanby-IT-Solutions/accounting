import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/accounting_audit/data/accounting_audit.dart';
import 'package:mobile/features/accounting_audit/presentation/accounting_audit_output.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The Audit Trail tab's route (RON-364, a tab since RON-416). An entry
/// opens at `<path>/<entry>`.
const accountingAuditPath = '/more/accounting-audit';

const _deniedMessage = 'Your account can’t view the audit trail.';

/// No automatic retry: a refused or failed read shows its state and Retry.
Duration? _noRetry(int retryCount, Object error) => null;

/// The entries loaded so far.
class AccountingAuditFeedState {
  const AccountingAuditFeedState({
    required this.rows,
    required this.nextOffset,
    required this.total,
    required this.truncated,
    this.loadingMore = false,
    this.moreFailed = false,
  });

  final List<AccountingAuditEntry> rows;

  /// What the server was read up to; not `rows.length`, because an entry
  /// repeated by a newer one above it is shown once.
  final int nextOffset;
  final int total;
  final bool truncated;
  final bool loadingMore;
  final bool moreFailed;

  bool get hasMore => nextOffset < total;

  AccountingAuditFeedState more({bool loading = false, bool failed = false}) =>
      AccountingAuditFeedState(
        rows: rows,
        nextOffset: nextOffset,
        total: total,
        truncated: truncated,
        loadingMore: loading,
        moreFailed: failed,
      );
}

/// The trail, fresh from the server and never cached; the server pages and
/// scopes it. A switch of workspace rebuilds it from nothing (P03).
class AccountingAuditFeed extends AsyncNotifier<AccountingAuditFeedState?> {
  Object _token = Object();

  @override
  Future<AccountingAuditFeedState?> build() async {
    _token = Object();
    final workspace = ref.watch(currentWorkspaceProvider);
    final range = ref.watch(accountingAuditDateFilterProvider);
    final repository = ref.watch(accountingAuditRepositoryProvider);
    final access = await ref.watch(accessProvider.future);
    if (workspace == null || access == null) return null;
    if (!access.can(Capability.accountingAuditView)) return null;
    if (!range.isValid) return null;
    final page = await repository.page(
      0,
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
    );
    return AccountingAuditFeedState(
      rows: page.rows,
      nextOffset: page.rows.length,
      total: page.total,
      truncated: page.truncated,
    );
  }

  Future<void> loadMore() async {
    final current = state.value;
    final range = ref.read(accountingAuditDateFilterProvider);
    if (current == null ||
        current.loadingMore ||
        !current.hasMore ||
        !range.isValid) {
      return;
    }
    final token = _token;
    state = AsyncData(current.more(loading: true));
    try {
      final page = await ref
          .read(accountingAuditRepositoryProvider)
          .page(
            current.nextOffset,
            dateFrom: range.dateFrom,
            dateTo: range.dateTo,
          );
      // Dropped when the list was rebuilt meanwhile (a switch, a refresh).
      if (!ref.mounted || !identical(token, _token)) return;
      final known = {for (final row in current.rows) row.key};
      final next = current.nextOffset + page.rows.length;
      state = AsyncData(
        AccountingAuditFeedState(
          rows: [
            ...current.rows,
            for (final row in page.rows)
              if (known.add(row.key)) row,
          ],
          nextOffset: next,
          // An empty page ends the list even if the total still says more.
          total: page.rows.isEmpty ? next : page.total,
          truncated: page.truncated,
        ),
      );
    } catch (_) {
      if (!ref.mounted || !identical(token, _token)) return;
      state = AsyncData(current.more(failed: true));
    }
  }
}

final accountingAuditFeedProvider =
    AsyncNotifierProvider.autoDispose<
      AccountingAuditFeed,
      AccountingAuditFeedState?
    >(AccountingAuditFeed.new, retry: _noRetry);

/// Opening the screen without `accounting.audit.view`: the server is still
/// asked, so it decides and audits; the app shows only denied (P15).
final accountingAuditDeniedProbeProvider = FutureProvider.autoDispose<void>((
  ref,
) async {
  if (ref.watch(currentWorkspaceProvider) == null) return;
  try {
    await ref.read(accountingAuditRepositoryProvider).page(0, limit: 1);
  } catch (_) {
    // Refused (403, audited by the server) or failed: denied either way.
  }
}, retry: _noRetry);

String _when(DateTime instant) => '${formatManilaInstant(instant)} (Manila)';

/// The company's general audit trail (RON-364, the web's Audit Trail page):
/// who did what to which record. Read-only.
class AccountingAuditScreen extends ConsumerWidget {
  const AccountingAuditScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.accountingAuditView)) {
      ref.watch(accountingAuditDeniedProbeProvider);
      return const StateView(ViewState.denied, message: _deniedMessage);
    }
    final theme = Theme.of(context);
    final range = ref.watch(accountingAuditDateFilterProvider);
    final feed = ref.watch(accountingAuditFeedProvider);
    return RefreshIndicator(
      color: BrandColors.accentInk(theme.colorScheme),
      onRefresh: () => ref.refresh(accountingAuditFeedProvider.future),
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Text(
            'Review accounting activity recorded by the system and read from '
            'source documents. Protected values are masked; times use '
            'Asia/Manila.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: AppSpacing.s12),
          _Outputs(
            access: access,
            hasEntries: feed.value?.rows.isNotEmpty ?? false,
            rangeError: range.rangeError,
          ),
          const SizedBox(height: AppSpacing.s12),
          _DateFilters(range: range),
          const SizedBox(height: AppSpacing.s12),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s4),
            child: Text(
              workspace.branchId == null
                  ? 'Every branch your account may review.'
                  : 'This branch only: ${workspace.branchName}.',
              style: AppTypography.helper(theme),
            ),
          ),
          const SizedBox(height: AppSpacing.s16),
          if (range.isValid)
            ...feed.when(
              skipLoadingOnRefresh: false,
              skipLoadingOnReload: false,
              loading: () => [const StateView(ViewState.loading)],
              error: (error, _) => [
                StateView(
                  viewStateForError(error),
                  message: viewStateForError(error) == ViewState.denied
                      ? _deniedMessage
                      : null,
                  onRetry: () => ref.invalidate(accountingAuditFeedProvider),
                ),
              ],
              data: (data) => data == null
                  ? [const StateView(ViewState.loading)]
                  : _entries(context, ref, data),
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s4,
              AppSpacing.s16,
              AppSpacing.s4,
              0,
            ),
            child: Text(
              'Recorded activity, newest first, with protected values masked. '
              'It can’t be changed here. Offline drafts and invoice numbers '
              'have their own Offline Audit Trail.',
              style: AppTypography.helper(theme),
            ),
          ),
        ],
      ),
    );
  }

  List<Widget> _entries(
    BuildContext context,
    WidgetRef ref,
    AccountingAuditFeedState data,
  ) {
    if (data.rows.isEmpty) {
      return const [
        AppEmptyState(
          kind: EmptyKind.noData,
          message: 'No activity has been recorded here yet.',
        ),
      ];
    }
    final notifier = ref.read(accountingAuditFeedProvider.notifier);
    final total = data.truncated ? 'latest ${data.total}' : '${data.total}';
    return [
      OfflineSectionTitle('Entries (${data.rows.length} of $total)'),
      GroupedListCard(children: [for (final row in data.rows) _EntryRow(row)]),
      ListFooter(
        state: data.loadingMore
            ? ListFooterState.loading
            : data.moreFailed
            ? ListFooterState.error
            : data.hasMore
            ? ListFooterState.hasMore
            : ListFooterState.end,
        endText: data.truncated
            ? 'The latest ${data.total} are shown. Older entries are kept on '
                  'the server.'
            : 'All ${data.rows.length} shown',
        onLoadMore: notifier.loadMore,
        onRetry: notifier.loadMore,
      ),
    ];
  }
}

/// Export CSV, Print and Save as PDF. They are POSTs, so a read-only
/// workspace shows them disabled with the reason.
class _DateFilters extends ConsumerStatefulWidget {
  const _DateFilters({required this.range});

  final AccountingAuditDateRange range;

  @override
  ConsumerState<_DateFilters> createState() => _DateFiltersState();
}

class _DateFiltersState extends ConsumerState<_DateFilters> {
  late final TextEditingController _from;
  late final TextEditingController _to;

  @override
  void initState() {
    super.initState();
    _from = TextEditingController(text: widget.range.from?.toIso() ?? '');
    _to = TextEditingController(text: widget.range.to?.toIso() ?? '');
  }

  @override
  void didUpdateWidget(covariant _DateFilters oldWidget) {
    super.didUpdateWidget(oldWidget);
    final nextFrom = widget.range.from?.toIso() ?? '';
    if (_from.text != nextFrom) _from.text = nextFrom;
    final nextTo = widget.range.to?.toIso() ?? '';
    if (_to.text != nextTo) _to.text = nextTo;
  }

  @override
  void dispose() {
    _from.dispose();
    _to.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final notifier = ref.read(accountingAuditDateFilterProvider.notifier);
    final range = widget.range;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: CalendarDateField(
                    label: 'From',
                    fieldKey: const ValueKey('audit-date-from'),
                    controller: _from,
                    clearable: true,
                    onChanged: (value) =>
                        notifier.setFrom(BusinessDate.tryParse(value.trim())),
                  ),
                ),
                const SizedBox(width: AppSpacing.s12),
                Expanded(
                  child: CalendarDateField(
                    label: 'To',
                    fieldKey: const ValueKey('audit-date-to'),
                    controller: _to,
                    clearable: true,
                    onChanged: (value) =>
                        notifier.setTo(BusinessDate.tryParse(value.trim())),
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.s8),
            // One row of quick ranges, scrolled sideways on a phone.
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                spacing: AppSpacing.s8,
                children: [
                  for (final preset in AccountingAuditDatePreset.values)
                    OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(48, 40),
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        textStyle: theme.textTheme.labelMedium,
                      ),
                      key: ValueKey('audit-preset-${preset.name}'),
                      onPressed: () => notifier.applyPreset(
                        preset,
                        ref.read(accountingAuditClockProvider)(),
                      ),
                      child: Text(preset.label),
                    ),
                  if (!range.isEmpty)
                    TextButton(
                      key: const ValueKey('audit-clear-dates'),
                      onPressed: notifier.clear,
                      child: const Text('Clear dates'),
                    ),
                ],
              ),
            ),
            if (range.rangeError case final message?) ...[
              const SizedBox(height: AppSpacing.s8),
              Semantics(
                liveRegion: true,
                child: Text(
                  message,
                  key: const ValueKey('audit-date-error'),
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: theme.colorScheme.error,
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _Outputs extends ConsumerWidget {
  const _Outputs({
    required this.access,
    required this.hasEntries,
    this.rangeError,
  });

  final Access access;
  final bool hasEntries;
  final String? rangeError;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final outputs = ref.watch(accountingAuditOutputsProvider);
    final availability = actionAvailability(
      access,
      Capability.accountingAuditExport,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    final reason = disabledReason(availability);
    final enabled =
        availability == ActionAvailability.enabled &&
        hasEntries &&
        rangeError == null &&
        outputs.busy == null;
    final busy = outputs.busy;
    final message = outputs.message;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Wrap(
          spacing: AppSpacing.s8,
          runSpacing: AppSpacing.s8,
          children: [
            for (final output in AccountingAuditOutput.values)
              OutlinedButton(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, 48),
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                ),
                onPressed: enabled
                    ? () => ref
                          .read(accountingAuditOutputsProvider.notifier)
                          .run(output)
                    : null,
                child: Text(output.label),
              ),
          ],
        ),
        if (reason != null) ...[
          const SizedBox(height: AppSpacing.s12),
          OfflineNote(reason, icon: Icons.lock_outline),
        ],
        if (busy != null) ...[
          const SizedBox(height: AppSpacing.s12),
          OfflineNote(busy.busyLabel, icon: Icons.hourglass_empty, live: true),
        ],
        if (message != null) ...[
          const SizedBox(height: AppSpacing.s12),
          OfflineNote(
            message,
            icon: Icons.error_outline,
            tone: OfflineTone.caution,
            live: true,
          ),
        ],
      ],
    );
  }
}

class _EntryRow extends StatelessWidget {
  const _EntryRow(this.entry);

  final AccountingAuditEntry entry;

  @override
  Widget build(BuildContext context) {
    final when = formatManilaInstant(entry.createdAt);
    final source = '${entry.moduleLabel} · ${entry.actionLabel}';
    // RON-416: every entry says its reference, as the web's column does.
    final reference = entry.reference;
    return EntityRowTile(
      wholeThirdLine: true,
      title: entry.activity,
      titleLines: 2,
      subtitle: '$source · ${entry.user}',
      thirdLine: 'Ref: ${reference ?? '—'} · $when',
      showChevron: true,
      semanticsLabel:
          '${entry.activity}, $source, by ${entry.user}, '
          '${reference == null ? 'no reference' : 'reference $reference'}, '
          '$when',
      onTap: () => context.go('$accountingAuditPath/${entry.routeId}'),
    );
  }
}

/// One entry: what happened, who did it and the values before and after. It
/// is read from the loaded list, so a workspace switch takes it away (P03).
class AccountingAuditEntryScreen extends ConsumerWidget {
  const AccountingAuditEntryScreen({super.key, required this.entryId});

  final String entryId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.accountingAuditView)) {
      ref.watch(accountingAuditDeniedProbeProvider);
      return const StateView(ViewState.denied, message: _deniedMessage);
    }
    final feed = ref.watch(accountingAuditFeedProvider);
    if (feed.hasError && !feed.isLoading) {
      final state = viewStateForError(feed.error);
      return StateView(
        state,
        message: state == ViewState.denied ? _deniedMessage : null,
        onRetry: () => ref.invalidate(accountingAuditFeedProvider),
      );
    }
    final data = feed.value;
    if (data == null) return const StateView(ViewState.loading);
    for (final entry in data.rows) {
      if (entry.routeId == entryId) return _EntryDetail(entry, access);
    }
    return const StateView(
      ViewState.empty,
      title: 'Entry not in the list',
      message: 'Go back to the Audit Trail and open it from there.',
    );
  }
}

class _EntryDetail extends StatelessWidget {
  const _EntryDetail(this.entry, this.access);

  final AccountingAuditEntry entry;
  final Access access;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final invoiceId = access.can(Capability.invoiceRegisterView)
        ? entry.sourceInvoiceId
        : null;
    final changes = entry.changes;
    return ActionFooterLayout(
      actions: [
        if (invoiceId != null)
          FilledButton.icon(
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(AppSizes.control),
            ),
            onPressed: () => context.push('/invoices/$invoiceId'),
            icon: const Icon(Icons.receipt_long_outlined),
            label: Text(
              entry.entityName == 'sales_invoice'
                  ? 'Open invoice'
                  : 'Open source invoice',
            ),
          ),
      ],
      builder: (context, inline) => ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Semantics(
            header: true,
            child: Text(
              entry.activity,
              style: AppTypography.sectionTitle(theme),
            ),
          ),
          const SizedBox(height: AppSpacing.s12),
          Wrap(
            spacing: AppSpacing.s8,
            runSpacing: AppSpacing.s8,
            children: [
              StatusPill(entry.actionLabel, tone: StatusTone.tag),
              StatusPill(entry.moduleLabel, tone: StatusTone.tag),
            ],
          ),
          const SizedBox(height: AppSpacing.s24),
          const OfflineSectionTitle('Entry'),
          OfflineFactsCard([
            ('Date and time', _when(entry.createdAt)),
            ('User', entry.user),
            (
              'Role',
              entry.userRole == null ? null : auditWords(entry.userRole!),
            ),
            ('Record', auditWords(entry.entityName)),
            ('Record ID', entry.entityId),
            ('Reference', entry.reference),
            ('Branch', entry.branchId == null ? null : '#${entry.branchId}'),
            (
              'Terminal',
              entry.terminalId == null ? null : '#${entry.terminalId}',
            ),
            ('IP address', entry.ipAddress),
            ('Device', entry.userAgent),
          ]),
          const SizedBox(height: AppSpacing.s24),
          const OfflineSectionTitle('Before and after'),
          if (changes.isEmpty)
            const OfflineNote('No field values were recorded for this entry.')
          else
            GroupedListCard(
              children: [for (final change in changes) _ChangeRow(change)],
            ),
          ...inline,
        ],
      ),
    );
  }
}

/// One field with its value before and after, under each other, so a long
/// value is never squeezed into a column.
class _ChangeRow extends StatelessWidget {
  const _ChangeRow(this.change);

  final AuditChange change;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            auditFieldLabel(change.field),
            style: AppTypography.rowTitle(theme),
          ),
          OfflineFact('Before', change.before),
          OfflineFact('After', change.after),
        ],
      ),
    );
  }
}
