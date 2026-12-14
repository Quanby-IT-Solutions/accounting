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

/// The layouts an invoice is printed with (`officialInvoiceTemplateType`):
/// a VAT-registered seller always prints [vat]; a Non-VAT seller prints
/// [nonVat], or [nonVatMixed] for a sale with both kinds of line.
enum InvoiceFormat {
  vat('vat_invoice', 'VAT Invoice'),
  nonVat('non_vat_invoice', 'Non-VAT Invoice'),
  nonVatMixed('non_vat_mixed_invoice', 'Non-VAT Invoice - Mixed Sales');

  const InvoiceFormat(this.key, this.label);

  /// The server's `templateType`.
  final String key;
  final String label;
}

/// The default layout for the seller's registration.
InvoiceFormat defaultFormat(String vatRegistration) =>
    vatRegistration == 'non_vat' ? InvoiceFormat.nonVat : InvoiceFormat.vat;

/// The layouts offered for the seller's registration.
List<InvoiceFormat> formatsFor(String vatRegistration) =>
    vatRegistration == 'non_vat'
    ? const [InvoiceFormat.nonVat, InvoiceFormat.nonVatMixed]
    : const [InvoiceFormat.vat];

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
  final lines = [
    {
      'description': 'Sample item',
      'quantity': 1,
      'unitPrice': format == InvoiceFormat.nonVatMixed ? 800 : 1600,
      'amount': format == InvoiceFormat.nonVatMixed ? 800 : 1600,
      'taxType': vat ? 'vatable' : 'non_vat',
    },
    if (format == InvoiceFormat.nonVatMixed)
      {
        'description': 'Sample exempt item',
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
    'salesType': 'cash',
    'documentLabel': documentTitle,
    'isDraft': true,
    'description': 'Sample item',
    'quantity': 1,
    'unitPrice': 1600,
    'grossAmount': 1600,
    'discountAmount': 0,
    'vatableSales': vat ? 1428.57 : 0,
    'outputVat': vat ? 171.43 : 0,
    'netAmount': 1600,
    if (format == InvoiceFormat.nonVat) 'nonVatSales': 1600,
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
