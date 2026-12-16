import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'local_archive_checks.g.dart';

/// One issued invoice checked by the server against its saved archive
/// (RON-365). [issues] holds the server's finding codes; empty means none.
class LocalArchiveCheck {
  const LocalArchiveCheck({
    required this.invoiceId,
    required this.invoiceStatus,
    this.invoiceNo,
    this.issues = const [],
  });

  final int invoiceId;
  final String? invoiceNo;
  final String invoiceStatus;
  final List<String> issues;
}

/// One server page of checks, in invoice id order.
class LocalArchiveChecksPage {
  const LocalArchiveChecksPage({required this.rows, this.nextAfterInvoiceId});

  final List<LocalArchiveCheck> rows;

  /// Where the next page starts; null on the last page.
  final int? nextAfterInvoiceId;
}

/// The web's words for each finding (`invoice-reconciliation-diagnostics`).
String localArchiveIssueText(String issue) => switch (issue) {
  'LOCAL_ARCHIVE_MISSING' =>
    'Issued local invoice has no retained issuance archive.',
  'LOCAL_ARCHIVE_INCOMPLETE' => 'Saved issuance PDF preparation is incomplete.',
  'LOCAL_ARCHIVE_INVALID' =>
    'Saved archive identity or recorded amount needs review.',
  'LOCAL_ARCHIVE_NUMBER_MISMATCH' =>
    'Local and frozen invoice numbers disagree.',
  'LOCAL_ARCHIVE_AMOUNT_MISMATCH' =>
    'Local and frozen invoice amounts disagree.',
  _ => 'Saved evidence needs review.',
};

/// Parses `GET /einvoice/local-archive-checks`. Anything unexpected throws,
/// so a broken answer is never shown as "no discrepancy".
LocalArchiveChecksPage parseLocalArchiveChecks(Object? data) {
  if (data case {
    'rows': final List<Object?> rows,
    'hasMore': final bool hasMore,
    'nextAfterInvoiceId': final int? next,
  } when !hasMore || next != null) {
    return LocalArchiveChecksPage(
      rows: [for (final row in rows) _check(row)],
      nextAfterInvoiceId: hasMore ? next : null,
    );
  }
  throw const FormatException('Expected a page of archive checks');
}

LocalArchiveCheck _check(Object? row) {
  if (row case {
    'invoiceId': final int id,
    'invoiceNo': final String? invoiceNo,
    'invoiceStatus': final String status,
    'issues': final List<Object?> issues,
  }) {
    return LocalArchiveCheck(
      invoiceId: id,
      invoiceNo: invoiceNo,
      invoiceStatus: status,
      issues: [for (final issue in issues) issue as String],
    );
  }
  throw const FormatException('Expected an archive check');
}

/// Reads the checks fresh (`no-store`), never cached. The server checks the
/// invoice grant, scopes staff to their branch, and audits a refusal. The
/// retained certification checks stay on the web (REL-1).
class LocalArchiveChecksRepository {
  LocalArchiveChecksRepository(this._dio);

  final Dio _dio;

  /// The web's page size.
  static const pageSize = 25;

  Future<LocalArchiveChecksPage> page(int? afterInvoiceId) async {
    final response = await _dio.get<Object?>(
      ApiConstants.localArchiveChecks,
      queryParameters: {'limit': pageSize, 'afterInvoiceId': ?afterInvoiceId},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseLocalArchiveChecks(response.data);
  }
}

@riverpod
LocalArchiveChecksRepository localArchiveChecksRepository(Ref ref) =>
    LocalArchiveChecksRepository(ref.watch(dioProvider));
