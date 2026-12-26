import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/invoices/data/invoice_benefit.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_draft_review.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_group_discount.dart';
import 'package:mobile/features/invoices/data/invoice_withholding.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_draft_edit.g.dart';

/// INV-8: editing an eligible draft and recovering a saved but unposted
/// invoice (F3, RF-3). Save is `salesInvoices.update`
/// (`PATCH /sales-invoice-official-receipt/invoices/{id}`), which keeps the
/// record ID; Post is `salesInvoices.post`
/// (`POST /sales-invoice-official-receipt/invoices/{id}/post`). Both are
/// registered writes ([WriteOperation.invoiceUpdate],
/// [WriteOperation.invoicePost]) that are never resent automatically.

/// Why a saved invoice can't be edited on the phone. `null` from
/// [draftEditBlockOf] means it can.
enum DraftEditBlock {
  /// Posted (or paid): issued records are never rewritten; corrections go
  /// through a credit memo (P10, AC4).
  posted(
    'Posted invoices can\u2019t be edited.',
    'To correct a posted invoice, issue a credit memo against it. The '
        'invoice itself stays as issued.',
  ),

  /// Voided, cancelled or refunded: nothing to edit or post.
  closed(
    'This invoice can\u2019t be edited.',
    'It is no longer a draft, so it can\u2019t be changed or posted.',
  ),

  /// Historical evidence is captured and posted from its own screen (INV-14).
  historical(
    'Historical records are edited on their own screen.',
    'This is historical evidence of a past sale. Open it from the invoice '
        'register to review it.',
  ),

  /// A paper (manual) invoice: the server refuses every change and posting
  /// of one while paper recovery is gated, on the web too.
  manual(
    'Paper invoices can\u2019t be edited.',
    'This draft records a paper invoice. The server does not accept changes '
        'to it while paper invoice recovery is closed. Keep the paper '
        'original.',
  ),

  /// Made offline and not yet on the server's list as synced. RON-312: a
  /// synced offline draft opens in the editor ([editorDraftBlock]).
  offline(
    'Offline drafts can\u2019t be edited here.',
    'This draft came from an offline device and is finished by the offline '
        'sync.',
  ),

  /// It holds facts this editor does not show (a charge sale, terms, a
  /// discount or withholding, a line without a catalog item). Saving from
  /// here would drop them, so it is not offered.
  unsupported(
    'This draft can\u2019t be edited on the phone yet.',
    'It has details this editor doesn\u2019t show yet (for example charge '
        'terms, discounts, withholding or a free-text line). Edit it on the '
        'web so nothing is lost.',
  ),

  /// Saved in another company or branch than the current workspace (P03).
  otherWorkspace(
    'This draft belongs to another workspace.',
    'Switch to the company and branch it was saved in to edit it.',
  ),

  /// INV-16: a group statutory discount (several beneficiaries sharing a
  /// food order). The phone does not show the group allocation, and a save
  /// without it would remove it, so it is edited on the web.
  groupDiscount(
    'Group discount drafts are edited on the web.',
    'This draft shares a statutory discount among several beneficiaries. '
        'The phone doesn\u2019t show that allocation, so edit it on the web '
        'to keep it.',
  );

  const DraftEditBlock(this.title, this.message);

  final String title;
  final String message;
}

const _postedStatuses = {'posted', 'paid', 'partially_paid'};

bool _zero(Object? value) =>
    value == null || (value is String && (double.tryParse(value) ?? 1) == 0);

bool _blank(Object? value) =>
    value == null || (value is String && value.trim().isEmpty);

/// Whether the saved invoice [json] (`salesInvoices.get`) can be edited in
/// the phone's editor for the workspace [companyId] / [branchId]. Eligible:
/// a system-issued cash draft of this workspace whose every field the editor
/// shows (buyer, catalog lines, quantities, prices, notes), so a save can't
/// drop anything the server holds.
DraftEditBlock? draftEditBlockOf(
  Map<Object?, Object?> json, {
  required String companyId,
  required int? branchId,
}) {
  final status = json['status'];
  if (_postedStatuses.contains(status)) return DraftEditBlock.posted;
  if (status != 'draft') return DraftEditBlock.closed;
  if (json['recordOrigin'] == 'historical') return DraftEditBlock.historical;
  if (!_blank(json['manualSerial'])) return DraftEditBlock.manual;
  if (!_blank(json['offlineReference'])) return DraftEditBlock.offline;
  if (json['companyId'] != companyId ||
      (branchId != null && json['branchId'] != branchId)) {
    return DraftEditBlock.otherWorkspace;
  }
  final lines = json['lineItems'];
  final supported =
      (json['salesType'] ?? 'cash') == 'cash' &&
      (json['documentType'] ?? 'sales_invoice') == 'sales_invoice' &&
      _blank(json['dueDate']) &&
      _blank(json['terms']) &&
      _blank(json['oscaPwdIdNo']) &&
      json['statutoryBenefitVerification'] == null &&
      _zero(json['scPwdDiscount']) &&
      _zero(json['withholdingTax']) &&
      _zero(json['additionalVat']) &&
      lines is List &&
      lines.isNotEmpty &&
      lines.every(
        (line) =>
            line is Map &&
            line['productServiceId'] is int &&
            _zero(line['discountAmount']),
      );
  return supported ? null : DraftEditBlock.unsupported;
}

bool _hasGroupAllocation(Object? value) {
  if (value is! Map) return false;
  final allocations = value['allocations'];
  return allocations is List && allocations.isNotEmpty;
}

/// INV-16: whether the saved invoice [json] can be opened in the phone's
/// editor, as the web's Edit allows it: any draft of this workspace that is
/// not historical (INV-19 has its own screen), paper, offline or a group
/// discount. Charge sales, terms, discounts, withholding, benefits, other
/// invoice types and free-text lines all load. `null` means it can.
///
/// The narrower INV-8 rule, [draftEditBlockOf], is kept as it was.
DraftEditBlock? draftEditBlock(
  Map<Object?, Object?> json, {
  required String companyId,
  required int? branchId,
}) {
  final status = json['status'];
  if (_postedStatuses.contains(status)) return DraftEditBlock.posted;
  if (status != 'draft') return DraftEditBlock.closed;
  if (json['recordOrigin'] == 'historical') return DraftEditBlock.historical;
  if (!_blank(json['manualSerial'])) return DraftEditBlock.manual;
  if (!_blank(json['offlineReference']) ||
      !_blank(json['offlineProvisionalNumber']) ||
      json['pendingSync'] == true) {
    return DraftEditBlock.offline;
  }
  if (json['companyId'] != companyId ||
      (branchId != null && json['branchId'] != branchId)) {
    return DraftEditBlock.otherWorkspace;
  }
  if (_hasGroupAllocation(json['groupDiscountAllocation'])) {
    return DraftEditBlock.groupDiscount;
  }
  return null;
}

/// RON-312: and without the offline refusal for a draft the server already
/// holds: the web edits a synced offline draft like any other.
/// INV-20: [draftEditBlock] without the group-discount refusal. The phone
/// now has the web's shared-bill form (`invoice_group_discount.dart`), so a
/// draft with a group allocation opens like any other and a save sends the
/// allocation's head count, computation and beneficiaries back. The INV-16
/// rule above is kept as it was.
DraftEditBlock? editorDraftBlock(
  Map<Object?, Object?> json, {
  required String companyId,
  required int? branchId,
}) {
  final block = draftEditBlock(
    json['pendingSync'] == true
        ? json
        : ({...json}
            ..remove('offlineReference')
            ..remove('offlineProvisionalNumber')),
    companyId: companyId,
    branchId: branchId,
  );
  return block == DraftEditBlock.groupDiscount ? null : block;
}

/// One saved line, as the editor shows it.
class EditableLine {
  const EditableLine({
    required this.productServiceId,
    required this.description,
    required this.unit,
    required this.quantity,
    required this.unitPrice,
    this.discountAmount = '',
    this.taxConfigId,
    this.vatInclusive = true,
    this.carry = const {},
    this.netAmount = '',
  });

  /// RON-419: the saved amount, shown while a recorded benefit is kept.
  final String netAmount;

  /// The catalog item, or `null` for a free-text line (INV-16).
  final int? productServiceId;
  final String description;
  final String unit;

  /// The server's decimal strings, as saved (P05).
  final String quantity;
  final String unitPrice;

  /// INV-16: the saved ordinary discount (empty for none), tax treatment and
  /// price basis.
  final String discountAmount;
  final String? taxConfigId;
  final bool vatInclusive;

  /// INV-16: saved facts the phone doesn't show, sent back unchanged.
  final Map<String, Object?> carry;

  /// The line in the editor: the catalog item it was saved from (its ID,
  /// saved description, unit and price), or a free-text line, with the
  /// saved quantity, price, discount, tax treatment and price basis.
  LinePick toPick() => LinePick(
    CatalogItem({
      'id': productServiceId == null ? '' : '$productServiceId',
      'name': description,
      'unit': unit,
      'unitPrice': unitPrice,
      if (productServiceId != null) 'status': 'Active',
    }),
    quantity: quantity,
    unitPrice: unitPrice,
    discountAmount: discountAmount,
    taxConfigId: taxConfigId,
    vatInclusive: vatInclusive,
    carry: carry,
  );
}

/// INV-16: what a recorded statutory benefit kept for one line: the
/// ordinary tax treatment and discount it had before the benefit
/// (`statutoryDiscountBreakdown`), restored when the benefit is reviewed.
class BenefitProof {
  const BenefitProof({
    required this.lineNo,
    this.originalTaxType,
    this.originalTaxRate,
    this.originalDiscountAmount,
  });

  final int lineNo;
  final String? originalTaxType;
  final String? originalTaxRate;
  final String? originalDiscountAmount;
}

/// INV-16: the saved verification, as the benefit section holds it: the
/// reverse of [benefitPayload].
BenefitDraft benefitDraftFromSaved(Map json) {
  String text(Object? value) => value is String ? value : '';
  final type = text(json['beneficiaryIdType']);
  final verification = json['statutoryBenefitVerification'];
  final flags = <String, bool>{};
  final texts = <String, String>{};
  if (verification is Map) {
    void read(Map from, String prefix) {
      for (final MapEntry(:key, :value) in from.entries) {
        final dotted = prefix.isEmpty ? '$key' : '$prefix.$key';
        if (value is bool) {
          flags[dotted] = value;
        } else if (value is String) {
          texts[dotted] = value;
        } else if (value is num) {
          texts[dotted] = '$value';
        } else if (value is Map && prefix.isEmpty) {
          read(value, '$key');
        }
      }
    }

    read(verification, '');
  }
  return BenefitDraft(
    type: beneficiaryTypes.any((entry) => entry.$1 == type) ? type : '',
    idNo: text(json['beneficiaryIdNo']),
    name: text(json['discountBeneficiaryName']),
    address: text(json['discountBeneficiaryAddress']),
    flags: flags,
    texts: texts,
  );
}

/// An eligible saved draft, as the editor loads it.
class EditableDraft {
  const EditableDraft({
    required this.id,
    required this.companyId,
    required this.branchId,
    required this.customerId,
    required this.buyerName,
    required this.notes,
    required this.lines,
    this.saleType = SaleType.cash,
    this.salesChannel = InvoiceSalesChannel.unclassified,
    this.dueDate = '',
    this.terms = '',
    this.documentType = InvoiceDocumentType.salesInvoice,
    this.numbered = false,
    this.transactionDate = '',
    this.withholdingTax = '',
    this.withholdingTaxAllocation,
    this.benefit = const BenefitDraft(),
    this.hadBenefit = false,
    this.recordedBenefit = false,
    this.scPwdDiscount = '',
    this.savedOscaPwdIdNo = '',
    this.proofs = const [],
    this.carry = const {},
    this.groupDiscount,
    this.incompleteFields = const [],
  });

  final int id;
  final String companyId;
  final int? branchId;
  final int? customerId;

  /// The buyer name the server gave, if any.
  final String? buyerName;
  final String notes;
  final List<EditableLine> lines;

  /// INV-16: the saved charge sale, due date (`YYYY-MM-DD`) and terms.
  final SaleType saleType;
  final String dueDate;
  final String terms;
  final InvoiceSalesChannel salesChannel;

  /// INV-17: the saved invoice type. A [numbered] draft keeps it (the
  /// server refuses a change).
  final InvoiceDocumentType documentType;
  final bool numbered;

  /// The saved business date (`YYYY-MM-DD`), or empty.
  final String transactionDate;

  /// INV-16: the saved CWT (empty for none) and INV-18 split by class.
  final String withholdingTax;
  final Map<String, String>? withholdingTaxAllocation;

  /// INV-16: the saved beneficiary and verification.
  final BenefitDraft benefit;

  /// The server holds a benefit record for it (a verification, an OSCA/PWD
  /// number or a breakdown): a save must say what happens to it.
  final bool hadBenefit;

  /// The benefit was applied and its amounts recorded (a breakdown or an
  /// SC/PWD discount): the web's "recorded" mode, kept until reviewed.
  final bool recordedBenefit;
  final String scPwdDiscount;
  final String savedOscaPwdIdNo;
  final List<BenefitProof> proofs;

  /// Saved invoice facts the phone doesn't show (terminal, business style,
  /// buyer email, send-on-post, cardholder signature), sent back unchanged
  /// so a save doesn't clear them.
  final Map<String, Object?> carry;

  /// INV-20: the saved group discount (`groupDiscountAllocation`) as the
  /// web's form loads it, or `null` when the draft has none.
  final GroupDiscountDraft? groupDiscount;

  /// RON-312: what the web's draft review says is still missing
  /// ([incompleteDraftFields]).
  final List<String> incompleteFields;
}

/// Reads an eligible draft from `salesInvoices.get`. Check
/// [draftEditBlockOf] first; anything malformed is a
/// [MalformedInvoiceEditorAnswer].
EditableDraft parseEditableDraft(Object? json) {
  if (json is! Map || json['id'] is! int || json['lineItems'] is! List) {
    throw const MalformedInvoiceEditorAnswer();
  }
  String text(Map from, String key) {
    final value = from[key];
    return value is String ? value : '';
  }

  String decimal(Map from, String key) {
    final value = from[key];
    if (value is String && value.trim().isNotEmpty) return value;
    if (value is num) return '$value';
    throw const MalformedInvoiceEditorAnswer();
  }

  /// A saved amount, empty when it is zero or absent (nothing to send).
  String amount(Map from, String key) {
    final value = from[key];
    final cents = invoiceMoneyCents(value is String ? value : null);
    return cents == null || cents == BigInt.zero ? '' : value as String;
  }

  final customerId = json['customerId'];
  final branchId = json['branchId'];
  final buyerName = text(json, 'buyerName').trim();
  final breakdown = json['statutoryDiscountBreakdown'];
  final allocation = json['withholdingTaxAllocation'];
  final terminalId = json['terminalId'];
  final scPwd = amount(json, 'scPwdDiscount');
  final group = json['groupDiscountAllocation'];
  return EditableDraft(
    id: json['id'] as int,
    companyId: text(json, 'companyId'),
    branchId: branchId is int ? branchId : null,
    customerId: customerId is int ? customerId : null,
    buyerName: buyerName.isEmpty ? null : buyerName,
    notes: text(json, 'notes'),
    lines: [
      for (final line in json['lineItems'] as List)
        if (line is Map &&
            (line['productServiceId'] is int ||
                line['productServiceId'] == null))
          EditableLine(
            productServiceId: line['productServiceId'] as int?,
            description: text(line, 'description'),
            unit: text(line, 'unit'),
            quantity: decimal(line, 'quantity'),
            unitPrice: decimal(line, 'unitPrice'),
            discountAmount: amount(line, 'discountAmount'),
            taxConfigId: line['taxConfigId'] is int
                ? '${line['taxConfigId']}'
                : null,
            vatInclusive: line['vatInclusive'] != false,
            netAmount: amount(line, 'netAmount'),
            carry: {
              if (line['excludeFromStatutoryBenefit'] == true)
                'excludeFromStatutoryBenefit': true,
            },
          )
        else
          throw const MalformedInvoiceEditorAnswer(),
    ],
    saleType: json['salesType'] == SaleType.charge.wire
        ? SaleType.charge
        : SaleType.cash,
    salesChannel: InvoiceSalesChannel.fromWire(json['salesChannel']),
    dueDate: text(json, 'dueDate'),
    terms: text(json, 'terms'),
    documentType: InvoiceDocumentType.fromWire(json['documentType']),
    numbered: text(json, 'invoiceNo').trim().isNotEmpty,
    transactionDate: text(json, 'transactionDate'),
    withholdingTax: amount(json, 'withholdingTax'),
    withholdingTaxAllocation: allocation is Map
        ? {
            for (final MapEntry(:key, :value) in allocation.entries)
              if (key is String && value is String && value.isNotEmpty)
                key: value,
          }
        : null,
    benefit: benefitDraftFromSaved(json),
    hadBenefit:
        json['statutoryBenefitVerification'] != null ||
        text(json, 'oscaPwdIdNo').trim().isNotEmpty ||
        (breakdown is List && breakdown.isNotEmpty),
    recordedBenefit:
        (breakdown is List && breakdown.isNotEmpty) || scPwd.isNotEmpty,
    scPwdDiscount: scPwd,
    savedOscaPwdIdNo: text(json, 'oscaPwdIdNo'),
    proofs: [
      if (breakdown is List)
        for (final row in breakdown)
          if (row is Map && row['lineNo'] is int)
            BenefitProof(
              lineNo: row['lineNo'] as int,
              originalTaxType: row['originalTaxType'] is String
                  ? row['originalTaxType'] as String
                  : null,
              originalTaxRate: row['originalTaxRate'] is String
                  ? row['originalTaxRate'] as String
                  : (row['originalTaxRate'] is num
                        ? '${row['originalTaxRate']}'
                        : null),
              originalDiscountAmount: row['originalDiscountAmount'] is String
                  ? row['originalDiscountAmount'] as String
                  : null,
            ),
    ],
    carry: {
      if (terminalId is int) 'terminalId': terminalId,
      if (text(json, 'businessStyle').trim().isNotEmpty)
        'businessStyle': text(json, 'businessStyle').trim(),
      if (text(json, 'buyerEmail').trim().isNotEmpty)
        'buyerEmail': text(json, 'buyerEmail').trim(),
      if (json['sendToBuyerOnPost'] == true) 'sendToBuyerOnPost': true,
      if (text(json, 'cardholderSignature').trim().isNotEmpty)
        'cardholderSignature': text(json, 'cardholderSignature').trim(),
    },
    groupDiscount: group is Map ? GroupDiscountDraft.fromSaved(group) : null,
    incompleteFields: incompleteDraftFields(json),
  );
}

/// The buyer the editor shows for [draft]: the saved customer record when
/// [customers] has it (so a protected walk-in stays protected), otherwise a
/// record carrying only its ID and the saved name. No customer is a sale with
/// no buyer (RON-405).
BuyerPick buyerOf(EditableDraft draft, List<Customer> customers) {
  final id = draft.customerId;
  if (id == null) {
    final name = draft.buyerName ?? '';
    return isAutomaticWalkIn(name) ? BuyerPick.empty : BuyerPick(name: name);
  }
  for (final customer in customers) {
    if (customer.id == '$id') {
      return BuyerPick(name: customer.name, customer: customer);
    }
  }
  final name = draft.buyerName ?? 'Customer #$id';
  return BuyerPick(
    name: name,
    customer: Customer({'id': '$id', 'name': name, 'status': 'Active'}),
  );
}

/// The update request: the same body as the preview and create
/// (`CreateSalesInvoiceSchema` fields), plus the record [id] it keeps.
Map<String, Object?> updateBody(int id, Map<String, Object?> body) => {
  'id': id,
  ...body,
};

/// What `salesInvoices.update` answers: the record, still a draft.
class SavedDraft {
  const SavedDraft({required this.id, required this.status});

  final int id;
  final String status;
}

SavedDraft parseSavedDraft(Object? json) {
  if (json is! Map || json['id'] is! int || json['status'] is! String) {
    throw const MalformedInvoiceEditorAnswer();
  }
  return SavedDraft(id: json['id'] as int, status: json['status'] as String);
}

class InvoiceDraftEditRepository {
  InvoiceDraftEditRepository(this._dio);

  final Dio _dio;

  /// `GET /sales-invoice-official-receipt/invoices/{id}`: the saved record,
  /// fresh (no cache).
  Future<Map<Object?, Object?>> load(int id) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.salesInvoices}/$id',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    final data = response.data;
    if (data is! Map) throw const MalformedInvoiceEditorAnswer();
    return data;
  }

  /// `PATCH /sales-invoice-official-receipt/invoices/{id}` (AC2), as
  /// [WriteOperation.invoiceUpdate] with `Idempotency-Key: [key]` (the
  /// `operation_record` UUID). A refusal with reasons is an
  /// [InvoicePreviewRefused].
  Future<SavedDraft> update(
    int id,
    Map<String, Object?> body, {
    required String key,
  }) async {
    try {
      return await sendWrite(WriteOperation.invoiceUpdate, (options) async {
        final response = await _dio.patch<Object?>(
          '${ApiConstants.salesInvoices}/$id',
          data: body,
          options: options,
        );
        return parseSavedDraft(response.data);
      }, key: key);
    } on DioException catch (error) {
      final refused = previewRefusalOf(error);
      if (refused != null) throw refused;
      rethrow;
    }
  }

  /// `POST /sales-invoice-official-receipt/invoices/{id}/post` (AC3), as
  /// [WriteOperation.invoicePost] with `Idempotency-Key: [key]`. Posting is
  /// per record: the server returns an already posted invoice unchanged.
  Future<PostedInvoice> post(int id, {required String key}) async {
    try {
      return await sendWrite(WriteOperation.invoicePost, (options) async {
        final response = await _dio.post<Object?>(
          '${ApiConstants.salesInvoices}/$id/post',
          data: const <String, Object?>{},
          options: options,
        );
        return parsePostedInvoice(response.data);
      }, key: key);
    } on DioException catch (error) {
      final refused = previewRefusalOf(error);
      if (refused != null) throw refused;
      rethrow;
    }
  }
}

@riverpod
InvoiceDraftEditRepository invoiceDraftEditRepository(Ref ref) =>
    InvoiceDraftEditRepository(ref.watch(dioProvider));
