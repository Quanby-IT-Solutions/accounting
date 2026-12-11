import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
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

  /// A paper (manual) invoice: its serial and downtime facts are kept by the
  /// paper recovery flow, which the phone does not offer.
  manual(
    'Paper invoices can\u2019t be edited on the phone.',
    'This draft records a paper invoice. Edit it on the web.',
  ),

  /// Made offline on another device (OFF tickets): synced by that flow.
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

/// One saved line, as the editor shows it.
class EditableLine {
  const EditableLine({
    required this.productServiceId,
    required this.description,
    required this.unit,
    required this.quantity,
    required this.unitPrice,
  });

  final int productServiceId;
  final String description;
  final String unit;

  /// The server's decimal strings, as saved (P05).
  final String quantity;
  final String unitPrice;

  /// The line in the editor: the catalog item it was saved from (its ID,
  /// saved description, unit and price), with the saved quantity and price.
  LinePick toPick() => LinePick(
    CatalogItem({
      'id': '$productServiceId',
      'name': description,
      'unit': unit,
      'unitPrice': unitPrice,
      'status': 'Active',
    }),
    quantity: quantity,
    unitPrice: unitPrice,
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
  });

  final int id;
  final String companyId;
  final int? branchId;
  final int? customerId;

  /// The buyer name the server gave, if any.
  final String? buyerName;
  final String notes;
  final List<EditableLine> lines;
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

  final customerId = json['customerId'];
  final branchId = json['branchId'];
  final buyerName = text(json, 'buyerName').trim();
  return EditableDraft(
    id: json['id'] as int,
    companyId: text(json, 'companyId'),
    branchId: branchId is int ? branchId : null,
    customerId: customerId is int ? customerId : null,
    buyerName: buyerName.isEmpty ? null : buyerName,
    notes: text(json, 'notes'),
    lines: [
      for (final line in json['lineItems'] as List)
        if (line is Map && line['productServiceId'] is int)
          EditableLine(
            productServiceId: line['productServiceId'] as int,
            description: text(line, 'description'),
            unit: text(line, 'unit'),
            quantity: decimal(line, 'quantity'),
            unitPrice: decimal(line, 'unitPrice'),
          )
        else
          throw const MalformedInvoiceEditorAnswer(),
    ],
  );
}

/// The buyer the editor shows for [draft]: the saved customer record when
/// [customers] has it (so a protected walk-in stays protected), otherwise a
/// record carrying only its ID and the saved name. No customer means the
/// walk-in sale the server saved without one.
BuyerPick buyerOf(EditableDraft draft, List<Customer> customers) {
  final id = draft.customerId;
  if (id == null) {
    return BuyerPick(name: draft.buyerName ?? walkInBuyerName);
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

/// The name shown for a draft saved without a customer record.
const walkInBuyerName = 'Walk-in Customer';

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
