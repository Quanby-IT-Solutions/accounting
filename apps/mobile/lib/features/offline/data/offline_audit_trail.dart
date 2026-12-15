import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/services/api/api_client.dart';

/// The server's `kind` values of the audit trail (RON-357).
enum AuditTrailKind {
  numberChange('number_change', 'Invoice number changed'),
  reservation('reservation', 'Numbers reserved'),
  draftCaptured('draft_captured', 'Offline draft captured'),
  draftEdited('draft_edited', 'Offline draft edited'),
  draftPrinted('draft_printed', 'Offline draft printed'),
  draftRemoved('draft_removed', 'Offline draft removed'),
  offlineIssued('offline_issued', 'Invoice issued offline'),
  review('review', 'Flagged for review'),
  refused('refused', 'Offline issue refused');

  const AuditTrailKind(this.wire, this.label);

  /// The value sent and received on the wire.
  final String wire;

  /// The fixed words shown for this kind.
  final String label;

  static AuditTrailKind? fromWire(String? value) {
    for (final kind in values) {
      if (kind.wire == value) return kind;
    }
    return null;
  }
}

/// The fixed words for a number change's reason; `null` for any other
/// value (the server's text is never shown for it).
String? numberChangeReasonWords(String? reason) => switch (reason) {
  'created_later' => 'Another invoice was created earlier',
  'posted_kept' => 'The other invoice was already posted',
  'clock_skew_ignored' => 'Phone clock was ignored',
  _ => null,
};

/// One audit trail row. Numbers are the server's strings (P05, P07);
/// [occurredAt] is the server's clock and [deviceTime] the phone's own
/// (untrusted, P06).
class AuditTrailRow {
  const AuditTrailRow({
    required this.id,
    required this.kind,
    required this.occurredAt,
    this.deviceTime,
    this.actorName,
    this.branchId,
    this.reference,
    this.oldNumber,
    this.newNumber,
    this.reason,
  });

  final int id;

  /// `null` for a kind this app does not know; shown as "Other activity".
  final AuditTrailKind? kind;
  final DateTime occurredAt;
  final DateTime? deviceTime;
  final String? actorName;
  final int? branchId;
  final String? reference;
  final String? oldNumber;
  final String? newNumber;
  final String? reason;

  String get label => kind?.label ?? 'Other activity';

  bool get isNumberChange => kind == AuditTrailKind.numberChange;

  /// `0000010 → 0000011`, or `null` when there is no change to show.
  String? get numberChangeText {
    final from = oldNumber;
    final to = newNumber;
    if (!isNumberChange || from == null || to == null) return null;
    return '$from → $to';
  }
}

/// One page of the trail.
class AuditTrailPage {
  const AuditTrailPage({
    required this.rows,
    required this.total,
    required this.limit,
    required this.offset,
  });

  final List<AuditTrailRow> rows;
  final int total;
  final int limit;
  final int offset;
}

/// The filters of one read. Dates are Asia/Manila business dates.
class AuditTrailFilters {
  const AuditTrailFilters(this.from, this.to, {this.kind, this.search = ''});

  final BusinessDate from;
  final BusinessDate to;
  final AuditTrailKind? kind;
  final String search;

  /// Why the filters cannot be asked for, or `null`.
  String? get error {
    if (search.trim().length > maxSearchLength) {
      return 'Search for 100 characters or fewer.';
    }
    return reportPeriodError(from, to);
  }

  static const maxSearchLength = 100;
  static const pageSize = 50;

  Map<String, Object> query(int offset) => {
    'from': from.toIso(),
    'to': to.toIso(),
    'kind': ?kind?.wire,
    if (search.trim().isNotEmpty) 'search': search.trim(),
    'limit': pageSize,
    'offset': offset,
  };

  AuditTrailFilters copyWith({
    BusinessDate? from,
    BusinessDate? to,
    AuditTrailKind? kind,
    bool clearKind = false,
    String? search,
  }) => AuditTrailFilters(
    from ?? this.from,
    to ?? this.to,
    kind: clearKind ? null : (kind ?? this.kind),
    search: search ?? this.search,
  );

  @override
  bool operator ==(Object other) =>
      other is AuditTrailFilters &&
      other.from == from &&
      other.to == to &&
      other.kind == kind &&
      other.search == search;

  @override
  int get hashCode => Object.hash(from, to, kind, search);
}

int _int(Object? value) {
  if (value is int) return value;
  throw const FormatException('Expected an integer');
}

String? _text(Object? value) =>
    value is String && value.isNotEmpty ? value : null;

DateTime? _instant(Object? value) =>
    value is String && value.isNotEmpty ? DateTime.tryParse(value) : null;

/// Parses `GET /offline-audit-trail`. Throws [FormatException] on a shape
/// that is not the contract's.
AuditTrailPage parseAuditTrail(Object? data) {
  if (data is! Map<String, dynamic>) {
    throw const FormatException('Expected an object');
  }
  final rows = data['rows'];
  if (rows is! List) throw const FormatException('Expected rows');
  return AuditTrailPage(
    rows: [
      for (final row in rows.cast<Map<String, dynamic>>())
        AuditTrailRow(
          id: _int(row['id']),
          kind: AuditTrailKind.fromWire(row['kind'] as String?),
          occurredAt:
              _instant(row['occurredAt']) ??
              (throw const FormatException('Expected a time')),
          deviceTime: _instant(row['deviceTime']),
          actorName: _text(row['actorName']),
          branchId: row['branchId'] is int ? row['branchId'] as int : null,
          reference: _text(row['reference']),
          oldNumber: _text(row['oldNumber']),
          newNumber: _text(row['newNumber']),
          reason: _text(row['reason']),
        ),
    ],
    total: _int(data['total']),
    limit: _int(data['limit']),
    offset: _int(data['offset']),
  );
}

/// The one read (RON-360). Fresh (`no-store`), never cached, GET only: the
/// trail has no write, void, retire or release route.
class OfflineAuditTrailRepository {
  OfflineAuditTrailRepository(this._dio);

  final Dio _dio;

  static final _noStore = Options(headers: {'Cache-Control': 'no-store'});

  Future<AuditTrailPage> page(AuditTrailFilters filters, int offset) async {
    final response = await _dio.get<Object?>(
      ApiConstants.offlineAuditTrail,
      queryParameters: filters.query(offset),
      options: _noStore,
    );
    return parseAuditTrail(response.data);
  }
}

final offlineAuditTrailRepositoryProvider =
    Provider<OfflineAuditTrailRepository>(
      (ref) => OfflineAuditTrailRepository(ref.watch(dioProvider)),
    );
