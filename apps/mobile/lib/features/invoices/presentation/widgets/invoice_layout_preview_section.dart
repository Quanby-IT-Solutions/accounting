import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/data/invoice_layout_preview.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';

/// RON-314: the printed layout under the editor's totals.

const showLayoutLabel = 'Show printed layout';
const hideLayoutLabel = 'Hide printed layout';
const layoutHelpText =
    'A draft copy from the server, not an invoice. It updates shortly after '
    'each edit.';
const layoutWaitingText = 'The layout shows once the server preview is ready.';
const layoutFailedText = 'The printed layout could not be loaded.';

/// Closed until asked for. While open it follows the entries: each edit asks
/// the server for totals once typing pauses (the editor's debounce), and the
/// layout is rendered again when what it prints changed. One render is in
/// flight at most: a newer one cancels it.
class InvoiceLayoutPreviewSection extends ConsumerStatefulWidget {
  const InvoiceLayoutPreviewSection({super.key, required this.controller});

  final InvoiceDraftController controller;

  @override
  ConsumerState<InvoiceLayoutPreviewSection> createState() =>
      _InvoiceLayoutPreviewSectionState();
}

class _InvoiceLayoutPreviewSectionState
    extends ConsumerState<InvoiceLayoutPreviewSection> {
  bool _open = false;

  /// What was last asked for, so an unchanged layout is not rendered again.
  String? _asked;
  Uint8List? _pdf;
  bool _failed = false;
  int _request = 0;
  CancelToken? _inFlight;

  /// Cancels the render in flight and ignores whatever it answers.
  void _drop() {
    _request++;
    _inFlight?.cancel();
    _inFlight = null;
  }

  /// Back to nothing shown.
  void _forget() {
    _drop();
    _asked = null;
    _pdf = null;
    _failed = false;
  }

  @override
  void dispose() {
    _drop();
    super.dispose();
  }

  Map<String, Object?>? _receipt() {
    final draft = widget.controller;
    final workspace = draft.workspace;
    final preview = draft.preview;
    final branchId = workspace?.branchId;
    if (workspace == null ||
        branchId == null ||
        preview == null ||
        draft.previewStale ||
        draft.phase != PreviewPhase.ready) {
      return null;
    }
    return previewReceipt(
      companyId: workspace.companyId,
      branchId: branchId,
      preview: preview,
      buyer: draft.buyer,
      lines: draft.lines,
      documentType: draft.documentType,
      saleType: draft.effectiveSaleType,
      dueDate: draft.dueDate,
      terms: draft.terms,
      beneficiaryIdType: draft.benefit.type,
      beneficiaryIdNo: draft.benefit.idNo,
    );
  }

  Future<void> _render(Map<String, Object?> receipt) async {
    _drop();
    final request = _request;
    final cancel = _inFlight = CancelToken();
    setState(() => _failed = false);
    try {
      final repository = ref.read(invoiceLayoutRepositoryProvider);
      final pdf = repository is CancellableLayoutRender
          ? await (repository as CancellableLayoutRender).renderUntil(
              receipt,
              cancel,
            )
          : await repository.render(receipt);
      if (!mounted || request != _request) return;
      setState(() => _pdf = pdf);
    } catch (_) {
      if (!mounted || request != _request) return;
      setState(() {
        _failed = true;
        _pdf = null;
      });
    }
  }

  void _retry() {
    setState(() {
      _asked = null;
      _failed = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    // Nothing left to preview (the buyer or the lines were cleared, or the
    // workspace changed): an earlier layout no longer shows the form.
    if (widget.controller.phase == PreviewPhase.idle) _forget();
    final receipt = _open ? _receipt() : null;
    if (receipt != null) {
      final asked = jsonEncode(receipt);
      if (asked != _asked) {
        _asked = asked;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && _asked == asked) _render(receipt);
        });
      }
    }
    final pdf = _pdf;
    return EditorGroup(
      title: 'Printed layout',
      children: [
        Text(layoutHelpText, style: helper),
        const SizedBox(height: AppSpacing.s8),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: OutlinedButton.icon(
            key: const ValueKey('invoice-layout-toggle'),
            onPressed: () => setState(() {
              _open = !_open;
              if (!_open) _forget();
            }),
            icon: Icon(
              _open ? Icons.visibility_off_outlined : Icons.article_outlined,
            ),
            label: Text(_open ? hideLayoutLabel : showLayoutLabel),
          ),
        ),
        if (_open) ...[
          const SizedBox(height: AppSpacing.s12),
          if (_failed) ...[
            Text(layoutFailedText, style: helper),
            const SizedBox(height: AppSpacing.s8),
            OutlinedButton(onPressed: _retry, child: const Text('Retry')),
          ] else if (pdf == null)
            receipt == null
                ? Text(layoutWaitingText, style: helper)
                : const LinearProgressIndicator(
                    semanticsLabel: 'Loading the printed layout',
                  )
          else
            // An A4 page at the width of the form.
            LayoutBuilder(
              builder: (context, box) => SizedBox(
                height: box.maxWidth * 1.414 + AppSpacing.s48,
                child: PdfPages(key: ObjectKey(pdf), bytes: pdf),
              ),
            ),
        ],
      ],
    );
  }
}
