import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_editor_provider.g.dart';

/// No automatic retry: a failed load shows its state and Retry (P11).
Duration? _noRetry(int retryCount, Object error) => null;

/// The current seller's invoice template (INV-5 AC1): `vat_invoice`, or
/// `non_vat_invoice` for a non-VAT seller. A switch starts from loading, so
/// another seller's branding is never shown (P03).
@Riverpod(retry: _noRetry)
Future<InvoiceTemplate> invoiceTemplate(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedInvoiceEditorAnswer();
  return ref
      .read(invoiceEditorRepositoryProvider)
      .sellerTemplate(workspace.companyId);
}
