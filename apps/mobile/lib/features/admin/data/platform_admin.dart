/// RON-322: the platform administration routes behind the web's Operations
/// Report, Incident Reports and Release Log pages, and its support contact
/// and service notice forms. All are `@PlatformAdministration` on the server.
library;

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

/// A server object, read by key.
typedef Json = Map<String, Object?>;

Json asJson(Object? value) {
  if (value is Map) return Map<String, Object?>.from(value);
  throw const FormatException('Expected an object');
}

List<Json> asJsonList(Object? value) {
  if (value is List) return value.map(asJson).toList();
  throw const FormatException('Expected a list');
}

class PlatformAdminRepository {
  PlatformAdminRepository(this._dio);

  final Dio _dio;

  static String get _v1 => ApiConstants.versionedUrl;

  Future<Object?> read(String path, [Map<String, Object?>? query]) async {
    final response = await _dio.get<Object?>(
      '$_v1$path',
      queryParameters: query,
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return response.data;
  }

  /// One write; the answer is returned for the caller to check.
  Future<Object?> post(
    String path,
    Map<String, Object?>? body,
    Options options,
  ) async {
    final response = await _dio.post<Object?>(
      '$_v1$path',
      data: body,
      options: options,
    );
    return response.data;
  }

  Future<void> saveContacts(Map<String, Object?> body, Options options) =>
      _dio.put<Object?>(
        '${ApiConstants.supportTickets}/contacts',
        data: body,
        options: options,
      );
}

final platformAdminRepositoryProvider = Provider<PlatformAdminRepository>(
  (ref) => PlatformAdminRepository(ref.watch(dioProvider)),
);

typedef ReportPeriod = ({String from, String to});

/// The report for a period of the current company. Never cached (P03).
final operationsReportProvider = FutureProvider.autoDispose
    .family<Json, ReportPeriod>((ref, period) async {
      final workspace = ref.watch(currentWorkspaceProvider)!;
      final report = asJson(
        await ref.watch(platformAdminRepositoryProvider).read(
          '/operations-report',
          {
            'companyId': workspace.companyId,
            'from': period.from,
            'to': period.to,
          },
        ),
      );
      asJsonList(report['metrics']);
      return report;
    }, retry: (_, _) => null);

final operationsFilingsProvider = FutureProvider.autoDispose
    .family<List<Json>, ReportPeriod>((ref, period) async {
      final workspace = ref.watch(currentWorkspaceProvider)!;
      final answer = asJson(
        await ref.watch(platformAdminRepositoryProvider).read(
          '/operations-report/filings',
          {
            'companyId': workspace.companyId,
            'from': period.from,
            'to': period.to,
          },
        ),
      );
      return asJsonList(answer['filings']);
    }, retry: (_, _) => null);

/// One page of a `{entries, nextCursor}` history.
typedef HistoryPage = ({List<Json> entries, String? nextCursor});

HistoryPage _history(Object? data) {
  final answer = asJson(data);
  return (
    entries: asJsonList(answer['entries']),
    nextCursor: answer['nextCursor'] as String?,
  );
}

final incidentSignalsProvider = FutureProvider.autoDispose<List<Json>>((
  ref,
) async {
  final workspace = ref.watch(currentWorkspaceProvider)!;
  return asJsonList(
    await ref.watch(platformAdminRepositoryProvider).read(
      '/incident-reports/signals',
      {'companyId': workspace.companyId},
    ),
  );
}, retry: (_, _) => null);

final incidentListProvider = FutureProvider.autoDispose
    .family<HistoryPage, String?>((ref, beforeId) async {
      final workspace = ref.watch(currentWorkspaceProvider)!;
      return _history(
        await ref.watch(platformAdminRepositoryProvider).read(
          '/incident-reports',
          {'companyId': workspace.companyId, 'beforeId': ?beforeId},
        ),
      );
    }, retry: (_, _) => null);

final releaseLogProvider = FutureProvider.autoDispose
    .family<HistoryPage, String?>((ref, beforeId) async {
      ref.watch(currentWorkspaceProvider);
      return _history(
        await ref.watch(platformAdminRepositoryProvider).read('/release-log', {
          'beforeId': ?beforeId,
        }),
      );
    }, retry: (_, _) => null);
