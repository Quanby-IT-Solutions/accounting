import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:mobile/features/invoices/data/invoice_benefit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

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

/// Where Create & Post is (INV-6).
enum SubmitPhase {
  /// Nothing sent yet, or the entries changed since a refusal.
  editing,

  /// The operation is saved and the request is on its way.
  sending,

  /// The server answered with the posted invoice.
  posted,

  /// The server refused it with reasons; nothing was saved.
  refused,

  /// The server refused it for lack of `invoice.post.write` (403).
  denied,

  /// The answer was lost: it may or may not have been posted (P08).
  unknown,
}

/// Shown when the operation could not be saved on the phone (nothing sent).
const recordSaveFailedText =
    'This invoice could not be prepared on this phone. Nothing was sent.';

/// The line fields that show their own error under the field.
const linePreviewFields = {'quantity', 'unitPrice'};

/// INV-9: the invoice field the CWT entry shows its own error under.
const withholdingPreviewField = 'withholdingTax';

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
    Future<PostedInvoice> Function(Map<String, Object?> body, String key)?
    create,
    OperationRecordStore Function()? records,
    this.onRegisterStale,
  }) : _send = send,
       _workspace = workspace,
       _clock = clock ?? DateTime.now,
       _create = create,
       _records = records;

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
  String _withholding = '';
  BenefitDraft _benefit = const BenefitDraft();

  /// INV-10 AC3: the beneficiary and lines when a verification was ticked,
  /// and the server's business date it was ticked for.
  String? _verifiedKey;
  String? _verifiedDate;
  bool _reverify = false;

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

  /// INV-9: the recorded CWT as typed; empty for none.
  String get withholdingTax => _withholding;

  /// INV-10: the statutory benefit as entered.
  BenefitDraft get benefit => _benefit;

  /// INV-10 AC3: the beneficiary, date or lines changed after verification,
  /// so the ticks were cleared and must be given again.
  bool get reverificationRequired => _reverify;
  PreviewPhase get phase => _phase;

  /// INV-9 AC4: the totals on screen are the server's answer to earlier
  /// entries; an updated answer is on its way. The phone never works out an
  /// amount of its own (P05), so nothing shown is a device figure.
  bool get previewStale =>
      _preview != null &&
      (_phase == PreviewPhase.waiting || _phase == PreviewPhase.loading);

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
      _notes.trim().isNotEmpty ||
      _withholding.trim().isNotEmpty ||
      _benefit.selected;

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

  /// INV-9: the reasons about the recorded CWT, shown under its field.
  List<String> get withholdingErrors => [
    for (final error in _errors)
      if (error.line == null && error.field == withholdingPreviewField)
        error.message,
  ];

  /// INV-10: the server's reasons about the beneficiary or verification,
  /// shown in the benefit section (AC2).
  List<String> get benefitErrors => [
    for (final error in _errors)
      if (error.line == null && benefitPreviewFields.contains(error.field))
        error.message,
  ];

  /// The reasons about the whole invoice, or about a line the editor does
  /// not hold.
  List<String> get invoiceErrors => [
    for (final error in _errors)
      if ((error.line == null &&
              error.field != 'customerId' &&
              error.field != withholdingPreviewField &&
              !benefitPreviewFields.contains(error.field)) ||
          (error.line != null && error.line! > _lines.length))
        error.message,
  ];

  void setBuyer(BuyerPick buyer) {
    if (locked) return;
    if (identical(buyer, _buyer)) return;
    _buyer = buyer;
    _changed();
  }

  /// Adds [item] as a line. INV-9: [taxConfigId] is the treatment its saved
  /// tax code names, when that one is allowed for the seller.
  void addItem(CatalogItem item, {String? taxConfigId}) {
    if (locked) return;
    _lines.add(LinePick(item, taxConfigId: taxConfigId));
    _lineKeys.add(_nextLineKey++);
    _changed();
  }

  void removeLine(int index) {
    if (locked) return;
    _lines.removeAt(index);
    _lineKeys.removeAt(index);
    // The reasons were numbered for the old lines.
    _errors = const [];
    _changed();
  }

  void setQuantity(int index, String quantity) {
    if (locked) return;
    if (_lines[index].quantity == quantity) return;
    _lines[index] = _lines[index].withQuantity(quantity);
    _changed();
  }

  void setUnitPrice(int index, String unitPrice) {
    if (locked) return;
    if (_lines[index].unitPrice == unitPrice) return;
    _lines[index] = _lines[index].withUnitPrice(unitPrice);
    _changed();
  }

  void setNotes(String notes) {
    if (locked) return;
    if (_notes == notes) return;
    _notes = notes;
    _changed();
  }

  /// INV-9: line [index]'s tax treatment, or `null` for the item's setting.
  void setLineTax(int index, String? taxConfigId) {
    if (locked) return;
    if (_lines[index].taxConfigId == taxConfigId) return;
    _lines[index] = _lines[index].withTaxConfig(taxConfigId);
    _changed();
  }

  /// INV-9: line [index]'s ordinary discount, as typed.
  void setLineDiscount(int index, String discount) {
    if (locked) return;
    if (_lines[index].discountAmount == discount) return;
    _lines[index] = _lines[index].withDiscount(discount);
    _changed();
  }

  /// INV-9: whether line [index]'s unit price includes VAT.
  void setLineVatInclusive(int index, bool inclusive) {
    if (locked) return;
    if (_lines[index].vatInclusive == inclusive) return;
    _lines[index] = _lines[index].withVatInclusive(inclusive);
    _changed();
  }

  /// INV-9: the CWT the buyer withholds, as typed.
  void setWithholdingTax(String amount) {
    if (locked) return;
    if (_withholding == amount) return;
    _withholding = amount;
    _changed();
  }

  /// INV-10: the beneficiary category; empty removes the benefit.
  void setBeneficiaryType(String type) {
    if (locked || _benefit.type == type) return;
    if (type.isEmpty) {
      _clearBenefit();
    } else {
      _benefit = _benefit.withType(type);
    }
    _changed();
  }

  /// INV-10: the beneficiary's ID number, as typed.
  void setBeneficiaryIdNo(String idNo) {
    if (locked || _benefit.idNo == idNo) return;
    _benefit = _benefit.withIdNo(idNo);
    _changed();
  }

  /// INV-10: the beneficiary's name, as typed.
  void setBeneficiaryName(String name) {
    if (locked || _benefit.name == name) return;
    _benefit = _benefit.withName(name);
    _changed();
  }

  /// INV-10: the beneficiary's address, as typed.
  void setBeneficiaryAddress(String address) {
    if (locked || _benefit.address == address) return;
    _benefit = _benefit.withAddress(address);
    _changed();
  }

  /// INV-10: a verification tick ([BenefitKey]). A tick records what it
  /// was given for, so a later change asks for it again (AC3).
  void setBenefitFlag(String key, bool value) {
    if (locked || _benefit.flag(key) == value) return;
    _benefit = _benefit.withFlag(key, value);
    if (value) {
      _verifiedKey = _benefitContext();
      _verifiedDate = _preview?.transactionDate;
      _reverify = false;
    }
    _changed();
  }

  /// INV-10: a verification entry ([BenefitKey]), as typed.
  void setBenefitText(String key, String value) {
    if (locked || _benefit.text(key) == value) return;
    _benefit = _benefit.withText(key, value);
    _changed();
  }

  /// What a verification is given for: the beneficiary and every line.
  String _benefitContext() => [
    _benefit.type,
    _benefit.idNo.trim(),
    _benefit.name.trim(),
    _benefit.address.trim(),
    for (final line in _lines)
      [
        line.itemId,
        line.quantity.trim(),
        line.unitPrice.trim(),
        line.discountAmount.trim(),
        line.taxConfigId ?? '',
        line.vatInclusive,
      ].join('|'),
  ].join('\n');

  /// AC3: clears the ticks once the beneficiary or lines differ from what
  /// they were given for.
  void _checkReverify() {
    if (!_benefit.anyVerified || _verifiedKey == null) return;
    if (_benefitContext() == _verifiedKey) return;
    _requireReverify();
  }

  void _requireReverify() {
    _benefit = _benefit.unverified();
    _verifiedKey = null;
    _verifiedDate = null;
    _reverify = true;
  }

  void _clearBenefit() {
    _benefit = const BenefitDraft();
    _verifiedKey = null;
    _verifiedDate = null;
    _reverify = false;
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
    _withholding = '';
    _clearBenefit();
    _preview = null;
    _errors = const [];
    _failure = null;
    _phase = PreviewPhase.idle;
    _resetSubmit();
    _setDirty(false);
    notifyListeners();
  }

  void _changed() {
    _checkReverify();
    if (_submit == SubmitPhase.refused || _submit == SubmitPhase.denied) {
      // A changed invoice is a new intent; the old reasons no longer apply.
      _submit = SubmitPhase.editing;
      _submitErrors = const [];
    }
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
      withholdingTax: _withholding,
      benefit: benefitPayload(_benefit, lineStatutoryCodes(_lines)),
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
      final date = preview.transactionDate;
      if (_benefit.anyVerified && _verifiedKey != null && date.isNotEmpty) {
        if ((_verifiedDate ?? '').isEmpty) {
          _verifiedDate = date;
        } else if (_verifiedDate != date) {
          // AC3: the server's business date moved after verification.
          _requireReverify();
          _changed();
          return;
        }
      }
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

  // INV-6: Create & Post, exactly once (F3, P07-P09, RF-3).

  final Future<PostedInvoice> Function(Map<String, Object?> body, String key)?
  _create;
  final OperationRecordStore Function()? _records;

  /// Told when the invoice register may be out of date (a post, or an
  /// unknown outcome).
  final void Function()? onRegisterStale;

  SubmitPhase _submit = SubmitPhase.editing;
  List<String> _submitErrors = const [];
  PostedInvoice? _posted;
  OperationRecord? _operation;
  CacheContext? _operationContext;

  SubmitPhase get submitPhase => _submit;
  List<String> get submitErrors => _submitErrors;

  /// The posted invoice, once the server answered with it.
  PostedInvoice? get posted => _posted;

  /// The kept operation's UUID (its idempotency key), while one is open.
  String? get operationId => _operation?.operationUuid;

  /// The entries can't change: a request is out, its outcome is unknown,
  /// or the invoice is posted.
  bool get locked =>
      _submit == SubmitPhase.sending ||
      _submit == SubmitPhase.unknown ||
      _submit == SubmitPhase.posted;

  /// Create & Post needs the server's preview of exactly these entries.
  bool get canCreateAndPost =>
      _create != null &&
      _records != null &&
      !locked &&
      canPreview &&
      _phase == PreviewPhase.ready &&
      _preview != null;

  /// Saves the operation (UUID and payload) on the phone, then sends it once
  /// with that UUID as its `Idempotency-Key` (AC1).
  Future<void> createAndPost() async {
    final workspace = _workspace;
    final branchId = workspace?.branchId;
    final preview = _preview;
    if (!canCreateAndPost ||
        workspace == null ||
        branchId == null ||
        preview == null) {
      return;
    }
    final body = previewBody(
      companyId: workspace.companyId,
      branchId: branchId,
      buyer: _buyer,
      lines: _lines,
      notes: _notes,
      now: _clock(),
      withholdingTax: _withholding,
      benefit: benefitPayload(_benefit, lineStatutoryCodes(_lines)),
    );
    // The server's business date from the preview (P06).
    if (preview.transactionDate.isNotEmpty) {
      body['transactionDate'] = preview.transactionDate;
    }
    _submit = SubmitPhase.sending;
    _submitErrors = const [];
    notifyListeners();
    final context = CacheContext.of(workspace);
    final OperationRecord operation;
    try {
      operation = await _records!().begin(
        context,
        operation: WriteOperation.invoiceCreate,
        payload: body,
      );
    } catch (_) {
      if (_disposed) return;
      _submit = SubmitPhase.refused;
      _submitErrors = const [recordSaveFailedText];
      notifyListeners();
      return;
    }
    _operation = operation;
    _operationContext = context;
    await _dispatch(workspace, context, operation, body);
  }

  /// After an unknown outcome: sends the same operation again, with the same
  /// key and the stored payload (AC4). Only the user's tap does this.
  Future<void> retryCreate() async {
    final operation = _operation;
    final context = _operationContext;
    final workspace = _workspace;
    if (_submit != SubmitPhase.unknown ||
        operation == null ||
        context == null ||
        workspace == null) {
      return;
    }
    _submit = SubmitPhase.sending;
    notifyListeners();
    await _dispatch(
      workspace,
      context,
      operation,
      OperationRecordStore.payloadOf(operation),
    );
  }

  /// Back to an empty editor after a post.
  void startOver() {
    _timer?.cancel();
    _request++;
    _buyer = BuyerPick.empty;
    _lines.clear();
    _lineKeys.clear();
    _notes = '';
    _withholding = '';
    _clearBenefit();
    _preview = null;
    _errors = const [];
    _failure = null;
    _phase = PreviewPhase.idle;
    _resetSubmit();
    _setDirty(false);
    notifyListeners();
  }

  Future<void> _dispatch(
    Workspace workspace,
    CacheContext context,
    OperationRecord operation,
    Map<String, Object?> body,
  ) async {
    final records = _records!();
    final uuid = operation.operationUuid;
    bool current() => !_disposed && sameWorkspace(workspace, _workspace);
    Future<void> unknown() async {
      await records.settle(context, uuid, OperationState.unknown);
      onRegisterStale?.call();
      if (current()) _submit = SubmitPhase.unknown;
    }

    Future<void> refused(SubmitPhase phase, List<String> reasons) async {
      await records.settle(context, uuid, OperationState.refused);
      if (!current()) return;
      _submit = phase;
      _submitErrors = reasons;
      _operation = null;
      _operationContext = null;
    }

    try {
      await records.markAttempt(context, uuid);
      final posted = await _create!(body, uuid);
      await records.settle(
        context,
        uuid,
        OperationState.confirmed,
        serverRecordId: '${posted.id}',
      );
      onRegisterStale?.call();
      if (current()) {
        _posted = posted;
        _submit = SubmitPhase.posted;
        _submitErrors = const [];
        _setDirty(false);
      }
    } on InvoicePreviewRefused catch (error) {
      await refused(SubmitPhase.refused, [
        for (final reason in error.errors) reason.message,
      ]);
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 403) {
        await refused(SubmitPhase.denied, const []);
      } else if (status != null &&
          status >= 400 &&
          status < 500 &&
          !const {408, 409, 429}.contains(status)) {
        final data = error.response?.data;
        final message = data is Map ? data['message'] : null;
        await refused(SubmitPhase.refused, [
          message is String && message.trim().isNotEmpty
              ? message.trim()
              : 'The server refused this invoice (HTTP $status).',
        ]);
      } else {
        // Lost in transport, a 409 "already syncing", a timeout or a 5xx:
        // the invoice may exist (P08).
        await unknown();
      }
    } catch (_) {
      await unknown();
    }
    if (current()) notifyListeners();
  }

  void _resetSubmit() {
    _submit = SubmitPhase.editing;
    _submitErrors = const [];
    _posted = null;
    _operation = null;
    _operationContext = null;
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
