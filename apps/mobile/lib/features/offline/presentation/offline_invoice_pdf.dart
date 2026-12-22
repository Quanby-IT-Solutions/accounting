import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_draft_events.dart';
import 'package:mobile/features/offline/data/offline_invoice_face.dart';
import 'package:mobile/features/offline/data/offline_issue.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

/// RON-344: the official invoice issued on the phone, as a PDF made on the
/// phone with no network (`package:pdf`, then the existing PDF platform to
/// print or share). It prints the saved seller facts and the saved invoice
/// layout (`offline_issued_invoice.print_json`, kept when it was issued) with
/// the number, the printed date and the exact figures the sync will send.
///
/// It is not the server's PDF: the server renders a browser layout
/// (`buildReceiptDocumentMarkup`), the phone draws the same sections itself.
/// Where it differs is listed in `.ruler/mobile-rules.md` (RON-344). The
/// server's own PDF replaces it once the invoice has synced and is opened
/// online. The invoice QR is left out: it points at the invoice's server ID,
/// which doesn't exist until it syncs.

String _text(Object? value) => value is String ? value.trim() : '';

Map<String, Object?> _map(Object? value) =>
    value is Map ? value.map((k, v) => MapEntry('$k', v)) : const {};

/// `2026-12-15` as the server prints a date (`12/15/2026`).
String printedInvoiceDate(String iso) {
  final day = BusinessDate.tryParse(iso);
  if (day == null) return iso;
  final parts = day.toIso().split('-');
  return '${parts[1]}/${parts[2]}/${parts[0]}';
}

String _money(Object? value) {
  final text = _text(value);
  return text.isEmpty ? '' : formatMoney(text, symbol: '');
}

/// The seller's registration line, as the server prints it.
String sellerRegistrationLine(Map<String, Object?> seller) {
  final tin = _text(seller['sellerTin']).isEmpty
      ? '-'
      : _text(seller['sellerTin']);
  return switch (_text(seller['sellerVatRegistrationType'])) {
    'non_vat' => 'NON-VAT REG TIN $tin',
    'vat' => 'VAT REG TIN $tin',
    _ => 'TIN $tin',
  };
}

/// The label and value rows of the totals, from the exact printed figures.
List<(String, String)> invoiceTotalRows(Map<String, Object?> totals) {
  String field(String key) => _text(totals[key]);
  bool nonZero(String key) {
    final v = field(key);
    return v.isNotEmpty && v != '0.00' && v != '0';
  }

  return [
    ('Gross amount', field('grossAmount')),
    if (nonZero('discountAmount')) ('Less: discounts', field('discountAmount')),
    if (nonZero('statutoryDiscountAmount'))
      (
        'Less: statutory discount (SC/PWD/NAAC/MOV/SP)',
        field('statutoryDiscountAmount'),
      ),
    if (nonZero('outputVatAmount')) ('Add: VAT', field('outputVatAmount')),
    ('Total', field('netAmount')),
    ('Less: Creditable Withholding Tax (CWT)', field('withholdingTax')),
  ];
}

/// The invoice as a PDF built on the phone.
Future<Uint8List> offlineInvoicePdf(Map<String, Object?> printed) {
  final seller = _map(printed['seller']);
  final buyer = _map(printed['buyer']);
  final totals = _map(printed['totals']);
  final lines = [
    for (final line in printed['lines'] as List? ?? const []) _map(line),
  ];
  final documentNo = _text(printed['documentNo']);
  final title = _text(printed['documentTitle']).toUpperCase();
  final kind = title.replaceFirst(RegExp(r'\s*INVOICE\s*$'), '').trim();
  final sellerNonVat = _text(seller['sellerVatRegistrationType']) == 'non_vat';
  final cash = _text(printed['salesType']) != 'credit';
  final face = OfflineInvoiceFace(seller);
  final documentType = _text(printed['documentType']);
  final approved = face.approvedSeries(documentType, documentNo.length);
  final atp = face.permitOf(documentType, 'atpNo');
  final ptu = face.permitOf(documentType, 'ptuNo').isNotEmpty
      ? face.permitOf(documentType, 'ptuNo')
      : _text(seller['ptuNo']);
  const small = pw.TextStyle(fontSize: 7);
  pw.TextStyle bold(double size) =>
      pw.TextStyle(fontSize: size, fontWeight: pw.FontWeight.bold);
  pw.Widget row(String label, String value, {bool strong = false}) =>
      pw.Padding(
        padding: const pw.EdgeInsets.symmetric(vertical: 1.5),
        child: pw.Row(
          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Expanded(child: pw.Text(label, style: strong ? bold(9) : small)),
            pw.SizedBox(width: 6),
            pw.Text(
              _money(value),
              style: strong ? bold(9) : const pw.TextStyle(fontSize: 8),
            ),
          ],
        ),
      );
  pw.Widget buyerRow(String label, String value) => pw.Padding(
    padding: const pw.EdgeInsets.symmetric(vertical: 1),
    child: pw.Row(
      crossAxisAlignment: pw.CrossAxisAlignment.start,
      children: [
        pw.SizedBox(
          width: 92,
          child: pw.Text(label, style: const pw.TextStyle(fontSize: 8)),
        ),
        pw.Text(': ', style: const pw.TextStyle(fontSize: 8)),
        pw.Expanded(
          child: pw.Text(
            value.isEmpty ? '-' : value,
            style: pw.TextStyle(fontSize: 8, fontWeight: pw.FontWeight.bold),
          ),
        ),
      ],
    ),
  );
  final blankRows = lines.length >= 4 ? 0 : 4 - lines.length;
  final doc = pw.Document(
    title: 'Invoice $documentNo',
    author: _text(seller['sellerRegisteredName']),
  );
  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.all(28),
      footer: (context) => pw.Align(
        alignment: pw.Alignment.centerRight,
        child: pw.Text(
          'Invoice $documentNo. Page ${context.pageNumber} of '
          '${context.pagesCount}',
          style: small,
        ),
      ),
      build: (context) => [
        pw.Container(
          decoration: pw.BoxDecoration(border: pw.Border.all(width: 0.8)),
          padding: const pw.EdgeInsets.all(12),
          child: pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.stretch,
            children: [
              pw.Row(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Expanded(
                    child: pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.start,
                      children: [
                        if (_text(seller['brandName']).isNotEmpty)
                          pw.Text(_text(seller['brandName']), style: bold(12)),
                        if (_text(seller['brandSubtitle']).isNotEmpty)
                          pw.Text(_text(seller['brandSubtitle']), style: small),
                        pw.Text(
                          _text(seller['sellerRegisteredName']),
                          style: bold(10),
                        ),
                        pw.Text(
                          sellerRegistrationLine(seller),
                          style: const pw.TextStyle(fontSize: 8),
                        ),
                        pw.Text(
                          _text(seller['sellerAddress']).isEmpty
                              ? '-'
                              : _text(seller['sellerAddress']),
                          style: const pw.TextStyle(fontSize: 8),
                        ),
                      ],
                    ),
                  ),
                  pw.SizedBox(width: 12),
                  pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.end,
                    children: [
                      if (kind.isNotEmpty) pw.Text(kind, style: bold(9)),
                      pw.Text('INVOICE', style: bold(20)),
                      pw.Text('Invoice No. $documentNo', style: bold(10)),
                    ],
                  ),
                ],
              ),
              pw.SizedBox(height: 8),
              pw.Row(
                mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                children: [
                  pw.Text(
                    '${cash ? '[X]' : '[ ]'} CASH SALES    '
                    '${cash ? '[ ]' : '[X]'} CHARGE SALES',
                    style: const pw.TextStyle(fontSize: 8),
                  ),
                  pw.Text(
                    'Date: ${printedInvoiceDate(_text(printed['issuedDate']))}',
                    style: bold(9),
                  ),
                ],
              ),
              pw.SizedBox(height: 6),
              pw.Text('SOLD TO:', style: bold(8)),
              buyerRow(
                'Registered Name',
                _text(buyer['name']).isEmpty
                    ? 'Walk-in Customer'
                    : _text(buyer['name']),
              ),
              buyerRow('TIN', _text(buyer['tin'])),
              buyerRow('Business Address', _text(buyer['address'])),
              if (!cash && _text(printed['dueDate']).isNotEmpty)
                buyerRow(
                  'Due date',
                  printedInvoiceDate(_text(printed['dueDate'])),
                ),
              if (!cash && _text(printed['terms']).isNotEmpty)
                buyerRow('Terms', _text(printed['terms'])),
              pw.SizedBox(height: 8),
              pw.TableHelper.fromTextArray(
                headers: [
                  'Item Description/ Nature of Service',
                  'Unit',
                  'Quantity',
                  'Unit Price',
                  'Amount',
                ],
                data: [
                  for (final line in lines)
                    [
                      _text(line['description']),
                      _text(line['unit']),
                      _text(line['quantity']),
                      _money(line['unitPrice']),
                      _money(line['amount']),
                    ],
                  for (var i = 0; i < blankRows; i++) ['', '', '', '', ' '],
                ],
                columnWidths: {
                  0: const pw.FlexColumnWidth(4),
                  1: const pw.FlexColumnWidth(1),
                  2: const pw.FlexColumnWidth(1.2),
                  3: const pw.FlexColumnWidth(1.6),
                  4: const pw.FlexColumnWidth(1.6),
                },
                cellAlignments: {
                  2: pw.Alignment.centerRight,
                  3: pw.Alignment.centerRight,
                  4: pw.Alignment.centerRight,
                },
                cellStyle: const pw.TextStyle(fontSize: 8),
                headerStyle: bold(8),
                border: pw.TableBorder.all(width: 0.5),
              ),
              pw.SizedBox(height: 8),
              pw.Row(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Expanded(
                    child: pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.stretch,
                      children: [
                        if (!sellerNonVat) ...[
                          row('VATable Sales', _text(totals['vatableAmount'])),
                          row('VAT Amount', _text(totals['outputVatAmount'])),
                          row(
                            'VAT Exempt Sales',
                            _text(totals['vatExemptAmount']),
                          ),
                          row(
                            'Zero-Rated Sales',
                            _text(totals['zeroRatedAmount']),
                          ),
                        ] else
                          row(
                            'Non-VAT Sales',
                            _text(totals['vatExemptAmount']),
                          ),
                      ],
                    ),
                  ),
                  pw.SizedBox(width: 16),
                  pw.Expanded(
                    child: pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.stretch,
                      children: [
                        for (final (label, value) in invoiceTotalRows(totals))
                          row(label, value),
                        pw.Divider(thickness: 0.6),
                        row(
                          'TOTAL AMOUNT DUE',
                          _text(totals['amountDue']),
                          strong: true,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              if (_text(totals['statutoryDiscountAmount']).isNotEmpty &&
                  _text(totals['statutoryDiscountAmount']) != '0.00') ...[
                pw.SizedBox(height: 6),
                pw.Text(
                  'SC/PWD/NAAC/MOV/Solo Parent ID No.: '
                  '${_text(printed['beneficiaryIdNo']).isEmpty ? '-' : _text(printed['beneficiaryIdNo'])}',
                  style: const pw.TextStyle(fontSize: 8),
                ),
                pw.Text(
                  'Signature: ______________________',
                  style: const pw.TextStyle(fontSize: 8),
                ),
              ],
              pw.SizedBox(height: 10),
              pw.Divider(thickness: 0.4),
              if (_text(seller['eInvoicePermitNo']).isNotEmpty)
                pw.Text(
                  'PERMIT TO ISSUE E-INVOICE / E-RECEIPT NO.: '
                  '${_text(seller['eInvoicePermitNo'])}'
                  '${_text(seller['eInvoicePermitIssuedAt']).isEmpty ? '' : '  DATE ISSUED: ${_text(seller['eInvoicePermitIssuedAt'])}'}'
                  '${_text(seller['eInvoicePermitValidUntil']).isEmpty ? '' : '  VALID UNTIL: ${_text(seller['eInvoicePermitValidUntil'])}'}',
                  style: small,
                ),
              if (atp.isNotEmpty)
                pw.Text('BIR AUTHORITY TO PRINT: $atp', style: small),
              if (ptu.isNotEmpty)
                pw.Text('BIR FINAL PERMIT TO USE NO.: $ptu', style: small),
              pw.Text(
                'APPROVED SERIES: ${approved.isEmpty ? '-' : approved}',
                style: small,
              ),
              if (_text(seller['posSupplierName']).isNotEmpty)
                pw.Text(
                  'ACCREDITED POS SUPPLIER: ${_text(seller['posSupplierName'])}'
                  '${_text(seller['posSupplierAddress']).isEmpty ? '' : ', ${_text(seller['posSupplierAddress'])}'}'
                  '${_text(seller['posSupplierTin']).isEmpty ? '' : '  TIN: ${_text(seller['posSupplierTin'])}'}'
                  '${_text(seller['posSupplierAccreditationNo']).isEmpty ? '' : '  ACCREDITATION NO.: ${_text(seller['posSupplierAccreditationNo'])}'}',
                  style: small,
                ),
            ],
          ),
        ),
        pw.SizedBox(height: 6),
        if (_text(seller['footer']).isNotEmpty)
          pw.Text(_text(seller['footer']), style: small),
        // The standard PDF font has no em dash: the identity prints with a
        // hyphen in its place; the name and version are the registered ones.
        pw.Text(
          'Generated by ${offlineSoftwareIdentity.replaceAll('\u2014', '-')}',
          style: small,
        ),
        pw.SizedBox(height: 4),
        pw.Text(
          'Issued offline on this phone with a reserved invoice number. '
          'Offline draft reference ${_text(printed['offReference'])}. '
          'Captured ${_when(printed['capturedAt'])}; issued '
          '${_when(printed['issuedAt'])} (phone time, Philippines). The '
          'server records this invoice when it syncs.',
          style: small,
        ),
      ],
    ),
  );
  return doc.save();
}

String _when(Object? instant) {
  final at = DateTime.tryParse(_text(instant));
  return at == null ? '-' : formatManilaInstant(at);
}

/// The file name of an issued invoice (its printed number; no buyer).
String offlineInvoiceFileName(OfflineIssuedInvoice row) =>
    'invoice-${row.invoiceNo}';

/// Prints or shares [row]'s official invoice through the PDF platform, with no
/// network. The `printed` event of its draft is recorded once the file is
/// handed over (RON-339), and delivered with the next sync.
Future<void> printOfflineInvoice(
  BuildContext context,
  WidgetRef ref,
  OfflineIssuedInvoice row, {
  required bool share,
}) async {
  final workspace = ref.read(currentWorkspaceProvider);
  if (workspace == null) return;
  final messenger = ScaffoldMessenger.maybeOf(context);
  try {
    final bytes = await offlineInvoicePdf(row.printed);
    final platform = ref.read(pdfPlatformProvider);
    final name = offlineInvoiceFileName(row);
    final handedOff = share
        ? platform.share(bytes, '$name.pdf')
        : platform.print(bytes, name);
    try {
      final own = CacheContext.of(workspace);
      final draft = await ref
          .read(offlineDraftStoreProvider)
          .find(own, row.operationUuid);
      if (draft != null) {
        await ref
            .read(offlineDraftEventStoreProvider)
            .record(own, draft, OfflineDraftEventKind.printed);
      }
    } catch (_) {
      // The invoice still prints; the trail is best effort on the phone.
    }
    await handedOff;
  } catch (_) {
    messenger?.showSnackBar(
      const SnackBar(
        behavior: SnackBarBehavior.floating,
        content: Text('The invoice couldn’t be made. It is still saved.'),
      ),
    );
  }
}
