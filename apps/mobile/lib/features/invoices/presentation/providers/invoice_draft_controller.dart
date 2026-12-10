import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';

/// How long the editor waits after the last change before it asks the
/// server for the totals.
const previewDebounce = Duration(milliseconds: 600);

/// Where the server preview is (INV-5 AC2, AC3).
enum PreviewPhase {
  /// No buyer name or no line yet: nothing is asked.
  idle,

  /// A change is waiting for the debounce.
  waiting,

  /// Asked; no answer yet.
  loading,

  /// The server priced it.
  ready,

  /// The server refused it with reasons, shown by line and field.
  refused,

  /// No usable answer (offline, 5xx, malformed).
  failed,
}

/// The line fields that show their own error under the field.
const linePreviewFields = {'quantity', 'unitPrice'};

/// The new-invoice editor's state (INV-5): the buyer, the lines, the notes
/// and the server preview. The section widgets read it and call it; it owns
/// the debounce and drops any answer that no longer matches (an older
/// request, or one sent before a workspace switch, P03).
///
/// Later tickets (INV-6 to INV-14) add their own fields and sections here.
class InvoiceDraftController extends ChangeNotifier {
  InvoiceDraftController({
    required Future<InvoicePreview> Function(Map<String, Object?> body) send,
    required Workspace? workspace,
    this.debounce = previewDebounce,
    this.onDirtyChanged,
    DateTime Function()? clock,
  }) : _send = send,
       _workspace = workspace,
       _clock = clock ?? DateTime.now;

  final Future<InvoicePreview> Function(Map<String, Object?> body) _send;
  final Duration debounce;

  /// Told when the editor starts or stops holding unsaved input (RF-2).
  final void Function(bool dirty)? onDirtyChanged;
  final DateTime Function() _clock;

  Workspace? _workspace;
  BuyerPick _buyer = BuyerPick.empty;
  final _lines = <LinePick>[];
  final _lineKeys = <int>[];
  int _nextLineKey = 0;
  String _notes = '';

  PreviewPhase _phase = PreviewPhase.idle;
  InvoicePreview? _preview;
  List<PreviewFieldError> _errors = const [];
  Object? _failure;

  Timer? _timer;
  int _request = 0;
  bool _dirty = false;
  bool _disposed = false;

  Workspace? get workspace => _workspace;
  BuyerPick get buyer => _buyer;
  List<LinePick> get lines => List.unmodifiable(_lines);

  /// A stable key for line [index], so its fields keep their text when an
  /// earlier line is removed.
  int lineKey(int index) => _lineKeys[index];
  String get notes => _notes;
  PreviewPhase get phase => _phase;

  /// The last totals the server sent for the current input, or `null`.
  InvoicePreview? get preview => _preview;
  Object? get failure => _failure;
  bool get dirty => _dirty;

  /// Whether the server is asked: a buyer name, at least one line and a
  /// concrete branch.
  bool get canPreview =>
      _buyer.name.trim().isNotEmpty &&
      _lines.isNotEmpty &&
      _workspace?.branchId != null;

  /// Whether anything has been entered.
  bool get hasInput =>
      _buyer.name.isNotEmpty ||
      _buyer.customer != null ||
      _lines.isNotEmpty ||
      _notes.trim().isNotEmpty;

  /// The reasons the server gave for line [index]'s [field].
  List<String> lineFieldErrors(int index, String field) => [
    for (final error in _errors)
      if (error.line == index + 1 && error.field == field) error.message,
  ];

  /// The reasons for line [index] that no field of its own shows.
  List<String> lineErrors(int index) => [
    for (final error in _errors)
      if (error.line == index + 1 && !linePreviewFields.contains(error.field))
        error.message,
  ];

  /// The reasons about the buyer.
  List<String> get buyerErrors => [
    for (final error in _errors)
      if (error.line == null && error.field == 'customerId') error.message,
  ];

  /// The reasons about the whole invoice, or about a line the editor does
  /// not hold.
  List<String> get invoiceErrors => [
    for (final error in _errors)
      if ((error.line == null && error.field != 'customerId') ||
          (error.line != null && error.line! > _lines.length))
        error.message,
  ];

  void setBuyer(BuyerPick buyer) {
    if (identical(buyer, _buyer)) return;
    _buyer = buyer;
    _changed();
  }

  void addItem(CatalogItem item) {
    _lines.add(LinePick(item));
    _lineKeys.add(_nextLineKey++);
    _changed();
  }

  void removeLine(int index) {
    _lines.removeAt(index);
    _lineKeys.removeAt(index);
    // The reasons were numbered for the old lines.
    _errors = const [];
    _changed();
  }

  void setQuantity(int index, String quantity) {
    if (_lines[index].quantity == quantity) return;
    _lines[index] = _lines[index].withQuantity(quantity);
    _changed();
  }

  void setUnitPrice(int index, String unitPrice) {
    if (_lines[index].unitPrice == unitPrice) return;
    _lines[index] = _lines[index].withUnitPrice(unitPrice);
    _changed();
  }

  void setNotes(String notes) {
    if (_notes == notes) return;
    _notes = notes;
    _changed();
  }

  /// Asks again now, after a failed preview.
  void retry() {
    if (!canPreview) return;
    _timer?.cancel();
    unawaited(_ask());
  }

  /// The workspace changed to [next]: a switch drops everything entered in
  /// the other company, and any answer still on its way (P03).
  void switchedTo(Workspace? next) {
    if (sameWorkspace(_workspace, next)) return;
    _workspace = next;
    _timer?.cancel();
    _request++;
    _buyer = BuyerPick.empty;
    _lines.clear();
    _lineKeys.clear();
    _notes = '';
    _preview = null;
    _errors = const [];
    _failure = null;
    _phase = PreviewPhase.idle;
    _setDirty(false);
    notifyListeners();
  }

  void _changed() {
    _setDirty(hasInput);
    _timer?.cancel();
    // Any answer to an earlier request is now out of date.
    _request++;
    if (canPreview) {
      _phase = PreviewPhase.waiting;
      _timer = Timer(debounce, () => unawaited(_ask()));
    } else {
      _phase = PreviewPhase.idle;
      _preview = null;
      _errors = const [];
      _failure = null;
    }
    notifyListeners();
  }

  Future<void> _ask() async {
    final workspace = _workspace;
    final branchId = workspace?.branchId;
    if (_disposed || workspace == null || branchId == null || !canPreview) {
      return;
    }
    final request = ++_request;
    _phase = PreviewPhase.loading;
    notifyListeners();
    final body = previewBody(
      companyId: workspace.companyId,
      branchId: branchId,
      buyer: _buyer,
      lines: _lines,
      notes: _notes,
      now: _clock(),
    );
    bool current() =>
        !_disposed &&
        request == _request &&
        sameWorkspace(workspace, _workspace);
    try {
      final preview = await _send(body);
      if (!current()) return;
      _preview = preview;
      _errors = const [];
      _failure = null;
      _phase = PreviewPhase.ready;
    } on InvoicePreviewRefused catch (refused) {
      if (!current()) return;
      // The entries stay as typed; only the reasons are shown (AC3).
      _preview = null;
      _errors = refused.errors;
      _failure = null;
      _phase = PreviewPhase.refused;
    } catch (error) {
      if (!current()) return;
      _preview = null;
      _errors = const [];
      _failure = error;
      _phase = PreviewPhase.failed;
    }
    notifyListeners();
  }

  void _setDirty(bool dirty) {
    if (_dirty == dirty) return;
    _dirty = dirty;
    onDirtyChanged?.call(dirty);
  }

  @override
  void dispose() {
    _disposed = true;
    _timer?.cancel();
    super.dispose();
  }
}
