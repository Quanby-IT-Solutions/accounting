import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/dashboard/data/csv_safety.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

/// The general accounting audit trail (RON-364): the web's Audit Trail page
/// over `GET /accounting-audit-entries`. Not the offline and numbering trail
/// of RON-360 (`offline_audit_trail.dart`), which stays a separate screen.

/// Shown for a value the app will not print.
const hiddenAuditValue = '[hidden]';

final _url = RegExp(
  r'''(?:\b[a-z][a-z0-9+.-]{1,15}://|\bwww\.)[^\s"'<>]+''',
  caseSensitive: false,
);
final _buyerPath = RegExp(r'''/?buyer-invoice/[^\s"'<>]+''');
final _jwt = RegExp(r'\beyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?');
final _bearer = RegExp(r'\bbearer\s+[\w.~+/=-]{8,}', caseSensitive: false);

/// Keys whose value is never shown, whatever the server sent.
final _secretKey = RegExp(
  r'pass(?:word|code|phrase)|token|secret|api[_-]?key|authorization|cookie|'
  r'credential|signature|session|url$|^href$|link$',
  caseSensitive: false,
);

/// [text] without a URL, buyer link or credential (P14). The server masks
/// protected fields by name; this covers one written inside another value.
String withoutSecrets(String text) => text
    .replaceAll(_url, hiddenAuditValue)
    .replaceAll(_buyerPath, hiddenAuditValue)
    .replaceAll(_jwt, hiddenAuditValue)
    .replaceAll(_bearer, hiddenAuditValue);

Object? _clean(Object? value) => switch (value) {
  final Map<Object?, Object?> map => {
    for (final MapEntry(:key, :value) in map.entries)
      '$key': value != null && _secretKey.hasMatch('$key')
          ? hiddenAuditValue
          : _clean(value),
  },
  final List<Object?> list => [for (final item in list) _clean(item)],
  final String text => withoutSecrets(text),
  _ => value,
};

/// One field of an entry, before and after.
typedef AuditChange = ({String field, String before, String after});

/// One event. Texts are the server's, with URLs and credentials removed.
class AccountingAuditEntry {
  const AccountingAuditEntry({
    required this.id,
    required this.origin,
    required this.action,
    required this.module,
    required this.entityName,
    required this.activity,
    required this.createdAt,
    this.entityId,
    this.branchId,
    this.userId,
    this.userName,
    this.userRole,
    this.reference,
    this.terminalId,
    this.ipAddress,
    this.userAgent,
    this.oldValues,
    this.newValues,
    this.sourceInvoiceId,
  });

  final int id;

  /// `audit_log`, or `record` for an event the server derives from a saved
  /// record.
  final String origin;
  final String action;
  final String module;
  final String entityName;
  final String? entityId;
  final String activity;
  final DateTime createdAt;
  final int? branchId;
  final String? userId;
  final String? userName;
  final String? userRole;
  final String? reference;
  final int? terminalId;
  final String? ipAddress;
  final String? userAgent;
  final Map<String, Object?>? oldValues;
  final Map<String, Object?>? newValues;

  /// The invoice the entry's record belongs to, when the server names one.
  final int? sourceInvoiceId;

  /// Tells events apart: a derived event's ID is not unique on its own.
  String get key => '$origin|$id|$module|$entityName|$entityId|$action';

  /// [key] as a short path segment: no record name or ID in the location.
  String get routeId =>
      sha256.convert(utf8.encode(key)).toString().substring(0, 16);

  String get user => userName ?? userId ?? 'System';

  /// The action in sentence case ("Post").
  String get actionLabel => auditWords(action);
  String get moduleLabel => auditWords(module);

  /// Every changed or recorded field, by name, as the web lists them.
  List<AuditChange> get changes {
    final before = oldValues ?? const <String, Object?>{};
    final after = newValues ?? const <String, Object?>{};
    final fields = {...before.keys, ...after.keys}.toList()..sort();
    return [
      for (final field in fields)
        (
          field: field,
          before: auditValueText(before[field]),
          after: auditValueText(after[field]),
        ),
    ];
  }
}

/// `sales-invoice` as "Sales invoice".
String auditWords(String value) {
  final words = value.replaceAll(RegExp(r'[-_]+'), ' ').trim();
  return words.isEmpty
      ? value
      : '${words[0].toUpperCase()}${words.substring(1)}';
}

/// `netAmount` or `net_amount` as "Net amount".
String auditFieldLabel(String field) => auditWords(
  field
      .replaceAllMapped(
        RegExp(r'([a-z0-9])([A-Z])'),
        (m) => '${m[1]} ${m[2]!.toLowerCase()}',
      )
      .replaceAll('.', ' '),
);

/// A value as the web shows it: "—" when empty, objects as JSON. Money
/// strings stay digit for digit (P05).
String auditValueText(Object? value) {
  if (value == null || value == '') return '—';
  if (value is String) return value;
  if (value is Map || value is List) return jsonEncode(value);
  return '$value';
}

/// One page, cut by the server from its latest events.
class AccountingAuditPage {
  const AccountingAuditPage({
    required this.rows,
    required this.total,
    required this.truncated,
  });

  final List<AccountingAuditEntry> rows;
  final int total;

  /// Older events exist beyond the [total] the server lists.
  final bool truncated;
}

int _int(Object? value) =>
    value is int ? value : throw const FormatException('Expected an integer');

String? _text(Object? value) =>
    value is String && value.isNotEmpty ? withoutSecrets(value) : null;

String _required(Object? value) =>
    value is String ? withoutSecrets(value) : throw const FormatException();

int? _positive(Object? value) => value is int && value > 0 ? value : null;

Map<String, Object?>? _values(Object? value) => value is Map<String, dynamic>
    ? _clean(value)! as Map<String, Object?>
    : null;

/// Parses `GET /accounting-audit-entries`. Throws [FormatException] on a
/// shape that is not the contract's.
AccountingAuditPage parseAccountingAudit(Object? data) {
  if (data is! Map<String, dynamic>) {
    throw const FormatException('Expected an object');
  }
  final rows = data['rows'];
  if (rows is! List) throw const FormatException('Expected rows');
  return AccountingAuditPage(
    rows: [
      for (final row in rows)
        if (row is! Map<String, dynamic>)
          throw const FormatException('Expected a row')
        else
          AccountingAuditEntry(
            id: _int(row['id']),
            origin: _required(row['origin']),
            action: _required(row['action']),
            module: _required(row['module']),
            entityName: _required(row['entityName']),
            entityId: _text(row['entityId']),
            activity: _required(row['activity']),
            createdAt: DateTime.parse(row['createdAt'] as String),
            branchId: _positive(row['branchId']),
            userId: _text(row['userId']),
            userName: _text(row['userName']),
            userRole: _text(row['userRole']),
            reference: _text(row['reference']),
            terminalId: _positive(row['terminalId']),
            ipAddress: _text(row['ipAddress']),
            userAgent: _text(row['userAgent']),
            oldValues: _values(row['oldValues']),
            newValues: _values(row['newValues']),
            sourceInvoiceId: _positive(row['sourceInvoiceId']),
          ),
    ],
    total: _int(data['total']),
    truncated: data['truncated'] == true,
  );
}

/// From / To Manila calendar dates for the accounting audit trail (RON-454).
class AccountingAuditDateRange {
  const AccountingAuditDateRange({this.from, this.to});

  final BusinessDate? from;
  final BusinessDate? to;

  bool get isEmpty => from == null && to == null;

  /// Matches the web: `"From cannot be after To."` when invalid, else `null`.
  String? get rangeError =>
      from != null && to != null && from!.compareTo(to!) > 0
      ? 'From cannot be after To.'
      : null;

  bool get isValid => rangeError == null;

  String? get dateFrom => isValid ? from?.toIso() : null;
  String? get dateTo => isValid ? to?.toIso() : null;

  @override
  bool operator ==(Object other) =>
      other is AccountingAuditDateRange && other.from == from && other.to == to;

  @override
  int get hashCode => Object.hash(from, to);
}

/// The web's four Manila-date presets (RON-454).
enum AccountingAuditDatePreset {
  today('Today'),
  thisWeek('This week'),
  thisMonth('This month'),
  last30Days('Last 30 days');

  const AccountingAuditDatePreset(this.label);
  final String label;

  AccountingAuditDateRange rangeFor(DateTime now) {
    final day = BusinessDate.todayInManila(now);
    return switch (this) {
      today => AccountingAuditDateRange(from: day, to: day),
      thisWeek => AccountingAuditDateRange(
        from: day.daysBefore(day.toUtcMidnight().weekday - 1),
        to: day,
      ),
      thisMonth => AccountingAuditDateRange(from: day.startOfMonth, to: day),
      last30Days => AccountingAuditDateRange(from: day.daysBefore(29), to: day),
    };
  }
}

/// Current From / To date filter for the accounting audit trail. Resets when
/// the workspace changes (P03).
class AccountingAuditDateFilter extends Notifier<AccountingAuditDateRange> {
  @override
  AccountingAuditDateRange build() {
    ref.watch(currentWorkspaceProvider);
    return const AccountingAuditDateRange();
  }

  void setFrom(BusinessDate? from) =>
      state = AccountingAuditDateRange(from: from, to: state.to);

  void setTo(BusinessDate? to) =>
      state = AccountingAuditDateRange(from: state.from, to: to);

  void applyPreset(AccountingAuditDatePreset preset, DateTime now) =>
      state = preset.rangeFor(now);

  void clear() => state = const AccountingAuditDateRange();
}

final accountingAuditDateFilterProvider =
    NotifierProvider.autoDispose<
      AccountingAuditDateFilter,
      AccountingAuditDateRange
    >(AccountingAuditDateFilter.new);

/// The most entries one CSV holds, the web's and the server's limit.
const auditExportLimit = 2000;

/// The most entries one printed report holds: one server page.
const auditPrintLimit = 500;

/// Reads the trail and records its outputs. Nothing is cached.
///
/// The two POSTs are exports, not changes: they carry no `Idempotency-Key`
/// (the receipt would keep the whole export) and are never resent.
class AccountingAuditRepository {
  AccountingAuditRepository(
    this._dio, {
    AccountingAuditFilters filters = const AccountingAuditFilters(),
  }) : _filters = filters;

  final Dio _dio;
  final AccountingAuditFilters _filters;

  AccountingAuditRepository withFilters(AccountingAuditFilters filters) =>
      AccountingAuditRepository(_dio, filters: filters);

  static const pageSize = 50;
  static final _noStore = Options(headers: {'Cache-Control': 'no-store'});

  Map<String, String> _requestFilters(String? dateFrom, String? dateTo) => {
    ..._filters.fields,
    'dateFrom': ?dateFrom,
    'dateTo': ?dateTo,
  };

  Future<AccountingAuditPage> page(
    int offset, {
    int limit = pageSize,
    String? dateFrom,
    String? dateTo,
  }) async {
    final criteria = {
      'limit': limit,
      'offset': offset,
      ..._requestFilters(dateFrom, dateTo),
    };
    final response = _filters.isEmpty
        ? await _dio.get<Object?>(
            ApiConstants.accountingAuditEntries,
            queryParameters: criteria,
            options: _noStore,
          )
        : await _dio.post<Object?>(
            ApiConstants.accountingAuditSearch,
            data: criteria,
            options: _noStore,
          );
    return parseAccountingAudit(response.data);
  }

  /// The server's CSV and how many entries it holds. [branchId] is the
  /// workspace's branch, so the file covers what the list shows.
  Future<({String content, int recordCount})> exportCsv(
    int? branchId, {
    String? dateFrom,
    String? dateTo,
  }) async {
    final response = await _dio.post<Object?>(
      ApiConstants.accountingAuditExport,
      data: {
        'limit': auditExportLimit,
        'branchId': ?branchId,
        ..._requestFilters(dateFrom, dateTo),
      },
      options: Options(
        headers: {'Cache-Control': 'no-store'},
        receiveTimeout: const Duration(seconds: 60),
      ),
    );
    final data = response.data;
    if (data case {
      'content': final String content,
      'recordCount': final int count,
    }) {
      return (content: content, recordCount: count);
    }
    throw const FormatException('Expected an export');
  }

  /// Records a print or PDF before it is made, as the web does.
  Future<void> recordOutput({
    required bool print,
    required int recordCount,
    required int? branchId,
    String? dateFrom,
    String? dateTo,
  }) async {
    final response = await _dio.post<Object?>(
      ApiConstants.accountingAuditRecordOutput,
      data: {
        'filters': {
          'limit': auditPrintLimit,
          'branchId': ?branchId,
          ..._requestFilters(dateFrom, dateTo),
        },
        'format': print ? 'print' : 'pdf',
        'recordCount': recordCount,
      },
      options: _noStore,
    );
    if (response.data case {'id': final int _}) return;
    throw const FormatException('Expected a record');
  }
}

class AccountingAuditFilters {
  const AccountingAuditFilters({
    this.from,
    this.to,
    this.buyer = '',
    this.invoiceNo = '',
    this.tin = '',
  });

  final BusinessDate? from;
  final BusinessDate? to;
  final String buyer;
  final String invoiceNo;
  final String tin;

  bool get isEmpty =>
      from == null &&
      to == null &&
      buyer.isEmpty &&
      invoiceNo.isEmpty &&
      tin.isEmpty;

  Map<String, String> get fields => {
    'dateFrom': ?from?.toIso(),
    'dateTo': ?to?.toIso(),
    if (buyer.isNotEmpty) 'buyer': buyer,
    if (invoiceNo.isNotEmpty) 'invoiceNo': invoiceNo,
    if (tin.isNotEmpty) 'tin': tin,
  };
}

final accountingAuditRepositoryProvider = Provider<AccountingAuditRepository>(
  (ref) => AccountingAuditRepository(ref.watch(dioProvider)),
);

/// The server's column row, after its few report lines.
const _csvFirstColumn = 'Date/time (Asia/Manila)';

/// The CSV to share, from the server's [content]: every row and column kept,
/// but no cell that a spreadsheet would run as a formula, and no URL or
/// credential. The audit export does not neutralise formulas itself, and the
/// web depends on it as it is, so the app does it on its copy with the
/// invoice report's rule (a leading `'`).
///
/// Null when the file does not parse or does not hold [recordCount] entries:
/// it is then not shared.
Uint8List? safeAuditCsv(String content, int recordCount) {
  final records = parseCsv(
    content.startsWith('﻿') ? content.substring(1) : content,
  );
  if (records == null) return null;
  final header = records.indexWhere(
    (record) => record.length > 2 && record.first == _csvFirstColumn,
  );
  if (header < 0) return null;
  final rows = records.sublist(header + 1);
  if (rows.length != recordCount ||
      rows.any((row) => row.length != records[header].length)) {
    return null;
  }
  String cell(String value) {
    final clean = withoutSecrets(value);
    final safe = isUnsafeCsvCell(clean) ? "'$clean" : clean;
    return RegExp('[",\r\n]').hasMatch(safe)
        ? '"${safe.replaceAll('"', '""')}"'
        : safe;
  }

  final text = records.map((record) => record.map(cell).join(',')).join('\r\n');
  return utf8.encode('﻿$text\r\n');
}
