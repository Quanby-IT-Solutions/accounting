import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Asks for the issued invoice a credit memo is for: the web's "Original
/// invoice" search. Null when the sheet is closed without a choice.
Future<RegisterRow?> pickCreditInvoice(BuildContext context) =>
    showModalBottomSheet<RegisterRow>(
      context: context,
      useRootNavigator: true,
      useSafeArea: true,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) => const FractionallySizedBox(
        heightFactor: 0.9,
        child: _InvoicePicker(),
      ),
    );

/// The issued electronic invoices of the workspace, found by the server.
class _InvoicePicker extends ConsumerStatefulWidget {
  const _InvoicePicker();

  @override
  ConsumerState<_InvoicePicker> createState() => _InvoicePickerState();
}

class _InvoicePickerState extends ConsumerState<_InvoicePicker> {
  final _search = TextEditingController();
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _set(String value) {
    _debounce?.cancel();
    ref.read(creditSourceSearchProvider.notifier).set(value);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final sources = ref.watch(creditSourceInvoicesProvider);
    final List<Widget> body = sources.when(
      skipLoadingOnRefresh: false,
      loading: () => const [AppLoadingSkeleton()],
      error: (error, _) => [
        if (isCreditRefusal(error))
          const AppErrorState(ViewState.denied)
        else
          AppErrorState(
            viewStateForError(error),
            onRetry: () => ref.invalidate(creditSourceInvoicesProvider),
          ),
      ],
      data: (state) => [
        if (state.rows.isEmpty && !state.hasMore)
          const AppEmptyState(
            kind: EmptyKind.noMatch,
            message:
                'No confirmed issued invoices match this selection. Drafts, '
                'historical records, paper sources and pending offline drafts '
                'are not offered.',
          ),
        for (final (index, row) in state.rows.indexed)
          GroupSlice(
            first: index == 0,
            last: index == state.rows.length - 1,
            child: _InvoiceRow(row),
          ),
        if (state.hasMore)
          TextButton(
            onPressed: state.loadingMore
                ? null
                : () => ref
                      .read(creditSourceInvoicesProvider.notifier)
                      .loadMore(),
            child: const Text('Show more invoices'),
          ),
      ],
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
          child: Semantics(
            header: true,
            child: Text(
              'Original invoice',
              style: AppTypography.subScreenTitle(theme),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: ListSearchField(
            controller: _search,
            labelText: 'Find an invoice',
            hintText: 'Invoice number',
            maxLength: 100,
            onChanged: (value) {
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 400), () {
                if (mounted) _set(value);
              });
            },
            onSubmitted: _set,
            onCleared: () => _set(''),
          ),
        ),
        Expanded(
          child: ListView(
            padding: EdgeInsets.fromLTRB(
              16,
              12,
              16,
              16 + MediaQuery.viewInsetsOf(context).bottom,
            ),
            children: body,
          ),
        ),
      ],
    );
  }
}

class _InvoiceRow extends StatelessWidget {
  const _InvoiceRow(this.row);

  final RegisterRow row;

  @override
  Widget build(BuildContext context) {
    final buyer = row.buyer ?? 'No buyer name';
    final date = row.date?.label ?? 'Date not recorded';
    return EntityRowTile(
      identifier: true,
      icon: Icons.receipt_long_outlined,
      title: 'Invoice ${row.number}',
      subtitle: buyer,
      thirdLine: date,
      amount: row.total,
      status: row.statusLabel,
      semanticsLabel:
          'Invoice ${row.number}, $buyer, $date, ${row.statusLabel}, '
          'total ${formatMoney(row.total)}.',
      onTap: () => Navigator.of(context).pop(row),
    );
  }
}
