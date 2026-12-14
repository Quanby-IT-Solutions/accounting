import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:mobile/features/invoices/data/historical_record.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// Where Save Historical Draft is (INV-14).
enum HistoricalSavePhase {
  /// Nothing sent yet, or the entries changed since a refusal.
  editing,

  /// The operation is saved on the phone and the request is on its way.
  saving,

  /// The server answered with the saved historical draft.
  saved,

  /// The server refused it with reasons; nothing was saved.
  refused,

  /// The server refused it for lack of `invoice.draft.write` (403).
  denied,

  /// The answer was lost: the record may or may not exist (P08).
  unknown,
}

/// Where the post attempt on a saved historical draft is (AC2).
enum HistoricalPostPhase {
  idle,
  posting,

  /// The server's guard refused it; [HistoricalRecordController.postReason]
  /// says why.
  refused,

  /// The server posted it (only once its evidence was confirmed elsewhere).
  posted,

  /// No usable answer. Posting is keyed by the record ID, so trying again
  /// can't post twice.
  failed,
}

/// Shown when the operation could not be saved on the phone (nothing sent).
const historicalRecordSaveFailedText =
    'This historical record could not be prepared on this phone. Nothing was '
    'sent.';

/// The historical form's state (INV-14): the source facts and lines, Save
/// Historical Draft (exactly once, through `operation_record`, as INV-6's
/// Create & Post), and the post attempt on the saved draft.
class HistoricalRecordController extends ChangeNotifier {
  HistoricalRecordController({
    required Workspace? workspace,
    required Future<HistoricalRecord> Function(
      Map<String, Object?> body,
      String key,
    )
    save,
    required OperationRecordStore Function() records,
    required Future<HistoricalRecord> Function(int id) post,
    this.onDirtyChanged,
    this.onRegisterStale,
    Future<HistoricalRecord> Function(
      int id,
      Map<String, Object?> body,
      String key,
    )?
    update,
  }) : _workspace = workspace,
       _save = save,
       _records = records,
       _post = post,
       _update = update;

  final Future<HistoricalRecord> Function(
    int id,
    Map<String, Object?> body,
    String key,
  )?
  _update;

  // INV-19: the saved record this form edits, as the server sent it, and
  // what its body was when loaded.
  int? _recordId;
  Map<Object?, Object?> _loadedJson = const {};
  String? _loadedBody;

  /// INV-19: the saved record being edited, or `null` for a new one.
  int? get recordId => _recordId;

  final Future<HistoricalRecord> Function(Map<String, Object?> body, String key)
  _save;
  final OperationRecordStore Function() _records;
  final Future<HistoricalRecord> Function(int id) _post;

  /// Told when the form starts or stops holding unsaved input (RF-2).
  final void Function(bool dirty)? onDirtyChanged;

  /// Told when the invoice register may be out of date.
  final void Function()? onRegisterStale;

  Workspace? _workspace;
  HistoricalDraft _draft = const HistoricalDraft();
  final _lineKeys = <int>[];
  int _nextLineKey = 0;

  HistoricalSavePhase _phase = HistoricalSavePhase.editing;
  List<String> _reasons = const [];
  OperationRecord? _operation;
  CacheContext? _operationContext;
  HistoricalRecord? _saved;

  HistoricalPostPhase _postPhase = HistoricalPostPhase.idle;
  String? _postReason;

  bool _dirty = false;
  bool _disposed = false;

  Workspace? get workspace => _workspace;
  HistoricalDraft get draft => _draft;
  int lineKey(int index) => _lineKeys[index];
  HistoricalSavePhase get phase => _phase;
  List<String> get reasons => _reasons;
  HistoricalRecord? get saved => _saved;
  HistoricalPostPhase get postPhase => _postPhase;
  String? get postReason => _postReason;
  bool get dirty => _dirty;

  /// The kept operation's UUID (its idempotency key), while one is open.
  String? get operationId => _operation?.operationUuid;

  /// The required fields still empty.
  List<String> get missing => historicalMissing(_draft);

  /// The entries can't change while a request is out, its outcome is
  /// unknown, or the record is saved.
  bool get locked =>
      _phase == HistoricalSavePhase.saving ||
      _phase == HistoricalSavePhase.unknown ||
      _phase == HistoricalSavePhase.saved;

  bool get canSave =>
      !locked &&
      missing.isEmpty &&
      _workspace?.branchId != null &&
      (_recordId == null || (_update != null && _changedSinceLoad));

  String _bodyText() => jsonEncode(
    historicalSaveBody(
      companyId: _workspace?.companyId ?? '',
      branchId: _workspace?.branchId ?? 0,
      draft: _draft,
    ),
  );

  bool get _changedSinceLoad => _bodyText() != _loadedBody;

  /// INV-19: opens the saved historical draft [json] (record [id]) for
  /// editing. Saving then updates the same record.
  void loadRecord(int id, Map<Object?, Object?> json) {
    _draft = parseHistoricalDraft(json);
    _lineKeys
      ..clear()
      ..addAll([for (var i = 0; i < _draft.lines.length; i++) _nextLineKey++]);
    _recordId = id;
    _loadedJson = json;
    _loadedBody = _bodyText();
    _phase = HistoricalSavePhase.editing;
    _reasons = const [];
    _operation = null;
    _operationContext = null;
    _saved = null;
    _postPhase = HistoricalPostPhase.idle;
    _postReason = null;
    _setDirty(false);
    notifyListeners();
  }

  bool get _hasInput =>
      _draft.customerName.trim().isNotEmpty ||
      _draft.customerTin.trim().isNotEmpty ||
      _draft.customerAddress.trim().isNotEmpty ||
      _draft.evidenceType != null ||
      _draft.sourceReference.trim().isNotEmpty ||
      _draft.originalInvoiceNo.trim().isNotEmpty ||
      _draft.originalDate.trim().isNotEmpty ||
      _draft.sellerVat != null ||
      _draft.notes.trim().isNotEmpty ||
      _draft.saleType != SaleType.cash ||
      _draft.beneficiaryType.isNotEmpty ||
      _draft.referenceInvoiceNo.trim().isNotEmpty ||
      _draft.buyerEmail.trim().isNotEmpty ||
      _draft.lines.any((line) => !line.isEmpty);

  void _edit(HistoricalDraft next) {
    if (locked) return;
    _draft = next;
    if (_phase == HistoricalSavePhase.refused ||
        _phase == HistoricalSavePhase.denied) {
      // A changed record is a new intent; the old reasons no longer apply.
      _phase = HistoricalSavePhase.editing;
      _reasons = const [];
    }
    _setDirty(_recordId == null ? _hasInput : _changedSinceLoad);
    notifyListeners();
  }

  HistoricalDraft _with({
    String? customerName,
    String? customerTin,
    String? customerAddress,
    HistoricalEvidenceType? Function()? evidenceType,
    String? sourceReference,
    String? originalInvoiceNo,
    String? originalDate,
    HistoricalSellerVat? Function()? sellerVat,
    String? notes,
    List<HistoricalLine>? lines,
    InvoiceDocumentType? documentType,
    SaleType? saleType,
    String? dueDate,
    String? beneficiaryType,
    String? beneficiaryIdNo,
    String? referenceInvoiceNo,
    String? buyerEmail,
  }) => HistoricalDraft(
    saleType: saleType ?? _draft.saleType,
    dueDate: dueDate ?? _draft.dueDate,
    beneficiaryType: beneficiaryType ?? _draft.beneficiaryType,
    beneficiaryIdNo: beneficiaryIdNo ?? _draft.beneficiaryIdNo,
    referenceInvoiceNo: referenceInvoiceNo ?? _draft.referenceInvoiceNo,
    buyerEmail: buyerEmail ?? _draft.buyerEmail,
    customerName: customerName ?? _draft.customerName,
    customerTin: customerTin ?? _draft.customerTin,
    customerAddress: customerAddress ?? _draft.customerAddress,
    evidenceType: evidenceType != null ? evidenceType() : _draft.evidenceType,
    sourceReference: sourceReference ?? _draft.sourceReference,
    originalInvoiceNo: originalInvoiceNo ?? _draft.originalInvoiceNo,
    originalDate: originalDate ?? _draft.originalDate,
    sellerVat: sellerVat != null ? sellerVat() : _draft.sellerVat,
    notes: notes ?? _draft.notes,
    lines: lines ?? _draft.lines,
    documentType: documentType ?? _draft.documentType,
  );

  void setCustomerName(String value) => _edit(_with(customerName: value));
  void setCustomerTin(String value) => _edit(_with(customerTin: value));
  void setCustomerAddress(String value) => _edit(_with(customerAddress: value));

  /// RON-315: a ledger extract's form has no sale type, beneficiary or
  /// buyer email, so what was entered for them is cleared, never sent unseen.
  void setEvidenceType(HistoricalEvidenceType? value) {
    final ledger = value == HistoricalEvidenceType.clientLedgerExtract;
    _edit(
      _with(
        evidenceType: () => value,
        saleType: ledger ? SaleType.cash : null,
        dueDate: ledger ? '' : null,
        beneficiaryType: ledger ? '' : null,
        beneficiaryIdNo: ledger ? '' : null,
        buyerEmail: ledger ? '' : null,
      ),
    );
  }

  void setSourceReference(String value) => _edit(_with(sourceReference: value));
  void setOriginalInvoiceNo(String value) =>
      _edit(_with(originalInvoiceNo: value));
  void setOriginalDate(String value) => _edit(_with(originalDate: value));
  void setSellerVat(HistoricalSellerVat? value) =>
      _edit(_with(sellerVat: () => value));
  void setNotes(String value) => _edit(_with(notes: value));

  void setSaleType(SaleType value) => _edit(_with(saleType: value));
  void setDueDate(String value) => _edit(_with(dueDate: value));

  /// Without a type there is no ID number to keep.
  void setBeneficiaryType(String value) => _edit(
    _with(beneficiaryType: value, beneficiaryIdNo: value.isEmpty ? '' : null),
  );
  void setBeneficiaryIdNo(String value) => _edit(_with(beneficiaryIdNo: value));
  void setReferenceInvoiceNo(String value) =>
      _edit(_with(referenceInvoiceNo: value));
  void setBuyerEmail(String value) => _edit(_with(buyerEmail: value));

  /// INV-17: the original's invoice type.
  void setDocumentType(InvoiceDocumentType value) =>
      _edit(_with(documentType: value));

  void addLine() {
    if (locked) return;
    _lineKeys.add(_nextLineKey++);
    _edit(_with(lines: [..._draft.lines, const HistoricalLine()]));
  }

  void removeLine(int index) {
    if (locked) return;
    _lineKeys.removeAt(index);
    _edit(_with(lines: [..._draft.lines]..removeAt(index)));
  }

  void updateLine(int index, HistoricalLine line) {
    if (locked) return;
    _edit(_with(lines: [..._draft.lines]..[index] = line));
  }

  /// Save Historical Draft: saves the operation (UUID and payload) on the
  /// phone, then sends it once with that UUID as its `Idempotency-Key`.
  Future<void> save() async {
    final workspace = _workspace;
    final branchId = workspace?.branchId;
    if (!canSave || workspace == null || branchId == null) return;
    final created = historicalSaveBody(
      companyId: workspace.companyId,
      branchId: branchId,
      draft: _draft,
    );
    final id = _recordId;
    final body = id == null
        ? created
        : historicalUpdateBody(id: id, body: created, json: _loadedJson);
    _phase = HistoricalSavePhase.saving;
    _reasons = const [];
    notifyListeners();
    final context = CacheContext.of(workspace);
    final OperationRecord operation;
    try {
      operation = await _records().begin(
        context,
        operation: id == null
            ? WriteOperation.invoiceCreate
            : WriteOperation.invoiceUpdate,
        payload: body,
      );
    } catch (_) {
      if (_disposed) return;
      _phase = HistoricalSavePhase.refused;
      _reasons = const [historicalRecordSaveFailedText];
      notifyListeners();
      return;
    }
    _operation = operation;
    _operationContext = context;
    await _dispatch(workspace, context, operation, body);
  }

  /// After an unknown outcome: the same operation again, with the same key
  /// and the stored payload. Only the user's tap does this.
  Future<void> retrySave() async {
    final operation = _operation;
    final context = _operationContext;
    final workspace = _workspace;
    if (_phase != HistoricalSavePhase.unknown ||
        operation == null ||
        context == null ||
        workspace == null) {
      return;
    }
    _phase = HistoricalSavePhase.saving;
    notifyListeners();
    await _dispatch(
      workspace,
      context,
      operation,
      OperationRecordStore.payloadOf(operation),
    );
  }

  Future<void> _dispatch(
    Workspace workspace,
    CacheContext context,
    OperationRecord operation,
    Map<String, Object?> body,
  ) async {
    final records = _records();
    final uuid = operation.operationUuid;
    bool current() => !_disposed && sameWorkspace(workspace, _workspace);
    Future<void> unknown() async {
      await records.settle(context, uuid, OperationState.unknown);
      onRegisterStale?.call();
      if (current()) _phase = HistoricalSavePhase.unknown;
    }

    Future<void> refused(HistoricalSavePhase phase, List<String> why) async {
      await records.settle(context, uuid, OperationState.refused);
      if (!current()) return;
      _phase = phase;
      _reasons = why;
      _operation = null;
      _operationContext = null;
    }

    try {
      await records.markAttempt(context, uuid);
      final id = _recordId;
      final saved = id == null
          ? await _save(body, uuid)
          : await _update!(id, body, uuid);
      // An update must answer for the same record.
      if (id != null && saved.id != id) {
        throw const MalformedInvoiceEditorAnswer();
      }
      await records.settle(
        context,
        uuid,
        OperationState.confirmed,
        serverRecordId: '${saved.id}',
      );
      onRegisterStale?.call();
      if (current()) {
        _saved = saved;
        _phase = HistoricalSavePhase.saved;
        _reasons = const [];
        _setDirty(false);
      }
    } on InvoicePreviewRefused catch (error) {
      await refused(HistoricalSavePhase.refused, [
        for (final reason in error.errors) reason.message,
      ]);
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 403) {
        await refused(HistoricalSavePhase.denied, const []);
      } else if (status != null &&
          status >= 400 &&
          status < 500 &&
          !const {408, 409, 429}.contains(status)) {
        final data = error.response?.data;
        final message = data is Map ? data['message'] : null;
        await refused(HistoricalSavePhase.refused, [
          message is String && message.trim().isNotEmpty
              ? message.trim()
              : 'The server refused this record (HTTP $status).',
        ]);
      } else {
        // Lost in transport, "already syncing", a timeout or a 5xx: the
        // record may exist (P08).
        await unknown();
      }
    } catch (_) {
      await unknown();
    }
    if (current()) notifyListeners();
  }

  /// Asks the server to post the saved draft (AC2). Its guard refuses an
  /// unconfirmed historical record; the reason is shown.
  Future<void> post() async {
    final saved = _saved;
    final workspace = _workspace;
    if (saved == null || _postPhase == HistoricalPostPhase.posting) return;
    _postPhase = HistoricalPostPhase.posting;
    _postReason = null;
    notifyListeners();
    bool current() => !_disposed && sameWorkspace(workspace, _workspace);
    try {
      final posted = await _post(saved.id);
      onRegisterStale?.call();
      if (!current()) return;
      _saved = posted;
      _postPhase = posted.isDraft
          ? HistoricalPostPhase.refused
          : HistoricalPostPhase.posted;
      if (posted.isDraft) _postReason = historicalPostRefusedFallback;
    } on HistoricalPostRefused catch (refused) {
      if (!current()) return;
      _postPhase = HistoricalPostPhase.refused;
      _postReason = refused.message;
    } on DioException catch (error) {
      if (!current()) return;
      final status = error.response?.statusCode;
      final data = error.response?.data;
      final message = data is Map ? data['message'] : null;
      _postPhase = HistoricalPostPhase.failed;
      _postReason = status == 403
          ? 'The server refused: your account can\u2019t post invoices here.'
          : message is String && message.trim().isNotEmpty
          ? message.trim()
          : null;
    } catch (_) {
      if (!current()) return;
      _postPhase = HistoricalPostPhase.failed;
      _postReason = null;
    }
    notifyListeners();
  }

  /// Back to an empty form after a save.
  void startOver() {
    _draft = const HistoricalDraft();
    _recordId = null;
    _loadedJson = const {};
    _loadedBody = null;
    _lineKeys.clear();
    _phase = HistoricalSavePhase.editing;
    _reasons = const [];
    _operation = null;
    _operationContext = null;
    _saved = null;
    _postPhase = HistoricalPostPhase.idle;
    _postReason = null;
    _setDirty(false);
    notifyListeners();
  }

  /// The workspace changed: everything entered for the other company goes,
  /// and an answer still on its way no longer reaches this form (P03).
  void switchedTo(Workspace? next) {
    if (sameWorkspace(_workspace, next)) return;
    _workspace = next;
    startOver();
  }

  void _setDirty(bool dirty) {
    if (_dirty == dirty) return;
    _dirty = dirty;
    onDirtyChanged?.call(dirty);
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
