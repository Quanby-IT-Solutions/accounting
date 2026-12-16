import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'branch_registry.g.dart';

/// The server answered something that is not a branch directory.
class MalformedBranchRegistry implements Exception {
  const MalformedBranchRegistry();
}

/// The head office's series code. Its invoice numbers are the company's own
/// series, which a branch save never creates or resets.
const headOfficeSeriesCode = '000';

/// The largest number the server accepts in a series
/// (`MAX_INVOICE_SERIAL`).
const maxSeriesNumber = 999999999999;

/// The document types a branch series can be saved for, with their labels.
const seriesDocumentTypes = <String, String>{
  'sales_invoice': 'Sales invoice',
  'service_invoice': 'Service invoice',
  'commercial_invoice': 'Commercial invoice',
  'void_adjustment': 'Void adjustment',
  'cancelled_sale': 'Cancelled sale',
  'credit_memo': 'Credit memo',
  'refund_adjustment': 'Refund',
  'correction': 'Correction',
  'debit_memo': 'Debit memo',
  'offline_sync_adjustment': 'Offline sync adjustment',
};

/// Whether the server sets this type's prefix itself (adjustment series).
bool serverSetsPrefix(String documentType) => !const {
  'sales_invoice',
  'service_invoice',
  'commercial_invoice',
}.contains(documentType);

/// One branch of `einvoiceFunctional.branchDirectory`. [id] is the stable
/// reference: a branch can be renamed (SET-6 links terminals by it).
class RegistryBranch {
  const RegistryBranch({
    required this.id,
    required this.code,
    required this.name,
    required this.address,
    required this.tinBranchSuffix,
    required this.isHeadOffice,
    this.isActive,
  });

  final int id;

  /// The three-digit internal series code (`000` is the head office). Not the
  /// registered TIN branch suffix.
  final String code;
  final String name;
  final String address;
  final String tinBranchSuffix;
  final bool isHeadOffice;

  /// `null` when the server does not say.
  final bool? isActive;
}

/// One row of `einvoiceFunctional.branchSeries`.
class RegistrySeries {
  const RegistrySeries({
    required this.id,
    required this.branchCode,
    required this.documentType,
    required this.prefix,
    required this.startNo,
    required this.nextNo,
    required this.endNo,
    required this.isCompanySeries,
    this.lastIssued,
    this.atpNo,
    this.ptuNo,
    this.branchName,
  });

  final int id;
  final String branchCode;

  /// The branch's name as the series list gives it (SET-18); `null` when
  /// the answer has none.
  final String? branchName;
  final String documentType;
  final String prefix;
  final int startNo;
  final int nextNo;
  final int endNo;
  final int? lastIssued;
  final String? atpNo;
  final String? ptuNo;

  /// The head office's company series, read-only here.
  final bool isCompanySeries;

  bool get exhausted => nextNo > endNo;

  String get label => seriesDocumentTypes[documentType] ?? documentType;
}

class BranchRegistry {
  const BranchRegistry({
    required this.ready,
    required this.canWrite,
    required this.actorBranchId,
    required this.branches,
    required this.series,
    this.approvalRequired = false,
    this.changeRequests = const {},
  });

  /// RON-366: a new branch, or a change to one outside the head office, is
  /// sent as a branch request; the server refuses to save it directly.
  final bool approvalRequired;

  /// RON-366: the branches with an open change request, each with whether
  /// corrections were asked for.
  final Map<int, bool> changeRequests;

  /// Whether the database has the branch series columns.
  final bool ready;

  /// The server's view of whether this account may save; it rechecks anyway.
  final bool canWrite;

  /// The selected branch, or `null` in the All branches reporting context.
  final int? actorBranchId;
  final List<RegistryBranch> branches;
  final List<RegistrySeries> series;

  List<RegistrySeries> seriesFor(String branchCode) => [
    for (final row in series)
      if (row.branchCode == branchCode) row,
  ];
}

Map<String, Object?> _object(Object? value) => value is Map
    ? Map<String, Object?>.from(value)
    : throw const MalformedBranchRegistry();

T _required<T>(Map<String, Object?> row, String key) {
  final value = row[key];
  return value is T ? value : throw const MalformedBranchRegistry();
}

int _number(Map<String, Object?> row, String key) =>
    _required<num>(row, key).toInt();

RegistryBranch _branch(Object? value) {
  final row = _object(value);
  return RegistryBranch(
    id: _number(row, 'id'),
    code: _required(row, 'code'),
    name: _required(row, 'name'),
    address: _required(row, 'address'),
    tinBranchSuffix: _required(row, 'tinBranchSuffix'),
    isHeadOffice: _required(row, 'isHeadOffice'),
    isActive: row['isActive'] as bool?,
  );
}

// Named apart from the repository's `_series` path.
List<RegistrySeries> _seriesRows(List<Object?> rows) => [
  for (final row in rows) _series(row),
];

RegistrySeries _series(Object? value) {
  final row = _object(value);
  return RegistrySeries(
    id: _number(row, 'id'),
    branchCode: _required(row, 'branchCode'),
    documentType: _required(row, 'documentType'),
    prefix: _required(row, 'prefix'),
    startNo: _number(row, 'startNo'),
    nextNo: _number(row, 'nextNo'),
    endNo: _number(row, 'endNo'),
    lastIssued: (row['lastIssued'] as num?)?.toInt(),
    atpNo: row['atpNo'] as String?,
    ptuNo: row['ptuNo'] as String?,
    isCompanySeries: row['source'] == 'company',
    branchName: row['branchName'] as String?,
  );
}

/// SET-18: the branch series of Invoice Setup's inline "Branch invoice
/// series" (the web's `BranchSeriesSetup`): whether the database has them,
/// and every saved series.
class BranchSeriesList {
  const BranchSeriesList({required this.ready, required this.series});

  /// The server's `schemaStatus.birFunctional`.
  final bool ready;
  final List<RegistrySeries> series;
}

/// SET-18: the web's check before a branch series is sent from Invoice
/// Setup, with its words, or `null`. The server checks again; its answer
/// wins.
String? inlineBranchSeriesError({
  required String branchCode,
  required String startNo,
  required String endNo,
}) {
  if (!RegExp(r'^\d{5}$').hasMatch(branchCode) || branchCode == '00000') {
    return 'Choose a five-digit branch code. 00000 keeps the existing '
        'head-office series.';
  }
  final texts = [startNo.trim(), endNo.trim()];
  final numbers = [
    for (final text in texts)
      RegExp(r'^\d+$').hasMatch(text) ? BigInt.parse(text) : null,
  ];
  if (numbers.any(
    (n) => n == null || n < BigInt.one || n > BigInt.from(maxSeriesNumber),
  )) {
    return 'Enter whole numbers from 1 to 999,999,999,999 for the branch '
        'range.';
  }
  if (numbers[1]! < numbers[0]!) {
    return 'Range end cannot be lower than range start.';
  }
  return null;
}

/// SET-18: the `saveBranchSeries` body the web's inline form sends: a new
/// range starts at its first number. Call only after
/// [inlineBranchSeriesError] found nothing.
Map<String, Object?> inlineBranchSeriesBody({
  required String branchCode,
  required String documentType,
  required String startNo,
  required String endNo,
}) {
  final start = int.parse(startNo.trim());
  return {
    'branchCode': branchCode,
    'documentType': documentType,
    'startNo': start,
    'nextNo': start,
    'endNo': int.parse(endNo.trim()),
  };
}

/// The registry from the two reads (SET-5 AC1): the branches from
/// `branchDirectory` and their series from `branchSeries`.
BranchRegistry parseBranchRegistry(Object? directory, Object? series) {
  if (directory is! Map || directory['branches'] is! List || series is! List) {
    throw const MalformedBranchRegistry();
  }
  final head = _object(directory);
  final requests = head['requests'];
  return BranchRegistry(
    approvalRequired: head['approvalRequired'] == true,
    changeRequests: {
      if (requests is List)
        for (final row in requests)
          if (row is Map && row['type'] == 'change' && row['branchId'] is int)
            row['branchId'] as int: row['status'] == 'changes_requested',
    },
    ready: _required(head, 'ready'),
    canWrite: _required(head, 'canWrite'),
    actorBranchId: (head['actorBranchId'] as num?)?.toInt(),
    branches: [for (final row in head['branches'] as List) _branch(row)],
    series: [for (final row in series) _series(row)],
  );
}

/// A save the server refused with a reason (400, 404 or 409): its message.
String? branchRefusalOf(DioException error) {
  if (!const {400, 404, 409}.contains(error.response?.statusCode)) return null;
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

class BranchRegistryRepository {
  BranchRegistryRepository(this._dio);

  final Dio _dio;

  static const _branches = '/einvoice/branches';
  static const _series = '/einvoice/branch-series';

  /// Reads only. Opening the registry never creates a branch or a series, in
  /// the All branches context included (P04).
  Future<BranchRegistry> load() async {
    Future<Object?> read(String path) async => (await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}$path',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    )).data;
    final answers = await Future.wait([read(_branches), read(_series)]);
    return parseBranchRegistry(answers[0], answers[1]);
  }

  /// SET-18: `schemaStatus`, then `branchSeries` only when the database has
  /// branch series (the web reads them in that order). Reads only.
  Future<BranchSeriesList> seriesList() async {
    Future<Object?> read(String path) async => (await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}$path',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    )).data;
    final status = await read('/einvoice/schema-status');
    final ready = status is Map ? status['birFunctional'] : null;
    if (ready is! bool) throw const MalformedBranchRegistry();
    if (!ready) return const BranchSeriesList(ready: false, series: []);
    final rows = await read(_series);
    if (rows is! List) throw const MalformedBranchRegistry();
    return BranchSeriesList(ready: true, series: _seriesRows(rows));
  }

  /// `einvoiceFunctional.saveBranch`: creates a branch, or edits the one with
  /// [body]'s `id`. Never resent automatically.
  Future<void> saveBranch(Map<String, Object?> body, {required String key}) =>
      sendWrite(WriteOperation.branchSave, (options) async {
        await _dio.post<Object?>(
          '${ApiConstants.versionedUrl}$_branches',
          data: body,
          options: options,
        );
      }, key: key);

  /// `einvoiceFunctional.saveBranchSeries`: one branch's series for one
  /// document type. Never resent automatically.
  Future<void> saveSeries(Map<String, Object?> body, {required String key}) =>
      sendWrite(WriteOperation.branchSeriesSave, (options) async {
        await _dio.post<Object?>(
          '${ApiConstants.versionedUrl}$_series',
          data: body,
          options: options,
        );
      }, key: key);
}

@riverpod
BranchRegistryRepository branchRegistryRepository(Ref ref) =>
    BranchRegistryRepository(ref.watch(dioProvider));
