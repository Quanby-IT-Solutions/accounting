import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/inline_item.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/setup/presentation/providers/products_services_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// INV-11: the two sheets the editor's lines section opens besides the item
/// picker: a free-text line, and an item created inline.

/// Opens the free-text line sheet. Returns the line, or `null` when it was
/// dismissed or the workspace changed while it was open (P03).
Future<LinePick?> addFreeTextLine(BuildContext context, WidgetRef ref) =>
    _open(context, ref, const FreeTextLineSheet());

/// Opens the inline item sheet. Returns the saved item, once, or `null`
/// when nothing was saved, it was dismissed, or the workspace changed.
/// The returned item carries the picked treatment as `taxConfigId`.
Future<CatalogItem?> createItemInline(
  BuildContext context,
  WidgetRef ref, {
  String sellerVatRegistrationType = '',
}) => _open(
  context,
  ref,
  InlineItemSheet(sellerVatRegistrationType: sellerVatRegistrationType),
);

/// Whether the inline item is offered: `setup.catalog.manage` (AC3).
bool canCreateItemInline(Access? access) =>
    access?.can(Capability.setupCatalogManage) ?? false;

Future<T?> _open<T>(BuildContext context, WidgetRef ref, Widget sheet) async {
  final openedIn = ref.read(currentWorkspaceProvider);
  final result = await showModalBottomSheet<T>(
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
  return result;
}

void _closeOnSwitch(WidgetRef ref, BuildContext context, Workspace? openedIn) {
  ref.listen(currentWorkspaceProvider, (_, next) {
    if (!sameWorkspace(openedIn, next) && context.mounted) {
      Navigator.of(context).pop();
    }
  });
}

/// A typed line that is not a catalog item (AC1). Adding it creates no
/// catalog record; the line is marked "Free text".
class FreeTextLineSheet extends ConsumerStatefulWidget {
  const FreeTextLineSheet({super.key});

  @override
  ConsumerState<FreeTextLineSheet> createState() => _FreeTextLineSheetState();
}

class _FreeTextLineSheetState extends ConsumerState<FreeTextLineSheet> {
  final _description = TextEditingController();
  final _unit = TextEditingController();
  final _unitPrice = TextEditingController();
  late final Workspace? _openedIn = ref.read(currentWorkspaceProvider);
  Map<String, String> _errors = const {};

  @override
  void dispose() {
    _description.dispose();
    _unit.dispose();
    _unitPrice.dispose();
    super.dispose();
  }

  void _add() {
    final errors = validateFreeTextLine(description: _description.text);
    if (errors.isNotEmpty) {
      setState(() => _errors = errors);
      return;
    }
    Navigator.of(context).pop(
      LinePick.freeText(
        description: _description.text,
        unit: _unit.text,
        unitPrice: _unitPrice.text,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    _closeOnSwitch(ref, context, _openedIn);
    final allowed =
        ref.watch(accessProvider).value?.can(Capability.invoiceDraftWrite) ??
        false;
    if (!allowed) return const StateView(ViewState.denied);
    final theme = Theme.of(context);
    return _SheetForm(
      actions: [
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          onPressed: _add,
          child: const Text('Add line'),
        ),
      ],
      children: [
        Semantics(
          header: true,
          child: Text('Free-text line', style: theme.textTheme.titleLarge),
        ),
        const SizedBox(height: 4),
        Text(
          'For something that isn\u2019t in the catalog. Nothing is added to '
          'the catalog.',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 12),
        TextField(
          key: const ValueKey('free-text-description'),
          controller: _description,
          autofocus: true,
          maxLength: 500,
          decoration: InputDecoration(
            labelText: 'Description',
            border: const OutlineInputBorder(),
            errorText: _errors['description'],
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          key: const ValueKey('free-text-unit'),
          controller: _unit,
          maxLength: 40,
          decoration: const InputDecoration(
            labelText: 'Unit (optional)',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          key: const ValueKey('free-text-unit-price'),
          controller: _unitPrice,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: const InputDecoration(
            labelText: 'Unit price',
            border: OutlineInputBorder(),
          ),
        ),
      ],
    );
  }
}

/// Creates a catalog item from the invoice (AC2, AC4): quick-create with
/// only the fields filled. Offered with `setup.catalog.manage` only; a
/// forced open without it shows the denied state and sends nothing (AC3).
class InlineItemSheet extends ConsumerStatefulWidget {
  const InlineItemSheet({super.key, this.sellerVatRegistrationType = ''});

  /// The seller's registration; it limits the tax treatments offered.
  final String sellerVatRegistrationType;

  @override
  ConsumerState<InlineItemSheet> createState() => _InlineItemSheetState();
}

class _InlineItemSheetState extends ConsumerState<InlineItemSheet> {
  final _text = {
    for (final field in inlineItemFields) field: TextEditingController(),
  };
  late final Workspace? _openedIn = ref.read(currentWorkspaceProvider);
  late final InlineItemController _controller = InlineItemController(
    save: (body, key) =>
        ref.read(catalogRepositoryProvider).save(body, create: true, key: key),
    refresh: () async {
      final catalog = await ref.read(catalogRepositoryProvider).load();
      // The item picker reads the fresh catalog next time it opens.
      if (mounted) ref.invalidate(catalogProvider);
      return catalog;
    },
  );
  String? _type;
  String? _taxId;

  @override
  void dispose() {
    _controller.dispose();
    for (final controller in _text.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Map<String, Object?> _body(String type, String? taxId) => quickCreateBody(
    type: type,
    taxConfigId: taxId,
    name: _text['name']!.text,
    unitPrice: _text['unitPrice']!.text,
    unit: _text['unit']!.text,
    sku: _text['sku']!.text,
  );

  void _use() {
    final item = _controller.take();
    if (item != null) Navigator.of(context).pop(item);
  }

  @override
  Widget build(BuildContext context) {
    _closeOnSwitch(ref, context, _openedIn);
    if (!canCreateItemInline(ref.watch(accessProvider).value)) {
      return const StateView(ViewState.denied, message: inlineItemDeniedText);
    }
    final scopeTypes = ref.watch(catalogProvider).value?.newTypes;
    final types = scopeTypes == null || scopeTypes.isEmpty
        ? newItemTypes
        : scopeTypes;
    final type = types.contains(_type) ? _type! : types.first;
    final taxes = ref.watch(invoiceTaxOptionsProvider);
    final seller = widget.sellerVatRegistrationType;
    final allowed = allowedTaxOptions(taxes.value ?? const [], seller);
    final taxId = allowed.any((tax) => tax.id == _taxId)
        ? _taxId
        : defaultTaxOption(allowed, seller)?.id;
    final theme = Theme.of(context);
    return ListenableBuilder(
      listenable: _controller,
      builder: (context, _) {
        final c = _controller;
        final locked = c.busy || c.saved;
        Widget field(String key, String label, {TextInputType? keyboard}) =>
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: TextField(
                key: ValueKey('inline-item-$key'),
                controller: _text[key],
                enabled: !locked,
                keyboardType: keyboard,
                decoration: InputDecoration(
                  labelText: label,
                  border: const OutlineInputBorder(),
                  errorText: c.fieldError(key),
                ),
              ),
            );
        return _SheetForm(
          actions: [
            if (c.busy)
              const Center(child: CircularProgressIndicator())
            else if (c.saved) ...[
              if (c.phase == InlineItemPhase.refreshFailed)
                OutlinedButton(
                  onPressed: c.retryRefresh,
                  child: const Text('Retry refresh'),
                ),
              const SizedBox(height: 8),
              FilledButton(
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(52),
                ),
                onPressed: c.canUse ? _use : null,
                child: const Text('Add to invoice'),
              ),
            ] else
              FilledButton(
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(52),
                ),
                // The treatment is part of the item: wait for the list.
                onPressed: taxes.isLoading && !taxes.hasValue
                    ? null
                    : () => c.save(_body(type, taxId)),
                child: Text(
                  c.phase == InlineItemPhase.lost ? 'Save again' : 'Save item',
                ),
              ),
          ],
          children: [
            Semantics(
              header: true,
              child: Text(
                'New catalog item',
                style: theme.textTheme.titleLarge,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'Saved to Products and Services and added to this invoice. '
              'Discount, food and statutory classifications stay unset; '
              'review them later in the catalog.',
              style: theme.textTheme.bodySmall,
            ),
            const SizedBox(height: 12),
            SegmentedButton<String>(
              segments: [
                for (final t in types) ButtonSegment(value: t, label: Text(t)),
              ],
              selected: {type},
              onSelectionChanged: locked
                  ? null
                  : (picked) => setState(() => _type = picked.first),
            ),
            const SizedBox(height: 12),
            field('name', 'Item name'),
            field(
              'unitPrice',
              'Unit price (optional)',
              keyboard: const TextInputType.numberWithOptions(decimal: true),
            ),
            field('unit', 'Unit (optional)'),
            field('sku', 'SKU (optional)'),
            if (allowed.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: DropdownButtonFormField<String>(
                  key: const ValueKey('inline-item-tax'),
                  initialValue: taxId,
                  isExpanded: true,
                  decoration: InputDecoration(
                    labelText: 'Tax treatment',
                    border: const OutlineInputBorder(),
                    errorText: c.fieldError('taxConfigId'),
                    errorMaxLines: 3,
                  ),
                  items: [
                    for (final tax in allowed)
                      DropdownMenuItem(
                        value: tax.id,
                        child: Text(
                          taxOptionLabel(
                            tax,
                            nonVatSeller: seller == 'non_vat',
                          ),
                        ),
                      ),
                  ],
                  onChanged: locked
                      ? null
                      : (id) => setState(() => _taxId = id),
                ),
              )
            else if (taxes.hasError)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Text(
                  'The tax treatments could not be loaded. Pick one on the '
                  'invoice line.',
                  style: theme.textTheme.bodySmall,
                ),
              ),
            if (c.message != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Text(
                  c.message!,
                  key: const ValueKey('inline-item-message'),
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: c.phase == InlineItemPhase.refreshFailed
                        ? null
                        : theme.colorScheme.error,
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

/// A sheet's form: [children] scroll, [actions] stay above the keyboard.
class _SheetForm extends StatelessWidget {
  const _SheetForm({required this.children, required this.actions});

  final List<Widget> children;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
    child: ActionFooterLayout(
      actions: actions,
      builder: (context, inline) => ListView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        children: [...children, ...inline],
      ),
    ),
  );
}
