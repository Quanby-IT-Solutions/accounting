import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Whether [error] means the server refused (403 or 404), or the key is
/// missing: the denied state, nothing else shown.
bool isCreditRefusal(Object? error) =>
    error is CreditsNotGranted ||
    (error is DioException &&
        (error.response?.statusCode == 403 ||
            error.response?.statusCode == 404));

/// The Credit Memos tab (CRD-1, M15). Credit memos and refunds belong to an
/// invoice (`invoiceCredits.listCreditMemos` and `listRefunds` take its ID),
/// so the tab lists the issued invoices that can carry them, as the web's
/// Credit Memo page does; opening one shows its two histories.
class CreditMemosScreen extends ConsumerStatefulWidget {
  const CreditMemosScreen({super.key});

  @override
  ConsumerState<CreditMemosScreen> createState() => _CreditMemosScreenState();
}

class _CreditMemosScreenState extends ConsumerState<CreditMemosScreen> {
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.creditMemoView)) {
      return const StateView(ViewState.denied);
    }
    final theme = Theme.of(context);
    final sources = ref.watch(creditSourceInvoicesProvider);
    void reload() => ref.invalidate(creditSourceInvoicesProvider);

    final header = <Widget>[
      Semantics(
        header: true,
        child: Text('Credit Memos', style: theme.textTheme.headlineSmall),
      ),
      DestinationActions(
        shellDestinations.firstWhere((d) => d.id == 'credit-memos'),
      ),
      const SizedBox(height: 16),
      Text(
        'Choose an issued invoice to see its credit memos and refunds.',
        style: theme.textTheme.bodyMedium,
      ),
      const SizedBox(height: 12),
      TextField(
        controller: _search,
        textInputAction: TextInputAction.search,
        decoration: InputDecoration(
          labelText: 'Search invoices',
          prefixIcon: const Icon(Icons.search),
          border: const OutlineInputBorder(),
          suffixIcon: IconButton(
            tooltip: 'Clear search',
            icon: const Icon(Icons.clear),
            onPressed: () {
              _search.clear();
              ref.read(creditSourceSearchProvider.notifier).set('');
            },
          ),
        ),
        onSubmitted: (value) =>
            ref.read(creditSourceSearchProvider.notifier).set(value),
      ),
      const SizedBox(height: 12),
    ];

    final List<Widget> body = sources.when(
      skipLoadingOnRefresh: false,
      loading: () => const [StateView(ViewState.loading)],
      error: (error, _) => [
        if (isCreditRefusal(error))
          const StateView(ViewState.denied)
        else
          StateView(viewStateForError(error), onRetry: reload),
      ],
      data: (state) => [
        if (state.rows.isEmpty && !state.hasMore)
          StateView(
            ViewState.empty,
            message: ref.watch(creditSourceSearchProvider).isEmpty
                ? 'There are no issued invoices in this workspace yet.'
                : 'No issued invoices match this search.',
          ),
        for (final row in state.rows) _SourceTile(row: row),
        if (state.moreError != null)
          StateView(
            viewStateForError(state.moreError),
            onRetry: () =>
                ref.read(creditSourceInvoicesProvider.notifier).loadMore(),
          )
        else if (state.loadingMore)
          const Padding(
            padding: EdgeInsets.all(16),
            child: Center(
              child: CircularProgressIndicator(semanticsLabel: 'Loading more'),
            ),
          )
        else if (state.hasMore)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: () =>
                  ref.read(creditSourceInvoicesProvider.notifier).loadMore(),
              child: const Text('Show more invoices'),
            ),
          ),
      ],
    );

    return RefreshIndicator(
      onRefresh: () => ref.refresh(creditSourceInvoicesProvider.future),
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [...header, ...body],
      ),
    );
  }
}

class _SourceTile extends StatelessWidget {
  const _SourceTile({required this.row});

  final RegisterRow row;

  @override
  Widget build(BuildContext context) {
    final buyer = row.buyer ?? 'No buyer name';
    final date = row.date?.label ?? 'No date';
    final total = formatMoney(row.total);
    void open() =>
        context.push('/credit-memos/invoices/${row.id}', extra: row.number);
    return Card(
      child: Semantics(
        container: true,
        button: true,
        label:
            'Invoice ${row.number}, $buyer, $date, ${row.statusLabel}, '
            'total $total. Open its credit memos and refunds.',
        excludeSemantics: true,
        onTap: open,
        child: ListTile(
          onTap: open,
          leading: const Icon(Icons.receipt_long_outlined),
          title: Text('Invoice ${row.number}'),
          subtitle: Text('$buyer\n$date · ${row.statusLabel} · $total'),
          isThreeLine: true,
          trailing: const Icon(Icons.chevron_right),
        ),
      ),
    );
  }
}
