import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_template.g.dart';

/// The server answered something that is not what this screen asked for.
class MalformedInvoiceTemplate implements Exception {
  const MalformedInvoiceTemplate();
}

/// The layouts an invoice is printed with (`officialInvoiceTemplateType`),
/// in the web editor's order (`receiptTemplateTypeOptions`). SET-12 adds the
/// VAT-exempt and zero-rated layouts the web offers.
enum InvoiceFormat {
  vat('vat_invoice', 'VAT Invoice'),
  nonVat('non_vat_invoice', 'Non-VAT Invoice'),
  vatExempt('vat_exempt_invoice', 'VAT Invoice - VAT Exempt Sales (exempt)'),
  vatZeroRated(
    'vat_zero_rated_invoice',
    'VAT Invoice - Zero-Rated Sale (0% VAT)',
  ),
  nonVatMixed(
    'non_vat_mixed_invoice',
    'Non-VAT Invoice - Mixed Sales Transaction',
  );

  const InvoiceFormat(this.key, this.label);

  /// The server's `templateType`.
  final String key;
  final String label;
}

/// The default layout for the seller's registration.
InvoiceFormat defaultFormat(String vatRegistration) =>
    vatRegistration == 'non_vat' ? InvoiceFormat.nonVat : InvoiceFormat.vat;

/// The layouts offered for the seller's registration. SET-12 (owner decision
/// 2026-12-14): every seller is offered all five layouts, as the web's
/// template editor does (`receiptTemplateTypeOptions`, unfiltered); only the
/// default ([defaultFormat]) follows the registration.
List<InvoiceFormat> formatsFor(String vatRegistration) => InvoiceFormat.values;

const documentTitles = [
  'Sales Invoice',
  'Service Invoice',
  'Commercial Invoice',
];

const minInvoiceNumberDigits = 6;
const maxInvoiceNumberDigits = 12;

/// The seller the server says this session works for
/// (`GET /workspace-data/issuing-scope`).
class InvoiceSeller {
  const InvoiceSeller({
    required this.companyId,
    required this.companyName,
    required this.issuingScope,
  });

  final String companyId;
  final String companyName;
  final String issuingScope;

  /// The title offered when the saved one is not an invoice title.
  String get scopeTitle =>
      issuingScope == 'services_only' ? 'Service Invoice' : 'Sales Invoice';
}

/// One saved (or not yet saved, [id] `null`) template, as the server reads it
/// (`salesInvoices.getTemplate`).
class InvoiceTemplate {
  const InvoiceTemplate(this.record);

  final Map<String, Object?> record;

  String text(String key) {
    final value = record[key];
    return value is String ? value : '';
  }

  int? get id => record['id'] is int ? record['id'] as int : null;
  String get companyId => text('companyId');
  String get templateType => text('templateType');
  String get vatRegistration => text('sellerVatRegistrationType');
  int get numberDigits => record['invoiceNumberDigits'] as int;
  String get logoUrl => text('logoUrl');

  /// The saved title when it is one the editor offers, else the scope's.
  String titleFor(InvoiceSeller seller) =>
      documentTitles.contains(text('documentTitle'))
      ? text('documentTitle')
      : seller.scopeTitle;
}

InvoiceTemplate parseInvoiceTemplate(Object? json) {
  if (json is! Map ||
      json['companyId'] is! String ||
      json['templateType'] is! String ||
      json['invoiceNumberDigits'] is! int ||
      json['showVatBreakdown'] is! bool ||
      json['showDraftBadge'] is! bool) {
    throw const MalformedInvoiceTemplate();
  }
  return InvoiceTemplate(Map<String, Object?>.from(json));
}

/// What the user edits; every other field is saved back as loaded.
class TemplateDraft {
  const TemplateDraft({
    required this.documentTitle,
    required this.numberDigits,
    required this.brandName,
    required this.logoUrl,
    required this.logoAlt,
    required this.sellerRegisteredName,
    required this.sellerTin,
    required this.sellerAddress,
  });

  factory TemplateDraft.of(InvoiceTemplate t, InvoiceSeller seller) =>
      TemplateDraft(
        documentTitle: t.titleFor(seller),
        numberDigits: t.numberDigits,
        brandName: t.text('brandName'),
        logoUrl: t.logoUrl,
        logoAlt: t.text('logoAlt'),
        sellerRegisteredName: t.text('sellerRegisteredName'),
        sellerTin: t.text('sellerTin'),
        sellerAddress: t.text('sellerAddress'),
      );

  final String documentTitle;
  final int numberDigits;
  final String brandName;
  final String logoUrl;
  final String logoAlt;
  final String sellerRegisteredName;
  final String sellerTin;
  final String sellerAddress;

  /// The `salesInvoices.updateTemplate` body.
  Map<String, Object?> body(InvoiceTemplate loaded) => {
    'companyId': loaded.companyId,
    'templateType': loaded.templateType,
    'invoiceNumberDigits': numberDigits,
    'brandName': brandName,
    'brandSubtitle': loaded.text('brandSubtitle'),
    'logoUrl': logoUrl,
    'logoAlt': logoAlt,
    'sellerRegisteredName': sellerRegisteredName,
    'sellerTin': sellerTin,
    'sellerAddress': sellerAddress,
    'documentTitle': documentTitle,
    'accentColor': '#000000',
    'footerHtml': loaded.text('footerHtml'),
    'showVatBreakdown': loaded.record['showVatBreakdown'],
    'showDraftBadge': loaded.record['showDraftBadge'],
  };

  @override
  bool operator ==(Object other) =>
      other is TemplateDraft &&
      other.documentTitle == documentTitle &&
      other.numberDigits == numberDigits &&
      other.brandName == brandName &&
      other.logoUrl == logoUrl &&
      other.logoAlt == logoAlt &&
      other.sellerRegisteredName == sellerRegisteredName &&
      other.sellerTin == sellerTin &&
      other.sellerAddress == sellerAddress;

  @override
  int get hashCode => Object.hash(
    documentTitle,
    numberDigits,
    brandName,
    logoUrl,
    logoAlt,
    sellerRegisteredName,
    sellerTin,
    sellerAddress,
  );
}

/// One saved invoice number series (`einvoiceFunctional.branchDirectory`).
/// Read only here; series are edited in Branch & Numbering (SET-5).
class SeriesOverview {
  const SeriesOverview({
    required this.branchCode,
    required this.branchName,
    required this.documentType,
    required this.prefix,
    required this.startNo,
    required this.nextNo,
    required this.endNo,
    required this.lastIssued,
  });

  final String branchCode;
  final String branchName;
  final String documentType;
  final String prefix;
  final int startNo;
  final int nextNo;
  final int endNo;
  final int? lastIssued;

  String get documentLabel => switch (documentType) {
    'sales_invoice' => 'Sales Invoice',
    'service_invoice' => 'Service Invoice',
    'commercial_invoice' => 'Commercial Invoice',
    _ => documentType.replaceAll('_', ' '),
  };
}

class BranchSeries {
  const BranchSeries({
    required this.ready,
    required this.series,
    required this.branchCodes,
  });

  /// `false` when the database has no branch numbering yet.
  final bool ready;
  final List<SeriesOverview> series;

  /// Branch id to series branch code, to show one branch's series.
  final Map<int?, String> branchCodes;
}

BranchSeries parseBranchSeries(Object? json) {
  if (json is! Map || json['series'] is! List || json['ready'] is! bool) {
    throw const MalformedInvoiceTemplate();
  }
  final rows = <SeriesOverview>[];
  for (final row in json['series'] as List) {
    if (row is! Map ||
        row['startNo'] is! int ||
        row['nextNo'] is! int ||
        row['endNo'] is! int) {
      throw const MalformedInvoiceTemplate();
    }
    rows.add(
      SeriesOverview(
        branchCode: '${row['branchCode'] ?? ''}',
        branchName: '${row['branchName'] ?? ''}',
        documentType: '${row['documentType'] ?? ''}',
        prefix: '${row['prefix'] ?? ''}',
        startNo: row['startNo'] as int,
        nextNo: row['nextNo'] as int,
        endNo: row['endNo'] as int,
        lastIssued: row['lastIssued'] is int ? row['lastIssued'] as int : null,
      ),
    );
  }
  final branches = json['branches'];
  return BranchSeries(
    ready: json['ready'] as bool,
    series: rows,
    branchCodes: {
      if (branches is List)
        for (final branch in branches)
          if (branch is Map && branch['id'] is int)
            branch['id'] as int: '${branch['code'] ?? ''}',
    },
  );
}

/// SET-13: the server's message for a refused footer save (400, 404 or
/// 409), capped; `null` otherwise.
String? footerRefusalOf(DioException error) {
  final status = error.response?.statusCode;
  if (status != 400 && status != 404 && status != 409) return null;
  final body = error.response?.data;
  final nested = body is Map ? body['error'] : null;
  final message = nested is Map
      ? nested['message']
      : body is Map
      ? body['message']
      : null;
  if (message is! String || message.trim().isEmpty) return null;
  final text = message.trim();
  return text.length > 300 ? text.substring(0, 300) : text;
}

/// The server's 400 message for a refused save, capped; `null` otherwise.
String? templateRefusalOf(DioException error) {
  if (error.response?.statusCode != 400) return null;
  final body = error.response?.data;
  final nested = body is Map ? body['error'] : null;
  final message = nested is Map
      ? nested['message']
      : body is Map
      ? body['message']
      : null;
  if (message is! String || message.trim().isEmpty) return null;
  final text = message.trim();
  return text.length > 300 ? text.substring(0, 300) : text;
}

class InvoiceTemplateRepository {
  InvoiceTemplateRepository(this._dio);

  final Dio _dio;

  static final _noStore = Options(headers: {'Cache-Control': 'no-store'});

  static String _url(String companyId) =>
      '${ApiConstants.versionedUrl}/sales-invoice-official-receipt/'
      'receipt-template/${Uri.encodeComponent(companyId)}';

  Future<InvoiceSeller> seller() async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}/workspace-data/issuing-scope',
      options: _noStore,
    );
    final json = response.data;
    if (json is! Map || json['companyId'] is! String) {
      throw const MalformedInvoiceTemplate();
    }
    return InvoiceSeller(
      companyId: json['companyId'] as String,
      companyName: '${json['companyName'] ?? ''}',
      issuingScope: '${json['issuingScope'] ?? ''}',
    );
  }

  /// The template of [companyId]; an answer for another company or format is
  /// refused.
  Future<InvoiceTemplate> template(
    String companyId,
    InvoiceFormat format,
  ) async {
    final response = await _dio.get<Object?>(
      _url(companyId),
      queryParameters: {'templateType': format.key},
      options: _noStore,
    );
    final template = parseInvoiceTemplate(response.data);
    if (template.companyId != companyId ||
        template.templateType != format.key) {
      throw const MalformedInvoiceTemplate();
    }
    return template;
  }

  Future<BranchSeries> branchSeries() async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}/einvoice/branches',
      options: _noStore,
    );
    return parseBranchSeries(response.data);
  }

  /// `PUT .../receipt-template/{companyId}`. Saves the template and the
  /// company's number length only: no number is issued or reset. Not resent
  /// automatically. [key] is the intent's key.
  Future<InvoiceTemplate> save(
    InvoiceTemplate loaded,
    TemplateDraft draft, {
    required String key,
  }) => sendWrite(WriteOperation.setupSaveTemplate, (options) async {
    final response = await _dio.put<Object?>(
      _url(loaded.companyId),
      data: draft.body(loaded),
      options: options,
    );
    return parseInvoiceTemplate(response.data);
  }, key: key);

  /// SET-13: the footer's series for [documentType].
  Future<FooterSeries> footerSeries(String documentType) =>
      resolveFooterSeries(_dio, documentType);

  /// SET-13: saves the loose-leaf permit of company series [id].
  Future<CompanyFooterSeries> saveFooter(
    int id,
    FooterFields fields, {
    required String key,
  }) => saveFooterSeries(_dio, id, fields, key: key);

  /// SET-18: creates the company series for [documentType].
  Future<bool> createSeries(
    CompanySeriesDraft draft,
    String documentType, {
    required String key,
  }) => createCompanySeries(_dio, draft, documentType, key: key);

  /// `POST /upload/single`: stores the picture and answers its URL. Nothing
  /// changes on the template until it is saved. Not a registered write: it is
  /// never resent, and a second upload only leaves an unused file.
  Future<String> uploadLogo(LogoFile logo) async {
    final response = await _dio.post<Object?>(
      '${ApiConstants.versionedUrl}/upload/single',
      queryParameters: const {'folder': 'receipt-template-logos'},
      data: FormData.fromMap({
        'file': MultipartFile.fromBytes(
          logo.bytes,
          filename: logo.name,
          contentType: DioMediaType('image', logo.subtype),
        ),
      }),
    );
    final body = response.data;
    final url = body is Map ? body['url'] : null;
    if (url is! String || url.isEmpty) throw const MalformedInvoiceTemplate();
    return url;
  }

  /// `POST /accounting/invoice-pdf`: an example invoice rendered by the
  /// server with the company's saved template and watermarked as a draft.
  /// Nothing is saved or numbered.
  Future<List<int>> preview({
    required String companyId,
    required int branchId,
    required InvoiceFormat format,
    required String documentTitle,
    required int numberDigits,
    required String today,
  }) async {
    final response = await _dio.post<List<int>>(
      ApiConstants.invoicePdf,
      data: {
        'receipt': sampleReceipt(
          companyId: companyId,
          branchId: branchId,
          format: format,
          documentTitle: documentTitle,
          numberDigits: numberDigits,
          today: today,
        ),
      },
      options: Options(
        responseType: ResponseType.bytes,
        headers: {'Accept': 'application/pdf'},
      ),
    );
    final data = response.data;
    if (data == null ||
        data.length < 5 ||
        String.fromCharCodes(data.take(5)) != '%PDF-') {
      throw const MalformedInvoiceTemplate();
    }
    return data;
  }
}

/// The series document type an invoice title prints under (the web's
/// `InvoiceFooterSettings` `documentType`).
String documentTypeForTitle(String title) => switch (title) {
  'Service Invoice' => 'service_invoice',
  'Commercial Invoice' => 'commercial_invoice',
  _ => 'sales_invoice',
};

/// The loose-leaf permit printed in the invoice footer (SET-13), as the
/// company series saves it. Dates are `YYYY-MM-DD` or empty.
class FooterFields {
  const FooterFields({
    this.permitNo = '',
    this.issuedAt = '',
    this.validUntil = '',
  });

  final String permitNo;
  final String issuedAt;
  final String validUntil;

  /// The `PATCH /workspace-data/document-series` body for series [id].
  Map<String, Object?> body(int id) => {
    'id': id,
    'looseLeafPermitNo': permitNo.trim(),
    'looseLeafPermitIssuedAt': issuedAt,
    'looseLeafPermitValidUntil': validUntil,
  };

  @override
  bool operator ==(Object other) =>
      other is FooterFields &&
      other.permitNo == permitNo &&
      other.issuedAt == issuedAt &&
      other.validUntil == validUntil;

  @override
  int get hashCode => Object.hash(permitNo, issuedAt, validUntil);
}

final _isoDay = RegExp(r'^\d{4}-\d{2}-\d{2}$');

bool _realDay(String value) {
  if (!_isoDay.hasMatch(value)) return false;
  final parsed = DateTime.tryParse('${value}T00:00:00Z');
  return parsed != null && parsed.toIso8601String().substring(0, 10) == value;
}

/// The web's `footerReferenceError`, field by field: the first problem as
/// (`looseLeafPermitNo` | `looseLeafPermitIssuedAt` |
/// `looseLeafPermitValidUntil`, message), or `null`. The server checks
/// again; its answer wins.
(String, String)? footerReferenceError(FooterFields fields) {
  for (final (key, date) in [
    ('looseLeafPermitIssuedAt', fields.issuedAt),
    ('looseLeafPermitValidUntil', fields.validUntil),
  ]) {
    if (date.isEmpty) continue;
    if (!_realDay(date)) {
      return (key, 'Enter a valid loose-leaf permit issue date.');
    }
    if (fields.permitNo.trim().isEmpty) {
      return (
        'looseLeafPermitNo',
        'Enter the loose-leaf permit number for its issue date, or leave the '
            'date blank.',
      );
    }
  }
  if (fields.validUntil.isNotEmpty &&
      fields.issuedAt.isNotEmpty &&
      fields.validUntil.compareTo(fields.issuedAt) < 0) {
    return (
      'looseLeafPermitValidUntil',
      'Loose-leaf permit Valid Until cannot be earlier than the date issued.',
    );
  }
  if (fields.validUntil.isNotEmpty && fields.issuedAt.isEmpty) {
    return (
      'looseLeafPermitIssuedAt',
      'Enter the loose-leaf permit date issued with its Valid Until date.',
    );
  }
  return null;
}

/// What `GET /workspace-data/resolve-document-series` says about the footer
/// of one document type (SET-13).
sealed class FooterSeries {
  const FooterSeries();
}

/// A company series: its permit can be edited here.
class CompanyFooterSeries extends FooterSeries {
  const CompanyFooterSeries(this.id, this.fields, {this.range});

  final int id;
  final FooterFields fields;

  /// The saved numbers, when the answer carried all three (RON-403).
  final ({int start, int next, int end})? range;
}

/// The branch's own series supplies the permit; it is edited in Branch &
/// Numbering.
class BranchFooterSeries extends FooterSeries {
  const BranchFooterSeries();
}

/// No usable series for this document type (the server's 404 or 409).
class MissingFooterSeries extends FooterSeries {
  const MissingFooterSeries({required this.branch});

  final bool branch;
}

String _dayOf(Object? value) {
  if (value is! String) return '';
  final day = value.length >= 10 ? value.substring(0, 10) : value;
  return _isoDay.hasMatch(day) ? day : '';
}

/// The answer's series, checked like the web's `normalizeInvoiceNumbering`
/// (a positive whole ID); [expectId] also checks it is the saved one. The
/// valid-until date is not in every answer (the save's answer leaves it
/// out); then [sentValidUntil], the value just saved, is kept.
CompanyFooterSeries parseFooterSeries(
  Object? json, {
  int? expectId,
  String sentValidUntil = '',
}) {
  final series = json is Map ? json['series'] : null;
  if (series is! Map) throw const MalformedInvoiceTemplate();
  final id = series['id'];
  if (id is! int || id < 1 || (expectId != null && id != expectId)) {
    throw const MalformedInvoiceTemplate();
  }
  final permit = series['looseLeafPermitNo'];
  final (start, next, end) = (
    series['startNo'],
    series['nextNo'],
    series['endNo'],
  );
  return CompanyFooterSeries(
    id,
    FooterFields(
      permitNo: permit is String ? permit : '',
      issuedAt: _dayOf(series['looseLeafPermitIssuedAt']),
      validUntil: series.containsKey('looseLeafPermitValidUntil')
          ? _dayOf(series['looseLeafPermitValidUntil'])
          : sentValidUntil,
    ),
    range: start is int && next is int && end is int
        ? (start: start, next: next, end: end)
        : null,
  );
}

/// The footer's series for [documentType]. A 404 or 409 is a missing series,
/// not an error (the web's rule).
Future<FooterSeries> resolveFooterSeries(Dio dio, String documentType) async {
  try {
    final response = await dio.get<Object?>(
      '${ApiConstants.versionedUrl}/workspace-data/resolve-document-series',
      queryParameters: {'documentType': documentType},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    final json = response.data;
    final series = json is Map ? json['series'] : null;
    if ((json is Map && json['source'] == 'branch') ||
        (series is Map && series['source'] == 'branch')) {
      return const BranchFooterSeries();
    }
    return parseFooterSeries(json);
  } on DioException catch (error) {
    final status = error.response?.statusCode;
    if (status == 404 || status == 409) {
      final body = error.response?.data;
      final series = body is Map ? body['series'] : null;
      return MissingFooterSeries(
        branch:
            (body is Map && body['source'] == 'branch') ||
            (series is Map && series['source'] == 'branch'),
      );
    }
    rethrow;
  }
}

/// `PATCH /workspace-data/document-series`: saves only the loose-leaf permit
/// of company series [id]; its numbers are not touched. A registered write,
/// never resent automatically. [key] is the intent's key.
Future<CompanyFooterSeries> saveFooterSeries(
  Dio dio,
  int id,
  FooterFields fields, {
  required String key,
}) => sendWrite(WriteOperation.seriesFooterSave, (options) async {
  final response = await dio.patch<Object?>(
    '${ApiConstants.versionedUrl}/workspace-data/document-series',
    data: fields.body(id),
    options: options,
  );
  return parseFooterSeries(
    response.data,
    expectId: id,
    sentValidUntil: fields.validUntil,
  );
}, key: key);

/// SET-18: the largest number the server accepts in a series
/// (`MAX_INVOICE_SERIAL`).
final maxInvoiceSerial = BigInt.from(999999999999);

/// SET-18: the document title the web sends with a new company series.
String documentTitleForType(String documentType) => switch (documentType) {
  'service_invoice' => 'Service Invoice',
  'commercial_invoice' => 'Commercial Invoice',
  _ => 'Sales Invoice',
};

/// SET-18: the web's "Set up … invoice numbering" form
/// (`InvoiceSeriesSetupForm`), as typed.
class CompanySeriesDraft {
  const CompanySeriesDraft({
    this.startNo = '',
    this.nextNo = '',
    this.endNo = '',
    this.prefix = '',
    this.permitNo = '',
    this.permitIssuedAt = '',
    this.permitValidUntil = '',
    this.ptuNo = '',
    this.dateIssued = '',
  });

  final String startNo;
  final String nextNo;
  final String endNo;
  final String prefix;
  final String permitNo;
  final String permitIssuedAt;
  final String permitValidUntil;
  final String ptuNo;
  final String dateIssued;

  /// No number is typed yet (RON-403).
  bool get numbersBlank => '$startNo$nextNo$endNo'.trim().isEmpty;

  /// The `POST /workspace-data/document-series` body, as the web sends it
  /// (blank references are left out). Call only after
  /// [companySeriesError] found nothing.
  Map<String, Object?> body(String documentType) {
    String? optional(String value) => value.isEmpty ? null : value;
    final permit = optional(permitNo.trim());
    final issued = optional(permitIssuedAt);
    final validUntil = optional(permitValidUntil);
    final ptu = optional(ptuNo.trim());
    final date = optional(dateIssued);
    return {
      'documentType': documentType,
      'documentTitle': documentTitleForType(documentType),
      'startNo': BigInt.parse(startNo.trim()).toInt(),
      'nextNo': BigInt.parse(nextNo.trim()).toInt(),
      'endNo': BigInt.parse(endNo.trim()).toInt(),
      'looseLeafPermitNo': ?permit,
      'looseLeafPermitIssuedAt': ?issued,
      'looseLeafPermitValidUntil': ?validUntil,
      'ptuNo': ?ptu,
      'dateIssued': ?date,
      'prefix': prefix.trim(),
      'isPrimary': true,
    };
  }

  @override
  bool operator ==(Object other) =>
      other is CompanySeriesDraft &&
      other.startNo == startNo &&
      other.nextNo == nextNo &&
      other.endNo == endNo &&
      other.prefix == prefix &&
      other.permitNo == permitNo &&
      other.permitIssuedAt == permitIssuedAt &&
      other.permitValidUntil == permitValidUntil &&
      other.ptuNo == ptuNo &&
      other.dateIssued == dateIssued;

  @override
  int get hashCode => Object.hash(
    startNo,
    nextNo,
    endNo,
    prefix,
    permitNo,
    permitIssuedAt,
    permitValidUntil,
    ptuNo,
    dateIssued,
  );
}

/// SET-18: the fields under "Client BIR references (optional)".
const companySeriesReferenceFields = {
  'looseLeafPermitNo',
  'looseLeafPermitIssuedAt',
  'looseLeafPermitValidUntil',
  'ptuNo',
  'dateIssued',
};

/// SET-18: the web's checks before a new company series is sent, in its
/// order and with its words: the first problem as (field, message), or
/// `null`. The server checks again; its answer wins.
(String, String)? companySeriesError(CompanySeriesDraft draft) {
  final numbers = <BigInt>[];
  for (final (key, label, value) in [
    ('startNo', 'Starting number', draft.startNo),
    ('nextNo', 'Next unused number', draft.nextNo),
    ('endNo', 'Last allowed number', draft.endNo),
  ]) {
    final text = value.trim();
    if (!RegExp(r'^\d+$').hasMatch(text)) {
      return (
        key,
        'Enter a whole number for ${label.toLowerCase()} (digits only).',
      );
    }
    final number = BigInt.parse(text);
    if (number < BigInt.one) {
      return (
        key,
        '$label must be at least 1. Leading zeros do not change the number; '
            '00000 is zero.',
      );
    }
    if (number > maxInvoiceSerial) {
      return (key, '$label cannot exceed 999,999,999,999.');
    }
    numbers.add(number);
  }
  final [start, next, end] = numbers;
  if (start > end) {
    return ('endNo', 'Starting number cannot exceed the last number.');
  }
  if (next < start) {
    return (
      'nextNo',
      'Next unused number cannot be lower than the starting number.',
    );
  }
  if (next > end) {
    return (
      'nextNo',
      'Next unused number exceeds the last number. This range has no unused '
          'numbers; check the range or set up a new one.',
    );
  }
  final footer = footerReferenceError(
    FooterFields(
      permitNo: draft.permitNo,
      issuedAt: draft.permitIssuedAt,
      validUntil: draft.permitValidUntil,
    ),
  );
  if (footer != null) return footer;
  if (draft.dateIssued.isNotEmpty && !_realDay(draft.dateIssued)) {
    return ('dateIssued', 'Enter a valid client PTU issue date.');
  }
  if (draft.dateIssued.isNotEmpty && draft.ptuNo.trim().isEmpty) {
    return (
      'ptuNo',
      'Enter the client\'s PTU number for this issue date, or leave the PTU '
          'date blank.',
    );
  }
  return null;
}

/// SET-18: whether [json]'s `series` is a usable company series of
/// [documentType] (the web's `normalizeInvoiceNumbering`, in short).
bool isCompanySeriesOf(Object? json, String documentType) {
  final series = json is Map ? json['series'] : null;
  if (series is! Map) return false;
  final type = series['documentType'];
  bool number(Object? value) => value is int && value >= 1;
  return number(series['id']) &&
      (type == null || type == documentType || type == 'invoice') &&
      series['prefix'] is String &&
      (series['isActive'] == null || series['isActive'] == true) &&
      (series['isPrimary'] == null || series['isPrimary'] == true) &&
      number(series['startNo']) &&
      number(series['nextNo']) &&
      number(series['endNo']);
}

/// SET-18: `POST /workspace-data/document-series` creates the company's
/// primary series for one invoice type (the web's inline form). A registered
/// write, never resent automatically; [key] is the intent's key. Answers
/// whether the reply carried the saved series; when it did not, the caller
/// verifies with a fresh read, as the web does.
Future<bool> createCompanySeries(
  Dio dio,
  CompanySeriesDraft draft,
  String documentType, {
  required String key,
}) => sendWrite(WriteOperation.seriesCreate, (options) async {
  final response = await dio.post<Object?>(
    '${ApiConstants.versionedUrl}/workspace-data/document-series',
    data: draft.body(documentType),
    options: options,
  );
  return isCompanySeriesOf(response.data, documentType);
}, key: key);

/// The example sale's item (the web's `sampleReceiptForTitle`).
String sampleItemName(InvoiceFormat format, String documentTitle) =>
    switch (format) {
      InvoiceFormat.vatExempt => 'VAT-Exempt Retail Item',
      InvoiceFormat.vatZeroRated => 'Zero-Rated Retail Item',
      InvoiceFormat.nonVatMixed => 'Mixed Sales Transaction',
      _ => switch (documentTitle) {
        'Service Invoice' => 'Professional Service Fee',
        'Commercial Invoice' => 'Commercial goods',
        _ => 'Product / Service Line',
      },
    };

/// The example sale the preview prints (the web editor's example). These are
/// fixed sample figures, not a calculation. The server replaces the seller
/// details with the saved template's.
Map<String, Object?> sampleReceipt({
  required String companyId,
  required int branchId,
  required InvoiceFormat format,
  required String documentTitle,
  required int numberDigits,
  required String today,
}) {
  final vat = format == InvoiceFormat.vat;
  final exempt = format == InvoiceFormat.vatExempt;
  final zeroRated = format == InvoiceFormat.vatZeroRated;
  final item = sampleItemName(format, documentTitle);
  final lines = [
    {
      'description': item,
      'quantity': 1,
      'unitPrice': format == InvoiceFormat.nonVatMixed ? 800 : 1600,
      'amount': format == InvoiceFormat.nonVatMixed ? 800 : 1600,
      'taxType': vat
          ? 'vatable'
          : exempt
          ? 'vat_exempt'
          : zeroRated
          ? 'zero_rated'
          : 'non_vat',
    },
    if (format == InvoiceFormat.nonVatMixed)
      {
        'description': '$item (exempt)',
        'quantity': 1,
        'unitPrice': 800,
        'amount': 800,
        'taxType': 'vat_exempt',
      },
  ];
  return {
    'companyId': companyId,
    'documentNo': '1'.padLeft(numberDigits, '0'),
    'branchId': '$branchId',
    'terminalId': '',
    'customerName': 'Customer name',
    'customerAddress': 'Customer address',
    'transactionDate': today,
    'salesType': 'credit',
    'documentLabel': documentTitle,
    'isDraft': true,
    'description': item,
    'quantity': 1,
    'unitPrice': 1600,
    'grossAmount': 1600,
    'discountAmount': 0,
    'vatableSales': vat ? 1428.57 : 0,
    'outputVat': vat ? 171.43 : 0,
    'netAmount': 1600,
    if (format == InvoiceFormat.nonVat) 'nonVatSales': 1600,
    // SET-12: the web editor's sample figures for these layouts.
    if (exempt) ...{'taxTreatment': 'vat_exempt', 'vatExemptSales': 1600},
    if (zeroRated) ...{'taxTreatment': 'zero_rated', 'vatZeroRatedSales': 1600},
    if (format == InvoiceFormat.nonVatMixed) ...{
      'nonVatSales': 800,
      'exemptSales': 800,
    },
    'calculationComplete': true,
    'lineItems': lines,
  };
}

/// A picture picked as the logo.
class LogoFile {
  const LogoFile({
    required this.name,
    required this.bytes,
    required this.subtype,
  });

  final String name;
  final List<int> bytes;

  /// `png`, `jpeg` or `webp`, from the content.
  final String subtype;

  /// The server's upload limit.
  static const maxBytes = 5 * 1024 * 1024;

  /// `null` when [bytes] are not a PNG, JPEG or WebP picture.
  static String? subtypeOf(List<int> bytes) {
    bool starts(List<int> magic, [int at = 0]) =>
        bytes.length >= at + magic.length &&
        Iterable<int>.generate(
          magic.length,
        ).every((i) => bytes[at + i] == magic[i]);
    if (starts(const [137, 80, 78, 71, 13, 10, 26, 10])) return 'png';
    if (starts(const [0xff, 0xd8, 0xff])) return 'jpeg';
    if (starts('RIFF'.codeUnits) && starts('WEBP'.codeUnits, 8)) return 'webp';
    return null;
  }
}

@riverpod
InvoiceTemplateRepository invoiceTemplateRepository(Ref ref) =>
    InvoiceTemplateRepository(ref.watch(dioProvider));
