import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_layout_preview.g.dart';

/// RON-314: the printed layout of an invoice that is still being edited, as
/// the web shows it beside its form. The server renders it
/// (`POST /accounting/invoice-pdf` with a `receipt`, marked as a draft) from
/// the entries and the figures of its own totals preview; nothing is saved
/// or numbered. The seller's details are the server's, from its template.

/// A server decimal string as the number the render request takes. Only for
/// the wire: nothing is added or rounded here (P05).
num _wire(String value) => num.tryParse(value.trim()) ?? 0;

/// The `receipt` the server renders: the buyer and entries as typed, the
/// amounts exactly as [preview] answered them.
Map<String, Object?> previewReceipt({
  required String companyId,
  required int branchId,
  required InvoicePreview preview,
  required BuyerPick buyer,
  required List<LinePick> lines,
  required InvoiceDocumentType documentType,
  required SaleType saleType,
  String documentNo = '',
  String dueDate = '',
  String terms = '',
  String beneficiaryIdType = '',
  String beneficiaryIdNo = '',
}) {
  final totals = {for (final (label, value) in preview.totals) label: value};
  num total(String label) => _wire(totals[label] ?? '0');
  final customer = buyer.customer;
  final tin = customer?.text('tin') ?? buyer.tin;
  final address = customer?.text('address') ?? buyer.address;
  final taxTypes = {
    for (final line in preview.lines)
      if (line.taxType.isNotEmpty) line.taxType,
  };
  final treatment = taxTypes.length > 1 ? 'mixed' : taxTypes.firstOrNull;
  String unit(PreviewLine line) =>
      line.lineNo > 0 && line.lineNo <= lines.length
      ? lines[line.lineNo - 1].unit
      : '';
  final first = preview.lines.firstOrNull;
  return {
    'companyId': companyId,
    'branchId': '$branchId',
    'terminalId': '',
    'documentNo': documentNo,
    'documentLabel': documentType.label,
    'isDraft': true,
    'transactionDate': preview.transactionDate,
    'salesType': saleType.wire,
    if (saleType == SaleType.charge && dueDate.isNotEmpty) 'dueDate': dueDate,
    if (saleType == SaleType.charge && terms.trim().isNotEmpty)
      'terms': terms.trim(),
    'customerName': buyer.name.trim(),
    if (tin.trim().isNotEmpty) 'customerTin': tin.trim(),
    if (address.trim().isNotEmpty) 'customerAddress': address.trim(),
    if (beneficiaryIdType.isNotEmpty) 'beneficiaryIdType': beneficiaryIdType,
    if (beneficiaryIdNo.trim().isNotEmpty)
      'beneficiaryIdNo': beneficiaryIdNo.trim(),
    'sellerVatRegistrationType': preview.sellerVatRegistrationType,
    'taxTreatment': ?treatment,
    'description': first?.description ?? '',
    'quantity': _wire(first?.quantity ?? '0'),
    'unitPrice': _wire(first?.unitPrice ?? '0'),
    'grossAmount': total('Gross amount'),
    'discountAmount': total('Discount'),
    'vatableSales': total('VATable sales'),
    'vatExemptSales': total('VAT-exempt sales'),
    'vatZeroRatedSales': total('Zero-rated sales'),
    'outputVat': total('VAT'),
    'netAmount': total('Net amount'),
    // A non-VAT seller's layout splits these; only a single treatment is
    // known without adding lines up.
    if (treatment == 'non_vat') 'nonVatSales': total('Net amount'),
    'scPwdDiscount': total('SC/PWD discount'),
    'statutoryDiscountAmount': total('SC/PWD discount'),
    'withholdingTax': total('Withholding tax'),
    'totalAmountDue': total('Amount due'),
    'calculationComplete': true,
    'lineItems': [
      for (final line in preview.lines)
        {
          'unit': unit(line),
          'description': line.description,
          if (line.taxType.isNotEmpty) 'taxType': line.taxType,
          'quantity': _wire(line.quantity),
          'unitPrice': _wire(line.unitPrice),
          'amount': _wire(line.netAmount),
          if (line.discountAmount.isNotEmpty)
            'discountAmount': _wire(line.discountAmount),
          'vatAmount': _wire(line.vatAmount),
          'vatInclusive': ?line.vatInclusive,
          'calculationComplete': true,
        },
    ],
  };
}

class InvoiceLayoutRepository {
  InvoiceLayoutRepository(this._dio);

  final Dio _dio;

  /// The PDF of [receipt]. Reading it changes nothing.
  Future<Uint8List> render(Map<String, Object?> receipt) =>
      _render(receipt, null);

  Future<Uint8List> _render(
    Map<String, Object?> receipt,
    CancelToken? cancel,
  ) async {
    final response = await _dio.post<List<int>>(
      ApiConstants.invoicePdf,
      data: {'receipt': receipt},
      cancelToken: cancel,
      options: Options(
        responseType: ResponseType.bytes,
        headers: {'Accept': 'application/pdf'},
      ),
    );
    final data = response.data;
    if (data == null ||
        data.length < 5 ||
        String.fromCharCodes(data.take(5)) != '%PDF-') {
      throw const MalformedDocument();
    }
    return Uint8List.fromList(data);
  }
}

/// A renderer whose request can be dropped once a newer one replaces it. The
/// server stops a render whose request goes away.
abstract interface class CancellableLayoutRender {
  Future<Uint8List> renderUntil(
    Map<String, Object?> receipt,
    CancelToken cancel,
  );
}

class _ServerLayoutRepository extends InvoiceLayoutRepository
    implements CancellableLayoutRender {
  _ServerLayoutRepository(super.dio);

  @override
  Future<Uint8List> renderUntil(
    Map<String, Object?> receipt,
    CancelToken cancel,
  ) => _render(receipt, cancel);
}

@riverpod
InvoiceLayoutRepository invoiceLayoutRepository(Ref ref) =>
    _ServerLayoutRepository(ref.watch(dioProvider));
