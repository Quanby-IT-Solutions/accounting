import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/setup/presentation/providers/customers_provider.dart';
import 'package:mobile/features/setup/presentation/providers/products_services_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// How many matches a picker lists; typing narrows the rest.
const pickerLimit = 50;

/// Shown over a picker's list when more than [pickerLimit] match.
const pickerNarrowText = 'Showing first $pickerLimit. Type to narrow.';

/// The first [pickerLimit] of [items], built as they scroll into view:
/// flat rows split by hairlines (UIUX-P5).
Widget _pickerList<T>(List<T> items, Widget Function(T item) row) {
  final more = items.length > pickerLimit ? 1 : 0;
  return ListView.builder(
    padding: const EdgeInsets.only(bottom: AppSpacing.s16),
    itemCount: (more == 1 ? pickerLimit : items.length) + more,
    itemBuilder: (context, index) {
      if (index < more) {
        return Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s16,
            AppSpacing.s4,
            AppSpacing.s16,
            AppSpacing.s8,
          ),
          child: Text(
            pickerNarrowText,
            style: AppTypography.helper(Theme.of(context)),
          ),
        );
      }
      return Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (index > more) const EditorDivider(indent: 68),
          row(items[index - more]),
        ],
      );
    },
  );
}

/// A picker sheet (UIUX-P5): the title and Close, the search pinned under
/// them, then the rows.
class _PickerScaffold extends StatelessWidget {
  const _PickerScaffold({
    required this.title,
    required this.search,
    required this.body,
  });

  final String title;
  final Widget search;
  final Widget body;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Padding(
        padding: const EdgeInsetsDirectional.only(
          start: AppSpacing.s16,
          end: AppSpacing.s4,
        ),
        child: SheetHeader(title: title),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.s16,
          AppSpacing.s4,
          AppSpacing.s16,
          AppSpacing.s8,
        ),
        child: search,
      ),
      Expanded(
        // Material, so each row's ink shows on the sheet.
        child: Material(type: MaterialType.transparency, child: body),
      ),
    ],
  );
}

/// Opens the customer picker (INV-4). Returns the picked customer, or `null`
/// when it was dismissed, or when the workspace changed while it was open:
/// a pick from another company is never returned (P03).
Future<Customer?> pickCustomer(BuildContext context, WidgetRef ref) =>
    _pick(context, ref, const CustomerPickerSheet());

/// Opens the item picker (INV-4), with the same rules as [pickCustomer].
/// INV-17: [documentType] is the invoice's type, and [documentTypeChosen]
/// whether it was picked (otherwise the company's default type filters).
Future<CatalogItem?> pickItem(
  BuildContext context,
  WidgetRef ref, {
  InvoiceDocumentType? documentType,
  bool documentTypeChosen = false,
  void Function(String issuingScope)? onIssuingScope,
}) => _pick(
  context,
  ref,
  ItemPickerSheet(
    documentType: documentType,
    documentTypeChosen: documentTypeChosen,
    onIssuingScope: onIssuingScope,
  ),
);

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
    final customers = ref.watch(customersProvider);
    return _PickerScaffold(
      title: 'Pick a customer',
      search: _SearchField(
        controller: _search,
        label: 'Search customers',
        onChanged: () => setState(() {}),
      ),
      body: switch (customers) {
        AsyncData(:final value) => _results(value),
        AsyncError(:final error) => StateView(
          viewStateForError(error),
          onRetry: () => ref.invalidate(customersProvider),
        ),
        _ => const StateView(ViewState.loading),
      },
    );
  }

  Widget _results(List<Customer> all) {
    final shown = searchCustomers(pickableCustomers(all), _search.text);
    if (shown.isEmpty) {
      return const _NoMatch('No active customers match.');
    }
    return _pickerList(shown, (customer) {
      final walkIn = isWalkIn(customer);
      final tin = customer.text('tin');
      return EntityRowTile(
        key: ValueKey('customer-${customer.id}'),
        onTap: () => Navigator.of(context).pop(customer),
        // The protected walk-in keeps its lock; everyone else their initials.
        icon: walkIn ? Icons.lock_outline : null,
        initials: walkIn ? null : AppAvatar.initialsOf(customer.name),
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
  const ItemPickerSheet({
    super.key,
    this.documentType,
    this.documentTypeChosen = false,
    this.onIssuingScope,
  });

  /// INV-17: the invoice's type; `null` offers every sellable item.
  final InvoiceDocumentType? documentType;
  final bool documentTypeChosen;

  /// INV-17: told the company's issuing scope once the catalog is read.
  final void Function(String issuingScope)? onIssuingScope;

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
    final catalog = ref.watch(catalogProvider);
    return _PickerScaffold(
      title: 'Pick an item',
      search: _SearchField(
        controller: _search,
        label: 'Search items',
        onChanged: () => setState(() {}),
      ),
      body: switch (catalog) {
        AsyncData(:final value) => _results(value),
        AsyncError(:final error) => StateView(
          viewStateForError(error),
          onRetry: () => ref.invalidate(catalogProvider),
        ),
        _ => const StateView(ViewState.loading),
      },
    );
  }

  Widget _results(Catalog catalog) {
    final type = widget.documentType;
    if (catalog.issuingScope.isNotEmpty) {
      widget.onIssuingScope?.call(catalog.issuingScope);
    }
    final shown = searchItems(
      catalog,
      _search.text,
      documentType: type == null
          ? null
          : pickerDocumentType(
              catalog,
              current: type,
              chosen: widget.documentTypeChosen,
            ),
    );
    if (shown.isEmpty) {
      return const _NoMatch('No sellable items match.');
    }
    return _pickerList(
      shown,
      (item) => EntityRowTile(
        key: ValueKey('item-${item.id}'),
        onTap: () => Navigator.of(context).pop(item),
        icon: Icons.inventory_2_outlined,
        title: item.name,
        subtitle: itemPriceLabel(item),
        thirdLine: item.type,
        // The server's decimal string, at the right (P05).
        amount: item.unitPrice.trim().isEmpty ? null : item.unitPrice,
      ),
    );
  }
}

/// Nothing matches the search: the words, centred, with room at the sides.
class _NoMatch extends StatelessWidget {
  const _NoMatch(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(AppSpacing.s24),
      child: Text(
        text,
        textAlign: TextAlign.center,
        style: AppTypography.helper(Theme.of(context)),
      ),
    ),
  );
}
