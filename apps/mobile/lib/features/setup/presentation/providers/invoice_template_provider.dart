import 'package:image_picker/image_picker.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_template_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The verified seller and the template of one format. A switch starts from
/// loading, so another company's details are never shown (P03).
class InvoiceTemplateData {
  const InvoiceTemplateData(this.seller, this.template, this.format);

  final InvoiceSeller seller;
  final InvoiceTemplate template;
  final InvoiceFormat format;
}

/// [format] `null` picks the default for the company's registration, which
/// the server tells with the VAT template (the layout is chosen before
/// anything is shown). The seller the server reports must be the workspace's
/// company before anything can be edited.
@Riverpod(retry: _noRetry)
Future<InvoiceTemplateData> invoiceTemplate(
  Ref ref,
  InvoiceFormat? format,
) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedInvoiceTemplate();
  final repository = ref.read(invoiceTemplateRepositoryProvider);
  final seller = await repository.seller();
  if (seller.companyId != workspace.companyId) {
    throw const MalformedInvoiceTemplate();
  }
  var chosen = format ?? InvoiceFormat.vat;
  var template = await repository.template(seller.companyId, chosen);
  if (format == null) {
    final preferred = defaultFormat(template.vatRegistration);
    if (preferred != chosen) {
      chosen = preferred;
      template = await repository.template(seller.companyId, chosen);
    }
  }
  return InvoiceTemplateData(seller, template, chosen);
}

/// The saved series, for the read-only overview.
@Riverpod(retry: _noRetry)
Future<BranchSeries> invoiceBranchSeries(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedInvoiceTemplate();
  return ref.read(invoiceTemplateRepositoryProvider).branchSeries();
}

/// The phone's photos, behind a provider so tests use a fake.
class LogoPicker {
  const LogoPicker();

  /// `null` when the user backed out.
  Future<({String name, List<int> bytes})?> pick() async {
    final photo = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      maxWidth: 1200,
      maxHeight: 1200,
      requestFullMetadata: false,
    );
    if (photo == null) return null;
    return (name: photo.name, bytes: await photo.readAsBytes());
  }
}

@Riverpod(keepAlive: true)
LogoPicker logoPicker(Ref ref) => const LogoPicker();
