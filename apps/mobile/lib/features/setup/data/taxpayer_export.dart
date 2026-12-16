import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' show Rect;

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/invoices/presentation/providers/data_download_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';

/// The company's taxpayer data export (SET-17): the web's Taxpayer Data
/// Export page (`apps/web/features/taxpayer-export/`) over the same server
/// route (`POST /taxpayer-export`). Read online, checked against the
/// server's SHA-256, written to the workspace's export folder, shared and
/// deleted.
enum TaxpayerExportMode {
  /// Invoice records and document metadata (`?mode=records`).
  records(
    label: 'Download invoice records (JSON)',
    busyLabel: 'Preparing records…',
    prefix: 'taxpayer-records',
    done: 'Invoice records JSON downloaded and verified.',
  ),

  /// The records with every archived PDF (no `mode`).
  archive(
    label: 'Download with archived PDFs',
    busyLabel: 'Preparing archive…',
    prefix: 'taxpayer-export',
    done: 'Taxpayer export with archived PDFs downloaded and verified.',
  );

  const TaxpayerExportMode({
    required this.label,
    required this.busyLabel,
    required this.prefix,
    required this.done,
  });

  final String label;
  final String busyLabel;

  /// The start of the file name the app builds.
  final String prefix;

  /// The web's message once the file is verified and handed over.
  final String done;

  Map<String, String> get query => this == records ? {'mode': 'records'} : {};
}

/// How one export ended. Each has one fixed message; no server text, file
/// name or URL is ever shown or logged (P14).
enum TaxpayerExportOutcome {
  shared,
  dismissed,

  /// The server refused (403): not a company administrator in All branches.
  denied,

  /// Another export is running, or an archived PDF is missing or failed
  /// its check (409).
  incomplete,

  /// The export could not be completed and audited (503).
  unavailable,

  /// No connection or no answer in time.
  offline,

  /// Access is being checked again after the app came back (WSP-4).
  paused,

  /// Not a live export attachment, or not the records-only export asked for.
  unsafe,

  /// The bytes do not match the server's SHA-256.
  checksum,

  failed,

  /// The workspace changed meanwhile: the answer was dropped (P03).
  discarded,
}

/// The fixed message for [outcome] of [mode], or null.
String? taxpayerExportMessage(
  TaxpayerExportMode mode,
  TaxpayerExportOutcome outcome,
) => switch (outcome) {
  TaxpayerExportOutcome.shared => mode.done,
  TaxpayerExportOutcome.dismissed || TaxpayerExportOutcome.discarded => null,
  TaxpayerExportOutcome.denied =>
    'A company administrator must select the All branches workspace to '
        'export taxpayer data. No file was made.',
  // 409 is either another export still being prepared or an incomplete
  // archive; the app reads no server text, so it names both.
  TaxpayerExportOutcome.incomplete =>
    'The export couldn’t be prepared: another export may still be running, '
        'or an archived PDF is missing, awaiting rendering, or failed its '
        'integrity check. Try again later, or download the invoice records '
        'only. No file was made.',
  TaxpayerExportOutcome.unavailable =>
    'The taxpayer export could not be completed and saved in the audit '
        'trail. Retry or contact support.',
  TaxpayerExportOutcome.offline =>
    'No connection. Check it and try again. No file was made.',
  TaxpayerExportOutcome.paused =>
    'Access is being checked again. Try again in a moment.',
  TaxpayerExportOutcome.unsafe =>
    'The server did not return a live export attachment. Nothing was shared.',
  TaxpayerExportOutcome.checksum =>
    'The downloaded bytes failed the export checksum. Try again.',
  TaxpayerExportOutcome.failed => 'The export couldn’t be prepared. Try again.',
};

/// The file name the app writes, never taken from a server header:
/// `<prefix>-<Manila date>.json`.
String taxpayerExportFileName(TaxpayerExportMode mode, DateTime now) =>
    '${mode.prefix}-${BusinessDate.todayInManila(now).toIso()}.json';

/// The web's attachment check (`download-export.ts`): a JSON attachment
/// with a plain file name, not the service worker's offline data, and for
/// records the records-only mode header.
bool isLiveExportAttachment(Headers headers, TaxpayerExportMode mode) {
  final disposition = headers.value('content-disposition') ?? '';
  final named = RegExp(
    r'filename="?([a-zA-Z0-9_-]+\.json)"?',
    caseSensitive: false,
  ).hasMatch(disposition);
  final type = (headers.value(Headers.contentTypeHeader) ?? '').toLowerCase();
  if (!named ||
      !type.startsWith('application/json') ||
      headers.value('x-qacctg-offline-data') == '1') {
    return false;
  }
  return mode != TaxpayerExportMode.records ||
      headers.value('x-export-mode') == 'records';
}

/// The lower-case hex SHA-256 of [bytes].
String sha256Hex(List<int> bytes) => sha256.convert(bytes).toString();

/// One export's result: how it ended, and the verified SHA-256 when shared.
class TaxpayerExportResult {
  const TaxpayerExportResult(this.outcome, {this.sha256});

  final TaxpayerExportOutcome outcome;
  final String? sha256;
}

/// Runs one export: asks the server once, checks the attachment and its
/// SHA-256 exactly as the web does, writes it to the workspace's export
/// folder, shares it and deletes the file. An export, not a change: sent
/// without an `Idempotency-Key`, never resent.
class TaxpayerExporter {
  TaxpayerExporter({
    required this.dio,
    required this.platform,
    required this.directory,
    DateTime Function()? clock,
  }) : _clock = clock ?? DateTime.now;

  final Dio dio;
  final JsonSharePlatform platform;
  final Future<Directory> Function(Workspace) directory;
  final DateTime Function() _clock;

  Future<TaxpayerExportResult> run({
    required Workspace workspace,
    required TaxpayerExportMode mode,
    required bool Function() stillCurrent,
    Rect? origin,
  }) async {
    final Response<List<int>> response;
    try {
      response = await dio.post<List<int>>(
        ApiConstants.taxpayerExport,
        queryParameters: mode.query,
        options: Options(
          responseType: ResponseType.bytes,
          headers: {'Cache-Control': 'no-store', 'Accept': 'application/json'},
          // The archive carries every PDF; the server needs its time.
          receiveTimeout: const Duration(minutes: 5),
        ),
      );
    } on DioException catch (error) {
      return TaxpayerExportResult(_outcomeFor(error));
    }
    if (!stillCurrent()) {
      return const TaxpayerExportResult(TaxpayerExportOutcome.discarded);
    }
    final data = response.data;
    if (data == null || !isLiveExportAttachment(response.headers, mode)) {
      return const TaxpayerExportResult(TaxpayerExportOutcome.unsafe);
    }
    final bytes = data is Uint8List ? data : Uint8List.fromList(data);
    final digest = sha256Hex(bytes);
    if (digest != response.headers.value('x-export-sha256')) {
      return const TaxpayerExportResult(TaxpayerExportOutcome.checksum);
    }
    final fileName = taxpayerExportFileName(mode, _clock());
    File? file;
    try {
      final dir = await directory(workspace);
      // Anything left from an earlier, interrupted download goes first.
      await for (final stale in dir.list()) {
        if (stale is File) await stale.delete();
      }
      if (!stillCurrent()) {
        return const TaxpayerExportResult(TaxpayerExportOutcome.discarded);
      }
      file = File('${dir.path}/$fileName');
      await file.writeAsBytes(bytes, flush: true);
      final shared = await platform.share(file, fileName, origin: origin);
      return shared
          ? TaxpayerExportResult(TaxpayerExportOutcome.shared, sha256: digest)
          : const TaxpayerExportResult(TaxpayerExportOutcome.dismissed);
    } catch (_) {
      return const TaxpayerExportResult(TaxpayerExportOutcome.failed);
    } finally {
      try {
        if (file != null && file.existsSync()) await file.delete();
      } catch (_) {}
    }
  }

  static TaxpayerExportOutcome _outcomeFor(DioException error) {
    if (error.error is WritesPaused) return TaxpayerExportOutcome.paused;
    switch (error.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.connectionError:
        return TaxpayerExportOutcome.offline;
      case DioExceptionType.badResponse:
        return switch (error.response?.statusCode) {
          403 || 404 => TaxpayerExportOutcome.denied,
          409 => TaxpayerExportOutcome.incomplete,
          503 => TaxpayerExportOutcome.unavailable,
          _ => TaxpayerExportOutcome.failed,
        };
      case DioExceptionType.cancel:
        return TaxpayerExportOutcome.discarded;
      case DioExceptionType.badCertificate:
      case DioExceptionType.unknown:
        return TaxpayerExportOutcome.failed;
    }
  }
}
