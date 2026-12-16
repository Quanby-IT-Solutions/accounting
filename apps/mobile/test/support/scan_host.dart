// RON-419: the create form no longer opens the paper scan (the web has none),
// so a test opens the sheet and its review here.
import 'package:flutter/material.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/ocr_review.dart';
import 'package:mobile/features/invoices/data/ocr_upload.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_ocr_review_sheet.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_scan_sheet.dart';

class ScanHost extends StatefulWidget {
  const ScanHost({
    super.key,
    this.review = false,
    this.buyer = BuyerPick.empty,
    this.notes = '',
  });

  /// Opens the review of what was read.
  final bool review;
  final BuyerPick buyer;
  final String notes;

  @override
  State<ScanHost> createState() => ScanHostState();
}

class ScanHostState extends State<ScanHost> {
  /// What the sheet answered, and what the review confirmed.
  OcrResult? result;
  OcrApplyChoice? choice;

  Future<void> _scan() async {
    final read = await showInvoiceScanSheet(context);
    if (!mounted) return;
    setState(() => result = read);
    if (read == null || !widget.review) return;
    final picked = await showOcrReviewSheet(
      context,
      proposal: proposeInvoice(read),
      currentBuyer: widget.buyer,
      currentNotes: widget.notes,
    );
    if (mounted) setState(() => choice = picked);
  }

  @override
  Widget build(BuildContext context) => Center(
    child: TextButton(
      key: const ValueKey('invoice-scan'),
      onPressed: _scan,
      child: const Text('open'),
    ),
  );
}
