import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/invoices/data/invoice_number.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/features/offline/presentation/waiting_to_sync.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_readiness_panel.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/delivery/presentation/buyer_link_action.dart';
import 'package:mobile/features/delivery/presentation/delivery_history_sheet.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/identifier_text.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';
import 'package:mobile/shared/widgets/lists/filter_bottom_sheet.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/lists/scroll_to_top_button.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';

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
    'New credit memo',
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

/// RON-331: the web's per-row QR (view only). Not one of the [RowAction]s
/// above: it only shows a share that already exists.
const _viewBuyerQr = RowAction(
  'Buyer QR code',
  Capability.invoiceRegisterView,
  'QR',
  Icons.qr_code_2,
);

/// The server's rule for sharing with a buyer, as `canShareWithBuyer`.
bool _shareable(RegisterRow row) =>
    row.source == InvoiceSource.electronic &&
    const {'posted', 'paid', 'partially_paid'}.contains(row.status) &&
    row.paymentStatus != 'unconfirmed';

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
  final _filterFocus = FocusNode();

  /// RON-331: the web's "Show additional columns", for the phone row: the
  /// document type, transaction number and balance. On, as the row has
  /// always shown them.
  bool _details = true;

  /// The filters whose first page already auto-loaded the next one.
  RegisterFilters? _filledFor;

  @override
  void initState() {
    super.initState();
    // Starts from the filters' search, so a search set elsewhere (DLV-3's
    // invoice number fallback) shows in the box.
    _search.text = ref.read(invoiceRegisterFiltersProvider).search;
  }

  bool _linkRead = false;

  /// INV-16: `/invoices?status=incomplete_drafts` (or `submitted`), the
  /// web's review link, opens the register with that filter. Read once.
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_linkRead) return;
    _linkRead = true;
    final uri = GoRouter.maybeOf(
      context,
    )?.routerDelegate.currentConfiguration.uri;
    final wire = uri?.queryParameters['status'];
    // RON-458: the dashboard's "View all" drafts link, the web's plain draft
    // filter.
    if (wire == ReportStatus.draft.wire) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          _setFilters(const RegisterFilters(status: ReportStatus.draft));
        }
      });
      return;
    }
    final view = RegisterView.fromWire(wire);
    if (view == null || _current.view == view) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        _setFilters(_current.copyWith(view: () => view, status: () => null));
      }
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    _filterFocus.dispose();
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
      initialEntryMode: DatePickerEntryMode.calendar,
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

  /// Status and Source from one sheet; Apply asks the server once.
  Future<void> _openFilters() async {
    final picked = await showFilterBottomSheet(
      context,
      sections: _sections(_current),
    );
    if (!mounted) return;
    _filterFocus.requestFocus();
    if (picked == null) return;
    // INV-16: a status, or one of the web's review filters.
    final choice = picked['status'];
    final status = choice is ReportStatus ? choice : null;
    final view = choice is RegisterView ? choice : null;
    final source = picked['source'] as InvoiceSource?;
    if (status == _current.status &&
        view == _current.view &&
        source == _current.source) {
      return;
    }
    _setFilters(
      _current.copyWith(
        status: () => status,
        view: () => view,
        source: () => source,
      ),
    );
  }

  /// Whether "New invoice" can be used now, by the rule its button has
  /// everywhere ([DestinationActions]): the key, the resume check, setup
  /// readiness and a live offline lease.
  ActionAvailability _createAvailability(Access access) {
    final action = _invoices.actions.first;
    return withOfflineCapture(
      ref,
      action.route,
      actionAvailability(
        access,
        action.capability,
        revalidation: ref.watch(resumeRevalidationProvider),
        readiness: access.can(action.capability)
            ? watchIssueReadiness(ref, access)
            : IssueReadiness.notApplicable,
      ),
    );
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
    // Watched before any early return, so a filter set from a link while
    // access loads is kept (RON-458).
    final filters = ref.watch(invoiceRegisterFiltersProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.invoiceRegisterView)) {
      // The server is asked anyway, so it decides and audits (AC5).
      ref.watch(invoiceRegisterDeniedProbeProvider);
      return const StateView(ViewState.denied);
    }
    // RON-380: a search set elsewhere while this list is open shows in the
    // box. One typed here is already there.
    ref.listen(invoiceRegisterFiltersProvider.select((f) => f.search), (
      _,
      search,
    ) {
      if (search != _search.text.trim()) _search.text = search;
    });
    // RON-417: a draft that just synced leaves "Waiting to sync", so the
    // server's list is read again to show it, once for the run.
    ref.listen(offlineSyncProvider, (previous, next) {
      if (previous?.running == true &&
          !next.running &&
          (next.lastRun?.synced ?? 0) > 0) {
        ref.read(invoiceRegisterProvider.notifier).refreshInPlace();
      }
    });
    _applyPendingTop();
    final register = ref.watch(invoiceRegisterProvider);
    final cached = ref.watch(cachedRegisterPageProvider).value;

    // Scrolls with the rows; the search and filters stay pinned above.
    // The title is the shell's AppScreenTitle (UI/UX phase 0, C3).
    // Dates, filter chips and the count scroll away; only search stays
    // pinned (UX-008).
    List<Widget> filterRows(String? count) => [
      _FilterRows(
        filters: filters,
        search: _search,
        countText: count,
        onPickPeriod: _pickPeriod,
        onChanged: _setFilters,
        onClear: _clearFilters,
        details: _details,
        onDetails: (value) => setState(() => _details = value),
      ),
    ];
    // RON-377: a ready "New invoice" is the round + over the list. One that
    // can't be used stays in the page, where it can say why.
    final create = _createAvailability(access) == ActionAvailability.enabled;
    final header = <Widget>[
      if (!create) DestinationActions(_invoices),
      // What setup is missing before issuing (WSP-3), for everyone who sees
      // the register: read-only users get the read-only view (G08).
      const SetupReadinessPanel(),
      // RON-417: this phone's own drafts, apart from the server's rows.
      const WaitingToSyncGroup(),
      const SizedBox(height: 12),
    ];

    // What stands in for the rows.
    final error = register.hasError && !register.isLoading
        ? register.error
        : null;
    final errorState = error == null ? null : viewStateForError(error);
    List<RegisterRow>? rows;
    Widget? notice;
    final padding = _padding(context, create: create);
    Widget pinned(Widget body) => Stack(
      fit: StackFit.expand,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _Filters(
              filters: filters,
              search: _search,
              onOpenFilters: _openFilters,
              filterFocus: _filterFocus,
              onSearchChanged: _onSearchChanged,
              onSubmitSearch: _submitSearch,
            ),
            Expanded(child: body),
          ],
        ),
        if (create)
          PositionedDirectional(
            end: AppSpacing.s16,
            bottom: MediaQuery.paddingOf(context).bottom + AppSpacing.s16,
            child: const HiddenWithKeyboard(child: _NewInvoiceButton()),
          ),
      ],
    );
    Widget plain(Widget state) => pinned(
      ListView(
        controller: _scroll,
        padding: padding,
        children: [...header, ...filterRows(null), state],
      ),
    );
    if (errorState == ViewState.denied || error is RegisterNotGranted) {
      // Refused: nothing from a cache either (AC4, AC5).
      return plain(const AppErrorState(ViewState.denied));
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
          AppErrorState(
            errorState ?? ViewState.failed,
            onRetry: () => ref.invalidate(invoiceRegisterProvider),
          ),
        );
      }
    } else if (register.isLoading && !register.hasValue) {
      if (cached == null) return plain(const AppLoadingSkeleton());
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
          color: BrandColors.accentInk(Theme.of(context).colorScheme),
          onRefresh: () => ref.refresh(invoiceRegisterProvider.future),
          child: ListView(
            controller: _scroll,
            padding: padding,
            children: [
              ...header,
              ...filterRows(null),
              if (filters.isDefault)
                const AppEmptyState(
                  kind: EmptyKind.noData,
                  message: 'There are no invoices in this workspace yet.',
                )
              else
                AppEmptyState(
                  kind: EmptyKind.noMatch,
                  message: 'No invoices match these filters.',
                  onClearFilters: _clearFilters,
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
    final top = [...header, ...filterRows(count)];
    return pinned(
      ScrollToTopButton.overlay(
        controller: _scroll,
        above: create ? _NewInvoiceButton.size + AppSpacing.s12 : 0,
        list: NotificationListener<ScrollNotification>(
          onNotification: live ? _onScroll : null,
          child: RefreshIndicator(
            color: BrandColors.accentInk(Theme.of(context).colorScheme),
            onRefresh: () {
              _filledFor = null;
              return ref.refresh(invoiceRegisterProvider.future);
            },
            child: ListView.builder(
              controller: _scroll,
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: padding,
              itemCount:
                  top.length + (notice == null ? 0 : 1) + shown.length + 1,
              itemBuilder: (context, index) {
                if (index < top.length) return top[index];
                index -= top.length;
                if (notice != null) {
                  if (index == 0) return notice;
                  index -= 1;
                }
                if (index < shown.length) {
                  // UIUX-P5: the rows are one hairline group, built lazily.
                  return _RowTile(
                    row: shown[index],
                    access: access,
                    stale: !live,
                    details: _details,
                    first: index == 0,
                    last: index == shown.length - 1,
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
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    // A neutral callout: saved rows are information, not an error.
    return Semantics(
      container: true,
      liveRegion: true,
      child: Container(
        margin: const EdgeInsets.only(bottom: AppSpacing.s12),
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.s12,
          AppSpacing.s8,
          AppSpacing.s8,
          AppSpacing.s8,
        ),
        decoration: BoxDecoration(
          color: colors.surfaceContainer,
          borderRadius: AppRadii.mediumRadius,
        ),
        child: Row(
          children: [
            ExcludeSemantics(
              child: Icon(
                onRetry == null
                    ? Icons.history_outlined
                    : Icons.cloud_off_outlined,
                size: 20,
                color: colors.onSurfaceVariant,
              ),
            ),
            const SizedBox(width: AppSpacing.s12),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: AppSpacing.s8),
                child: Text(text, style: theme.textTheme.bodyMedium),
              ),
            ),
            if (onRetry != null)
              TextButton(
                style: TextButton.styleFrom(
                  minimumSize: const Size(48, 48),
                  foregroundColor: BrandColors.accentInk(colors),
                  shape: const StadiumBorder(),
                ),
                onPressed: onRetry,
                child: const Text('Retry'),
              ),
          ],
        ),
      ),
    );
  }
}

final _invoices = shellDestinations.firstWhere((d) => d.id == 'invoices');

/// [create]: room for the + under the last row.
EdgeInsets _padding(BuildContext context, {required bool create}) =>
    EdgeInsets.fromLTRB(
      16,
      8,
      16,
      AppLayout.clearance(context) + (create ? _NewInvoiceButton.size : 0),
    );

/// The round "+" that starts an invoice (RON-377), within thumb reach over
/// the list. Shown only while a new invoice can be started.
class _NewInvoiceButton extends StatelessWidget {
  const _NewInvoiceButton();

  static const double size = 56;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final action = _invoices.actions.first;
    return FloatingActionButton(
      heroTag: null,
      tooltip: action.label,
      elevation: 2,
      highlightElevation: 2,
      backgroundColor: colors.primary,
      foregroundColor: colors.onPrimary,
      shape: const CircleBorder(),
      onPressed: () => context.push(action.route!),
      child: Icon(action.icon),
    );
  }
}

/// The register's quick filters (RON-377): the web's own (RON-418: every
/// issued invoice is Posted, so payment is not a filter). No counts: the
/// server sends none.
enum _Quick {
  all('All'),
  posted('Posted'),
  draft('Draft'),
  incompleteDrafts('Incomplete drafts');

  const _Quick(this.label);
  final String label;

  /// The one [filters] shows, or null for a status only the sheet offers.
  static _Quick? of(RegisterFilters filters) =>
      switch ((filters.view, filters.status)) {
        (null, null) => all,
        (RegisterView.submitted, _) => posted,
        (RegisterView.incompleteDrafts, _) => incompleteDrafts,
        (null, ReportStatus.draft) => draft,
        _ => null,
      };

  RegisterFilters apply(RegisterFilters filters) => filters.copyWith(
    view: () => switch (this) {
      posted => RegisterView.submitted,
      incompleteDrafts => RegisterView.incompleteDrafts,
      _ => null,
    },
    status: () => this == draft ? ReportStatus.draft : null,
  );
}

List<FilterSheetSection<Object?>> _sections(RegisterFilters filters) => [
  FilterSheetSection<Object?>(
    id: 'status',
    title: 'Status',
    selected: filters.view ?? filters.status,
    options: [
      (null, 'All statuses'),
      // The web's status filter, in its order (INV-16, RON-418).
      (RegisterView.submitted, RegisterView.submitted.label),
      (ReportStatus.draft, ReportStatus.draft.label),
      (RegisterView.incompleteDrafts, RegisterView.incompleteDrafts.label),
      (ReportStatus.voided, ReportStatus.voided.label),
      (ReportStatus.refunded, ReportStatus.refunded.label),
    ],
  ),
  FilterSheetSection<Object?>(
    id: 'source',
    title: 'Source',
    selected: filters.source,
    options: [
      (null, 'All sources'),
      for (final source in InvoiceSource.values) (source, source.label),
    ],
  ),
];

/// The pinned search and filter button (spec 2.3).
class _Filters extends StatelessWidget {
  const _Filters({
    required this.filters,
    required this.search,
    required this.onOpenFilters,
    required this.filterFocus,
    required this.onSearchChanged,
    required this.onSubmitSearch,
  });

  final RegisterFilters filters;
  final TextEditingController search;
  final VoidCallback onOpenFilters;
  final FocusNode filterFocus;
  final ValueChanged<String> onSearchChanged;
  final ValueChanged<String> onSubmitSearch;

  @override
  Widget build(BuildContext context) => ListFilterBar(
    search: ListSearchField(
      controller: search,
      labelText: 'Search',
      hintText: 'Invoice number or buyer',
      maxLength: 100,
      onChanged: onSearchChanged,
      onSubmitted: onSubmitSearch,
      onCleared: () => onSubmitSearch(''),
    ),
    onOpenFilters: onOpenFilters,
    activeFilterCount: activeFilterCount(_sections(filters)),
    filterButtonFocusNode: filterFocus,
  );
}

/// The date chip, active filter chips and count, which scroll with the
/// rows. The date chip keeps the label `Invoice dates, <period>. Change`.
class _FilterRows extends StatelessWidget {
  const _FilterRows({
    required this.filters,
    required this.search,
    required this.countText,
    required this.onPickPeriod,
    required this.onChanged,
    required this.onClear,
    required this.details,
    required this.onDetails,
  });

  final RegisterFilters filters;
  final TextEditingController search;
  final String? countText;
  final VoidCallback onPickPeriod;
  final ValueChanged<RegisterFilters> onChanged;
  final VoidCallback onClear;
  final bool details;
  final ValueChanged<bool> onDetails;

  @override
  Widget build(BuildContext context) {
    final dated = filters.from != null && filters.to != null;
    final period = dated
        ? '${filters.from!.label} – ${filters.to!.label}'
        : 'Any date';
    final theme = Theme.of(context);
    final quick = _Quick.of(filters);
    final clear = !filters.isDefault || search.text.isNotEmpty
        ? TextButton(
            style: ListFilterBar.clearFiltersStyle(theme),
            onPressed: onClear,
            child: const Text('Clear filters'),
          )
        : null;
    // "Dec 1 – 15, 2026 · Showing all 38 invoices".
    final summary = [
      if (dated) filters.from!.rangeLabelTo(filters.to!),
      ?countText,
    ].join(' · ');
    final count = summary.isEmpty
        ? null
        : Semantics(
            liveRegion: true,
            container: true,
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.s4),
              child: Text(summary, style: AppTypography.helper(theme)),
            ),
          );
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          QuickFilterRow<_Quick>(
            options: [for (final q in _Quick.values) (q, q.label)],
            selected: quick,
            onSelected: (value) => onChanged(value.apply(filters)),
          ),
          // UIUX-P5: the date and the set filters share one line while
          // they fit, and wrap (never scroll away) when they don't.
          Wrap(
            spacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              ListFilterChip(
                label: 'Dates',
                value: dated ? period : null,
                // RON-377: the line under the chips says the period.
                showValue: false,
                semanticsLabel: 'Invoice dates, $period. Change',
                onTap: onPickPeriod,
              ),
              // A quick chip already says the status it stands for.
              if (filters.view case final view? when quick == null)
                ActiveFilterChip(
                  label: 'Status: ${view.label}',
                  onRemove: () => onChanged(filters.copyWith(view: () => null)),
                ),
              if (filters.status case final status? when quick == null)
                ActiveFilterChip(
                  label: 'Status: ${status.label}',
                  onRemove: () =>
                      onChanged(filters.copyWith(status: () => null)),
                ),
              if (filters.source case final source?)
                ActiveFilterChip(
                  label: 'Source: ${source.label}',
                  onRemove: () =>
                      onChanged(filters.copyWith(source: () => null)),
                ),
              FilterChip(
                label: const Text('Additional details'),
                selected: details,
                onSelected: onDetails,
                materialTapTargetSize: MaterialTapTargetSize.padded,
              ),
            ],
          ),
          // The period and the count, with the way out of the filters at the
          // end of the line; under it at large text.
          if (count != null || clear != null)
            if (MediaQuery.textScalerOf(context).scale(1) > 1.3)
              Wrap(
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [?count, ?clear],
              )
            else
              Row(
                children: [
                  Expanded(child: count ?? const SizedBox.shrink()),
                  ?clear,
                ],
              ),
        ],
      ),
    );
  }
}

/// One invoice of the register (UIUX-P5): a flat row of the list's one
/// hairline group. The buyer leads with the total at the right edge of
/// the same line; under it the number on a line of its own, then the
/// date and branch on one muted line, then the status and source pills
/// with the balance at the right. The menu is centred on the right edge.
class _RowTile extends ConsumerWidget {
  const _RowTile({
    required this.row,
    required this.access,
    required this.stale,
    required this.first,
    required this.last,
    required this.details,
  });

  /// RON-331: whether the type, transaction number and balance show.
  final bool details;

  final RegisterRow row;
  final Access access;

  /// From the saved first page, not a live answer: no actions.
  final bool stale;

  /// The first and last rows carry the group's rounded ends.
  final bool first;
  final bool last;

  /// What the 48 dp menu button takes from the row's last line.
  static const double _menuSlot = 44;

  static bool _walkIn(String? buyer) =>
      buyer == null || buyer.trim().toLowerCase().startsWith('walk-in');

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final workspace = ref.watch(currentWorkspaceProvider);
    final branches = workspace?.branchId == null
        ? ref.watch(dashboardBranchesProvider).value
        : null;
    final branch = workspace?.branchId != null
        ? workspace!.branchName
        : branches?.where((b) => b.id == row.branchId).firstOrNull?.label;
    final revalidation = ref.watch(resumeRevalidationProvider);
    final actions = stale
        ? const <(RowAction, ActionAvailability)>[]
        : registerRowActions(row, access, revalidation: revalidation);
    final date = row.date?.label ?? 'No date';
    final buyer = row.buyer ?? noBuyerName;
    final summary = [
      'Invoice ${row.reference}',
      date,
      buyer,
      ?branch,
      row.source.label,
      row.statusLabel,
      ?row.creditLabel,
      'Total ${formatMoney(row.total)}',
      if (row.creditedAmount case final credited?)
        'Credited ${formatMoney(credited)}',
      if (details) 'Balance ${formatMoney(row.balance)}',
    ].join(', ');
    // RON-331: live badges are buttons under the row, opening that
    // channel's history; saved rows only name them.
    final deliveryEntries = row.deliveryEntries;
    final badgeButtons = !stale && deliveryEntries.isNotEmpty;
    // RON-315: read after the sentence.
    final more = [
      if (details && row.documentLabel.isNotEmpty) row.documentLabel,
      if (row.itemDescription.isNotEmpty) 'Items ${row.itemDescription}',
      if (details && row.transactionNo.isNotEmpty)
        'Transaction ${row.transactionNo}',
      if (!badgeButtons)
        for (final entry in deliveryEntries) entry.caption,
    ].join(', ');
    void open() => context.go('/invoices/${row.id}', extra: row.buyer);
    // RON-382: the invoice open beside the list, on a wide window.
    final selected = isOpenBeside(context, '/invoices/${row.id}');

    // Large text: everything stacks and the avatar goes.
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final helper = AppTypography.helper(theme);
    final name = Text(
      buyer,
      maxLines: stacked ? 3 : 2,
      overflow: TextOverflow.ellipsis,
      style: AppTypography.rowTitle(theme),
    );
    final amountEdge = stacked
        ? AlignmentDirectional.centerStart
        : AlignmentDirectional.centerEnd;
    final invoiceTotal = AmountText(
      row.total,
      prefix: 'Total ',
      alignment: amountEdge,
    );
    // RON-408: what posted credit memos credited, under the total.
    final total = row.creditedAmount == null
        ? invoiceTotal
        : Column(
            crossAxisAlignment: stacked
                ? CrossAxisAlignment.start
                : CrossAxisAlignment.end,
            mainAxisSize: MainAxisSize.min,
            children: [
              invoiceTotal,
              AmountText(
                row.creditedAmount!,
                prefix: 'Credited ',
                style: helper,
                centsScale: 1,
                alignment: amountEdge,
              ),
            ],
          );
    // The number has a line of its own and is never cut short or broken
    // in the middle (UX-002): it is scaled down when the row is narrow.
    final number = IdentifierText(
      invoiceNumberLine(id: row.id, number: row.number),
      style: helper.copyWith(
        fontSize: 14,
        color: colors.onSurface,
        fontWeight: FontWeight.w700,
      ),
    );
    // The date and the branch: one muted line.
    final meta = Text(
      [date, ?branch].join(' · '),
      maxLines: stacked ? 2 : 1,
      overflow: TextOverflow.ellipsis,
      style: helper,
    );
    // RON-315: what is on the invoice, then its type and transaction number.
    final items = row.itemDescription.isEmpty
        ? null
        : Text(
            row.itemDescription,
            maxLines: stacked ? 3 : 1,
            overflow: TextOverflow.ellipsis,
            style: helper,
          );
    final kindLine = !details || row.documentLabel.isEmpty
        ? null
        : Text(
            row.documentLabel,
            maxLines: stacked ? 3 : 1,
            overflow: TextOverflow.ellipsis,
            style: helper,
          );
    // RON-460: a long transaction or OFFLINE number stays on one line.
    final transactionLine = !details || row.transactionNo.isEmpty
        ? null
        : IdentifierText(row.transactionNo, style: helper);
    final delivery = [
      if (!badgeButtons)
        for (final badge in deliveryEntries)
          StatusPill(badge.caption, tone: StatusTone.tag),
    ];
    final status = [
      StatusPill(row.statusLabel),
      if (row.creditLabel case final credit?)
        StatusPill(credit, tone: StatusTone.tag),
      if (row.salesChannelLabel case final channel?)
        StatusPill(channel, tone: StatusTone.tag),
    ];
    final source = StatusPill(row.source.label, tone: StatusTone.tag);
    final balance = !details
        ? const SizedBox.shrink()
        : Text(
            'Balance ${formatMoney(row.balance)}',
            style: helper.copyWith(
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          );
    final viewQr = !stale && _shareable(row);
    final hasMenu = actions.isNotEmpty || viewQr;
    // The menu sits at the row's right edge, centred: the two middle
    // lines leave it room, the total and the balance keep the edge.
    final menuInset = EdgeInsetsDirectional.only(end: hasMenu ? _menuSlot : 0);

    final Widget body = stacked
        ? Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(padding: menuInset, child: name),
              const SizedBox(height: AppSpacing.s4),
              total,
              const SizedBox(height: AppSpacing.s4),
              number,
              const SizedBox(height: AppSpacing.s4),
              meta,
              if (items != null) ...[
                const SizedBox(height: AppSpacing.s4),
                items,
              ],
              if (kindLine != null) ...[
                const SizedBox(height: AppSpacing.s4),
                kindLine,
              ],
              if (transactionLine != null) ...[
                const SizedBox(height: AppSpacing.s4),
                transactionLine,
              ],
              const SizedBox(height: AppSpacing.s8),
              Wrap(
                spacing: AppSpacing.s8,
                runSpacing: AppSpacing.s8,
                children: [...status, source, ...delivery],
              ),
              const SizedBox(height: AppSpacing.s4),
              balance,
            ],
          )
        : Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _walkIn(row.buyer)
                  ? const AppAvatar(icon: Icons.storefront_outlined)
                  : AppAvatar(name: buyer),
              const SizedBox(width: AppSpacing.s12),
              Expanded(
                child: LayoutBuilder(
                  builder: (context, constraints) => Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      // The buyer and the total share the first line,
                      // on one baseline; the total keeps the right edge
                      // and is scaled down before it takes more than
                      // its share from the name.
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.baseline,
                        textBaseline: TextBaseline.alphabetic,
                        children: [
                          Expanded(child: name),
                          const SizedBox(width: AppSpacing.s12),
                          ConstrainedBox(
                            constraints: BoxConstraints(
                              maxWidth: constraints.maxWidth * 0.6,
                            ),
                            child: total,
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.s4),
                      Padding(padding: menuInset, child: number),
                      const SizedBox(height: AppSpacing.s4),
                      Padding(padding: menuInset, child: meta),
                      if (items != null) ...[
                        const SizedBox(height: AppSpacing.s4),
                        Padding(padding: menuInset, child: items),
                      ],
                      if (kindLine != null) ...[
                        const SizedBox(height: AppSpacing.s4),
                        Padding(padding: menuInset, child: kindLine),
                      ],
                      if (transactionLine != null) ...[
                        const SizedBox(height: AppSpacing.s4),
                        Padding(padding: menuInset, child: transactionLine),
                      ],
                      const SizedBox(height: AppSpacing.s8),
                      // The pills and the balance share a line while
                      // they fit; the balance drops under the pills
                      // when not.
                      Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: AppSpacing.s12,
                        runSpacing: AppSpacing.s4,
                        children: [
                          Wrap(
                            spacing: AppSpacing.s8,
                            runSpacing: AppSpacing.s4,
                            children: [...status, source, ...delivery],
                          ),
                          balance,
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ],
          );

    final menu = !hasMenu
        ? null
        : PopupMenuButton<RowAction>(
            useRootNavigator: true,
            tooltip: 'Actions for invoice ${row.reference}',
            icon: Icon(Icons.more_horiz, color: colors.onSurfaceVariant),
            // 48 x 48 whatever the theme's icon button size is (REL-2).
            style: const ButtonStyle(
              minimumSize: WidgetStatePropertyAll(Size(48, 48)),
              tapTargetSize: MaterialTapTargetSize.padded,
            ),
            itemBuilder: (context) => [
              for (final (action, availability) in [
                ...actions,
                if (viewQr) (_viewBuyerQr, ActionAvailability.enabled),
              ])
                PopupMenuItem(
                  enabled: availability == ActionAvailability.enabled,
                  value: action,
                  child: ListTile(
                    leading: Icon(action.icon),
                    title: Text(action.label),
                    subtitle: Text(
                      disabledReason(availability) ??
                          switch (action.ticket) {
                            'DLV-1' => 'Creates a link the buyer can open.',
                            'CRD-2' => 'For a returned or repriced line.',
                            'QR' => 'Shows the active code, if there is one.',
                            _ => 'Opens the invoice to send it by email.',
                          },
                    ),
                  ),
                ),
            ],
            onSelected: (action) => action.ticket == 'QR'
                ? showBuyerQrSheet(
                    context,
                    invoiceId: row.id,
                    invoiceNumber: row.number,
                  )
                : action.ticket == 'CRD-2'
                // CRD-2: the request form for this invoice.
                ? context.push('/credit-memos/invoices/${row.id}/request')
                : action.ticket == 'DLV-1'
                // DLV-1: the same flow as the invoice's button.
                ? createAndShowBuyerLink(
                    context,
                    ref,
                    row.id,
                    messageOnFailure: true,
                  )
                // DLV-2: the invoice screen holds the send and its
                // confirmation.
                : open(),
          );

    final side = AppSurfaces.hairline(colors);
    final radius = BorderRadius.vertical(
      top: first ? const Radius.circular(AppRadii.card) : Radius.zero,
      bottom: last ? const Radius.circular(AppRadii.card) : Radius.zero,
    );
    return DecoratedBox(
      position: DecorationPosition.foreground,
      decoration: BoxDecoration(
        borderRadius: radius,
        border: Border(
          left: side,
          right: side,
          top: first ? side : BorderSide.none,
          bottom: last ? side : BorderSide.none,
        ),
      ),
      child: Card(
        margin: EdgeInsets.zero,
        elevation: 0,
        color: selected
            ? colors.surfaceContainerHigh
            : AppSurfaces.cardFill(colors),
        shape: RoundedRectangleBorder(borderRadius: radius),
        clipBehavior: Clip.antiAlias,
        child: Stack(
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (!first)
                  Divider(
                    height: 1,
                    thickness: 1,
                    indent: stacked
                        ? AppSpacing.s16
                        : AppSpacing.s16 + AppSizes.avatar + AppSpacing.s12,
                    color: colors.outlineVariant,
                  ),
                Semantics(
                  container: true,
                  button: true,
                  selected: selected ? true : null,
                  label: summary,
                  value: more,
                  excludeSemantics: true,
                  onTap: open,
                  child: InkWell(
                    onTap: open,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppSpacing.s16,
                        vertical: AppSpacing.s12,
                      ),
                      child: body,
                    ),
                  ),
                ),
                if (badgeButtons)
                  Padding(
                    padding: EdgeInsetsDirectional.fromSTEB(
                      stacked
                          ? AppSpacing.s16
                          : AppSpacing.s16 + AppSizes.avatar + AppSpacing.s12,
                      0,
                      AppSpacing.s16 + menuInset.end,
                      AppSpacing.s4,
                    ),
                    child: Wrap(
                      spacing: AppSpacing.s8,
                      children: [
                        for (final badge in deliveryEntries)
                          _DeliveryBadge(
                            badge: badge,
                            number: row.number,
                            onTap: () => showDeliveryHistorySheet(
                              context,
                              invoiceId: row.id,
                              invoiceNumber: row.number,
                              mode: badge.mode,
                              shareable: _shareable(row),
                            ),
                          ),
                      ],
                    ),
                  ),
              ],
            ),
            // RON-377: the open invoice has a bar at its start, not a tint
            // alone.
            if (selected)
              PositionedDirectional(
                start: 0,
                top: 0,
                bottom: 0,
                child: ColoredBox(
                  key: const ValueKey('open-row-mark'),
                  color: colors.primary,
                  child: const SizedBox(width: AppSpacing.s4),
                ),
              ),
            if (menu != null)
              // Centred on the row's right edge; at large text it keeps
              // the corner beside the name.
              PositionedDirectional(
                end: AppSpacing.s4,
                top: stacked ? AppSpacing.s4 : 0,
                bottom: stacked ? null : 0,
                child: stacked ? menu : Center(child: menu),
              ),
          ],
        ),
      ),
    );
  }
}

/// One delivery badge as a 48 dp button (RON-331).
class _DeliveryBadge extends StatelessWidget {
  const _DeliveryBadge({
    required this.badge,
    required this.number,
    required this.onTap,
  });

  final RegisterDeliveryBadge badge;
  final String number;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    button: true,
    label:
        '${badge.label}. ${badge.mode.label} history of '
        'invoice $number',
    excludeSemantics: true,
    onTap: onTap,
    child: InkWell(
      onTap: onTap,
      borderRadius: AppRadii.mediumRadius,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
        child: Align(
          widthFactor: 1,
          heightFactor: 1,
          child: StatusPill(badge.caption, tone: StatusTone.tag),
        ),
      ),
    ),
  );
}
