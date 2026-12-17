import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:printing/printing.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_documents_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

Future<void> _requireRegister(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null || access == null) throw const RegisterNotGranted();
  if (!access.can(Capability.invoiceRegisterView)) {
    throw const RegisterNotGranted();
  }
}

/// The invoice's saved facts, loaded fresh for the current workspace (AC1).
///
/// Owner, 2026-12-17: with no connection, the copy kept in the encrypted
/// workspace cache is shown and says when it was saved. Each invoice opened is
/// kept, and the register's saved page already holds its rows in full. Never
/// after the server refused: a 403 or 404 replaces the kept copy with that
/// refusal, which also hides an older register row.
@Riverpod(retry: _noRetry)
Future<InvoiceDetail> invoiceDetail(Ref ref, int id) async {
  await _requireRegister(ref);
  final workspace = ref.read(currentWorkspaceProvider)!;
  final context = CacheContext.of(workspace);
  final key = 'invoice-detail/$id';
  final Object? json;
  try {
    json = await ref.read(invoiceDocumentsRepositoryProvider).invoiceJson(id);
  } on DioException catch (error) {
    final status = error.response?.statusCode;
    if (status == 403 || status == 404) {
      try {
        // Replaces the kept copy, and outranks the older register row.
        if (ref.mounted) {
          await ref.read(workspaceCacheStoreProvider).write(context, key, {
            'savedAt': DateTime.now().toUtc().toIso8601String(),
            'refused': true,
          });
        }
      } catch (_) {}
      rethrow;
    }
    if (viewStateForError(error) != ViewState.offline || !ref.mounted) rethrow;
    final kept = await _keptInvoice(ref, context, key, id);
    if (kept == null) rethrow;
    return kept;
  }
  final invoice = parseInvoiceDetail(json);
  try {
    if (ref.mounted) {
      await ref.read(workspaceCacheStoreProvider).write(context, key, {
        'savedAt': DateTime.now().toUtc().toIso8601String(),
        'row': json,
      });
    }
  } catch (_) {
    // A cache is a convenience; failing to keep a copy changes nothing.
  }
  return invoice;
}

/// The newest copy of invoice [id] on this phone: the one kept when it was
/// opened, or its row in a saved register page.
Future<InvoiceDetail?> _keptInvoice(
  Ref ref,
  CacheContext context,
  String key,
  int id,
) async {
  final store = ref.read(workspaceCacheStoreProvider);
  final pages = {
    const RegisterFilters().cacheKey,
    ref.read(invoiceRegisterFiltersProvider).cacheKey,
  };
  InvoiceDetail? newest;
  DateTime? refusedAt;
  for (final resource in [key, ...pages]) {
    try {
      final saved = await store.read(context, resource);
      if (saved is! Map) continue;
      final savedAt = DateTime.tryParse('${saved['savedAt']}');
      if (saved['refused'] == true) {
        refusedAt = savedAt;
        continue;
      }
      final rows = resource == key ? [saved['row']] : saved['rows'];
      if (savedAt == null || rows is! List) continue;
      for (final row in rows) {
        if (row is! Map || row['id'] != id) continue;
        if (refusedAt != null && !savedAt.isAfter(refusedAt)) continue;
        if (newest == null || savedAt.isAfter(newest.savedAt!)) {
          newest = parseInvoiceDetail(row, savedAt: savedAt);
        }
      }
    } catch (_) {
      // An unreadable copy is no copy.
    }
  }
  return newest;
}

/// Its saved PDF versions, newest first as the server sends them. The screen
/// shows only the one [selectInvoicePdf] picks (RON-420).
@Riverpod(retry: _noRetry)
Future<List<SavedDocument>> invoiceDocuments(Ref ref, int invoiceId) async {
  await _requireRegister(ref);
  return ref.read(invoiceDocumentsRepositoryProvider).documents(invoiceId);
}

/// A saved version's exact bytes (AC2, RF-4).
///
/// Always asked of the server first. A copy is kept in this workspace's PDF
/// directory (WSP-2), purged with the workspace. If the server refuses (403 or
/// 404) the kept copy is deleted and the denied state shows: nothing is ever
/// shown in place of a refused document, and nothing is rendered locally
/// (AC4). Only when the server cannot be reached is the kept copy shown,
/// marked as such.
@Riverpod(retry: _noRetry)
Future<PdfBytes> savedPdf(Ref ref, String documentId) async {
  await _requireRegister(ref);
  final workspace = ref.read(currentWorkspaceProvider)!;
  final file = await _cachedFile(ref, workspace, documentId);
  try {
    final bytes = await ref
        .read(invoiceDocumentsRepositoryProvider)
        .content(documentId);
    try {
      await file?.writeAsBytes(bytes, flush: true);
    } catch (_) {
      // A cache is a convenience; failing to keep a copy changes nothing.
    }
    return PdfBytes(bytes);
  } on DioException catch (error) {
    final failure = documentReadFailureOf(error);
    if (failure == DocumentReadFailure.denied) {
      try {
        if (file != null && file.existsSync()) await file.delete();
      } catch (_) {}
      rethrow;
    }
    final offline =
        error.type == DioExceptionType.connectionError ||
        error.type == DioExceptionType.connectionTimeout ||
        error.type == DioExceptionType.receiveTimeout ||
        error.type == DioExceptionType.sendTimeout;
    if (offline && file != null && file.existsSync()) {
      return PdfBytes(await file.readAsBytes(), fromCache: true);
    }
    rethrow;
  }
}

Future<File?> _cachedFile(
  Ref ref,
  Workspace workspace,
  String documentId,
) async {
  try {
    final directory = await ref
        .read(workspaceCacheStoreProvider)
        .pdfDirectory(CacheContext.of(workspace));
    return File('${directory.path}/$documentId.pdf');
  } catch (_) {
    return null;
  }
}

/// A draft's preview, rendered by the server and watermarked "DRAFT - NOT
/// ISSUED" (AC5). Never cached: it is not an issued document.
@Riverpod(retry: _noRetry)
Future<Uint8List> draftPdf(Ref ref, int invoiceId) async {
  await _requireRegister(ref);
  return ref.read(invoiceDocumentsRepositoryProvider).draftPreview(invoiceId);
}

/// One rendered page of a PDF.
class PdfPageImage {
  const PdfPageImage(this.image, {required this.width, required this.height});

  final ui.Image image;
  final int width;
  final int height;
}

/// What the viewer needs from the platform: render every page, share (which
/// also saves to files) and print. Behind a provider so tests use a fake.
class PdfPlatform {
  const PdfPlatform();

  /// Every page of [bytes], in order, at a readable resolution.
  Stream<PdfPageImage> pages(Uint8List bytes) async* {
    await for (final page in Printing.raster(bytes, dpi: 144)) {
      yield PdfPageImage(
        await page.toImage(),
        width: page.width,
        height: page.height,
      );
    }
  }

  Future<void> share(Uint8List bytes, String filename) =>
      Printing.sharePdf(bytes: bytes, filename: filename);

  Future<void> print(Uint8List bytes, String name) =>
      Printing.layoutPdf(onLayout: (_) async => bytes, name: name);
}

@Riverpod(keepAlive: true)
PdfPlatform pdfPlatform(Ref ref) => const PdfPlatform();
