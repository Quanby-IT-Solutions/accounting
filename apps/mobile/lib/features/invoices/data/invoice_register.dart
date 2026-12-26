import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/delivery/data/buyer_delivery.dart';
import 'package:mobile/features/invoices/data/invoice_draft_review.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_number.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_withholding.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_register.g.dart';

/// Where an invoice comes from (`InvoiceSourceSchema`, INV-1). The server
/// decides it; the app only shows it. Only [electronic] invoices can ever be
/// credited, shared or emailed.
enum InvoiceSource {
  electronic('electronic', 'Electronic'),
  draft('draft', 'Draft'),
  historical('historical', 'Historical import'),
  manual('manual', 'Paper (manual)');

  const InvoiceSource(this.wire, this.label);
  final String wire;
  final String label;

  static InvoiceSource? fromWire(Object? value) {
    for (final source in values) {
      if (source.wire == value) return source;
    }
    return null;
  }
}

/// INV-16: the web register's two review filters (`statusFilters`): the
/// server is asked for the status, and the rows are narrowed as the web
/// narrows them. "Posted" is every issued invoice, whatever is paid
/// (RON-418), so the server is asked for every status; "Incomplete drafts"
/// is a draft the review finds incomplete.
enum RegisterView {
  submitted('submitted', 'Posted', null),
  incompleteDrafts('incomplete_drafts', 'Incomplete drafts', 'draft');

  const RegisterView(this.wire, this.label, this.serverStatus);

  /// The web's `?status=` value.
  final String wire;
  final String label;

  /// The `status` the server is asked for, or `null` for every status.
  final String? serverStatus;

  static RegisterView? fromWire(Object? value) {
    for (final view in values) {
      if (view.wire == value) return view;
    }
    return null;
  }

  /// Whether [row] is in this view.
  bool matches(RegisterRow row) => switch (this) {
    submitted => row.statusLabel == 'Posted',
    incompleteDrafts => row.incompleteFields.isNotEmpty,
  };
}

/// What the register asks the server for. Every filter is applied by the
/// server; the company and branch come from the workspace headers.
class RegisterFilters {
  const RegisterFilters({
    this.status,
    this.source,
    this.from,
    this.to,
    this.search = '',
    this.view,
  });

  /// INV-16: a review filter; it replaces [status] when set.
  final RegisterView? view;

  final ReportStatus? status;
  final InvoiceSource? source;
  final BusinessDate? from;
  final BusinessDate? to;
  final String search;

  bool get isDefault =>
      view == null &&
      status == null &&
      source == null &&
      from == null &&
      to == null &&
      search.isEmpty;

  RegisterFilters copyWith({
    ReportStatus? Function()? status,
    InvoiceSource? Function()? source,
    BusinessDate? Function()? from,
    BusinessDate? Function()? to,
    String? search,
    RegisterView? Function()? view,
  }) => RegisterFilters(
    view: view == null ? this.view : view(),
    status: status == null ? this.status : status(),
    source: source == null ? this.source : source(),
    from: from == null ? this.from : from(),
    to: to == null ? this.to : to(),
    search: search ?? this.search,
  );

  /// The `salesInvoices.list` query in register mode.
  Map<String, String> toQuery({required int limit, required int offset}) => {
    'limit': '$limit',
    'offset': '$offset',
    'status': ?(view?.serverStatus ?? status?.wire),
    'source': ?source?.wire,
    'from': ?from?.toIso(),
    'to': ?to?.toIso(),
    if (search.trim().isNotEmpty) 'search': search.trim(),
  };

  /// A stable key for the cached first page of these filters.
  String get cacheKey {
    final query = toQuery(limit: 0, offset: 0)
      ..remove('limit')
      ..remove('offset');
    if (view case final view?) query['view'] = view.wire;
    final keys = query.keys.toList()..sort();
    return 'invoice-register?${keys.map((k) => '$k=${query[k]}').join('&')}';
  }

  @override
  bool operator ==(Object other) =>
      other is RegisterFilters &&
      other.view == view &&
      other.status == status &&
      other.source == source &&
      other.from == from &&
      other.to == to &&
      other.search == search;

  @override
  int get hashCode => Object.hash(view, status, source, from, to, search);

  /// The rows of a server page that this register shows: all of them, or
  /// those in [view].
  List<RegisterRow> narrow(List<RegisterRow> rows) {
    final view = this.view;
    return view == null
        ? rows
        : [
            for (final row in rows)
              if (view.matches(row)) row,
          ];
  }
}

/// One register row: the server's values, shown as they came. Numbers stay
/// strings (leading zeros kept); amounts stay decimal strings (P05).
class RegisterRow {
  const RegisterRow({
    required this.id,
    required this.number,
    required this.date,
    required this.buyer,
    required this.branchId,
    required this.status,
    required this.source,
    required this.total,
    required this.balance,
    this.paymentStatus = '',
    this.incompleteFields = const [],
    this.itemDescription = '',
    this.documentLabel = '',
    this.transactionNo = '',
    this.salesChannel = InvoiceSalesChannel.unclassified,
    this.emailDelivery,
    this.openingDelivery = const [],
    this.creditedAmount,
    this.creditLabel,
  });

  /// RON-408: the invoice's posted credit memos, as the server sums them;
  /// `null` without one, and on rows saved before the server sent it. The
  /// invoice's own total and status never change.
  final String? creditedAmount;

  /// "Credited" or "Partly credited" (the web's `registerCreditLabel`), or
  /// `null` without a posted credit memo.
  final String? creditLabel;

  /// RON-315: the web register's item description (the lines' descriptions),
  /// document type and transaction number; empty when not sent.
  final String itemDescription;
  final String documentLabel;
  final String transactionNo;

  final InvoiceSalesChannel salesChannel;

  String? get salesChannelLabel =>
      salesChannel.wire == null ? null : salesChannel.label;

  /// The web's delivery badge for the invoice email, or `null` when none is
  /// recorded.
  final String? emailDelivery;

  /// The buyer's views and recorded shares, with the channel needed to open
  /// the right delivery history.
  final List<RegisterDeliveryBadge> openingDelivery;

  List<RegisterDeliveryBadge> get deliveryEntries => [
    if (emailDelivery case final label?)
      RegisterDeliveryBadge(DeliveryHistoryMode.email, label),
    ...openingDelivery,
  ];

  /// Every delivery badge, in the web's order.
  List<String> get deliveryBadges => [
    for (final entry in deliveryEntries) entry.label,
  ];

  /// INV-16: the server's payment status (`unpaid`, `partially_paid`,
  /// `paid`), empty when not sent.
  final String paymentStatus;

  /// INV-16: what the web's draft review says the row still needs.
  final List<String> incompleteFields;

  final int id;
  final String number;
  final BusinessDate? date;
  final String? buyer;
  final int? branchId;
  final String status;
  final InvoiceSource source;
  final String total;
  final String balance;

  /// Issued electronically and not void or cancelled: the only rows that
  /// could ever offer credit, buyer link or email (AC3).
  bool get isIssuedElectronic =>
      source == InvoiceSource.electronic &&
      const {'posted', 'paid', 'partially_paid', 'refunded'}.contains(status);

  String get statusLabel => invoiceStatusLabel(status);

  /// RON-418: the number, or "draft 123" while there is none.
  String get reference => invoiceReference(id: id, number: number);
}

class RegisterDeliveryBadge {
  const RegisterDeliveryBadge(this.mode, this.label);

  final DeliveryHistoryMode mode;
  final String label;

  String get caption =>
      label == invoiceViewedLabel ? '$label (${mode.label})' : label;
}

/// RON-405: the buyer an invoice names, or `null`. The server labels an
/// invoice with no customer "Walk-in Customer"; the web shows no buyer name.
String? recordedBuyerName(Map json) {
  final name = json['buyerName'];
  if (name is! String || name.trim().isEmpty) return null;
  return json['customerId'] == null && isAutomaticWalkIn(name) ? null : name;
}

/// RON-408: the web compares the credits with the invoice's net amount, VAT
/// included and before withholding, not with the amount due. In exact cents
/// (P05).
String? _creditLabel(String? credited, String total) {
  final cents = invoiceMoneyCents(credited);
  final whole = invoiceMoneyCents(total);
  if (cents == null || whole == null || cents <= BigInt.zero) return null;
  return cents >= whole ? 'Credited' : 'Partly credited';
}

/// The server answered something that is not a register page. Shown as
/// failed, never guessed.
class MalformedRegister implements Exception {
  const MalformedRegister();
}

RegisterRow parseRegisterRow(Object? json) {
  if (json is! Map) throw const MalformedRegister();
  final id = json['id'];
  final source = InvoiceSource.fromWire(json['source']);
  final status = json['status'];
  String money(String key) {
    final value = json[key];
    if (value is String && isDecimalString(value)) return value;
    throw const MalformedRegister();
  }

  String? text(String key) {
    final value = json[key];
    return value is String && value.trim().isNotEmpty ? value : null;
  }

  if (id is! int || source == null || status is! String) {
    throw const MalformedRegister();
  }
  final credited = json['creditedAmount'] == null
      ? null
      : money('creditedAmount');
  final creditLabel = _creditLabel(
    credited,
    money(json['netAmount'] == null ? 'totalAmountDue' : 'netAmount'),
  );
  final date = json['transactionDate'];
  // An invoice view wins over a share creation in the same channel. Email
  // receipt and a successful invoice view are separate evidence.
  Set<Object?> modes(String key) =>
      json[key] is List ? (json[key] as List).toSet() : const {};
  final opened = modes('buyerAccessModes');
  final created = modes('buyerCreatedModes');
  final received = json['buyerEmailReceived'];
  final emailReceived = received is bool ? received : opened.contains('email');
  final emailStatus = DeliveryStatus.fromWire(json['buyerDeliveryStatus']);
  final emailFailed =
      emailStatus == DeliveryStatus.failed ||
      (emailStatus == DeliveryStatus.smtpAccepted &&
          json['buyerEmailProviderStatus'] == 'bounced');
  return RegisterRow(
    id: id,
    number: shownInvoiceNumber(
      json,
      historical: source == InvoiceSource.historical,
      paper: source == InvoiceSource.manual,
    ),
    date: date is String ? BusinessDate.tryParse(date) : null,
    buyer: recordedBuyerName(json),
    branchId: json['branchId'] is int ? json['branchId'] as int : null,
    status: status,
    source: source,
    total: money('totalAmountDue'),
    balance: money('balanceDue'),
    paymentStatus: text('paymentStatus') ?? '',
    incompleteFields: incompleteDraftFields(json),
    itemDescription: [
      if (json['lineItems'] case final List lines)
        for (final line in lines)
          if (line is Map && line['description'] is String)
            if ((line['description'] as String).trim() case final text
                when text.isNotEmpty)
              text,
    ].join(' \u00b7 '),
    documentLabel:
        source == InvoiceSource.historical &&
            json['evidenceType'] == 'client_ledger_extract'
        ? 'Original document type unconfirmed'
        : text('documentLabel') ?? '',
    transactionNo: text('transactionNo') ?? '',
    salesChannel: InvoiceSalesChannel.fromWire(json['salesChannel']),
    emailDelivery: emailFailed
        ? DeliveryStatus.failed.label
        : emailStatus == DeliveryStatus.pending
        ? 'Email sending'
        : emailReceived
        ? emailReceivedLabel
        : switch (emailStatus) {
            DeliveryStatus.unknown => 'Legacy delivery',
            _ => emailStatus?.label,
          },
    openingDelivery: [
      if (opened.contains('email'))
        const RegisterDeliveryBadge(
          DeliveryHistoryMode.email,
          invoiceViewedLabel,
        ),
      if (opened.contains('link'))
        const RegisterDeliveryBadge(
          DeliveryHistoryMode.link,
          invoiceViewedLabel,
        )
      else if (created.contains('link'))
        const RegisterDeliveryBadge(DeliveryHistoryMode.link, 'Link created'),
      if (opened.contains('qr'))
        const RegisterDeliveryBadge(DeliveryHistoryMode.qr, invoiceViewedLabel)
      else if (created.contains('qr'))
        const RegisterDeliveryBadge(DeliveryHistoryMode.qr, 'QR created'),
      if (opened.contains('legacy'))
        const RegisterDeliveryBadge(
          DeliveryHistoryMode.legacy,
          invoiceViewedLabel,
        ),
    ],
    creditedAmount: creditLabel == null ? null : credited,
    creditLabel: creditLabel,
  );
}

List<RegisterRow> parseRegisterPage(Object? body) {
  if (body is! List) throw const MalformedRegister();
  return [for (final row in body) parseRegisterRow(row)];
}

/// `salesInvoices.list` in register mode, and `salesInvoices.get` for an
/// opened row. The server checks the grant, the workspace and the branch.
class InvoiceRegisterRepository {
  InvoiceRegisterRepository(this._dio);

  final Dio _dio;

  /// Raw rows, as cached, for [filters] from [offset].
  Future<List<Object?>> pageJson(
    RegisterFilters filters, {
    required int limit,
    required int offset,
  }) async {
    final response = await _dio.get<Object?>(
      ApiConstants.salesInvoices,
      queryParameters: filters.toQuery(limit: limit, offset: offset),
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    final body = response.data;
    if (body is! List) throw const MalformedRegister();
    return body;
  }
}

@riverpod
InvoiceRegisterRepository invoiceRegisterRepository(Ref ref) =>
    InvoiceRegisterRepository(ref.watch(dioProvider));
