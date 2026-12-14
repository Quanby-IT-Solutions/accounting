import 'dart:io';
import 'dart:ui' show Rect;

import 'package:dio/dio.dart';
import 'package:mobile/features/dashboard/data/csv_safety.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:share_plus/share_plus.dart';

part 'dashboard_export_provider.g.dart';

/// How a CSV export ended (DSH-2). Each has one fixed message; no server
/// text, file name or URL is ever shown or logged (P14).
enum CsvExportOutcome {
  /// Handed to the share sheet.
  shared,

  /// The share sheet was closed without sharing. Not an error.
  dismissed,

  /// Over 10,000 invoices: nothing was asked for or written.
  tooLarge,

  /// The server refused (403/404, audited).
  denied,

  /// The server needs the data reviewed or the export was incomplete (409).
  review,

  /// No connection or no answer in time.
  offline,

  /// The file failed the formula and shape check; it was not shared.
  unsafe,

  /// The server's row count is not the report's: the data moved.
  changed,

  /// Anything else.
  failed,

  /// The workspace or filters changed meanwhile: the answer was dropped.
  discarded,
}

/// The fixed message for [outcome], or `null` when nothing needs saying.
String? csvExportMessage(CsvExportOutcome outcome, {int? count}) =>
    switch (outcome) {
      CsvExportOutcome.shared => null,
      CsvExportOutcome.dismissed => null,
      CsvExportOutcome.discarded => null,
      CsvExportOutcome.tooLarge =>
        'This report has more than 10,000 invoices, the most one CSV can hold. '
            'Narrow the period or add filters, then export again. No file was '
            'made.',
      CsvExportOutcome.denied =>
        'You don’t have access to export this report. No file was made.',
      CsvExportOutcome.review =>
        'This report needs review before it can be exported. Try a narrower '
            'range.',
      CsvExportOutcome.offline =>
        'No connection. Check it and try again. No file was made.',
      CsvExportOutcome.unsafe =>
        'The export failed a safety check and was not shared.',
      CsvExportOutcome.changed =>
        'The invoices changed while exporting. Reload the report and export '
            'again.',
      CsvExportOutcome.failed => 'The export couldn’t be prepared. Try again.',
    };

/// The export button's state.
class DashboardExportState {
  const DashboardExportState({this.busy = false, this.outcome});

  final bool busy;

  /// How the last export ended, if one ran for these filters.
  final CsvExportOutcome? outcome;
}

/// Writes the file and opens the OS share sheet. Behind a provider so tests
/// use a fake (like `pdfPlatformProvider`).
class CsvSharePlatform {
  const CsvSharePlatform();

  /// Shares [file] as `text/csv` named [fileName]. False when the user
  /// closed the sheet without sharing.
  Future<bool> share(File file, String fileName, {Rect? origin}) async {
    final result = await SharePlus.instance.share(
      ShareParams(
        files: [XFile(file.path, mimeType: 'text/csv', name: fileName)],
        fileNameOverrides: [fileName],
        subject: fileName,
        sharePositionOrigin: origin,
      ),
    );
    return result.status != ShareResultStatus.dismissed;
  }
}

@Riverpod(keepAlive: true)
CsvSharePlatform csvSharePlatform(Ref ref) => const CsvSharePlatform();

/// Where an export is written for the moment it is shared: an `exports`
/// folder inside the workspace's cache directory (WSP-2), so a switch,
/// sign-out or access loss purges it with the workspace.
@riverpod
Future<Directory> Function(Workspace) csvExportDirectory(Ref ref) {
  final store = ref.watch(workspaceCacheStoreProvider);
  return (workspace) async {
    final pdf = await store.pdfDirectory(CacheContext.of(workspace));
    final dir = Directory('${pdf.path}/exports');
    await dir.create(recursive: true);
    return dir;
  };
}

/// The file name the app writes: rebuilt from the requested period, never
/// taken from server text. An ESP own-billing report (DSH-4) is named as
/// the server names it.
String csvExportFileName(ReportFilters filters) =>
    'invoice-report${filters.ownBillingOnly ? '-own-billing' : ''}-'
    '${filters.from.toIso()}-to-${filters.to.toIso()}.csv';

/// Runs one export: asks the server, checks the bytes, writes them to the
/// workspace's export folder, shares them and deletes the file again.
class CsvExporter {
  CsvExporter({
    required this.repository,
    required this.platform,
    required this.directory,
  });

  final DashboardRepository repository;
  final CsvSharePlatform platform;
  final Future<Directory> Function(Workspace) directory;

  Future<CsvExportOutcome> run({
    required Workspace workspace,
    required ReportFilters filters,
    required int expectedRows,
    required bool Function() stillCurrent,
    Rect? origin,
  }) async {
    // AC2: over the limit nothing is asked for, so no partial file can exist.
    if (expectedRows > csvExportLimit) return CsvExportOutcome.tooLarge;
    final CsvExport export;
    try {
      export = await repository.exportCsv(filters);
    } on DioException catch (error) {
      return _outcomeFor(error);
    } on MalformedCsvExport {
      return CsvExportOutcome.failed;
    }
    if (!stillCurrent()) return CsvExportOutcome.discarded;
    final fileName = csvExportFileName(filters);
    if (export.fileName != fileName) return CsvExportOutcome.failed;
    if (export.rowCount != expectedRows) return CsvExportOutcome.changed;
    final check = checkCsvExport(export.bytes, export.rowCount);
    switch (check.rejection) {
      case null:
        break;
      case CsvRejection.rowCount:
        return CsvExportOutcome.changed;
      case CsvRejection.unsafeCell:
        return CsvExportOutcome.unsafe;
      case CsvRejection.encoding:
      case CsvRejection.malformed:
        return CsvExportOutcome.unsafe;
    }

    File? file;
    try {
      final dir = await directory(workspace);
      // Anything left from an earlier, interrupted export goes first.
      await for (final stale in dir.list()) {
        if (stale is File) await stale.delete();
      }
      if (!stillCurrent()) return CsvExportOutcome.discarded;
      file = File('${dir.path}/$fileName');
      await file.writeAsBytes(export.bytes, flush: true);
      final shared = await platform.share(file, fileName, origin: origin);
      return shared ? CsvExportOutcome.shared : CsvExportOutcome.dismissed;
    } catch (_) {
      return CsvExportOutcome.failed;
    } finally {
      try {
        if (file != null && file.existsSync()) await file.delete();
      } catch (_) {}
    }
  }

  static CsvExportOutcome _outcomeFor(DioException error) {
    switch (error.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.connectionError:
        return CsvExportOutcome.offline;
      case DioExceptionType.badResponse:
        return switch (error.response?.statusCode) {
          400 => CsvExportOutcome.tooLarge,
          403 || 404 => CsvExportOutcome.denied,
          409 => CsvExportOutcome.review,
          _ => CsvExportOutcome.failed,
        };
      case DioExceptionType.cancel:
        return CsvExportOutcome.discarded;
      case DioExceptionType.badCertificate:
      case DioExceptionType.unknown:
        return CsvExportOutcome.failed;
    }
  }
}

@riverpod
CsvExporter csvExporter(Ref ref) => CsvExporter(
  repository: ref.watch(dashboardRepositoryProvider),
  platform: ref.watch(csvSharePlatformProvider),
  directory: ref.watch(csvExportDirectoryProvider),
);

/// The dashboard's CSV export (DSH-2). A new workspace or new filters start
/// it again from nothing; an answer for the old ones is dropped (P03).
@riverpod
class DashboardExport extends _$DashboardExport {
  @override
  DashboardExportState build() {
    ref.watch(currentWorkspaceProvider);
    ref.watch(dashboardFiltersProvider);
    _token = Object();
    return const DashboardExportState();
  }

  /// Changes on every rebuild, so an export started before it is dropped.
  Object _token = Object();

  /// Exports [report], which was loaded for [filters]. One at a time.
  Future<void> export(
    DashboardReport report,
    ReportFilters filters, {
    Rect? origin,
  }) async {
    if (state.busy) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    final exporter = ref.read(csvExporterProvider);
    final token = _token;
    bool current() => ref.mounted && identical(token, _token);
    state = const DashboardExportState(busy: true);
    final outcome = await exporter.run(
      workspace: workspace,
      filters: filters,
      expectedRows: report.totals.recordCount,
      stillCurrent: () =>
          current() && ref.read(currentWorkspaceProvider) == workspace,
      origin: origin,
    );
    if (!current()) return;
    state = DashboardExportState(outcome: outcome);
  }
}
