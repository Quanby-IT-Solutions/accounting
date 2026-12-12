import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/setup/presentation/providers/customers_provider.dart';
import 'package:mobile/features/setup/presentation/providers/products_services_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// How many matches a picker lists; typing narrows the rest.
const pickerLimit = 50;

/// Shown over a picker's list when more than [pickerLimit] match.
const pickerNarrowText = 'Showing first $pickerLimit. Type to narrow.';

/// The first [pickerLimit] of [items], built as they scroll into view.
Widget _pickerList<T>(List<T> items, Widget Function(T item) row) {
  final more = items.length > pickerLimit ? 1 : 0;
  return ListView.builder(
    itemCount: (more == 1 ? pickerLimit : items.length) + more,
    itemBuilder: (context, index) {
      if (index < more) {
        return const Padding(
          padding: EdgeInsets.fromLTRB(4, 4, 4, 8),
          child: Text(pickerNarrowText),
        );
      }
      return Card(
        margin: const EdgeInsets.only(bottom: 8),
        clipBehavior: Clip.antiAlias,
        child: row(items[index - more]),
      );
    },
  );
}

/// Opens the customer picker (INV-4). Returns the picked customer, or `null`
/// when it was dismissed, or when the workspace changed while it was open:
/// a pick from another company is never returned (P03).
Future<Customer?> pickCustomer(BuildContext context, WidgetRef ref) =>
    _pick(context, ref, const CustomerPickerSheet());

/// Opens the item picker (INV-4), with the same rules as [pickCustomer].
Future<CatalogItem?> pickItem(BuildContext context, WidgetRef ref) =>
    _pick(context, ref, const ItemPickerSheet());

Future<T?> _pick<T>(BuildContext context, WidgetRef ref, Widget sheet) async {
  final openedIn = ref.read(currentWorkspaceProvider);
  final picked = await showModalBottomSheet<T>(
    useRootNavigator: true,

    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (_) => FractionallySizedBox(heightFactor: 0.9, child: sheet),
  );
  if (!context.mounted) return null;
  if (!sameWorkspace(openedIn, ref.read(currentWorkspaceProvider))) {
    return null;
  }
  return picked;
}

/// Closes [context]'s picker when the workspace changes (P03). Its results
/// go with it: the caller drops any answer (see [_pick]).
void _closeOnSwitch(WidgetRef ref, BuildContext context, Workspace? openedIn) {
  ref.listen(currentWorkspaceProvider, (_, next) {
    if (!sameWorkspace(openedIn, next) && context.mounted) {
      Navigator.of(context).pop();
    }
  });
}

/// The search field both pickers share, with a clear button.
class _SearchField extends StatelessWidget {
  const _SearchField({
    required this.controller,
    required this.label,
    required this.onChanged,
  });

  final TextEditingController controller;
  final String label;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) => TextField(
    controller: controller,
    autofocus: true,
    onChanged: (_) => onChanged(),
    decoration: InputDecoration(
      labelText: label,
      prefixIcon: const Icon(Icons.search),
      border: const OutlineInputBorder(),
      suffixIcon: controller.text.isEmpty
          ? null
          : IconButton(
              tooltip: 'Clear search',
              icon: const Icon(Icons.clear),
              onPressed: () {
                controller.clear();
                onChanged();
              },
            ),
    ),
  );
}

/// Who may open a picker: `invoice.draft.write` (AC5). A forced open without
/// it shows the denied state and loads nothing.
bool _canPick(WidgetRef ref) =>
    ref.watch(accessProvider).value?.can(Capability.invoiceDraftWrite) ?? false;

/// The customer picker: active customers of the current company from
/// `GET /workspace-data/customers`, with the protected walk-in always first
/// (INV-4 AC1).
class CustomerPickerSheet extends ConsumerStatefulWidget {
  const CustomerPickerSheet({super.key});

  @override
  ConsumerState<CustomerPickerSheet> createState() =>
      _CustomerPickerSheetState();
}

class _CustomerPickerSheetState extends ConsumerState<CustomerPickerSheet> {
  final _search = TextEditingController();
  late final Workspace? _openedIn = ref.read(currentWorkspaceProvider);

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    _closeOnSwitch(ref, context, _openedIn);
    if (!_canPick(ref)) return const StateView(ViewState.denied);
    final theme = Theme.of(context);
    final customers = ref.watch(customersProvider);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Text('Pick a customer', style: theme.textTheme.titleLarge),
          ),
          const SizedBox(height: 12),
          _SearchField(
            controller: _search,
            label: 'Search customers',
            onChanged: () => setState(() {}),
          ),
          const SizedBox(height: 8),
          Expanded(
            child: switch (customers) {
              AsyncData(:final value) => _results(value),
              AsyncError(:final error) => StateView(
                viewStateForError(error),
                onRetry: () => ref.invalidate(customersProvider),
              ),
              _ => const StateView(ViewState.loading),
            },
          ),
        ],
      ),
    );
  }

  Widget _results(List<Customer> all) {
    final shown = searchCustomers(pickableCustomers(all), _search.text);
    if (shown.isEmpty) {
      return const Center(child: Text('No active customers match.'));
    }
    return _pickerList(shown, (customer) {
      final walkIn = isWalkIn(customer);
      final tin = customer.text('tin');
      return EntityRowTile(
        key: ValueKey('customer-${customer.id}'),
        onTap: () => Navigator.of(context).pop(customer),
        icon: walkIn ? Icons.lock_outline : Icons.person_outline,
        title: customer.name,
        subtitle: walkIn
            ? customer.customerNo
            : '${customer.customerNo} · ${customer.type}'
                  '${tin.isEmpty ? '' : ' · TIN $tin'}',
        // Under the row, where it wraps instead of being cut off.
        footer: [
          if (walkIn)
            const Text('Walk-in · Cash Only · Protected, can\u2019t be edited'),
        ],
        status: customer.arStatus == 'Blocked' ? 'Blocked' : null,
      );
    });
  }
}

/// The item picker: active, sellable items of the current company from
/// `GET /workspace-data/products-services`, with the SKU and the unit price
/// as the server's decimal string (INV-4 AC3).
class ItemPickerSheet extends ConsumerStatefulWidget {
  const ItemPickerSheet({super.key});

  @override
  ConsumerState<ItemPickerSheet> createState() => _ItemPickerSheetState();
}

class _ItemPickerSheetState extends ConsumerState<ItemPickerSheet> {
  final _search = TextEditingController();
  late final Workspace? _openedIn = ref.read(currentWorkspaceProvider);

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    _closeOnSwitch(ref, context, _openedIn);
    if (!_canPick(ref)) return const StateView(ViewState.denied);
    final theme = Theme.of(context);
    final catalog = ref.watch(catalogProvider);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Text('Pick an item', style: theme.textTheme.titleLarge),
          ),
          const SizedBox(height: 12),
          _SearchField(
            controller: _search,
            label: 'Search items',
            onChanged: () => setState(() {}),
          ),
          const SizedBox(height: 8),
          Expanded(
            child: switch (catalog) {
              AsyncData(:final value) => _results(value),
              AsyncError(:final error) => StateView(
                viewStateForError(error),
                onRetry: () => ref.invalidate(catalogProvider),
              ),
              _ => const StateView(ViewState.loading),
            },
          ),
        ],
      ),
    );
  }

  Widget _results(Catalog catalog) {
    final shown = searchItems(catalog, _search.text);
    if (shown.isEmpty) {
      return const Center(child: Text('No sellable items match.'));
    }
    return _pickerList(
      shown,
      (item) => EntityRowTile(
        key: ValueKey('item-${item.id}'),
        onTap: () => Navigator.of(context).pop(item),
        title: item.name,
        subtitle: itemPriceLabel(item),
        thirdLine: item.type,
      ),
    );
  }
}
