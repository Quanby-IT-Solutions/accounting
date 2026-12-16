import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' show Rect;

import 'package:dio/dio.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/data/invoice_data_download.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:share_plus/share_plus.dart';

part 'data_download_provider.g.dart';

/// Opens the OS share sheet for a JSON file. Behind a provider so tests use
/// a fake (like `csvSharePlatformProvider`).
class JsonSharePlatform {
  const JsonSharePlatform();

  /// Shares [file] as `application/json` named [fileName]. False when the
  /// user closed the sheet without sharing.
  Future<bool> share(File file, String fileName, {Rect? origin}) async {
    final result = await SharePlus.instance.share(
      ShareParams(
        files: [XFile(file.path, mimeType: 'application/json', name: fileName)],
        fileNameOverrides: [fileName],
        subject: fileName,
        sharePositionOrigin: origin,
      ),
    );
    return result.status != ShareResultStatus.dismissed;
  }
}

@Riverpod(keepAlive: true)
JsonSharePlatform jsonSharePlatform(Ref ref) => const JsonSharePlatform();

/// One data file to download: which export, for which record, and the
/// number its file is named after.
class DataDownloadRequest {
  const DataDownloadRequest({
    required this.kind,
    required this.id,
    required this.number,
  });

  final DataDownloadKind kind;

  /// The invoice ID, or the credit memo ID for [DataDownloadKind.creditMemoJson].
  final int id;

  /// The invoice or credit memo number, for the file name only.
  final String number;
}

/// Runs one download (INV-15, CRD-7): asks the server, checks the answer is
/// UTF-8 JSON, writes it to the workspace's export folder, shares it and
/// deletes the file again. Never resent: one request per tap.
class DataDownloader {
  DataDownloader({
    required this.dio,
    required this.platform,
    required this.directory,
  });

  final Dio dio;
  final JsonSharePlatform platform;
  final Future<Directory> Function(Workspace) directory;

  Future<DataDownloadOutcome> run({
    required Workspace workspace,
    required DataDownloadRequest request,
    required bool Function() stillCurrent,
    Rect? origin,
  }) async {
    final kind = request.kind;
    final Response<List<int>> response;
    try {
      // The audit history is a POST but not a change: it carries no
      // `Idempotency-Key`, so no receipt keeps the export, and it is never
      // resent (apps/mobile/docs/write-operations.md).
      final options = Options(
        responseType: ResponseType.bytes,
        headers: {'Cache-Control': 'no-store', 'Accept': 'application/json'},
        receiveTimeout: const Duration(seconds: 60),
      );
      response = kind.post
          ? await dio.post<List<int>>(kind.url(request.id), options: options)
          : await dio.get<List<int>>(kind.url(request.id), options: options);
    } on DioException catch (error) {
      return _outcomeFor(error);
    }
    if (!stillCurrent()) return DataDownloadOutcome.discarded;
    final type = response.headers.value(Headers.contentTypeHeader) ?? '';
    final data = response.data;
    if (!type.toLowerCase().startsWith('application/json') || data == null) {
      return DataDownloadOutcome.unsafe;
    }
    final bytes = data is Uint8List ? data : Uint8List.fromList(data);
    if (!isJsonObject(bytes)) return DataDownloadOutcome.unsafe;

    final fileName = dataDownloadFileName(kind, request.number, request.id);
    File? file;
    try {
      final dir = await directory(workspace);
      // Anything left from an earlier, interrupted download goes first.
      await for (final stale in dir.list()) {
        if (stale is File) await stale.delete();
      }
      if (!stillCurrent()) return DataDownloadOutcome.discarded;
      file = File('${dir.path}/$fileName');
      await file.writeAsBytes(bytes, flush: true);
      final shared = await platform.share(file, fileName, origin: origin);
      return shared
          ? DataDownloadOutcome.shared
          : DataDownloadOutcome.dismissed;
    } catch (_) {
      return DataDownloadOutcome.failed;
    } finally {
      try {
        if (file != null && file.existsSync()) await file.delete();
      } catch (_) {}
    }
  }

  static DataDownloadOutcome _outcomeFor(DioException error) {
    if (error.error is WritesPaused) return DataDownloadOutcome.paused;
    switch (error.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.connectionError:
        return DataDownloadOutcome.offline;
      case DioExceptionType.badResponse:
        return switch (error.response?.statusCode) {
          403 || 404 => DataDownloadOutcome.denied,
          409 => DataDownloadOutcome.review,
          _ => DataDownloadOutcome.failed,
        };
      case DioExceptionType.cancel:
        return DataDownloadOutcome.discarded;
      case DioExceptionType.badCertificate:
      case DioExceptionType.unknown:
        return DataDownloadOutcome.failed;
    }
  }
}

@riverpod
DataDownloader dataDownloader(Ref ref) => DataDownloader(
  dio: ref.watch(dioProvider),
  platform: ref.watch(jsonSharePlatformProvider),
  directory: ref.watch(csvExportDirectoryProvider),
);

/// The data downloads of one record's screen.
class DataDownloadState {
  const DataDownloadState({this.busy, this.last, this.outcome});

  /// The download in flight; every other one waits.
  final DataDownloadKind? busy;

  /// The last download that ended, and how.
  final DataDownloadKind? last;
  final DataDownloadOutcome? outcome;

  /// The fixed message for the last outcome, if it needs one.
  String? get message => last == null || outcome == null
      ? null
      : dataDownloadMessage(last!, outcome!);
}

/// One record's data downloads (INV-15, CRD-7), keyed by the record
/// (`invoice-<id>`, `memo-<id>`). A new workspace starts it again from
/// nothing; an answer for the old one is dropped (P03).
@riverpod
class DataDownloads extends _$DataDownloads {
  @override
  DataDownloadState build(String record) {
    ref.watch(currentWorkspaceProvider);
    _token = Object();
    return const DataDownloadState();
  }

  /// Changes on every rebuild, so a download started before it is dropped.
  Object _token = Object();

  /// Downloads [request]. One at a time per record.
  Future<void> download(DataDownloadRequest request, {Rect? origin}) async {
    if (state.busy != null) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    final downloader = ref.read(dataDownloaderProvider);
    final token = _token;
    bool current() => ref.mounted && identical(token, _token);
    state = DataDownloadState(busy: request.kind);
    final outcome = await downloader.run(
      workspace: workspace,
      request: request,
      stillCurrent: () =>
          current() && ref.read(currentWorkspaceProvider) == workspace,
      origin: origin,
    );
    if (!current()) return;
    state = DataDownloadState(last: request.kind, outcome: outcome);
  }
}
