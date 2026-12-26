import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/invoices/data/invoice_benefit.dart';
import 'package:mobile/features/invoices/data/invoice_buyer.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_group_discount.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/data/invoice_withholding.dart';
import 'package:mobile/features/invoices/data/ocr_review.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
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

  /// INV-8: the record is saved on the server as a draft and not posted yet
  /// (Save & Post mode, [InvoiceDraftController.recordId]).
  saved,
}

/// Shown when the operation could not be saved on the phone (nothing sent).
const recordSaveFailedText =
    'This invoice could not be prepared on this phone. Nothing was sent.';

/// The save never left the phone: there was no connection to send it on.
const noConnectionText =
    'There is no connection. Nothing was sent, and your entries are kept.';

/// Whether [error] proves that no connection to the server was ever opened,
/// so nothing can have been saved. Narrower than any other lost answer: a
/// connection that broke later may have delivered the request.
bool neverConnected(DioException error) {
  final cause = error.error;
  return error.response == null &&
      error.type == DioExceptionType.connectionError &&
      cause is SocketException &&
      const [
        'Failed host lookup',
        'Connection failed',
        'Connection refused',
      ].any(cause.message.startsWith);
}

/// RON-308: the typed buyer could not be saved; nothing about the invoice was
/// sent.
const buyerSaveFailedText =
    'The buyer could not be saved as a customer, so the invoice was not sent. '
    'Check the connection and try again.';
const buyerSaveDeniedText =
    'Your account can\u2019t save new customers here. Pick a saved customer.';

/// RON-311: the server refused "Quanby own billing".
const ownBillingRefusedText =
    'The server refused this. Only the ESP\u2019s home-company administrator '
    'can mark its own billing: untick "Quanby own billing" and try again.';

/// The line fields that show their own error under the field.
const linePreviewFields = {
  'quantity',
  'unitPrice',
  'taxConfigId',
  'discountAmount',
};

/// RON-419: what the form says while a save isn't possible yet, in the web's
/// words (`buildPayload`).
const beneficiaryPairText =
    'Select the beneficiary identification type and enter its ID number, or '
    'clear both.';
const noLinesText = 'At least one line item is required.';

/// INV-9: the invoice field the CWT entry shows its own error under.
const withholdingPreviewField = 'withholdingTax';

/// INV-7: the charge-sale fields that show their own error under the field.
const chargePreviewFields = {'salesType', 'dueDate', 'terms'};

/// INV-18: the invoice field the CWT split shows its own error under.
const withholdingAllocationField = 'withholdingTaxAllocation';

/// INV-16: how a recorded statutory benefit is being reviewed on a saved
/// draft (the web's "Reverify / Recalculate benefits" and "Review without
/// statutory benefits").
enum BenefitReview { apply, none }

/// INV-16: the confirmation a reviewed recorded benefit needs, as the web
/// words it.
const ordinaryInputsReviewedText =
    'Original prices, ordinary promotional discounts, and tax treatments '
    'reviewed. Missing legacy source facts must be entered before '
    'recalculation.';

/// INV-16: what the editor says while a recorded benefit is kept.
const recordedBenefitText =
    'The saved amounts and benefit evidence are preserved. Reverify before '
    'changing prices, ordinary discounts, taxes, or beneficiary '
    'identification. Current catalog settings do not reprice this invoice.';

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
    Future<SavedDraft> Function(int id, Map<String, Object?> body, String key)?
    update,
    Future<PostedInvoice> Function(int id, String key)? post,
    Future<Customer> Function(BuyerPick buyer)? resolveBuyer,
    this.previews = true,
    this.form = false,
  }) : _resolveBuyer = resolveBuyer,
       _send = send,
       _workspace = workspace,
       _clock = clock ?? DateTime.now,
       _create = create,
       _records = records,
       _update = update,
       _post = post {
    if (form) _addBlankLine();
  }

  /// RON-419: this holds the web's one-page form. It always has a line (an
  /// empty one to start with), and a new invoice is saved as a draft, never
  /// posted at creation.
  final bool form;

  final Future<InvoicePreview> Function(Map<String, Object?> body) _send;

  /// `false` for the offline draft form, which holds its entries here but
  /// never asks the server.
  final bool previews;

  /// RON-308: finds or saves the customer for a typed buyer.
  final Future<Customer> Function(BuyerPick buyer)? _resolveBuyer;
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

  /// RON-419: "Apply verified statutory benefits to eligible items". Without
  /// it only the beneficiary's identification is saved.
  bool _applyBenefits = false;

  /// RON-419: the treatment chosen for every line, or empty for per-line.
  String _invoiceTax = '';

  /// RON-419: the treatments a line must name, or `null` while the company's
  /// list isn't known (the server then uses the item's setting).
  Set<String>? _allowedTaxes;
  bool _nonVatTaxes = false;
  String? _vatDefaultTax;

  /// INV-10 AC3: the beneficiary and lines when a verification was ticked,
  /// and the server's business date it was ticked for.
  String? _verifiedKey;
  String? _verifiedDate;
  bool _reverify = false;
  SaleType _saleType = SaleType.cash;
  InvoiceSalesChannel _salesChannel = InvoiceSalesChannel.unclassified;
  String _dueDate = '';
  String _terms = '';

  // RON-311: the web's buyer email, send-on-issue, reference invoice and
  // own-billing entries.
  String _buyerEmail = '';
  bool _sendOnPost = false;
  String _referenceInvoiceNo = '';
  bool _ownBilling = false;

  // INV-17: the invoice type; a numbered draft keeps its own.
  InvoiceDocumentType _documentType = InvoiceDocumentType.salesInvoice;
  bool _documentTypeChosen = false;
  bool _numbered = false;

  // INV-18: the CWT split by tax class, as typed.
  final _allocation = <String, String>{};

  // INV-16: the saved draft this editor opened, and its recorded benefit.
  EditableDraft? _loaded;

  /// The buyer it opened with.
  BuyerPick? _loadedBuyer;
  bool _recorded = false;
  BenefitReview? _benefitReview;
  bool _ordinaryReviewed = false;

  // INV-20: the shared-bill group discount, the catalog's food items (for a
  // saved draft's lines), and the day a saved group was reverified for.
  GroupDiscountDraft _group = const GroupDiscountDraft();
  Set<String>? _foodIds;
  String? _groupReviewedFor;
  String? _groupReviewKey;

  /// Nothing changed since [loadDraft]: the first preview's body is what
  /// was saved (its CWT split is only known once the server priced it).
  bool _pristine = false;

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

  /// RON-311: the buyer email as typed; a saved customer's is used when this
  /// is blank.
  String get buyerEmail => _buyerEmail;
  bool get sendToBuyerOnPost => _sendOnPost;
  String get referenceInvoiceNo => _referenceInvoiceNo;
  bool get ownBilling => _ownBilling;

  /// INV-9: the recorded CWT as typed; empty for none.
  String get withholdingTax => _withholding;

  /// INV-10: the statutory benefit as entered.
  BenefitDraft get benefit => _benefit;

  bool get applyBenefits => _applyBenefits;

  void setApplyBenefits(bool apply) {
    if (locked || _recorded || _applyBenefits == apply) return;
    _applyBenefits = apply;
    _changed();
  }

  /// RON-419: the treatment every line has, or empty when each line has its
  /// own ("Mixed / per-line tax treatments").
  String get invoiceTax => _invoiceTax;

  /// RON-419: puts [taxConfigId] on every line; empty leaves each line the
  /// treatment it has and lets it be changed on its own.
  void setInvoiceTax(String taxConfigId) {
    if (locked || _recorded || _invoiceTax == taxConfigId) return;
    _invoiceTax = taxConfigId;
    if (taxConfigId.isNotEmpty) {
      for (var i = 0; i < _lines.length; i++) {
        _lines[i] = _lines[i].withTaxConfig(taxConfigId);
      }
    }
    _changed();
  }

  /// RON-419: whether prices include VAT on every line, or `null` when the
  /// lines of a saved draft differ: it is then never chosen for the user,
  /// because that would reprice them.
  bool? get priceIncludesVat {
    if (_lines.isEmpty) return true;
    final first = _lines.first.vatInclusive;
    return _lines.every((line) => line.vatInclusive == first) ? first : null;
  }

  void setPriceIncludesVat(bool inclusive) {
    if (locked || _recorded || priceIncludesVat == inclusive) return;
    for (var i = 0; i < _lines.length; i++) {
      _lines[i] = _lines[i].withVatInclusive(inclusive);
    }
    _changed();
  }

  /// RON-419 / RON-455: the treatments this seller may use, once known.
  /// Untaxed new lines take [vatDefault] for VAT sellers. Non-VAT sellers'
  /// lines without an allowed treatment take [nonVatDefault].
  void setAllowedTaxes(
    Set<String> allowed, {
    String? nonVatDefault,
    String? vatDefault,
  }) {
    final nonVat = nonVatDefault != null;
    final nextVatDefault = nonVat ? null : vatDefault;
    if (allowed.isEmpty ||
        (setEquals(_allowedTaxes, allowed) &&
            _nonVatTaxes == nonVat &&
            _vatDefaultTax == nextVatDefault)) {
      return;
    }
    final priced = canPreview;
    _allowedTaxes = allowed;
    _nonVatTaxes = nonVat;
    _vatDefaultTax = nextVatDefault;
    if (locked || _recorded) return;
    var changed = false;
    if (nonVatDefault != null) {
      final none = !_lines.any((line) => allowed.contains(line.taxConfigId));
      if (none) _invoiceTax = nonVatDefault;
      for (var i = 0; i < _lines.length; i++) {
        if (!allowed.contains(_lines[i].taxConfigId)) {
          _lines[i] = _lines[i].withTaxConfig(nonVatDefault);
          changed = true;
        }
      }
    } else if (nextVatDefault != null &&
        _invoiceTax.isEmpty &&
        _recordId == null) {
      for (var i = 0; i < _lines.length; i++) {
        if ((_lines[i].taxConfigId ?? '').isEmpty) {
          _lines[i] = _lines[i].withTaxConfig(nextVatDefault);
          changed = true;
        }
      }
    }
    if (changed || priced != canPreview) {
      _changed();
    } else {
      notifyListeners();
    }
  }

  /// RON-419: why line [index] can't be priced yet, or `null`.
  String? _lineWaitsFor(int index) {
    final line = _lines[index];
    final no = index + 1;
    if (line.quantity.trim().isEmpty) {
      return 'Quantity on line $no must be a positive number.';
    }
    if (line.unitPrice.trim().isEmpty) {
      return 'Enter a valid, non-negative unit price on line $no.';
    }
    final taxes = _allowedTaxes;
    if (taxes != null && !taxes.contains(line.taxConfigId)) {
      return _nonVatTaxes
          ? 'Select a Non-VAT sales treatment on line $no.'
          : 'Select a tax treatment on line $no.';
    }
    return null;
  }

  /// RON-419: the first thing that keeps the totals waiting, or `null`.
  String? get totalsWaitFor {
    if (_lines.every((line) => line.isBlank)) return noLinesText;
    for (var i = 0; i < _lines.length; i++) {
      if (_lineWaitsFor(i) case final reason?) return reason;
    }
    return null;
  }

  static bool _hasDigits(String value) => RegExp(r'[1-9]').hasMatch(value);

  static bool _plainNumber(String value) =>
      RegExp(r'^(\d+\.?\d*|\.\d+)$').hasMatch(value.trim());

  /// RON-419: the first reason this invoice can't be saved, in the web's
  /// order and words, or `null`. What only the server knows stays its own.
  String? get saveBlock {
    if (buyerRefusalText case final refusal?) return refusal;
    if (_recorded) return groupSaveBlock;
    if (totalsWaitFor case final reason?) return reason;
    for (final (index, line) in _lines.indexed) {
      final no = index + 1;
      if (line.label.trim().isEmpty) return 'Articles is required on line $no.';
      if (!_plainNumber(line.quantity) || !_hasDigits(line.quantity)) {
        return 'Quantity on line $no must be a positive number.';
      }
      if (!_plainNumber(line.unitPrice)) {
        return 'Enter a valid, non-negative unit price on line $no.';
      }
    }
    if (_benefit.type.isEmpty != _benefit.idNo.trim().isEmpty) {
      return beneficiaryPairText;
    }
    if (groupSaveBlock case final reason?) return reason;
    if (_applyBenefits && !_group.ready) {
      if (!_benefit.selected) return benefitNeedsTypeText;
      final codes = lineStatutoryCodes(_lines);
      // Items with no reviewed classification are sold as usual.
      if (codes.isNotEmpty) return benefitCue(_benefit, codes);
    }
    return null;
  }

  /// INV-10 AC3: the beneficiary, date or lines changed after verification,
  /// so the ticks were cleared and must be given again.
  bool get reverificationRequired => _reverify;

  /// INV-7: the sale type chosen, and the one sent.
  SaleType get saleType => _saleType;
  InvoiceSalesChannel get salesChannel => _salesChannel;

  /// The due date as `YYYY-MM-DD`, or empty.
  String get dueDate => _dueDate;
  String get terms => _terms;

  /// RON-405: why the invoice can't be saved for this buyer, or `null`: a
  /// charge sale needs a customer, a cash sale may have no buyer.
  String? get buyerRefusalText => buyerRefusal(_buyer, _saleType);

  /// Whether the due date and terms fields are shown (AC1).
  bool get showsChargeFields => _saleType == SaleType.charge;

  /// INV-17: the invoice type picked.
  InvoiceDocumentType get documentType => _documentType;

  /// INV-17: the type was picked, loaded or settled from the company's
  /// default; until then the item picker filters by the default.
  bool get documentTypeChosen => _documentTypeChosen;

  /// INV-17: the type can't change: the draft is numbered (the server keeps
  /// its type) or a recorded benefit is kept.
  bool get documentTypeLocked => _numbered || _recorded;

  /// INV-16: the saved draft holds a recorded statutory benefit that is
  /// kept as saved: lines, buyer, sale type, taxes, CWT and the benefit
  /// can't change until it is reviewed ([reviewRecordedBenefit]).
  bool get recordedBenefitKept => _recorded;

  /// INV-16: the review started on a recorded benefit, or `null`.
  BenefitReview? get benefitReview => _benefitReview;

  /// INV-16: the reviewed benefit's confirmation is ticked.
  bool get ordinaryInputsReviewed => _ordinaryReviewed;

  /// INV-16: a reviewed benefit can't be saved until it is confirmed.
  bool get needsOrdinaryReview => _benefitReview != null && !_ordinaryReviewed;

  /// INV-16: the saved draft that was opened, or `null`.
  EditableDraft? get loadedDraft => _loaded;

  /// INV-20: the group discount form, as typed.
  GroupDiscountDraft get groupDiscount => _group;

  /// INV-20: whether the lines' food classification is known: always for a
  /// new invoice (each picked item carries it), and for a saved draft once
  /// the catalog was read ([setFoodItemIds]).
  bool get foodItemsKnown => _foodIds != null || _loaded == null;

  /// INV-20: a line is a food or restaurant-meal item (the web's
  /// `hasFoodLine`).
  bool get hasFoodLine => _lines.any((line) => isFoodLine(line, _foodIds));

  /// INV-20: the saved draft has a group discount prepared for another day
  /// than today in Manila (the web's `needsGroupDiscountDateReview`).
  bool get groupDateReviewRequired {
    final loaded = _loaded;
    return loaded != null &&
        loaded.groupDiscount != null &&
        loaded.transactionDate != _today();
  }

  /// INV-20: the group section is shown, as on the web: with a food line,
  /// or while a saved group needs its date review (or, on the phone, waits
  /// for the item list that tells its food lines).
  bool get showsGroupDiscount =>
      hasFoodLine || groupDateReviewRequired || groupWaitingForItems;

  /// INV-20: the group fields are sent (a food line and at least one
  /// complete beneficiary).
  bool get groupSent => _groupPayload.isNotEmpty;

  /// INV-20: the server's reasons about the group allocation. Its refusals
  /// name a beneficiary or the statutory discount, so the server files them
  /// under the benefit fields; with no single beneficiary entered they are
  /// shown in the group section instead.
  List<String> get groupErrors =>
      groupSent && !_benefit.selected ? benefitErrors : const [];

  /// INV-20: the group's line under the form once the server priced it: the
  /// remarks and the server's statutory discount (the web's status line;
  /// the phone shows the server's figure, never one of its own).
  String? get groupStatus {
    final remarks = groupRemarks;
    final preview = _preview;
    if (remarks == null || preview == null || previewStale) return null;
    if (_phase != PreviewPhase.ready) return null;
    final discount = [
      for (final (label, value) in preview.totals)
        if (label == 'SC/PWD discount') value,
    ].firstOrNull;
    if (discount == null) return remarks;
    return '$remarks Statutory discount ${formatMoney(discount)}.';
  }

  /// INV-20: the group fields the request carries (empty for none).
  Map<String, Object?> get _groupPayload =>
      groupDiscountPayload(_group, hasFoodLine: hasFoodLine);

  /// INV-20: the remarks the notes get, once the group is complete.
  String? get groupRemarks =>
      _groupPayload.isEmpty ? null : groupRemarksFor(_group);

  /// INV-20: the Manila date the saved group was last reverified for.
  String? get groupReviewedFor => _groupReviewedFor;

  /// INV-20: the review was confirmed for today, for these entries.
  bool get groupReviewedToday =>
      _groupReviewedFor != null &&
      _groupReviewedFor == _today() &&
      _groupReviewKey == _groupReviewContext();

  /// INV-20: "Reverify group discount for today" can be pressed: the
  /// server priced the current entries with the group (the web asks for its
  /// own allocation of them).
  bool get canReverifyGroup =>
      !locked &&
      groupDateReviewRequired &&
      _groupPayload.isNotEmpty &&
      _group.ready &&
      _phase == PreviewPhase.ready &&
      _preview != null;

  /// INV-20: a saved group discount waits for the catalog to tell its food
  /// lines; nothing is previewed or saved until then.
  bool get groupWaitingForItems => !foodItemsKnown && !_group.isEmpty;

  /// INV-20: why the invoice can't be saved yet because of its group
  /// discount, with the web's words, or `null`.
  String? get groupSaveBlock {
    if (groupWaitingForItems) return groupWaitingText;
    if (groupDateReviewRequired && !groupReviewedToday) {
      return groupDateReviewText;
    }
    if (_group.hasIncompleteRow) return groupIncompleteRowText;
    if (_group.ready &&
        _benefit.type.isNotEmpty &&
        _benefit.idNo.trim().isNotEmpty) {
      return groupAndSingleText;
    }
    return null;
  }

  String _today() => BusinessDate.todayInManila(_clock()).toIso();

  /// What a group review is given for (the web's `groupReviewInputs`): the
  /// buyer, the group, every line and the CWT.
  String _groupReviewContext() => [
    _buyer.customerId ?? '',
    _group.key,
    for (final line in _lines)
      [
        line.itemId,
        line.label,
        line.quantity.trim(),
        line.unitPrice.trim(),
        line.discountAmount.trim(),
        line.taxConfigId ?? '',
        line.vatInclusive,
        line.excludedFromBenefit,
      ].join('|'),
    _withholding.trim(),
  ].join('\n');

  /// INV-18: the CWT amount typed for [taxType]'s class.
  String allocationFor(String taxType) => _allocation[taxType] ?? '';

  /// INV-18: the CWT split for the current entries and the server's last
  /// priced lines. It applies only to a VAT seller's invoice with sales in
  /// at least two of the classes (the web's `allocationSupported`).
  WithholdingAllocation get withholdingAllocation {
    final preview = _preview;
    if (_recorded || preview == null) return const WithholdingAllocation();
    if (preview.sellerVatRegistrationType == 'non_vat') {
      return const WithholdingAllocation();
    }
    final lines = previewWithholdingLines(preview);
    if (lines == null) return const WithholdingAllocation();
    return resolveWithholdingAllocation(_withholding, lines, _allocation);
  }

  /// INV-18: the server's reasons about the split.
  List<String> get allocationErrors => [
    for (final error in _errors)
      if (error.line == null && error.field == withholdingAllocationField)
        error.message,
  ];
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

  // INV-13: entries applied from an OCR scan, marked "from OCR" until the
  // user changes them.
  final _fromOcr = <String>{};

  bool get buyerFromOcr => _fromOcr.contains('buyer');
  bool get notesFromOcr => _fromOcr.contains('notes');
  bool lineFromOcr(int index) => _fromOcr.contains('line:${_lineKeys[index]}');
  bool get hasOcrEntries => _fromOcr.isNotEmpty;

  /// Applies what the user confirmed from a scan (or a strong result into
  /// an empty editor, AC1). Only the entries in [choice] change: the buyer
  /// and notes are replaced, lines are added. Returns `false`, changing
  /// nothing, while the entries are locked.
  bool applyOcr(OcrApplyChoice choice) {
    if (locked || choice.isEmpty) return false;
    final buyer = choice.buyer;
    if (buyer != null) {
      _buyer = buyer;
      _fromOcr.add('buyer');
    }
    final notes = choice.notes;
    if (notes != null) {
      _notes = notes;
      _fromOcr.add('notes');
    }
    for (final line in choice.lines) {
      _lines.add(line);
      final key = _nextLineKey++;
      _lineKeys.add(key);
      _fromOcr.add('line:$key');
    }
    _changed();
    return true;
  }

  /// Whether the server is asked: at least one line and a concrete branch.
  /// The totals don't depend on the buyer (RON-405).
  bool get canPreview =>
      // INV-20: a kept recorded draft is previewed only for its group
      // discount, which can still change (as on the web).
      (!_recorded || _groupPayload.isNotEmpty) &&
      !groupWaitingForItems &&
      _lines.isNotEmpty &&
      (_recorded || totalsWaitFor == null) &&
      _workspace?.branchId != null;

  /// Whether anything has been entered.
  bool get hasInput =>
      _buyer.name.isNotEmpty ||
      _buyer.customer != null ||
      _buyer.tin.isNotEmpty ||
      _buyer.address.isNotEmpty ||
      _lines.any((line) => !line.isBlank) ||
      _notes.trim().isNotEmpty ||
      _withholding.trim().isNotEmpty ||
      _benefit.selected ||
      _applyBenefits ||
      _saleType != SaleType.cash ||
      _salesChannel != InvoiceSalesChannel.unclassified ||
      _dueDate.isNotEmpty ||
      _terms.trim().isNotEmpty ||
      _buyerEmail.trim().isNotEmpty ||
      _sendOnPost ||
      _referenceInvoiceNo.trim().isNotEmpty ||
      _ownBilling ||
      !_group.isEmpty;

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

  /// The reasons about a charge-sale [field] (`dueDate`, `terms` or
  /// `salesType`), shown under that field (INV-7).
  List<String> chargeFieldErrors(String field) => [
    for (final error in _errors)
      if (error.line == null && error.field == field) error.message,
  ];

  /// The reasons about the whole invoice, or about a line the editor does
  /// not hold. A charge field's reason is here while its field is hidden.
  List<String> get invoiceErrors => [
    for (final error in _errors)
      if ((error.line == null &&
              error.field != 'customerId' &&
              error.field != withholdingPreviewField &&
              error.field != withholdingAllocationField &&
              !benefitPreviewFields.contains(error.field) &&
              !(showsChargeFields &&
                  chargePreviewFields.contains(error.field))) ||
          (error.line != null && error.line! > _lines.length))
        error.message,
  ];

  void setBuyer(BuyerPick buyer) {
    if (locked || _recorded) return;
    if (identical(buyer, _buyer)) return;
    _buyer = buyer;
    _fromOcr.remove('buyer');
    _changed();
  }

  /// Adds [item] as a line. INV-9: [taxConfigId] is the treatment its saved
  /// tax code names, when that one is allowed for the seller.
  void addItem(CatalogItem item, {String? taxConfigId}) =>
      addLine(LinePick(item, taxConfigId: taxConfigId));

  /// INV-11: adds [line] as it is: a catalog item, a free-text line, or an
  /// item just created inline (with the ID the server answered).
  void addLine(LinePick line) {
    if (locked || _recorded) return;
    final next =
        !_nonVatTaxes &&
            _invoiceTax.isEmpty &&
            _vatDefaultTax != null &&
            (line.taxConfigId ?? '').isEmpty
        ? line.withTaxConfig(_vatDefaultTax)
        : line;
    _lines.add(next);
    _lineKeys.add(_nextLineKey++);
    _changed();
  }

  void _addBlankLine() {
    _lines.add(
      LinePick.blank(
        taxConfigId: _invoiceTax.isNotEmpty
            ? _invoiceTax
            : (!_nonVatTaxes && !_recorded ? _vatDefaultTax : null),
        vatInclusive: priceIncludesVat ?? true,
      ),
    );
    _lineKeys.add(_nextLineKey++);
  }

  /// RON-419: "Add line item": an empty line with the invoice's treatment
  /// and price basis.
  void addBlankLine() {
    if (locked || _recorded) return;
    _addBlankLine();
    _changed();
  }

  /// RON-419: links line [index] to [item] ([taxConfigId] is the treatment
  /// its tax code names), or back to its own description with `null`.
  void linkItem(int index, CatalogItem? item, {String? taxConfigId}) {
    if (locked || _recorded) return;
    final line = _lines[index];
    if (item == null) {
      if (line.isFreeText) return;
      _lines[index] = _asFreeText(line);
    } else {
      _lines[index] = line.linkedTo(
        item,
        taxConfigId: _invoiceTax.isEmpty
            ? (taxConfigId ??
                  ((line.taxConfigId ?? '').isEmpty ? _vatDefaultTax : null))
            : _invoiceTax,
      );
    }
    _changed();
  }

  /// RON-419: gives each linked line its current catalog record ([find] by
  /// ID), which says its food flag and classification. No entry changes.
  void refreshItems(CatalogItem? Function(String id) find) {
    var changed = false;
    for (var i = 0; i < _lines.length; i++) {
      final line = _lines[i];
      if (line.isFreeText) continue;
      final record = find(line.itemId);
      if (record == null || identical(record, line.item)) continue;
      _lines[i] = line.withItem(record);
      changed = true;
    }
    if (changed) _known();
  }

  /// Something was read about the lines that the user did not enter: a saved
  /// draft that was not touched stays untouched.
  void _known() {
    final pristine = _pristine && _recordId != null;
    final hadGroup = !_group.isEmpty;
    _changed();
    if (pristine && (!hadGroup || !_group.isEmpty)) {
      _pristine = true;
      final body = _draftBody();
      if (body != null) _savedFingerprint = _fingerprint(body);
      _setDirty(hasUnsavedEdits);
      notifyListeners();
    }
  }

  void removeLine(int index) {
    if (locked || _recorded) return;
    // As on the web, the form keeps its last line.
    if (form && _lines.length == 1) return;
    _fromOcr.remove('line:${_lineKeys[index]}');
    _lines.removeAt(index);
    _lineKeys.removeAt(index);
    // The reasons were numbered for the old lines.
    _errors = const [];
    _changed();
  }

  void setQuantity(int index, String quantity) {
    if (locked || _recorded) return;
    if (_lines[index].quantity == quantity) return;
    _lines[index] = _lines[index].withQuantity(quantity);
    _changed();
  }

  void setUnitPrice(int index, String unitPrice) {
    if (locked || _recorded) return;
    if (_lines[index].unitPrice == unitPrice) return;
    _lines[index] = _lines[index].withUnitPrice(unitPrice);
    _changed();
  }

  /// RON-311: line [index]'s description, as printed on the invoice.
  void setLineDescription(int index, String description) {
    if (locked || _recorded) return;
    if (_lines[index].label == description) return;
    _lines[index] = _lines[index].withDescription(description);
    _changed();
  }

  /// RON-311: line [index]'s unit.
  void setLineUnit(int index, String unit) {
    if (locked || _recorded) return;
    if (_lines[index].unit == unit) return;
    _lines[index] = _lines[index].withUnit(unit);
    _changed();
  }

  /// RON-311: keeps line [index] out of the statutory benefit.
  void setLineBenefitExcluded(int index, bool excluded) {
    if (locked || _recorded) return;
    if (_lines[index].excludedFromBenefit == excluded) return;
    _lines[index] = _lines[index].withBenefitExcluded(excluded);
    _changed();
  }

  void setBuyerEmail(String email) {
    if (locked || _buyerEmail == email) return;
    _buyerEmail = email;
    _changed();
  }

  void setSendToBuyerOnPost(bool send) {
    if (locked || _sendOnPost == send) return;
    _sendOnPost = send;
    _changed();
  }

  void setReferenceInvoiceNo(String number) {
    if (locked || _referenceInvoiceNo == number) return;
    _referenceInvoiceNo = number;
    _changed();
  }

  void setOwnBilling(bool ownBilling) {
    if (locked || _ownBilling == ownBilling) return;
    _ownBilling = ownBilling;
    _changed();
  }

  void setNotes(String notes) {
    if (locked) return;
    if (_notes == notes) return;
    _notes = notes;
    _fromOcr.remove('notes');
    _changed();
  }

  /// INV-9: line [index]'s tax treatment, or `null` for the item's setting.
  void setLineTax(int index, String? taxConfigId) {
    if (locked || _recorded) return;
    if (_lines[index].taxConfigId == taxConfigId) return;
    _lines[index] = _lines[index].withTaxConfig(taxConfigId);
    // RON-419: the other lines keep the invoice-wide one, as their own.
    _invoiceTax = '';
    _changed();
  }

  /// INV-9: line [index]'s ordinary discount, as typed.
  void setLineDiscount(int index, String discount) {
    if (locked || _recorded) return;
    if (_lines[index].discountAmount == discount) return;
    _lines[index] = _lines[index].withDiscount(discount);
    _changed();
  }

  /// INV-9: whether line [index]'s unit price includes VAT.
  void setLineVatInclusive(int index, bool inclusive) {
    if (locked || _recorded) return;
    if (_lines[index].vatInclusive == inclusive) return;
    _lines[index] = _lines[index].withVatInclusive(inclusive);
    _changed();
  }

  /// INV-9: the CWT the buyer withholds, as typed.
  void setWithholdingTax(String amount) {
    if (locked || _recorded) return;
    if (_withholding == amount) return;
    _withholding = amount;
    _changed();
  }

  /// INV-10: the beneficiary category; empty removes the benefit.
  void setBeneficiaryType(String type) {
    if (locked || _recorded || _benefit.type == type) return;
    if (type.isEmpty) {
      final apply = _applyBenefits;
      _clearBenefit();
      _applyBenefits = apply;
    } else {
      _benefit = _benefit.withType(type);
    }
    _changed();
  }

  /// INV-10: the beneficiary's ID number, as typed.
  void setBeneficiaryIdNo(String idNo) {
    if (locked || _recorded || _benefit.idNo == idNo) return;
    _benefit = _benefit.withIdNo(idNo);
    _changed();
  }

  /// INV-10: the beneficiary's name, as typed.
  void setBeneficiaryName(String name) {
    if (locked || _recorded || _benefit.name == name) return;
    _benefit = _benefit.withName(name);
    _applyBenefits = true;
    _changed();
  }

  /// INV-10: the beneficiary's address, as typed.
  void setBeneficiaryAddress(String address) {
    if (locked || _recorded || _benefit.address == address) return;
    _benefit = _benefit.withAddress(address);
    _applyBenefits = true;
    _changed();
  }

  /// INV-10: a verification tick ([BenefitKey]). A tick records what it
  /// was given for, so a later change asks for it again (AC3).
  void setBenefitFlag(String key, bool value) {
    if (locked || _recorded || _benefit.flag(key) == value) return;
    _benefit = _benefit.withFlag(key, value);
    _applyBenefits = true;
    if (value) {
      _verifiedKey = _benefitContext();
      _verifiedDate = _preview?.transactionDate;
      _reverify = false;
    }
    _changed();
  }

  /// INV-10: a verification entry ([BenefitKey]), as typed.
  void setBenefitText(String key, String value) {
    if (locked || _recorded || _benefit.text(key) == value) return;
    _benefit = _benefit.withText(key, value);
    _applyBenefits = true;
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
        line.excludedFromBenefit,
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
    _applyBenefits = false;
    _verifiedKey = null;
    _verifiedDate = null;
    _reverify = false;
  }

  /// INV-7: cash or charge. The due date and terms are kept when switching
  /// back to cash; they are only sent with a charge sale.
  void setSaleType(SaleType saleType) {
    if (locked || _recorded) return;
    if (_saleType == saleType) return;
    _saleType = saleType;
    _changed();
  }

  void setSalesChannel(InvoiceSalesChannel channel) {
    if (locked || _salesChannel == channel) return;
    _salesChannel = channel;
    _changed();
  }

  /// [dueDate] as `YYYY-MM-DD`, or empty to clear it.
  void setDueDate(String dueDate) {
    if (locked) return;
    if (_dueDate == dueDate) return;
    _dueDate = dueDate;
    _changed();
  }

  void setTerms(String terms) {
    if (locked) return;
    if (_terms == terms) return;
    _terms = terms;
    _changed();
  }

  /// INV-17: the invoice type. Lines whose catalog item does not suit the
  /// new type ([keepLine] answers `false`) become free-text lines with the
  /// same description, unit, price and entries, as the web does.
  void setDocumentType(
    InvoiceDocumentType type, {
    bool Function(LinePick line)? keepLine,
  }) {
    if (locked || documentTypeLocked || _documentType == type) return;
    _documentType = type;
    _documentTypeChosen = true;
    if (keepLine != null) {
      for (var i = 0; i < _lines.length; i++) {
        final line = _lines[i];
        if (line.isFreeText || keepLine(line)) continue;
        _lines[i] = _asFreeText(line);
      }
    }
    _changed();
  }

  static LinePick _asFreeText(LinePick line) {
    final free = LinePick.freeText(
      description: line.label,
      unit: line.unit,
      unitPrice: line.unitPrice,
    );
    return LinePick(
      free.item,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      taxConfigId: line.taxConfigId,
      discountAmount: line.discountAmount,
      vatInclusive: line.vatInclusive,
      carry: line.carry,
    );
  }

  /// INV-18: the CWT typed for [taxType]'s class.
  void setAllocation(String taxType, String amount) {
    if (locked || _recorded) return;
    if ((_allocation[taxType] ?? '') == amount) return;
    _allocation[taxType] = amount;
    _changed();
  }

  /// RON-419: "Clear breakdown".
  void clearAllocation() {
    if (locked || _recorded || _allocation.isEmpty) return;
    _allocation.clear();
    _changed();
  }

  /// Whether any class has an amount typed.
  bool get hasAllocationEntries =>
      _allocation.values.any((amount) => amount.trim().isNotEmpty);

  /// INV-16: starts the review of a recorded benefit, as the web's
  /// "Reverify / Recalculate benefits" ([BenefitReview.apply]) and "Review
  /// without statutory benefits" ([BenefitReview.none]) do: each line gets
  /// back the ordinary tax treatment and discount the benefit's proof kept
  /// (the treatment matched among [taxOptions] by type and rate), the
  /// verification is cleared, and the server prices the invoice again. A
  /// save then needs [setOrdinaryInputsReviewed].
  void reviewRecordedBenefit(BenefitReview review, List<TaxOption> taxOptions) {
    final draft = _loaded;
    if (locked || !_recorded || draft == null) return;
    final hasProofs = draft.proofs.isNotEmpty;
    for (var i = 0; i < _lines.length; i++) {
      final proof = draft.proofs
          .where((row) => row.lineNo == i + 1)
          .firstOrNull;
      if (proof == null && (draft.scPwdDiscount.isEmpty || hasProofs)) {
        continue;
      }
      final tax =
          proof?.originalTaxType == null || proof?.originalTaxRate == null
          ? null
          : taxOptions
                .where(
                  (option) =>
                      option.taxType == proof!.originalTaxType &&
                      _sameRate(option.rate, proof.originalTaxRate!),
                )
                .firstOrNull;
      _lines[i] = _lines[i]
          .withTaxConfig(tax?.id)
          .withDiscount(proof?.originalDiscountAmount ?? '0.00');
      // New keys, so each line's fields show the restored entries.
      _lineKeys[i] = _nextLineKey++;
    }
    _recorded = false;
    _benefitReview = review;
    _ordinaryReviewed = false;
    final saved = _benefit;
    _clearBenefit();
    if (review == BenefitReview.apply) {
      _benefit = BenefitDraft(
        type: saved.type,
        idNo: saved.idNo,
        name: saved.name,
        address: saved.address,
      );
      _applyBenefits = true;
    }
    _invoiceTax = _sharedTax();
    _changed();
  }

  /// The treatment all lines share, or empty (the web's loaded draft).
  String _sharedTax() {
    final first = _lines.firstOrNull?.taxConfigId ?? '';
    return _lines.every((line) => line.taxConfigId == first) ? first : '';
  }

  static bool _sameRate(String a, String b) {
    final left = scaledDecimal(a.trim(), 6);
    return left != null && left == scaledDecimal(b.trim(), 6);
  }

  /// INV-16: the reviewed benefit's confirmation ([ordinaryInputsReviewedText]).
  void setOrdinaryInputsReviewed(bool value) {
    if (locked || _benefitReview == null || _ordinaryReviewed == value) return;
    _ordinaryReviewed = value;
    _changed();
  }

  /// INV-20: the head count, as typed.
  void setGroupHeadCount(String headCount) {
    if (locked || _group.headCount == headCount) return;
    _group = _group.copyWith(headCount: headCount);
    _changed();
  }

  /// INV-20: how the shared bill is split.
  void setGroupMode(GroupDiscountMode mode) {
    if (locked || _group.mode == mode) return;
    _group = _group.copyWith(mode: mode);
    _changed();
  }

  /// INV-20: "Add beneficiary": an empty row.
  void addGroupBeneficiary() {
    if (locked) return;
    _group = _group.copyWith(
      rows: [..._group.rows, const GroupBeneficiaryRow()],
    );
    _changed();
  }

  /// INV-20: "Remove beneficiary".
  void removeGroupBeneficiary(int index) {
    if (locked || index < 0 || index >= _group.rows.length) return;
    _group = _group.copyWith(rows: [..._group.rows]..removeAt(index));
    _changed();
  }

  /// INV-20: beneficiary [index] as typed.
  void setGroupBeneficiary(int index, GroupBeneficiaryRow row) {
    if (locked || index < 0 || index >= _group.rows.length) return;
    _group = _group.copyWith(rows: [..._group.rows]..[index] = row);
    _changed();
  }

  /// INV-20: "Reverify group discount for today": confirms the saved group
  /// for today's Manila date. Any later change to the buyer, group, lines
  /// or CWT asks for it again.
  void reverifyGroupForToday() {
    if (!canReverifyGroup) return;
    _groupReviewedFor = _today();
    _groupReviewKey = _groupReviewContext();
    _changed();
  }

  /// INV-20: the catalog's food items ([isFoodItem]), once read, or `null`
  /// while it isn't. Without a food line the group is cleared, as the web
  /// clears it.
  void setFoodItemIds(Set<String>? ids) {
    final current = _foodIds;
    if (current == null ? ids == null : setEquals(current, ids)) return;
    _foodIds = ids;
    _known();
  }

  /// The offline form's lines, replaced as one change.
  void setOfflineLines(List<LinePick> lines) {
    _lines
      ..clear()
      ..addAll(lines);
    _lineKeys
      ..clear()
      ..addAll([for (var i = 0; i < lines.length; i++) _nextLineKey++]);
    _invoiceTax = _sharedTax();
    if (form && _lines.isEmpty) _addBlankLine();
    _changed();
  }

  /// A benefit copied from an earlier draft is verified again.
  void askReverification() {
    if (!_benefit.selected) return;
    _applyBenefits = true;
    _requireReverify();
    notifyListeners();
  }

  /// Takes over everything entered in [other]: the online form's entries
  /// when its connection is gone and the offline form continues them.
  void takeEntries(InvoiceDraftController other) {
    _buyer = other._buyer;
    _lines
      ..clear()
      ..addAll(other._lines);
    _lineKeys
      ..clear()
      ..addAll(other._lineKeys);
    _nextLineKey = other._nextLineKey;
    _notes = other._notes;
    _withholding = other._withholding;
    _allocation
      ..clear()
      ..addAll(other._allocation);
    _invoiceTax = other._invoiceTax;
    _documentType = other._documentType;
    _documentTypeChosen = other._documentTypeChosen;
    _saleType = other._saleType;
    _salesChannel = other._salesChannel;
    _dueDate = other._dueDate;
    _terms = other._terms;
    _buyerEmail = other._buyerEmail;
    _sendOnPost = other._sendOnPost;
    _referenceInvoiceNo = other._referenceInvoiceNo;
    _ownBilling = other._ownBilling;
    _benefit = other._benefit;
    _applyBenefits = other._applyBenefits;
    _verifiedKey = other._verifiedKey;
    _verifiedDate = other._verifiedDate;
    _reverify = other._reverify;
    _group = other._group;
    _groupReviewedFor = other._groupReviewedFor;
    _groupReviewKey = other._groupReviewKey;
    _changed();
  }

  /// The body a save of these entries sends, for the offline draft form.
  Map<String, Object?> offlineBody(String companyId, int branchId) {
    final body = _body(companyId, branchId);
    _addBuyerLines(body);
    return body;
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
    _clearCharge();
    _clearEdit();
    _foodIds = null;
    _fromOcr.clear();
    _preview = null;
    _errors = const [];
    _failure = null;
    _phase = PreviewPhase.idle;
    _resetSubmit();
    _setDirty(false);
    if (form) _addBlankLine();
    notifyListeners();
  }

  void _clearEdit() {
    _invoiceTax = '';
    _allowedTaxes = null;
    _nonVatTaxes = false;
    _vatDefaultTax = null;
    _group = const GroupDiscountDraft();
    _groupReviewedFor = null;
    _groupReviewKey = null;
    _documentType = InvoiceDocumentType.salesInvoice;
    _documentTypeChosen = false;
    _numbered = false;
    _allocation.clear();
    _loaded = null;
    _loadedBuyer = null;
    _correcting = false;
    _recorded = false;
    _benefitReview = null;
    _ordinaryReviewed = false;
  }

  /// INV-17: the type a new invoice starts with, once the company's issuing
  /// scope is known. Only before anything was entered, so a pick is never
  /// replaced.
  void startWithDocumentType(InvoiceDocumentType type) {
    if (_recordId != null ||
        _documentTypeChosen ||
        _lines.any((line) => !line.isBlank)) {
      return;
    }
    _documentType = type;
    _documentTypeChosen = true;
    notifyListeners();
  }

  void _clearCharge() {
    _saleType = SaleType.cash;
    _salesChannel = InvoiceSalesChannel.unclassified;
    _dueDate = '';
    _terms = '';
    _buyerEmail = '';
    _sendOnPost = false;
    _referenceInvoiceNo = '';
    _ownBilling = false;
  }

  void _changed() {
    _pristine = false;
    _saveWhenReady = false;
    _queued = false;
    _checkReverify();
    // INV-20: no food line, no group discount (the web's effect).
    if (foodItemsKnown && !hasFoodLine && !_group.isEmpty) {
      _group = const GroupDiscountDraft();
    }
    if (_submit == SubmitPhase.refused ||
        _submit == SubmitPhase.denied ||
        _submit == SubmitPhase.saved) {
      // A changed invoice is a new intent; the old reasons no longer apply.
      _submit = SubmitPhase.editing;
      _submitErrors = const [];
    }
    // INV-8: a saved draft is dirty only while it differs from what was saved.
    _setDirty(_recordId == null ? hasInput : hasUnsavedEdits);
    _timer?.cancel();
    // Any answer to an earlier request is now out of date.
    _request++;
    if (previews && canPreview) {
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
    final body = _body(workspace.companyId, branchId, pricing: true);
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
      if (_pristine && _recordId != null) {
        final body = _draftBody();
        if (body != null) _savedFingerprint = _fingerprint(body);
      }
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
    final save = _saveWhenReady;
    _saveWhenReady = false;
    notifyListeners();
    if (save) await createAndPost();
  }

  /// The preview and create body for what the editor holds now.
  ///
  /// INV-20: with a group discount, the web's group fields, its remarks in
  /// the notes, the date review when one was confirmed, and no single
  /// beneficiary verification while the group is ready.
  ///
  /// RON-419: without "Apply verified statutory benefits" only the
  /// beneficiary's identification goes. A request for the totals ([pricing])
  /// names a line still without its description by its number.
  Map<String, Object?> _body(
    String companyId,
    int branchId, {
    bool pricing = false,
  }) {
    final group = _groupPayload;
    final benefit = _recorded
        ? const <String, Object?>{}
        : {
            for (final entry in benefitPayload(
              _benefit,
              lineStatutoryCodes(_lines),
            ).entries)
              if (_applyBenefits || entry.key != 'statutoryBenefitVerification')
                entry.key: entry.value,
          };
    return previewBody(
      companyId: companyId,
      branchId: branchId,
      buyer: _buyer,
      lines: form
          ? [
              for (final (index, line) in _lines.indexed)
                (pricing && line.label.trim().isEmpty
                        ? line.withDescription('Line ${index + 1}')
                        : line)
                    .withUnit(line.unit.trim().isEmpty ? 'unit' : line.unit),
            ]
          : _lines,
      notes: notesWithGroupRemarks(_notes, groupRemarks),
      now: _clock(),
      saleType: _saleType,
      dueDate: _dueDate,
      terms: _terms,
      withholdingTax: _withholding,
      benefit: _group.ready
          ? {
              for (final entry in benefit.entries)
                if (entry.key != 'statutoryBenefitVerification')
                  entry.key: entry.value,
            }
          : benefit,
      documentType: _documentType.wire,
      withholdingTaxAllocation: withholdingAllocation.allocation,
    )..addAll({
      if (!pricing && _salesChannel.wire != _loaded?.salesChannel.wire)
        'salesChannel': _salesChannel.wire,
      if (_emailToSend.isNotEmpty) 'buyerEmail': _emailToSend,
      if (_sendOnPost) 'sendToBuyerOnPost': true,
      if (_referenceInvoiceNo.trim().isNotEmpty)
        'referenceInvoiceNo': _referenceInvoiceNo.trim(),
      if (_ownBilling) 'ownBilling': true,
      if (groupDateReviewRequired && groupReviewedToday)
        'groupDiscountReviewedForDate': _groupReviewedFor,
      ...group,
    });
  }

  /// RON-308: the web's "Sold to" lines in the notes of what is saved. A
  /// saved draft whose buyer is unchanged keeps its notes as they are.
  void _addBuyerLines(Map<String, Object?> body) {
    final loaded = _loadedBuyer;
    if (loaded != null &&
        loaded.customerId == _buyer.customerId &&
        loaded.name == _buyer.name) {
      return;
    }
    final notes = invoiceNotes(body['notes'] as String? ?? '', _buyer);
    if (notes.isNotEmpty) body['notes'] = notes;
  }

  /// The typed email, else the picked customer's (the web's rule).
  String get _emailToSend {
    final typed = _buyerEmail.trim();
    return typed.isNotEmpty
        ? typed
        : (_buyer.customer?.text('email').trim() ?? '');
  }

  /// RON-308: a typed buyer becomes a customer record before anything about
  /// the invoice is saved or sent. `false` when that failed or the workspace
  /// changed; the entries stay.
  Future<bool> _resolveTypedBuyer() async {
    final resolve = _resolveBuyer;
    if (resolve == null ||
        _buyer.customer != null ||
        _buyer.name.trim().isEmpty) {
      return true;
    }
    final workspace = _workspace;
    final reviewed = groupReviewedToday;
    final typed = _buyer;
    bool current() => !_disposed && sameWorkspace(workspace, _workspace);
    String reason;
    try {
      final customer = await resolve(typed);
      if (!current()) return false;
      _buyer = typed.pick(customer);
      _fromOcr.remove('buyer');
      if (reviewed) _groupReviewKey = _groupReviewContext();
      notifyListeners();
      return true;
    } on AmbiguousBuyer {
      reason = ambiguousBuyerText;
    } on CustomerRefused catch (refused) {
      reason = refused.message;
    } on DioException catch (error) {
      reason = error.response?.statusCode == 403
          ? buyerSaveDeniedText
          : buyerSaveFailedText;
    } catch (_) {
      reason = buyerSaveFailedText;
    }
    if (!current()) return false;
    _submit = SubmitPhase.refused;
    _submitErrors = [reason];
    notifyListeners();
    return false;
  }

  // INV-6: Create & Post, exactly once (F3, P07-P09, RF-3).

  final Future<PostedInvoice> Function(Map<String, Object?> body, String key)?
  _create;
  final OperationRecordStore Function()? _records;

  /// Told when the invoice register may be out of date (a post, or an
  /// unknown outcome).
  final void Function()? onRegisterStale;

  bool _queued = false;
  SubmitPhase _submit = SubmitPhase.editing;
  List<String> _submitErrors = const [];
  PostedInvoice? _posted;
  OperationRecord? _operation;
  CacheContext? _operationContext;

  SubmitPhase get submitPhase => _submit;
  List<String> get submitErrors => _submitErrors;

  /// The posted invoice, once the server answered with it.
  PostedInvoice? get posted => _posted;

  /// RON-419: the draft the server saved for this new invoice, or `null`.
  int? get savedDraftId => _savedDraftId;
  int? _savedDraftId;

  /// The kept operation's UUID (its idempotency key), while one is open.
  String? get operationId => _operation?.operationUuid;

  /// The entries can't change: a request is out, its outcome is unknown,
  /// or the invoice is posted.
  bool get locked =>
      _submit == SubmitPhase.sending ||
      _submit == SubmitPhase.unknown ||
      _submit == SubmitPhase.posted;

  /// Saving a new invoice needs the server's totals for exactly these
  /// entries.
  bool get canCreateAndPost =>
      _recordId == null &&
      _create != null &&
      _records != null &&
      !locked &&
      canPreview &&
      _saveBlocked == null &&
      _phase == PreviewPhase.ready &&
      _preview != null &&
      withholdingAllocation.error == null;

  bool _saveWhenReady = false;

  /// Save as Draft was pressed and waits for the totals of these entries.
  bool get saveWaiting => _saveWhenReady;

  /// Save as Draft can be pressed at any time (owner, 2026-12-17): it saves
  /// at once, or as soon as the server has the totals of these entries. A
  /// change meanwhile, or totals the server refuses, takes the press back.
  Future<void> pressSave() async {
    if (canCreateAndPost) return createAndPost();
    if (_saveWhenReady ||
        _recordId != null ||
        _create == null ||
        _records == null ||
        locked ||
        !canPreview ||
        _saveBlocked != null ||
        withholdingAllocation.error != null ||
        _phase == PreviewPhase.refused) {
      return;
    }
    _saveWhenReady = true;
    if (_phase == PreviewPhase.loading) {
      notifyListeners();
      return;
    }
    _timer?.cancel();
    await _ask();
  }

  /// [saveBlock] for the web's form; an editor without it keeps the buyer
  /// and group rules only.
  String? get _saveBlocked =>
      form ? saveBlock : buyerRefusalText ?? groupSaveBlock;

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
    _submit = SubmitPhase.sending;
    _submitErrors = const [];
    _lastWrite = null;
    notifyListeners();
    if (!await _resolveTypedBuyer()) return;
    final body = _body(workspace.companyId, branchId);
    _addBuyerLines(body);
    // The server's business date from the preview (P06).
    if (preview.transactionDate.isNotEmpty) {
      body['transactionDate'] = preview.transactionDate;
    }
    // RON-419: saved as a draft, with no number; posting gives it one.
    if (form) body['saveAsDraft'] = true;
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
    _lastWrite = WriteOperation.invoiceCreate;
    await _dispatch(workspace, context, operation, body, first: true);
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
    _clearCharge();
    _clearEdit();
    _fromOcr.clear();
    _preview = null;
    _errors = const [];
    _failure = null;
    _phase = PreviewPhase.idle;
    _resetSubmit();
    _setDirty(false);
    if (form) _addBlankLine();
    notifyListeners();
  }

  Future<void> _dispatch(
    Workspace workspace,
    CacheContext context,
    OperationRecord operation,
    Map<String, Object?> body, {
    bool first = false,
  }) async {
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
    } on SavedUnpostedDraft catch (draft) {
      // INV-8 (AC1): saved but not posted. Keep this record ID and offer
      // Save & Post for it; never a second create.
      await records.settle(
        context,
        uuid,
        OperationState.confirmed,
        serverRecordId: '${draft.id}',
      );
      onRegisterStale?.call();
      if (current() && body['saveAsDraft'] == true) {
        // RON-419: what was asked for.
        _savedDraftId = draft.id;
        _submit = SubmitPhase.posted;
        _submitErrors = const [];
        _setDirty(false);
      } else if (current()) {
        _recordId = draft.id;
        _recovered = true;
        _savedFingerprint = _fingerprint(body);
        _submit = SubmitPhase.saved;
        _submitErrors = const [];
        _operation = null;
        _operationContext = null;
        _setDirty(false);
      }
    } on InvoicePreviewRefused catch (error) {
      await refused(SubmitPhase.refused, [
        for (final reason in error.errors) reason.message,
      ]);
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 403 && body['ownBilling'] == true) {
        await refused(SubmitPhase.refused, const [ownBillingRefusedText]);
      } else if (status == 403) {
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
      } else if (first && neverConnected(error)) {
        await refused(SubmitPhase.refused, const [noConnectionText]);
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
    _queued = false;
    _submit = SubmitPhase.editing;
    _submitErrors = const [];
    _posted = null;
    _savedDraftId = null;
    _operation = null;
    _operationContext = null;
    _recordId = null;
    _recovered = false;
    _savedFingerprint = null;
    _lastWrite = null;
    _postAfterSave = false;
  }

  // INV-8: edit an eligible draft, Save & Post, and recover a saved but
  // unposted invoice (F3, RF-3). Every write is an operation_record first.

  final Future<SavedDraft> Function(
    int id,
    Map<String, Object?> body,
    String key,
  )?
  _update;
  final Future<PostedInvoice> Function(int id, String key)? _post;

  int? _recordId;
  bool _recovered = false;
  String? _savedFingerprint;
  WriteOperation? _lastWrite;
  bool _postAfterSave = false;

  bool _correcting = false;

  /// RON-312: the opened draft is incomplete: it is saved ("Save corrected
  /// draft") before it can be posted.
  bool get correctingDraft => _correcting;

  /// The saved record this editor writes to, or `null` for a new invoice.
  int? get recordId => _recordId;

  /// The record came from a create the server saved without posting (AC1).
  bool get recovered => _recovered;

  /// The write the current outcome is about (create, update or post).
  WriteOperation? get lastWrite => _lastWrite;

  /// The editor body without the date (the server sets it) or the record ID:
  /// two equal fingerprints save the same invoice.
  static String _fingerprint(Map<String, Object?> body) => jsonEncode({
    for (final entry in body.entries)
      if (entry.key != 'id' && entry.key != 'transactionDate')
        entry.key: entry.value,
  });

  /// The request body for the current entries, or `null` without a branch.
  Map<String, Object?>? _draftBody() {
    final workspace = _workspace;
    final branchId = workspace?.branchId;
    if (workspace == null || branchId == null) return null;
    // The same fields as the preview and Create & Post (INV-7 charge
    // fields, INV-9 CWT), so a saved draft carries what was previewed.
    final body = _body(workspace.companyId, branchId);
    _addBuyerLines(body);
    final date = _preview?.transactionDate ?? '';
    if (date.isNotEmpty) body['transactionDate'] = date;
    final loaded = _loaded;
    if (loaded != null) _editFields(body, loaded);
    return body;
  }

  /// INV-16: what an update of a loaded draft adds to the editor body, as
  /// the web's edit sends it: the saved facts the phone doesn't show, and
  /// what happens to a saved benefit and CWT split.
  void _editFields(Map<String, Object?> body, EditableDraft loaded) {
    // RON-311: the email and send-on-issue come from their own entries.
    for (final entry in loaded.carry.entries) {
      if (entry.key != 'buyerEmail' && entry.key != 'sendToBuyerOnPost') {
        body[entry.key] = entry.value;
      }
    }
    if (_recorded) {
      // Kept as recorded: the server keeps the saved amounts and evidence
      // when no verification is sent (no key at all).
      if (loaded.transactionDate.isNotEmpty) {
        body['transactionDate'] = loaded.transactionDate;
      }
      if (loaded.scPwdDiscount.isNotEmpty) {
        body['scPwdDiscount'] = loaded.scPwdDiscount;
      }
      final benefit = loaded.benefit;
      if (benefit.type.isNotEmpty && benefit.idNo.trim().isNotEmpty) {
        body['beneficiaryIdType'] = benefit.type;
        body['beneficiaryIdNo'] = benefit.idNo.trim();
      }
      if (benefit.name.trim().isNotEmpty) {
        body['discountBeneficiaryName'] = benefit.name.trim();
      }
      if (benefit.address.trim().isNotEmpty) {
        body['discountBeneficiaryAddress'] = benefit.address.trim();
      }
      return;
    }
    // The verification is always named: the entered one, or none.
    body.putIfAbsent('statutoryBenefitVerification', () => null);
    if (!body.containsKey('beneficiaryIdType')) {
      body['beneficiaryIdType'] = null;
      body['beneficiaryIdNo'] = null;
    }
    if (_benefitReview == BenefitReview.none && _ordinaryReviewed) {
      body['statutoryBenefitClearConfirmed'] = true;
    }
    if (loaded.recordedBenefit || loaded.savedOscaPwdIdNo.trim().isNotEmpty) {
      body['oscaPwdIdNo'] = '';
    }
    // INV-18: the split entered, or none (clears a saved one).
    body['withholdingTaxAllocation'] = withholdingAllocation.allocation;
  }

  /// The entries differ from what the server last saved for [recordId].
  bool get hasUnsavedEdits {
    if (_recordId == null) return false;
    final body = _draftBody();
    return body != null && _fingerprint(body) != _savedFingerprint;
  }

  bool get _canWriteDraft =>
      _recordId != null &&
      _update != null &&
      _post != null &&
      _records != null &&
      !locked &&
      !needsOrdinaryReview &&
      withholdingAllocation.error == null &&
      groupSaveBlock == null &&
      (_recorded || _saveBlocked == null) &&
      (_recorded
          ? _lines.isNotEmpty && _workspace?.branchId != null
          : canPreview &&
                buyerRefusalText == null &&
                _phase == PreviewPhase.ready &&
                _preview != null);

  /// Save keeps the record ID (AC2); only offered when something changed.
  /// RON-312: an incomplete draft can be saved as it stands, as on the web
  /// (the server sets a missing date).
  bool get canSaveDraft =>
      (_canWriteDraft && (hasUnsavedEdits || _correcting)) || canSaveOffline;

  /// RON-316: with no connection the server can't price the edits, so the
  /// save is kept on the phone and sent later, as the web queues it. Only
  /// for edits that need none of the server's figures: a picked customer, or
  /// none on a cash sale, and no CWT.
  bool get canSaveOffline =>
      _recordId != null &&
      _update != null &&
      _records != null &&
      !locked &&
      !_recorded &&
      !needsOrdinaryReview &&
      _saveBlocked == null &&
      _phase == PreviewPhase.failed &&
      _unreachable(_failure) &&
      (_buyer.customer != null || _buyer.name.trim().isEmpty) &&
      buyerRefusalText == null &&
      _lines.isNotEmpty &&
      _workspace?.branchId != null &&
      _withholding.trim().isEmpty &&
      _allocation.values.every((amount) => amount.trim().isEmpty) &&
      hasUnsavedEdits;

  static bool _unreachable(Object? failure) =>
      failure is DioException &&
      (failure.error is WritesPaused ||
          failure.response == null &&
              (failure.type == DioExceptionType.connectionError ||
                  failure.type == DioExceptionType.connectionTimeout));

  /// RON-316: the last save waits on this phone to be sent. Nothing is
  /// posted while it does: the server still has the earlier draft.
  bool get savedOnPhone => _queued;

  /// Save & Post saves any change, then posts the same record (AC3).
  bool get canSaveAndPost => _canWriteDraft && !_queued;

  /// Opens the saved [draft] (its record ID, [buyer], lines and notes) in
  /// Save & Post mode. Nothing is sent but the preview.
  ///
  /// INV-16: everything else the web's edit loads comes too: the charge
  /// sale, due date and terms, the invoice type, CWT and its split, the
  /// beneficiary and verification, and a recorded benefit, which is kept
  /// as saved (no preview) until it is reviewed.
  void loadDraft(EditableDraft draft, BuyerPick buyer) {
    _timer?.cancel();
    _request++;
    _resetSubmit();
    _clearEdit();
    _recordId = draft.id;
    _loaded = draft;
    _loadedBuyer = buyer;
    _correcting = draft.incompleteFields.isNotEmpty;
    _buyer = buyer;
    _lines
      ..clear()
      ..addAll([for (final line in draft.lines) line.toPick()]);
    _lineKeys
      ..clear()
      ..addAll([for (var i = 0; i < _lines.length; i++) _nextLineKey++]);
    _notes = draft.notes;
    _saleType = draft.saleType;
    _salesChannel = draft.salesChannel;
    _dueDate = draft.dueDate;
    _terms = draft.terms;
    _buyerEmail = draft.carry['buyerEmail'] as String? ?? '';
    _sendOnPost = draft.carry['sendToBuyerOnPost'] == true;
    _referenceInvoiceNo = '';
    _ownBilling = false;
    _withholding = draft.withholdingTax;
    _allocation.addAll(draft.withholdingTaxAllocation ?? const {});
    _documentType = draft.documentType;
    _documentTypeChosen = true;
    _numbered = draft.numbered;
    _recorded = draft.recordedBenefit;
    _clearBenefit();
    _benefit = draft.benefit;
    _applyBenefits =
        _benefit.anyVerified ||
        _benefit.text(BenefitKey.evidenceReference).trim().isNotEmpty;
    _invoiceTax = _sharedTax();
    if (form && _lines.isEmpty) _addBlankLine();
    // INV-20: the saved group discount, as the web's form loads it.
    _group = draft.groupDiscount ?? const GroupDiscountDraft();
    if (!_recorded && _benefit.anyVerified) {
      // Verified for the saved entries on the saved day (INV-10 AC3).
      _verifiedKey = _benefitContext();
      _verifiedDate = draft.transactionDate;
    }
    _preview = null;
    _errors = const [];
    _failure = null;
    _submit = SubmitPhase.saved;
    final body = _draftBody();
    _savedFingerprint = body == null ? null : _fingerprint(body);
    _setDirty(false);
    _phase = PreviewPhase.idle;
    _pristine = true;
    if (canPreview) unawaited(_ask());
    notifyListeners();
  }

  /// Saves the changes to the same record (`salesInvoices.update`, AC2).
  Future<void> saveDraft() async {
    if (!canSaveDraft) return;
    await _saveThen(post: false);
  }

  /// Saves any change, then posts the same record (`salesInvoices.post`). On
  /// a failure the record ID and the entries stay, and the next tap posts
  /// the same record (AC3).
  Future<void> saveAndPost() async {
    if (!canSaveAndPost) return;
    await _saveThen(post: true);
  }

  Future<void> _saveThen({required bool post}) async {
    final workspace = _workspace;
    final id = _recordId;
    if (workspace == null || id == null) return;
    final context = CacheContext.of(workspace);
    final correcting = _correcting;
    _submit = SubmitPhase.sending;
    _submitErrors = const [];
    _lastWrite = WriteOperation.invoiceUpdate;
    notifyListeners();
    if (!await _resolveTypedBuyer()) return;
    final body = _draftBody();
    if (body == null) return;
    if (correcting || _fingerprint(body) != _savedFingerprint) {
      final saved = await _beginWrite(
        context,
        WriteOperation.invoiceUpdate,
        updateBody(id, body),
        postAfter: post,
      );
      if (!saved || !post) return;
    }
    if (post) {
      await _beginWrite(context, WriteOperation.invoicePost, {
        'id': id,
      }, postAfter: false);
    }
  }

  /// After an unknown outcome: sends the same create, update or post again,
  /// with the same key and the stored payload. Only the user's tap does this.
  Future<void> retryWrite() async {
    final op = _lastWrite;
    final operation = _operation;
    final context = _operationContext;
    if (op == null || op == WriteOperation.invoiceCreate) {
      return retryCreate();
    }
    if (_submit != SubmitPhase.unknown ||
        operation == null ||
        context == null) {
      return;
    }
    _submit = SubmitPhase.sending;
    notifyListeners();
    final ok = await _sendWrite(
      context,
      operation,
      op,
      OperationRecordStore.payloadOf(operation),
    );
    if (ok && op == WriteOperation.invoiceUpdate && _postAfterSave) {
      final id = _recordId;
      if (id == null) return;
      _submit = SubmitPhase.sending;
      notifyListeners();
      await _beginWrite(context, WriteOperation.invoicePost, {
        'id': id,
      }, postAfter: false);
    }
  }

  Future<bool> _beginWrite(
    CacheContext context,
    WriteOperation op,
    Map<String, Object?> payload, {
    required bool postAfter,
  }) async {
    final OperationRecord operation;
    _lastWrite = op;
    _postAfterSave = postAfter;
    try {
      operation = await _records!().begin(
        context,
        operation: op,
        payload: payload,
      );
    } catch (_) {
      if (_disposed) return false;
      _submit = SubmitPhase.refused;
      _submitErrors = const [recordSaveFailedText];
      notifyListeners();
      return false;
    }
    _operation = operation;
    _operationContext = context;
    return _sendWrite(context, operation, op, payload);
  }

  Future<bool> _sendWrite(
    CacheContext context,
    OperationRecord operation,
    WriteOperation op,
    Map<String, Object?> payload,
  ) async {
    final workspace = _workspace;
    final id = _recordId;
    if (workspace == null || id == null) return false;
    final records = _records!();
    final uuid = operation.operationUuid;
    bool current() =>
        !_disposed && sameWorkspace(workspace, _workspace) && _recordId == id;
    Future<void> unknown() async {
      await records.settle(context, uuid, OperationState.unknown);
      onRegisterStale?.call();
      if (current()) _submit = SubmitPhase.unknown;
    }

    Future<void> refused(SubmitPhase phase, List<String> reasons) async {
      await records.settle(context, uuid, OperationState.refused);
      if (!current()) return;
      // The record ID and the entries stay (AC3).
      _submit = phase;
      _submitErrors = reasons;
      _operation = null;
      _operationContext = null;
    }

    var ok = false;
    try {
      await records.markAttempt(context, uuid);
      if (op == WriteOperation.invoiceUpdate) {
        final saved = await _update!(id, payload, uuid);
        // The update must answer for the same record (AC2).
        if (saved.id != id) throw const MalformedInvoiceEditorAnswer();
        await records.settle(
          context,
          uuid,
          OperationState.confirmed,
          serverRecordId: '${saved.id}',
        );
        onRegisterStale?.call();
        if (current()) {
          _correcting = false;
          _savedFingerprint = _fingerprint(payload);
          _submit = SubmitPhase.saved;
          _submitErrors = const [];
          _operation = null;
          _operationContext = null;
          _setDirty(hasUnsavedEdits);
        }
      } else {
        final posted = await _post!(id, uuid);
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
          _operation = null;
          _operationContext = null;
          _setDirty(false);
        }
      }
      ok = true;
    } on InvoicePreviewRefused catch (error) {
      await refused(SubmitPhase.refused, [
        for (final reason in error.errors) reason.message,
      ]);
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (op == WriteOperation.invoiceUpdate && error.error is QueuedOffline) {
        // Kept by the phone's queue, which sends it with this same key.
        await records.settle(context, uuid, OperationState.refused);
        if (current()) {
          _queued = true;
          _correcting = false;
          _savedFingerprint = _fingerprint(payload);
          _submit = SubmitPhase.saved;
          _submitErrors = const [];
          _operation = null;
          _operationContext = null;
          _setDirty(hasUnsavedEdits);
        }
      } else if (status == 403 && payload['ownBilling'] == true) {
        await refused(SubmitPhase.refused, const [ownBillingRefusedText]);
      } else if (status == 403) {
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
              : 'The server refused this change (HTTP $status).',
        ]);
      } else {
        await unknown();
      }
    } catch (_) {
      await unknown();
    }
    if (current()) notifyListeners();
    return ok;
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
