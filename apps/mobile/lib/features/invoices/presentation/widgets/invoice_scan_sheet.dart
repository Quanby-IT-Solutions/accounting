import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/ocr_capture.dart';
import 'package:mobile/features/invoices/data/ocr_upload.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';

/// INV-12: photograph or pick a paper invoice and send it to OCR. The sheet
/// gives the OCR result back to the editor, which keeps it for review
/// (INV-13). Nothing here reads or changes the invoice draft.

const scanDocumentLabel = 'Scan document';
const takePhotoLabel = 'Take photo';
const choosePhotoLabel = 'Choose photo';
const chooseFileLabel = 'Choose file';
const cancelScanLabel = 'Cancel scan';
const scanRulesText =
    'JPEG, PNG, TIFF or a single-page PDF, up to 5 MB. HEIC photos are '
    'turned into JPEG first.';
const scanCheckingText = 'Checking the file\u2026';
const scanReadingText = 'Reading the document\u2026';
const scanCancelledText =
    'Scan cancelled. The upload was released. Your invoice was not changed.';
const scanFailedSuffix = 'Your invoice was not changed.';
const scanUnexpectedText = 'The scan could not be finished. Try again later.';

/// Opens the sheet. Returns the OCR result, or `null` when the user closed
/// it, cancelled, or the workspace changed.
Future<OcrResult?> showInvoiceScanSheet(BuildContext context) =>
    showModalBottomSheet<OcrResult>(
      useRootNavigator: true,
      useSafeArea: true,

      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const InvoiceScanSheet(),
    );

enum _Phase { idle, checking, uploading, processing }

class InvoiceScanSheet extends ConsumerStatefulWidget {
  const InvoiceScanSheet({super.key});

  @override
  ConsumerState<InvoiceScanSheet> createState() => _InvoiceScanSheetState();
}

class _InvoiceScanSheetState extends ConsumerState<InvoiceScanSheet> {
  _Phase _phase = _Phase.idle;
  double _sent = 0;
  String? _error;
  String? _notice;
  OcrScanCancel? _cancel;
  bool _closing = false;
  late final Workspace? _workspace;

  bool get _busy => _phase != _Phase.idle;

  @override
  void initState() {
    super.initState();
    _workspace = ref.read(currentWorkspaceProvider);
  }

  @override
  void dispose() {
    // Closed while a scan runs: stop it and release the upload.
    _cancel?.cancel();
    super.dispose();
  }

  void _show({String? error, String? notice}) {
    if (!mounted) return;
    setState(() {
      _phase = _Phase.idle;
      _cancel = null;
      _error = error;
      _notice = notice;
    });
  }

  Future<void> _run(Future<PickedOcrSource?> Function(OcrSourcePicker) pick) {
    final picker = ref.read(ocrSourcePickerProvider);
    return _scan(() => pick(picker), picker);
  }

  Future<void> _scan(
    Future<PickedOcrSource?> Function() pick,
    OcrSourcePicker picker,
  ) async {
    if (_busy) return;
    setState(() {
      _error = null;
      _notice = null;
    });
    final PickedOcrSource? picked;
    try {
      picked = await pick();
    } on OcrCaptureProblem catch (problem) {
      return _show(error: problem.message);
    } on OcrFileProblem catch (problem) {
      return _show(error: problem.message);
    } on Object {
      return _show(
        error: const OcrCaptureProblem(
          OcrCaptureProblemKind.unreadable,
        ).message,
      );
    }
    if (picked == null || !mounted) return;
    setState(() => _phase = _Phase.checking);
    final OcrSourceFile file;
    try {
      file = await prepareOcrFile(
        name: picked.name,
        bytes: picked.bytes,
        convertHeic: picker.convertHeic,
      );
    } on OcrFileProblem catch (problem) {
      return _show(error: problem.message);
    }
    if (!mounted) return;
    final cancel = OcrScanCancel();
    setState(() {
      _cancel = cancel;
      _phase = _Phase.uploading;
      _sent = 0;
    });
    try {
      final result = await ref
          .read(ocrUploadClientProvider)
          .scan(
            file,
            cancel: cancel,
            onProgress: (stage, sent) {
              if (!mounted || cancel.isCancelled) return;
              setState(() {
                _sent = sent;
                _phase = stage == OcrScanStage.processing
                    ? _Phase.processing
                    : _Phase.uploading;
              });
            },
          );
      // A late answer for a scan that was cancelled, or sent before a
      // workspace switch, is dropped (RF-2).
      if (!mounted || cancel.isCancelled) return;
      if (!sameWorkspace(_workspace, ref.read(currentWorkspaceProvider))) {
        return;
      }
      Navigator.of(context).pop(result);
    } on OcrUploadCancelled {
      _show(notice: scanCancelledText);
    } on OcrUploadFailure catch (failure) {
      _show(error: '${failure.message} $scanFailedSuffix');
    } on Object {
      _show(error: '$scanUnexpectedText $scanFailedSuffix');
    }
  }

  void _stop() => _cancel?.cancel();

  @override
  Widget build(BuildContext context) {
    // A switch ends the scan: its answer belongs to the other company.
    ref.listen(currentWorkspaceProvider, (_, next) {
      if (_closing || !mounted || sameWorkspace(_workspace, next)) return;
      _closing = true;
      _cancel?.cancel();
      Navigator.of(context).pop();
    });
    final theme = Theme.of(context);
    final busy = _busy;
    final scanning = _phase == _Phase.uploading || _phase == _Phase.processing;
    return PopScope(
      canPop: !scanning,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _stop();
      },
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Semantics(
                header: true,
                child: Text(
                  'Scan a paper invoice',
                  style: theme.textTheme.titleLarge,
                ),
              ),
              const SizedBox(height: 4),
              Text(scanRulesText, style: theme.textTheme.bodySmall),
              const SizedBox(height: 16),
              if (busy) ...[
                Semantics(
                  liveRegion: true,
                  child: Text(switch (_phase) {
                    _Phase.checking => scanCheckingText,
                    _Phase.processing => scanReadingText,
                    _ => 'Uploading ${(_sent * 100).floor()}%',
                  }),
                ),
                const SizedBox(height: 8),
                LinearProgressIndicator(
                  key: const ValueKey('ocr-scan-progress'),
                  value: _phase == _Phase.uploading ? _sent : null,
                ),
                const SizedBox(height: 12),
                if (scanning)
                  OutlinedButton.icon(
                    key: const ValueKey('ocr-scan-cancel'),
                    onPressed: _stop,
                    icon: const Icon(Icons.close),
                    label: const Text(cancelScanLabel),
                  ),
              ] else ...[
                if (_error != null)
                  Semantics(
                    liveRegion: true,
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Text(
                        _error!,
                        key: const ValueKey('ocr-scan-error'),
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: theme.colorScheme.error,
                        ),
                      ),
                    ),
                  ),
                if (_notice != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Text(
                      _notice!,
                      key: const ValueKey('ocr-scan-notice'),
                    ),
                  ),
                FilledButton.icon(
                  key: const ValueKey('ocr-take-photo'),
                  onPressed: () => _run((p) => p.takePhoto()),
                  icon: const Icon(Icons.photo_camera_outlined),
                  label: const Text(takePhotoLabel),
                ),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  key: const ValueKey('ocr-choose-photo'),
                  onPressed: () => _run((p) => p.choosePhoto()),
                  icon: const Icon(Icons.photo_library_outlined),
                  label: const Text(choosePhotoLabel),
                ),
                const SizedBox(height: 8),
                // Always offered: a refused camera or a bad photo never
                // blocks a file upload (AC4).
                OutlinedButton.icon(
                  key: const ValueKey('ocr-choose-file'),
                  onPressed: () => _run((p) => p.chooseFile()),
                  icon: const Icon(Icons.upload_file_outlined),
                  label: const Text(chooseFileLabel),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// The editor's scan section: opens the sheet, and shows that a scan came
/// back. The invoice entries are never changed here; INV-13 reviews the
/// result and applies what the user confirms.
class InvoiceScanSection extends StatelessWidget {
  const InvoiceScanSection({
    super.key,
    required this.onScan,
    this.lastScan,
    this.autoApplied = false,
    this.appliedFields = 0,
    this.onReview,
  });

  final VoidCallback onScan;

  /// INV-13: the last scan was applied without review.
  final bool autoApplied;

  /// P7-1: how many entries the user applied from the last scan after its
  /// review. While it is above zero the summary says so instead of the
  /// "not changed" line.
  final int appliedFields;

  /// INV-13: opens the review of the last scan.
  final VoidCallback? onReview;

  /// The last OCR result for this editor, or `null`.
  final OcrResult? lastScan;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scan = lastScan;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        OutlinedButton.icon(
          key: const ValueKey('invoice-scan'),
          onPressed: onScan,
          icon: const Icon(Icons.document_scanner_outlined),
          label: const Text(scanDocumentLabel),
        ),
        if (scan != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Semantics(
              liveRegion: true,
              child: Text(
                autoApplied
                    ? autoAppliedText
                    : appliedFields > 0
                    ? scanAppliedSummary(appliedFields)
                    : scanSummary(scan),
                key: const ValueKey('invoice-scan-summary'),
                style: theme.textTheme.bodySmall,
              ),
            ),
          ),
        if (scan != null && onReview != null)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              key: const ValueKey('invoice-scan-review'),
              onPressed: onReview,
              child: const Text(reviewScanLabel),
            ),
          ),
      ],
    );
  }
}

/// INV-13: shown after a strong result was applied into an empty editor.
const autoAppliedText =
    'Applied from the scan: the buyer name and a source note, marked '
    '\u201cFrom OCR\u201d. Check them against the paper invoice. Add the '
    'lines from Review scan.';
const reviewScanLabel = 'Review scan';

/// P7-1: what the editor says once entries from a scan were applied, so the
/// "not changed" line doesn't outlive the apply.
String scanAppliedSummary(int fields) =>
    '$fields ${fields == 1 ? 'field' : 'fields'} applied from the scan.';

/// What the editor says about a scan that came back.
String scanSummary(OcrResult scan) {
  final fields = scan.readFields;
  final confidence = scan.overallConfidence.clamp(0, 100).round();
  final warnings = scan.warnings.length;
  return 'Scan read: $fields ${fields == 1 ? 'field' : 'fields'}, '
      '$confidence% confidence'
      '${warnings == 0 ? '' : ', $warnings ${warnings == 1 ? 'warning' : 'warnings'}'}'
      '. Your invoice was not changed.';
}
