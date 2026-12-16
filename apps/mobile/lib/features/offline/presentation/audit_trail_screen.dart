import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/offline/data/offline_audit_trail.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/identifier_text.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The screen's own route (Invoices → Offline Audit Trail, RON-360).
const auditTrailPath = '/more/audit-trail';

/// No automatic retry: a refused or failed read shows its state and Retry.
Duration? _noRetry(int retryCount, Object error) => null;

/// The clock "last 7 days" is taken from (tests move it).
final auditTrailClockProvider = Provider<DateTime Function()>(
  (ref) => DateTime.now,
);

/// The filters for the current workspace; a new workspace starts again from
/// the last 7 Manila days with no kind or search.
class AuditTrailFilterState extends Notifier<AuditTrailFilters> {
  @override
  AuditTrailFilters build() {
    ref.watch(currentWorkspaceProvider);
    final today = BusinessDate.todayInManila(
      ref.read(auditTrailClockProvider)(),
    );
    final start = BusinessDate.fromPicked(
      today.toUtcMidnight().subtract(const Duration(days: 6)),
    );
    return AuditTrailFilters(start, today);
  }

  /// Applies filters, or returns why they cannot be asked for (never sent).
  String? apply(AuditTrailFilters filters) {
    final error = filters.error;
    if (error == null) state = filters;
    return error;
  }
}

final auditTrailFilterStateProvider =
    NotifierProvider<AuditTrailFilterState, AuditTrailFilters>(
      AuditTrailFilterState.new,
    );

/// The rows loaded so far for the filters.
class AuditTrailFeedState {
  const AuditTrailFeedState({
    required this.rows,
    required this.total,
    this.loadingMore = false,
    this.moreFailed = false,
  });

  final List<AuditTrailRow> rows;
  final int total;
  final bool loadingMore;
  final bool moreFailed;

  bool get hasMore => rows.length < total;

  AuditTrailFeedState copyWith({bool? loadingMore, bool? moreFailed}) =>
      AuditTrailFeedState(
        rows: rows,
        total: total,
        loadingMore: loadingMore ?? this.loadingMore,
        moreFailed: moreFailed ?? this.moreFailed,
      );
}

/// The trail for the filters, fresh from the server and never cached; the
/// server pages it. A switch of workspace or filters rebuilds from nothing
/// (P03).
class AuditTrailFeed extends AsyncNotifier<AuditTrailFeedState?> {
  @override
  Future<AuditTrailFeedState?> build() async {
    final workspace = ref.watch(currentWorkspaceProvider);
    final access = await ref.watch(accessProvider.future);
    if (workspace == null || access == null) return null;
    if (!access.can(Capability.auditTrailView)) return null;
    final filters = ref.watch(auditTrailFilterStateProvider);
    final page = await ref
        .read(offlineAuditTrailRepositoryProvider)
        .page(filters, 0);
    return AuditTrailFeedState(rows: page.rows, total: page.total);
  }

  Future<void> loadMore() async {
    final current = state.value;
    if (current == null || current.loadingMore || !current.hasMore) return;
    final filters = ref.read(auditTrailFilterStateProvider);
    state = AsyncData(current.copyWith(loadingMore: true, moreFailed: false));
    try {
      final page = await ref
          .read(offlineAuditTrailRepositoryProvider)
          .page(filters, current.rows.length);
      // Dropped when the workspace or the filters changed meanwhile.
      if (!ref.mounted || ref.read(auditTrailFilterStateProvider) != filters) {
        return;
      }
      final known = {for (final row in current.rows) row.id};
      state = AsyncData(
        AuditTrailFeedState(
          rows: [
            ...current.rows,
            for (final row in page.rows)
              if (!known.contains(row.id)) row,
          ],
          total: page.total,
        ),
      );
    } catch (_) {
      if (!ref.mounted) return;
      state = AsyncData(current.copyWith(loadingMore: false, moreFailed: true));
    }
  }
}

final auditTrailFeedProvider =
    AsyncNotifierProvider.autoDispose<AuditTrailFeed, AuditTrailFeedState?>(
      AuditTrailFeed.new,
      retry: _noRetry,
    );

/// Opening the screen without `audit.trail.view`: the server is still
/// asked, so it decides and audits; the app shows only denied.
final auditTrailDeniedProbeProvider = FutureProvider.autoDispose<void>((
  ref,
) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return;
  final filters = ref.read(auditTrailFilterStateProvider);
  try {
    await ref.read(offlineAuditTrailRepositoryProvider).page(filters, 0);
  } catch (_) {
    // Refused (403, audited by the server) or failed: denied either way.
  }
}, retry: _noRetry);

String _when(DateTime instant) => '${formatManilaInstant(instant)} (Manila)';

/// The administrator-only offline and numbering audit trail (RON-360).
/// Read-only: it has no void, retire, release or edit action.
class AuditTrailScreen extends ConsumerStatefulWidget {
  const AuditTrailScreen({super.key});

  @override
  ConsumerState<AuditTrailScreen> createState() => _AuditTrailScreenState();
}

class _AuditTrailScreenState extends ConsumerState<AuditTrailScreen> {
  final _search = TextEditingController();
  String? _filterError;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _pickPeriod(AuditTrailFilters current) async {
    final today = BusinessDate.todayInManila(
      ref.read(auditTrailClockProvider)(),
    );
    final picked = await showDateRangePicker(
      context: context,
      initialEntryMode: DatePickerEntryMode.calendar,
      firstDate: DateTime.utc(2000),
      lastDate: today.toUtcMidnight(),
      initialDateRange: DateTimeRange(
        start: current.from.toUtcMidnight(),
        end: current.to.toUtcMidnight(),
      ),
      helpText: 'Period (Philippine dates)',
      saveText: 'Apply',
      confirmText: 'Apply',
    );
    if (picked == null || !mounted) return;
    applyFilters(
      current.copyWith(
        from: BusinessDate.fromPicked(picked.start),
        to: BusinessDate.fromPicked(picked.end),
      ),
    );
  }

  /// Applies filters, or shows why they cannot be asked for.
  @visibleForTesting
  void applyFilters(AuditTrailFilters filters) {
    setState(() {
      _filterError = ref
          .read(auditTrailFilterStateProvider.notifier)
          .apply(filters);
    });
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.auditTrailView)) {
      ref.watch(auditTrailDeniedProbeProvider);
      return const StateView(
        ViewState.denied,
        message: 'Your account can’t view the audit trail.',
      );
    }
    final theme = Theme.of(context);
    final filters = ref.watch(auditTrailFilterStateProvider);
    final feed = ref.watch(auditTrailFeedProvider);
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    final periodText = '${filters.from.label} – ${filters.to.label}';

    final kindField = DropdownButtonFormField<AuditTrailKind?>(
      key: ValueKey(filters.kind),
      initialValue: filters.kind,
      isExpanded: true,
      decoration: const InputDecoration(labelText: 'Activity'),
      items: [
        const DropdownMenuItem<AuditTrailKind?>(
          value: null,
          child: Text('All activity'),
        ),
        for (final kind in AuditTrailKind.values)
          DropdownMenuItem<AuditTrailKind?>(
            value: kind,
            child: Text(kind.label, overflow: TextOverflow.ellipsis),
          ),
      ],
      onChanged: (kind) => applyFilters(
        kind == null
            ? filters.copyWith(clearKind: true)
            : filters.copyWith(kind: kind),
      ),
    );
    final searchField = TextField(
      controller: _search,
      decoration: const InputDecoration(labelText: 'Reference contains'),
      textInputAction: TextInputAction.search,
      onSubmitted: (value) => applyFilters(filters.copyWith(search: value)),
    );
    final applyButton = OutlinedButton(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(48, AppSizes.control),
      ),
      onPressed: () => applyFilters(filters.copyWith(search: _search.text)),
      child: const Text('Apply filter'),
    );

    return RefreshIndicator(
      color: BrandColors.accentInk(theme.colorScheme),
      onRefresh: () => ref.refresh(auditTrailFeedProvider.future),
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Material(
            color: AppSurfaces.cardFill(theme.colorScheme),
            shape: AppSurfaces.cardShape(theme.colorScheme),
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  OfflinePeriodField(
                    label: 'Period (Philippine dates)',
                    semanticsName: 'Period',
                    value: periodText,
                    errorText: _filterError,
                    onTap: () => _pickPeriod(filters),
                  ),
                  const SizedBox(height: AppSpacing.s12),
                  kindField,
                  const SizedBox(height: AppSpacing.s12),
                  if (large) ...[
                    searchField,
                    const SizedBox(height: AppSpacing.s8),
                    applyButton,
                  ] else
                    Row(
                      children: [
                        Expanded(child: searchField),
                        const SizedBox(width: AppSpacing.s8),
                        applyButton,
                      ],
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.s12),
          OfflineNote(
            access.facts.concreteBranch
                ? 'This branch only, as the server scopes it.'
                : 'Company-wide: every branch.',
            icon: Icons.account_tree_outlined,
          ),
          const SizedBox(height: AppSpacing.s24),
          ...feed.when(
            skipLoadingOnRefresh: false,
            skipLoadingOnReload: false,
            loading: () => [const StateView(ViewState.loading)],
            error: (error, _) => [
              StateView(
                viewStateForError(error),
                message: viewStateForError(error) == ViewState.denied
                    ? 'Your account can’t view the audit trail.'
                    : null,
                onRetry: () => ref.invalidate(auditTrailFeedProvider),
              ),
            ],
            data: (data) {
              if (data == null) return [const StateView(ViewState.loading)];
              if (data.rows.isEmpty) {
                return [
                  const AppEmptyState(
                    kind: EmptyKind.noData,
                    message: 'No audit trail entries match these filters.',
                  ),
                ];
              }
              return [
                OfflineSectionTitle(
                  'Entries (${data.rows.length} of ${data.total})',
                ),
                GroupedListCard(
                  children: [for (final row in data.rows) _AuditRow(row)],
                ),
                ListFooter(
                  state: data.loadingMore
                      ? ListFooterState.loading
                      : data.moreFailed
                      ? ListFooterState.error
                      : data.hasMore
                      ? ListFooterState.hasMore
                      : ListFooterState.end,
                  endText: 'All ${data.total} shown',
                  onLoadMore: () =>
                      ref.read(auditTrailFeedProvider.notifier).loadMore(),
                  onRetry: () =>
                      ref.read(auditTrailFeedProvider.notifier).loadMore(),
                ),
              ];
            },
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s4,
              AppSpacing.s16,
              AppSpacing.s4,
              0,
            ),
            child: Text(
              'Read-only history. Numbers are shown exactly as the server '
              'recorded them. Nothing here voids, retires, releases or '
              'edits a number. Device time is the phone’s own clock and is '
              'not verified.',
              style: AppTypography.helper(theme),
            ),
          ),
        ],
      ),
    );
  }
}

/// One entry as a flat row: what happened, the reference or the number
/// change with its reason, then server time, device time and who did it.
class _AuditRow extends StatelessWidget {
  const _AuditRow(this.row);

  final AuditTrailRow row;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final change = row.numberChangeText;
    final reason = row.isNumberChange
        ? numberChangeReasonWords(row.reason)
        : row.reason;
    final deviceTime = row.deviceTime;
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(row.label, style: AppTypography.rowTitle(theme)),
          if (row.reference != null) ...[
            const SizedBox(height: AppSpacing.s4),
            Semantics(
              container: true,
              label: 'Reference, ${row.reference}',
              excludeSemantics: true,
              child: IdentifierText(
                row.reference!,
                style: AppTypography.moneyRow(theme),
              ),
            ),
          ],
          if (change != null) ...[
            const SizedBox(height: AppSpacing.s4),
            Semantics(
              container: true,
              label: 'Number changed from ${row.oldNumber} to ${row.newNumber}',
              excludeSemantics: true,
              child: IdentifierText(
                change,
                style: AppTypography.rowTitle(theme),
              ),
            ),
          ],
          if (reason != null && reason.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.s4),
            Text(reason, style: AppTypography.helper(theme)),
          ],
          const SizedBox(height: AppSpacing.s8),
          OfflineFact('Server time', _when(row.occurredAt)),
          if (deviceTime != null)
            OfflineFact('Device time (unverified)', _when(deviceTime)),
          OfflineFact('By', row.actorName),
          if (row.branchId != null) OfflineFact('Branch', '#${row.branchId}'),
        ],
      ),
    );
  }
}
