import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_draft_edit_provider.g.dart';

/// No automatic retry: a failed load shows its state and Retry (P11).
Duration? _noRetry(int retryCount, Object error) => null;

/// What the edit route found: an eligible draft and its buyer, or why it
/// can't be edited here.
class DraftEditLoad {
  const DraftEditLoad.editable(EditableDraft this.draft, BuyerPick this.buyer)
    : block = null;
  const DraftEditLoad.blocked(DraftEditBlock this.block)
    : draft = null,
      buyer = null;

  final EditableDraft? draft;
  final BuyerPick? buyer;
  final DraftEditBlock? block;
}

/// INV-8: the saved invoice [id], loaded fresh for `/invoices/:id/edit`,
/// checked against the current workspace and what the editor can show.
/// INV-16: every draft the web edits opens ([draftEditBlock]); INV-20: a
/// group discount draft too ([editorDraftBlock]).
@Riverpod(retry: _noRetry)
Future<DraftEditLoad> editableDraft(Ref ref, int id) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedInvoiceEditorAnswer();
  final json = await ref.read(invoiceDraftEditRepositoryProvider).load(id);
  final block = editorDraftBlock(
    json,
    companyId: workspace.companyId,
    branchId: workspace.branchId,
  );
  if (block != null) return DraftEditLoad.blocked(block);
  final draft = parseEditableDraft(json);
  var customers = const <Customer>[];
  if (draft.customerId != null) {
    try {
      customers = await ref.read(customersRepositoryProvider).load();
    } catch (_) {
      // The record's ID is kept either way; only the shown name differs.
    }
  }
  // RON-312: a draft missing its customer opens with an empty buyer, as on
  // the web, so no walk-in is assumed for it.
  final buyer =
      draft.customerId == null && draft.incompleteFields.contains('Customer')
      ? BuyerPick(name: draft.buyerName ?? '')
      : buyerOf(draft, customers);
  return DraftEditLoad.editable(draft, buyer);
}
