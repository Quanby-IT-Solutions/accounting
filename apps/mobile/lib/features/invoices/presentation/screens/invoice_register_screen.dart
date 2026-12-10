import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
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

  @override
  void dispose() {
    _search.dispose();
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
    _filters.set(
      _current.copyWith(
        from: () => BusinessDate.fromPicked(picked.start),
        to: () => BusinessDate.fromPicked(picked.end),
      ),
    );
  }

  bool _onScroll(ScrollNotification notification) {
    if (notification.metrics.extentAfter < 400) {
      ref.read(invoiceRegisterProvider.notifier).loadMore();
    }
    return false;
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
    final register = ref.watch(invoiceRegisterProvider);
    final cached = ref.watch(cachedRegisterPageProvider).value;
    final theme = Theme.of(context);

    final header = <Widget>[
      Semantics(
        header: true,
        child: Text('Invoices', style: theme.textTheme.headlineSmall),
      ),
      DestinationActions(
        shellDestinations.firstWhere((d) => d.id == 'invoices'),
      ),
      const SizedBox(height: 16),
      _Filters(
        filters: filters,
        search: _search,
        onPickPeriod: _pickPeriod,
        onChanged: _filters.set,
      ),
      const SizedBox(height: 12),
    ];

    // What stands in for the rows.
    final error = register.hasError && !register.isLoading
        ? register.error
        : null;
    final errorState = error == null ? null : viewStateForError(error);
    List<RegisterRow>? rows;
    Widget? notice;
    if (errorState == ViewState.denied || error is RegisterNotGranted) {
      // Refused: nothing from a cache either (AC4, AC5).
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [...header, const StateView(ViewState.denied)],
      );
    } else if (error != null) {
      if (cached != null && errorState == ViewState.offline) {
        rows = cached.rows;
        notice = _Notice(
          'You’re offline. Showing the first page saved '
          '${formatManilaInstant(cached.savedAt)}, Philippine time.',
          onRetry: () => ref.invalidate(invoiceRegisterProvider),
        );
      } else {
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            ...header,
            StateView(
              errorState ?? ViewState.failed,
              onRetry: () => ref.invalidate(invoiceRegisterProvider),
            ),
          ],
        );
      }
    } else if (register.isLoading && !register.hasValue) {
      if (cached == null) {
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [...header, const StateView(ViewState.loading)],
        );
      }
      rows = cached.rows;
      notice = const _Notice(
        'Showing the saved first page while it refreshes.',
      );
    }
    final state = register.value;
    rows ??= state?.rows ?? const [];
    final live = notice == null && state != null;

    if (rows.isEmpty && live) {
      return RefreshIndicator(
        onRefresh: () => ref.refresh(invoiceRegisterProvider.future),
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            ...header,
            StateView(
              ViewState.empty,
              message: filters.isDefault
                  ? 'There are no invoices in this workspace yet.'
                  : 'No invoices match these filters.',
            ),
          ],
        ),
      );
    }

    final shown = rows;
    final tail = live ? _tail(state) : null;
    return NotificationListener<ScrollNotification>(
      onNotification: live ? _onScroll : null,
      child: RefreshIndicator(
        onRefresh: () => ref.refresh(invoiceRegisterProvider.future),
        child: ListView.builder(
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
              return _RowTile(row: shown[index], access: access, stale: !live);
            }
            return tail ?? const SizedBox(height: 24);
          },
        ),
      ),
    );
  }

  Widget? _tail(RegisterState state) {
    if (state.loadingMore) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: Center(
          child: CircularProgressIndicator(semanticsLabel: 'Loading more'),
        ),
      );
    }
    if (state.moreError != null) {
      return StateView(
        viewStateForError(state.moreError),
        onRetry: () => ref.read(invoiceRegisterProvider.notifier).loadMore(),
      );
    }
    if (!state.hasMore) {
      return Padding(
        padding: const EdgeInsets.all(16),
        child: Text(
          'End of the list.',
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.bodySmall,
        ),
      );
    }
    return const SizedBox(height: 48);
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

class _Filters extends StatelessWidget {
  const _Filters({
    required this.filters,
    required this.search,
    required this.onPickPeriod,
    required this.onChanged,
  });

  final RegisterFilters filters;
  final TextEditingController search;
  final VoidCallback onPickPeriod;
  final ValueChanged<RegisterFilters> onChanged;

  @override
  Widget build(BuildContext context) {
    final period = filters.from == null || filters.to == null
        ? 'Any date'
        : '${filters.from!.label} – ${filters.to!.label}';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          controller: search,
          decoration: InputDecoration(
            labelText: 'Search',
            hintText: 'Invoice number or buyer',
            suffixIcon: IconButton(
              tooltip: 'Search',
              icon: const Icon(Icons.search),
              onPressed: () =>
                  onChanged(filters.copyWith(search: search.text.trim())),
            ),
          ),
          inputFormatters: [LengthLimitingTextInputFormatter(100)],
          textInputAction: TextInputAction.search,
          onSubmitted: (value) =>
              onChanged(filters.copyWith(search: value.trim())),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<ReportStatus?>(
          initialValue: filters.status,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Status'),
          items: [
            const DropdownMenuItem(value: null, child: Text('All statuses')),
            for (final status in ReportStatus.values)
              DropdownMenuItem(value: status, child: Text(status.label)),
          ],
          onChanged: (value) =>
              onChanged(filters.copyWith(status: () => value)),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<InvoiceSource?>(
          initialValue: filters.source,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Source'),
          items: [
            const DropdownMenuItem(value: null, child: Text('All sources')),
            for (final source in InvoiceSource.values)
              DropdownMenuItem(value: source, child: Text(source.label)),
          ],
          onChanged: (value) =>
              onChanged(filters.copyWith(source: () => value)),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: Semantics(
                button: true,
                label: 'Invoice dates, $period. Change',
                excludeSemantics: true,
                child: InkWell(
                  onTap: onPickPeriod,
                  child: InputDecorator(
                    decoration: const InputDecoration(
                      labelText: 'Invoice dates (Philippine dates)',
                      suffixIcon: Icon(Icons.date_range),
                    ),
                    child: Text(period),
                  ),
                ),
              ),
            ),
            if (filters.from != null)
              IconButton(
                tooltip: 'Any date',
                icon: const Icon(Icons.clear),
                onPressed: () => onChanged(
                  filters.copyWith(from: () => null, to: () => null),
                ),
              ),
          ],
        ),
      ],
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
        onTap: () => context.go('/invoices/${row.id}'),
        child: InkWell(
          onTap: () => context.go('/invoices/${row.id}'),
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
                                  'Arrives with ${action.ticket}.',
                            ),
                          ),
                        ),
                    ],
                    onSelected: (action) =>
                        ScaffoldMessenger.of(context).showSnackBar(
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

/// An invoice opened from the register or an old link (`/invoices/:id`).
/// The server checks company and branch: a row from another branch is
/// refused (404 "not in this workspace" or 403), shown as denied (AC4).
/// The full detail and PDFs arrive with INV-2.
class InvoiceOpenScreen extends ConsumerWidget {
  const InvoiceOpenScreen({super.key, required this.id});

  final int id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final invoice = ref.watch(openedInvoiceProvider(id));
    final theme = Theme.of(context);
    return invoice.when(
      loading: () => const StateView(ViewState.loading),
      error: (error, _) {
        final state = viewStateForError(error);
        final refused =
            error is RegisterNotGranted ||
            state == ViewState.denied ||
            (error is DioException && error.response?.statusCode == 404);
        return refused
            ? const StateView(
                ViewState.denied,
                message:
                    'This invoice is not in your current workspace, or your '
                    'account does not have access to it.',
              )
            : StateView(
                state,
                onRetry: () => ref.invalidate(openedInvoiceProvider(id)),
              );
      },
      data: (row) => ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Semantics(
            header: true,
            child: Text(
              'Invoice ${row.number}',
              style: theme.textTheme.headlineSmall,
            ),
          ),
          const SizedBox(height: 8),
          Text('${row.source.label} · ${row.statusLabel}'),
          Text(row.date?.label ?? 'No date'),
          Text(row.buyer ?? 'No buyer name'),
          const SizedBox(height: 8),
          Text('Total ${formatMoney(row.total)}'),
          Text('Balance ${formatMoney(row.balance)}'),
          const SizedBox(height: 16),
          Text(
            'The full detail and saved PDFs arrive with INV-2.',
            style: theme.textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}
