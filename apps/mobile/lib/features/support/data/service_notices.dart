import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// Service notices (SUP-2): the web's Service Notices page
/// (`apps/web/features/service-notices/components/service-notices.tsx`) over
/// the same server routes (`apps/backend/src/modules/v1/service-notices/`).
/// Publishing and withdrawing are platform administration (RON-322).

final _noticeId = RegExp(r'^[1-9]\d{0,18}$');

/// The web's words for each notice kind.
const serviceNoticeKindLabels = {
  'outage': 'Service disruption',
  'suspension': 'Service suspension',
  'transition': 'Service transition',
};

class ServiceNotice {
  const ServiceNotice({
    required this.id,
    required this.kind,
    required this.title,
    required this.body,
    required this.active,
    required this.createdAt,
    required this.acknowledgedAt,
    required this.receiptCount,
  });

  final String id;
  final String kind;
  final String title;
  final String body;

  /// False once withdrawn (only a platform administrator's list has those).
  final bool active;
  final DateTime createdAt;

  /// When this user acknowledged it, if they did.
  final DateTime? acknowledgedAt;

  /// How many acknowledged it; the server sends it only to a publisher.
  final int? receiptCount;

  String get kindLabel => serviceNoticeKindLabels[kind] ?? 'Service notice';

  /// The web's rule for the Acknowledge button.
  bool get canAcknowledge => active && acknowledgedAt == null;
}

class ServiceNoticePage {
  const ServiceNoticePage({
    required this.entries,
    required this.nextCursor,
    this.canPublish = false,
  });

  final List<ServiceNotice> entries;
  final String? nextCursor;

  /// The server's rule: a platform administrator, not a viewer (RON-322).
  final bool canPublish;
}

String _string(Object? value) {
  if (value is String) return value;
  throw const FormatException('Expected a string');
}

DateTime _instant(Object? value) {
  final parsed = DateTime.tryParse(_string(value));
  if (parsed == null) throw const FormatException('Expected an instant');
  return parsed;
}

String _id(Object? value) {
  final id = _string(value);
  if (!_noticeId.hasMatch(id)) throw const FormatException('Bad notice id');
  return id;
}

/// The server's list answer, checked field by field; anything else throws.
ServiceNoticePage parseServiceNoticePage(Object? json) {
  if (json is! Map) throw const FormatException('Expected an object');
  final rows = json['entries'];
  if (rows is! List) throw const FormatException('Expected entries');
  final cursor = json['nextCursor'];
  return ServiceNoticePage(
    entries: [
      for (final row in rows)
        if (row is Map)
          ServiceNotice(
            id: _id(row['id']),
            kind: _string(row['kind']),
            title: _string(row['title']),
            body: _string(row['body']),
            active: row['active'] == true,
            createdAt: _instant(row['createdAt']),
            acknowledgedAt: row['acknowledgedAt'] == null
                ? null
                : _instant(row['acknowledgedAt']),
            receiptCount: row['receiptCount'] is int
                ? row['receiptCount'] as int
                : null,
          )
        else
          throw const FormatException('Expected a notice'),
    ],
    nextCursor: cursor == null ? null : _id(cursor),
    canPublish: json['canPublish'] == true,
  );
}

class ServiceNoticesRepository {
  ServiceNoticesRepository(this._dio);

  final Dio _dio;

  static String get _path => ApiConstants.serviceNotices;

  /// One page, newest first: the latest, or the one before [beforeId].
  /// Fresh from the server, never cached.
  Future<ServiceNoticePage> list({String? beforeId}) async {
    final response = await _dio.get<Object?>(
      _path,
      queryParameters: {'beforeId': ?beforeId},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseServiceNoticePage(response.data);
  }

  /// Acknowledges one active notice
  /// (`POST /service-notices/{id}/acknowledge`, no body) under [key].
  Future<void> acknowledge(String id, {required String key}) => sendWrite(
    WriteOperation.serviceNoticeAcknowledge,
    (options) =>
        _dio.post<Object?>('$_path/${_id(id)}/acknowledge', options: options),
    key: key,
  );
}

final serviceNoticesRepositoryProvider = Provider<ServiceNoticesRepository>(
  (ref) => ServiceNoticesRepository(ref.watch(dioProvider)),
);
