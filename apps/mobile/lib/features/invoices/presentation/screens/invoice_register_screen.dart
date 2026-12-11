import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_readiness_panel.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/delivery/presentation/buyer_link_action.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/lists/scroll_to_top_button.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// An action a register row may offer. Only issued electronic invoices ever
/// offer any (AC3); each still needs its key and arrives with its ticket.
class RowAction {
  const RowAction(this.label, this.capability, this.ticket, this.icon);

  final String label;
  final String capability;
  final String ticket;
  final IconData icon;
}

const _issuedElectronicActions = [
  RowAction(
    'Request credit memo',
    Capability.creditMemoRequest,
    'CRD-2',
    Icons.assignment_return_outlined,
  ),
  RowAction(
    'Share buyer link',
    Capability.invoiceDeliverySend,
    'DLV-1',
    Icons.link,
  ),
  RowAction(
    'Email to buyer',
    Capability.invoiceDeliverySend,
    'DLV-2',
    Icons.email_outlined,
  ),
];

/// The actions [row] shows for [access]: none for a draft, historical or
/// paper row, or a void or cancelled one; for an issued electronic invoice,
/// those whose key is not missing outright.
List<(RowAction, ActionAvailability)> registerRowActions(
  RegisterRow row,
  Access access, {
  RevalidationState revalidation = RevalidationState.idle,
}) => [
  if (row.isIssuedElectronic)
    for (final action in _issuedElectronicActions)
      if (actionAvailability(
            access,
            action.capability,
            revalidation: revalidation,
          )
          case final availability
          when availability != ActionAvailability.hidden)
        (action, availability),
];

/// The invoice register (INV-1, M06): the workspace's invoices from the
/// server, newest first, page by page, with status, date, source and search
/// filters applied by the server.
class InvoiceRegisterScreen extends ConsumerStatefulWidget {
  const InvoiceRegisterScreen({super.key});

  @override
  ConsumerState<InvoiceRegisterScreen> createState() =>
      _InvoiceRegisterScreenState();
}

class _InvoiceRegisterScreenState extends ConsumerState<InvoiceRegisterScreen> {
  final _search = TextEditingController();
  // Not kept in PageStorage, so a list rebuilt after a new query starts
  // at the top instead of restoring the old offset.
  final _scroll = ScrollController(keepScrollOffset: false);
  Timer? _debounce;

  /// The filters whose first page already auto-loaded the next one.
  RegisterFilters? _filledFor;

  @override
  void initState() {
    super.initState();
    // Starts from the filters' search, so a search set elsewhere (DLV-3's
    // invoice number fallback) shows in the box.
    _search.text = ref.read(invoiceRegisterFiltersProvider).search;
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    _scroll.dispose();
    super.dispose();
  }

  InvoiceRegisterFilters get _filters =>
      ref.read(invoiceRegisterFiltersProvider.notifier);

  RegisterFilters get _current => ref.read(invoiceRegisterFiltersProvider);

  Future<void> _pickPeriod() async {
    final today = BusinessDate.todayInManila(
      ref.read(dashboardClockProvider)(),
    );
    final current = _current;
    final picked = await showDateRangePicker(
      context: context,
      initialEntryMode: DatePickerEntryMode.input,
      firstDate: DateTime.utc(2000),
      lastDate: today.toUtcMidnight(),
      initialDateRange: current.from == null || current.to == null
          ? null
          : DateTimeRange(
              start: current.from!.toUtcMidnight(),
              end: current.to!.toUtcMidnight(),
            ),
      helpText: 'Invoice dates (Philippine dates)',
      saveText: 'Apply',
      confirmText: 'Apply',
    );
    if (picked == null || !mounted) return;
    _setFilters(
      _current.copyWith(
        from: () => BusinessDate.fromPicked(picked.start),
        to: () => BusinessDate.fromPicked(picked.end),
      ),
    );
  }

  bool _onScroll(ScrollNotification notification) {
    if (notification.metrics.axis == Axis.vertical &&
        notification.metrics.extentAfter < 400) {
      ref.read(invoiceRegisterProvider.notifier).loadMore();
    }
    return false;
  }

  /// Search after a 400 ms pause, as well as on submit. Never re-sends the
  /// same search (each set is a new server query).
  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 400), () {
      if (!mounted) return;
      final search = value.trim();
      if (search != _current.search) {
        _filters.set(_current.copyWith(search: search));
        _toTop();
      }
    });
  }

  void _submitSearch(String value) {
    _debounce?.cancel();
    final search = value.trim();
    if (search != _current.search) {
      _filters.set(_current.copyWith(search: search));
    }
    _toTop();
  }

  /// Asks to scroll back to the top once the list for the new query is
  /// built (a new query can swap the list for the loading view).
  void _toTop() => _topPending = true;

  bool _topPending = false;

  void _applyPendingTop() {
    if (!_topPending) return;
    WidgetsBinding.instance.addPostFrameCallback((_) => _stepTop());
  }

  /// Jumps to the top after the frame. When the rows above the viewport
  /// were not built (the list was scrolled down), the sliver answers a
  /// jump to 0 by moving the offset back by the height of the child it
  /// inserts above, one child per layout. So the jump repeats on the next
  /// frames until the offset stays 0.
  void _stepTop() {
    if (!mounted || !_topPending) return;
    if (!_scroll.hasClients) {
      if (_topTries++ > 200) {
        _topPending = false;
        _topTries = 0;
        return;
      }
      WidgetsBinding.instance.addPostFrameCallback((_) => _stepTop());
      WidgetsBinding.instance.scheduleFrame();
      return;
    }
    if (_scroll.offset == 0) {
      _topPending = false;
      _topTries = 0;
      return;
    }
    if (_topTries++ > 200) {
      _topPending = false;
      _topTries = 0;
      return;
    }
    _scroll.jumpTo(0);
    WidgetsBinding.instance.addPostFrameCallback((_) => _stepTop());
    WidgetsBinding.instance.scheduleFrame();
  }

  int _topTries = 0;

  /// Applies a filter change (Status, Source, dates or clearing) together
  /// with the search text currently in the box, so a search typed within
  /// the 400 ms pause is not lost. Cancels that pause.
  void _setFilters(RegisterFilters filters) {
    _debounce?.cancel();
    _filters.set(filters.copyWith(search: _search.text.trim()));
    _toTop();
  }

  /// Clears the search box and every filter.
  void _clearFilters() {
    _search.clear();
    _setFilters(const RegisterFilters());
  }

  Future<void> _pickStatus() async {
    final picked = await showListFilterSheet<ReportStatus>(
      context,
      title: 'Status',
      selected: _current.status,
      options: [
        (null, 'All statuses'),
        for (final status in ReportStatus.values) (status, status.label),
      ],
    );
    if (picked == null || !mounted) return;
    _setFilters(_current.copyWith(status: () => picked.value));
  }

  Future<void> _pickSource() async {
    final picked = await showListFilterSheet<InvoiceSource>(
      context,
      title: 'Source',
      selected: _current.source,
      options: [
        (null, 'All sources'),
        for (final source in InvoiceSource.values) (source, source.label),
      ],
    );
    if (picked == null || !mounted) return;
    _setFilters(_current.copyWith(source: () => picked.value));
  }

  /// When the first page does not fill the screen and more may exist, the
  /// next page loads once by itself (scrolling cannot trigger it).
  void _fillViewport(RegisterState state, RegisterFilters filters) {
    if (!state.hasMore || state.loadingMore || state.moreError != null) return;
    if (identical(_filledFor, filters)) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scroll.hasClients) return;
      if (identical(_filledFor, filters)) return;
      if (_scroll.position.maxScrollExtent <= 0) {
        _filledFor = filters;
        ref.read(invoiceRegisterProvider.notifier).loadMore();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.invoiceRegisterView)) {
      // The server is asked anyway, so it decides and audits (AC5).
      ref.watch(invoiceRegisterDeniedProbeProvider);
      return const StateView(ViewState.denied);
    }
    final filters = ref.watch(invoiceRegisterFiltersProvider);
    _applyPendingTop();
    final register = ref.watch(invoiceRegisterProvider);
    final cached = ref.watch(cachedRegisterPageProvider).value;
    final theme = Theme.of(context);

    // Scrolls with the rows; the search and filters stay pinned above.
    final header = <Widget>[
      Semantics(
        header: true,
        child: Text('Invoices', style: theme.textTheme.headlineSmall),
      ),
      DestinationActions(
        shellDestinations.firstWhere((d) => d.id == 'invoices'),
      ),
      // DLV-3: scan a printed invoice's QR.
      Align(
        alignment: AlignmentDirectional.centerStart,
        child: OutlinedButton.icon(
          style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed: () => context.push('/invoices/scan'),
          icon: const Icon(Icons.qr_code_scanner),
          label: const Text('Scan invoice QR'),
        ),
      ),
      // What setup is missing before issuing (WSP-3), for everyone who sees
      // the register: read-only users get the read-only view (G08).
      const SetupReadinessPanel(),
      const SizedBox(height: 12),
    ];

    // What stands in for the rows.
    final error = register.hasError && !register.isLoading
        ? register.error
        : null;
    final errorState = error == null ? null : viewStateForError(error);
    List<RegisterRow>? rows;
    Widget? notice;
    Widget pinned(Widget body, {String? count}) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _Filters(
          filters: filters,
          search: _search,
          countText: count,
          onPickPeriod: _pickPeriod,
          onPickStatus: _pickStatus,
          onPickSource: _pickSource,
          onSearchChanged: _onSearchChanged,
          onSubmitSearch: _submitSearch,
          onChanged: _setFilters,
          onClear: _clearFilters,
        ),
        Expanded(child: body),
      ],
    );
    Widget plain(Widget state) => pinned(
      ListView(
        controller: _scroll,
        padding: const EdgeInsets.all(16),
        children: [...header, state],
      ),
    );
    if (errorState == ViewState.denied || error is RegisterNotGranted) {
      // Refused: nothing from a cache either (AC4, AC5).
      return plain(const StateView(ViewState.denied));
    } else if (error != null) {
      if (cached != null && errorState == ViewState.offline) {
        rows = cached.rows;
        notice = _Notice(
          'You’re offline. Showing the first page saved '
          '${formatManilaInstant(cached.savedAt)}, Philippine time.',
          onRetry: () => ref.invalidate(invoiceRegisterProvider),
        );
      } else {
        return plain(
          StateView(
            errorState ?? ViewState.failed,
            onRetry: () => ref.invalidate(invoiceRegisterProvider),
          ),
        );
      }
    } else if (register.isLoading && !register.hasValue) {
      if (cached == null) return plain(const StateView(ViewState.loading));
      rows = cached.rows;
      notice = const _Notice(
        'Showing the saved first page while it refreshes.',
      );
    }
    final state = register.value;
    rows ??= state?.rows ?? const [];
    final live = notice == null && state != null;

    if (rows.isEmpty && live) {
      return pinned(
        RefreshIndicator(
          onRefresh: () => ref.refresh(invoiceRegisterProvider.future),
          child: ListView(
            controller: _scroll,
            padding: const EdgeInsets.all(16),
            children: [
              ...header,
              StateView(
                ViewState.empty,
                message: filters.isDefault
                    ? 'There are no invoices in this workspace yet.'
                    : 'No invoices match these filters.',
              ),
              if (!filters.isDefault)
                Center(
                  child: TextButton(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: _clearFilters,
                    child: const Text('Clear filters'),
                  ),
                ),
            ],
          ),
        ),
      );
    }

    final shown = rows;
    if (live) _fillViewport(state, filters);
    // The server sends no total: never claim one (spec, Copy).
    final count = live
        ? state.hasMore
              ? 'Showing ${countNoun(shown.length, 'invoice')}'
              : 'Showing all ${countNoun(shown.length, 'invoice')}'
        : null;
    final footer = live
        ? ListFooter(
            state: state.loadingMore
                ? ListFooterState.loading
                : state.moreError != null
                ? ListFooterState.error
                : state.hasMore
                ? ListFooterState.hasMore
                : ListFooterState.end,
            endText: 'End of the list.',
            onLoadMore: () =>
                ref.read(invoiceRegisterProvider.notifier).loadMore(),
            onRetry: () =>
                ref.read(invoiceRegisterProvider.notifier).loadMore(),
          )
        : const SizedBox(height: 24);
    return pinned(
      count: count,
      ScrollToTopButton.overlay(
        controller: _scroll,
        list: NotificationListener<ScrollNotification>(
          onNotification: live ? _onScroll : null,
          child: RefreshIndicator(
            onRefresh: () {
              _filledFor = null;
              return ref.refresh(invoiceRegisterProvider.future);
            },
            child: ListView.builder(
              controller: _scroll,
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: const EdgeInsets.all(16),
              itemCount:
                  header.length + (notice == null ? 0 : 1) + shown.length + 1,
              itemBuilder: (context, index) {
                if (index < header.length) return header[index];
                index -= header.length;
                if (notice != null) {
                  if (index == 0) return notice;
                  index -= 1;
                }
                if (index < shown.length) {
                  return _RowTile(
                    row: shown[index],
                    access: access,
                    stale: !live,
                  );
                }
                return footer;
              },
            ),
          ),
        ),
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  const _Notice(this.text, {this.onRetry});

  final String text;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    liveRegion: true,
    child: Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
        child: Row(
          children: [
            Expanded(child: Text(text)),
            if (onRetry != null)
              TextButton(onPressed: onRetry, child: const Text('Retry')),
          ],
        ),
      ),
    ),
  );
}

/// The pinned search and filter chips (list UX spec, section 3.1). Unset
/// chips read just "Status", "Source" and "Dates"; the date chip keeps the
/// label `Invoice dates, <period>. Change`.
class _Filters extends StatelessWidget {
  const _Filters({
    required this.filters,
    required this.search,
    required this.countText,
    required this.onPickPeriod,
    required this.onPickStatus,
    required this.onPickSource,
    required this.onSearchChanged,
    required this.onSubmitSearch,
    required this.onChanged,
    required this.onClear,
  });

  final RegisterFilters filters;
  final TextEditingController search;
  final String? countText;
  final VoidCallback onPickPeriod;
  final VoidCallback onPickStatus;
  final VoidCallback onPickSource;
  final ValueChanged<String> onSearchChanged;
  final ValueChanged<String> onSubmitSearch;
  final ValueChanged<RegisterFilters> onChanged;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    final dated = filters.from != null && filters.to != null;
    final period = dated
        ? '${filters.from!.label} – ${filters.to!.label}'
        : 'Any date';
    return ListFilterBar(
      search: TextField(
        controller: search,
        decoration: InputDecoration(
          labelText: 'Search',
          hintText: 'Invoice number or buyer',
          suffixIcon: IconButton(
            tooltip: 'Search',
            icon: const Icon(Icons.search),
            onPressed: () => onSubmitSearch(search.text),
          ),
        ),
        inputFormatters: [LengthLimitingTextInputFormatter(100)],
        textInputAction: TextInputAction.search,
        onChanged: onSearchChanged,
        onSubmitted: onSubmitSearch,
      ),
      filters: [
        ListFilterChip(
          label: 'Status',
          value: filters.status?.label,
          onTap: onPickStatus,
        ),
        ListFilterChip(
          label: 'Source',
          value: filters.source?.label,
          onTap: onPickSource,
        ),
        ListFilterChip(
          label: 'Dates',
          value: dated ? period : null,
          semanticsLabel: 'Invoice dates, $period. Change',
          onTap: onPickPeriod,
        ),
      ],
      onClearFilters: filters.isDefault && search.text.isEmpty
          ? null
          : onClear,
      countText: countText,
    );
  }
}

class _RowTile extends ConsumerWidget {
  const _RowTile({
    required this.row,
    required this.access,
    required this.stale,
  });

  final RegisterRow row;
  final Access access;

  /// From the saved first page, not a live answer: no actions.
  final bool stale;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final workspace = ref.watch(currentWorkspaceProvider);
    final branches = workspace?.branchId == null
        ? ref.watch(dashboardBranchesProvider).value
        : null;
    final branch = workspace?.branchId != null
        ? workspace!.branchName
        : branches?.where((b) => b.id == row.branchId).firstOrNull?.label;
    final actions = stale
        ? const <(RowAction, ActionAvailability)>[]
        : registerRowActions(
            row,
            access,
            revalidation: ref.watch(resumeRevalidationProvider),
          );
    final date = row.date?.label ?? 'No date';
    final summary = [
      'Invoice ${row.number}',
      date,
      row.buyer ?? 'No buyer name',
      ?branch,
      row.source.label,
      row.statusLabel,
      'Total ${formatMoney(row.total)}',
      'Balance ${formatMoney(row.balance)}',
    ].join(', ');
    return Card(
      child: Semantics(
        container: true,
        button: true,
        label: summary,
        excludeSemantics: true,
        onTap: () => context.go('/invoices/${row.id}', extra: row.buyer),
        child: InkWell(
          onTap: () => context.go('/invoices/${row.id}', extra: row.buyer),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 8, 12),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 8,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(
                            row.number,
                            style: theme.textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          _Chip(row.source.label),
                          _Chip(row.statusLabel),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '$date · ${row.buyer ?? 'No buyer name'}',
                        style: theme.textTheme.bodyMedium,
                      ),
                      if (branch != null)
                        Text(branch, style: theme.textTheme.bodySmall),
                      const SizedBox(height: 4),
                      Wrap(
                        spacing: 16,
                        children: [
                          Text('Total ${formatMoney(row.total)}'),
                          Text(
                            'Balance ${formatMoney(row.balance)}',
                            style: theme.textTheme.bodyMedium?.copyWith(
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                if (actions.isNotEmpty)
                  PopupMenuButton<RowAction>(
                    tooltip: 'Actions for invoice ${row.number}',
                    itemBuilder: (context) => [
                      for (final (action, availability) in actions)
                        PopupMenuItem(
                          enabled: availability == ActionAvailability.enabled,
                          value: action,
                          child: ListTile(
                            leading: Icon(action.icon),
                            title: Text(action.label),
                            subtitle: Text(
                              disabledReason(availability) ??
                                  switch (action.ticket) {
                                    'DLV-1' =>
                                      'Creates a link that expires in 7 days.',
                                    'CRD-2' =>
                                      'For a returned or repriced line.',
                                    _ => 'Arrives with ${action.ticket}.',
                                  },
                            ),
                          ),
                        ),
                    ],
                    onSelected: (action) => action.ticket == 'CRD-2'
                        // CRD-2: the request form for this invoice.
                        ? context.push(
                            '/credit-memos/invoices/${row.id}/request',
                          )
                        : action.ticket == 'DLV-1'
                        // DLV-1: the same flow as the invoice's button.
                        ? createAndShowBuyerLink(
                            context,
                            ref,
                            row.id,
                            messageOnFailure: true,
                          )
                        : ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              behavior: SnackBarBehavior.floating,
                              content: Text(
                                '${action.label} arrives with ${action.ticket}.',
                              ),
                            ),
                          ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip(this.label);

  final String label;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        border: Border.all(color: theme.colorScheme.outline),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        child: Text(label, style: theme.textTheme.labelMedium),
      ),
    );
  }
}
