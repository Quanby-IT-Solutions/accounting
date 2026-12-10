import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Shown on a forced open without `invoice.draft.write` (INV-4 AC5).
const draftDeniedMessage =
    'Your account can\u2019t create invoices in this workspace. Ask your '
    'administrator if you need it.';

/// The new-invoice editor's buyer and lines (INV-4, M08): pick the buyer
/// and catalog items from the company's master records. INV-5 adds the
/// header, quantities, the server preview and the save; nothing here writes.
class InvoiceDraftScreen extends ConsumerStatefulWidget {
  const InvoiceDraftScreen({super.key});

  @override
  ConsumerState<InvoiceDraftScreen> createState() => _InvoiceDraftScreenState();
}

class _InvoiceDraftScreenState extends ConsumerState<InvoiceDraftScreen> {
  final _buyerName = TextEditingController();
  BuyerPick _buyer = BuyerPick.empty;
  final _lines = <LinePick>[];
  Workspace? _workspace;

  @override
  void initState() {
    super.initState();
    _workspace = ref.read(currentWorkspaceProvider);
  }

  @override
  void dispose() {
    _buyerName.dispose();
    super.dispose();
  }

  void _setBuyer(BuyerPick buyer) => setState(() {
    _buyer = buyer;
    if (_buyerName.text != buyer.name) _buyerName.text = buyer.name;
  });

  Future<void> _pickCustomer() async {
    final picked = await pickCustomer(context, ref);
    if (picked != null && mounted) _setBuyer(_buyer.pick(picked));
  }

  Future<void> _pickItem() async {
    final picked = await pickItem(context, ref);
    if (picked != null && mounted) setState(() => _lines.add(LinePick(picked)));
  }

  @override
  Widget build(BuildContext context) {
    // A switch drops what was picked in the other company (P03).
    ref.listen(currentWorkspaceProvider, (_, next) {
      if (sameWorkspace(_workspace, next)) return;
      _workspace = next;
      _lines.clear();
      _setBuyer(BuyerPick.empty);
    });
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.invoiceDraftWrite)) {
      final reason = disabledReason(
        actionAvailability(access, Capability.invoiceDraftWrite),
      );
      return StateView(ViewState.denied, message: reason ?? draftDeniedMessage);
    }
    final theme = Theme.of(context);
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
      children: [
        Semantics(
          header: true,
          child: Text('New invoice', style: theme.textTheme.headlineSmall),
        ),
        const SizedBox(height: 4),
        Text(
          'Pick the buyer and items. The header, quantities, preview and '
          'saving arrive with INV-5.',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 16),
        Text('Buyer', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        TextField(
          controller: _buyerName,
          readOnly: _buyer.locked,
          onChanged: (text) => setState(() => _buyer = _buyer.typed(text)),
          decoration: InputDecoration(
            labelText: 'Buyer name',
            border: const OutlineInputBorder(),
            helperText: _buyer.locked
                ? 'The walk-in customer is protected. Clear it to type '
                      'another buyer.'
                : null,
          ),
        ),
        const SizedBox(height: 8),
        Semantics(
          liveRegion: true,
          child: Text(
            _buyer.label,
            key: const ValueKey('buyer-selection'),
            style: theme.textTheme.bodyMedium,
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            FilledButton.tonalIcon(
              onPressed: _pickCustomer,
              icon: const Icon(Icons.person_search),
              label: const Text('Pick customer'),
            ),
            if (_buyer.customer != null || _buyer.name.isNotEmpty)
              OutlinedButton(
                onPressed: () => _setBuyer(BuyerPick.empty),
                child: const Text('Clear buyer'),
              ),
          ],
        ),
        const Divider(height: 32),
        Text('Lines', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        if (_lines.isEmpty)
          Text('No items yet.', style: theme.textTheme.bodyMedium)
        else
          for (final (index, line) in _lines.indexed)
            Card(
              child: ListTile(
                title: Text(line.label),
                subtitle: Text(line.detail),
                trailing: IconButton(
                  tooltip: 'Remove ${line.label}',
                  icon: const Icon(Icons.close),
                  onPressed: () => setState(() => _lines.removeAt(index)),
                ),
              ),
            ),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: FilledButton.tonalIcon(
            onPressed: _pickItem,
            icon: const Icon(Icons.add),
            label: const Text('Add item'),
          ),
        ),
      ],
    );
  }
}
