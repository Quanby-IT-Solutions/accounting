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
/// flat rows split by hairlines (UIUX-P5). [actions] scroll above them.
Widget _pickerList<T>(
  List<T> items,
  Widget Function(T item) row, {
  List<Widget> actions = const [],
}) {
  final more = items.length > pickerLimit ? 1 : 0;
  return ListView.builder(
    padding: const EdgeInsets.only(bottom: AppSpacing.s16),
    itemCount: actions.length + (more == 1 ? pickerLimit : items.length) + more,
    itemBuilder: (context, at) {
      if (at < actions.length) return actions[at];
      final index = at - actions.length;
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
          if (index > more || actions.isNotEmpty)
            const EditorDivider(indent: 68),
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
/// a pick from another company is never returned (P03). RON-419: [saved] are
/// the customers kept on the phone; with them nothing is read online.
Future<Customer?> pickCustomer(
  BuildContext context,
  WidgetRef ref, {
  List<Customer>? saved,
}) => _pick(context, ref, CustomerPickerSheet(saved: saved));

/// RON-419: what a line's catalog link was set to. Both empty: "Use invoice
/// description only".
typedef LineItemChoice = ({CatalogItem? item, bool create});

/// The web's words for a line with no catalog record.
const descriptionOnlyText = 'Use invoice description only';

/// RON-419: the item picker of one line, as the web's: the items of
/// [documentType] that no other line has ([exclude]), the line's own
/// description, and a new item when [createLabel] is given. [saved] is the
/// catalog kept on the phone. `null` when it was dismissed.
Future<LineItemChoice?> pickLineItem(
  BuildContext context,
  WidgetRef ref, {
  InvoiceDocumentType? documentType,
  required Set<String> exclude,
  String? createLabel,
  Catalog? saved,
}) async {
  final picked = await _pick<Object>(
    context,
    ref,
    ItemPickerSheet(
      documentType: documentType,
      documentTypeChosen: true,
      exclude: exclude,
      descriptionOnly: true,
      createLabel: createLabel,
      saved: saved,
    ),
  );
  return switch (picked) {
    final CatalogItem item => (item: item, create: false),
    final LineItemChoice choice => choice,
    _ => null,
  };
}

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
/// `GET /workspace-data/customers`, without the old walk-in record (RON-405).
class CustomerPickerSheet extends ConsumerStatefulWidget {
  const CustomerPickerSheet({super.key, this.saved});

  /// The customers kept on the phone, or `null` to read them online.
  final List<Customer>? saved;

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
    final saved = widget.saved;
    if (saved == null && !_canPick(ref)) {
      return const StateView(ViewState.denied);
    }
    final customers = saved != null
        ? AsyncData(saved)
        : ref.watch(customersProvider);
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
      final tin = customer.text('tin');
      return EntityRowTile(
        key: ValueKey('customer-${customer.id}'),
        onTap: () => Navigator.of(context).pop(customer),
        initials: AppAvatar.initialsOf(customer.name),
        title: customer.name,
        subtitle:
            '${customer.customerNo} · ${customer.type}'
            '${tin.isEmpty ? '' : ' · TIN $tin'}',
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
    this.exclude = const {},
    this.descriptionOnly = false,
    this.createLabel,
    this.saved,
  });

  /// RON-419: the items other lines already have.
  final Set<String> exclude;

  /// RON-419: offers [descriptionOnlyText] above the items.
  final bool descriptionOnly;

  /// RON-419: offers a new catalog item under this label.
  final String? createLabel;

  /// RON-419: the catalog kept on the phone, or `null` to read it online.
  final Catalog? saved;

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
    final saved = widget.saved;
    if (saved == null && !_canPick(ref)) {
      return const StateView(ViewState.denied);
    }
    final catalog = saved != null
        ? AsyncData(saved)
        : ref.watch(catalogProvider);
    final create = widget.createLabel;
    void pop(LineItemChoice choice) => Navigator.of(context).pop(choice);
    final actions = [
      if (widget.descriptionOnly)
        EditorActionRow(
          key: const ValueKey('item-description-only'),
          icon: Icons.edit_note,
          label: descriptionOnlyText,
          onTap: () => pop((item: null, create: false)),
        ),
      if (create != null)
        EditorActionRow(
          key: const ValueKey('item-create'),
          icon: Icons.add,
          label: create,
          onTap: () => pop((item: null, create: true)),
        ),
    ];
    return _PickerScaffold(
      title: 'Pick an item',
      search: _SearchField(
        controller: _search,
        label: 'Search items',
        onChanged: () => setState(() {}),
      ),
      body: switch (catalog) {
        AsyncData(:final value) => _results(value, actions),
        AsyncError(:final error) => _under(
          actions,
          StateView(
            viewStateForError(error),
            onRetry: () => ref.invalidate(catalogProvider),
          ),
        ),
        _ => _under(actions, const StateView(ViewState.loading)),
      },
    );
  }

  /// [state] with the sheet's [actions] above it; they scroll together, so a
  /// low window still reaches both.
  Widget _under(List<Widget> actions, Widget state) => actions.isEmpty
      ? state
      : CustomScrollView(
          slivers: [
            SliverList.list(children: actions),
            SliverFillRemaining(hasScrollBody: false, child: state),
          ],
        );

  Widget _results(Catalog catalog, List<Widget> actions) {
    final type = widget.documentType;
    if (catalog.issuingScope.isNotEmpty) {
      widget.onIssuingScope?.call(catalog.issuingScope);
    }
    final shown = [
      for (final item in searchItems(
        catalog,
        _search.text,
        documentType: type == null
            ? null
            : pickerDocumentType(
                catalog,
                current: type,
                chosen: widget.documentTypeChosen,
              ),
      ))
        if (!widget.exclude.contains(item.id)) item,
    ];
    if (shown.isEmpty) {
      return _under(
        actions,
        _NoMatch(
          widget.descriptionOnly
              ? 'No matching products found.'
              : 'No sellable items match.',
        ),
      );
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
      actions: actions,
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
