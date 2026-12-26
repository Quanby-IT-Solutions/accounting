import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/accounting_audit/data/accounting_audit.dart';
import 'package:mobile/features/accounting_audit/presentation/accounting_audit_filters.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

/// The clock of the printed time and the file names (tests move it).
final accountingAuditClockProvider = Provider<DateTime Function()>(
  (ref) => DateTime.now,
);

/// The three outputs, as on the web.
enum AccountingAuditOutput {
  csv('Export CSV', 'Preparing the CSV…'),
  print('Print', 'Preparing the report…'),
  pdf('Save as PDF', 'Preparing the report…');

  const AccountingAuditOutput(this.label, this.busyLabel);

  final String label;
  final String busyLabel;
}

class AccountingAuditOutputState {
  const AccountingAuditOutputState({this.busy, this.message});

  /// The output in preparation; the others wait.
  final AccountingAuditOutput? busy;

  /// Why the last one made nothing. Fixed words, never server text (P14).
  final String? message;
}

/// Prepares one output at a time. A new workspace starts again from nothing
/// and drops an answer for the old one (P03).
class AccountingAuditOutputs extends Notifier<AccountingAuditOutputState> {
  Object _token = Object();

  @override
  AccountingAuditOutputState build() {
    ref.watch(currentWorkspaceProvider);
    ref.watch(accountingAuditFiltersProvider);
    ref.watch(accountingAuditDateFilterProvider);
    _token = Object();
    return const AccountingAuditOutputState();
  }

  Future<void> run(AccountingAuditOutput output) async {
    if (state.busy != null) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    final range = ref.read(accountingAuditDateFilterProvider);
    if (!range.isValid) return;
    final token = _token;
    bool current() => ref.mounted && identical(token, _token);
    state = AccountingAuditOutputState(busy: output);
    String? message;
    try {
      message = output == AccountingAuditOutput.csv
          ? await _csv(workspace, range, current)
          : await _report(
              workspace,
              range,
              current,
              print: output == AccountingAuditOutput.print,
            );
    } catch (error) {
      message = _failure(error);
    }
    if (current()) state = AccountingAuditOutputState(message: message);
  }

  String _name() =>
      'audit-trail-'
      '${BusinessDate.todayInManila(ref.read(accountingAuditClockProvider)()).toIso()}';

  Future<String?> _csv(
    Workspace workspace,
    AccountingAuditDateRange range,
    bool Function() current,
  ) async {
    final directory = ref.read(csvExportDirectoryProvider);
    final platform = ref.read(csvSharePlatformProvider);
    final name = '${_name()}.csv';
    final export = await ref
        .read(filteredAccountingAuditRepositoryProvider)
        .exportCsv(
          workspace.branchId,
          dateFrom: range.dateFrom,
          dateTo: range.dateTo,
        );
    if (!current()) return null;
    final bytes = safeAuditCsv(export.content, export.recordCount);
    if (bytes == null) {
      return 'The export failed a safety check and was not shared.';
    }
    File? file;
    try {
      final dir = await directory(workspace);
      // Anything left from an earlier, interrupted export goes first.
      await for (final stale in dir.list()) {
        if (stale is File) await stale.delete();
      }
      if (!current()) return null;
      file = File('${dir.path}/$name');
      await file.writeAsBytes(bytes, flush: true);
      await platform.share(file, name);
      return null;
    } finally {
      try {
        if (file != null && file.existsSync()) await file.delete();
      } catch (_) {}
    }
  }

  Future<String?> _report(
    Workspace workspace,
    AccountingAuditDateRange range,
    bool Function() current, {
    required bool print,
  }) async {
    final repository = ref.read(filteredAccountingAuditRepositoryProvider);
    final platform = ref.read(pdfPlatformProvider);
    final now = ref.read(accountingAuditClockProvider)();
    final name = '${_name()}.pdf';
    final page = await repository.page(
      0,
      limit: auditPrintLimit,
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
    );
    if (!current()) return null;
    if (page.rows.isEmpty) return 'There are no entries to print.';
    final bytes = await accountingAuditPdf(
      page: page,
      companyName: workspace.companyName,
      scope: workspace.branchId == null ? 'All branches' : workspace.branchName,
      generatedAt: now,
    );
    if (!current()) return null;
    // Recorded first, as on the web: no record, no report.
    await repository.recordOutput(
      print: print,
      recordCount: page.rows.length,
      branchId: workspace.branchId,
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
    );
    if (!current()) return null;
    print
        ? await platform.print(bytes, name)
        : await platform.share(bytes, name);
    return null;
  }

  static String _failure(Object error) {
    if (error is DioException) {
      if (error.error is WritesPaused) {
        return 'Access is being checked again. Try again in a moment.';
      }
      switch (error.type) {
        case DioExceptionType.connectionTimeout:
        case DioExceptionType.sendTimeout:
        case DioExceptionType.receiveTimeout:
        case DioExceptionType.connectionError:
          return 'No connection. Check it and try again. No file was made.';
        case DioExceptionType.badResponse:
          if (error.response?.statusCode == 403) {
            return 'You don’t have access to export the accounting audit '
                'trail. No file was made.';
          }
        default:
      }
    }
    return 'The export couldn’t be prepared. Try again.';
  }
}

final accountingAuditOutputsProvider =
    NotifierProvider.autoDispose<
      AccountingAuditOutputs,
      AccountingAuditOutputState
    >(AccountingAuditOutputs.new);

/// "500 of 1,204", or "2,000 of more than 2,000".
String auditCountText(int shown, AccountingAuditPage page) => page.truncated
    ? '$shown of more than ${page.total}'
    : '$shown of ${page.total}';

/// A printed cell can't cross a page, so a very long text is cut and says so.
String _cell(String text) =>
    text.length > 400 ? '${text.substring(0, 400)}… (cut)' : text;

/// The web's printed report ("System Audit Trail Evidence"): A4 landscape,
/// the same five columns, built on the phone from one server page.
Future<Uint8List> accountingAuditPdf({
  required AccountingAuditPage page,
  required String companyName,
  required String scope,
  required DateTime generatedAt,
}) async {
  // The app's own typeface: the PDF default has no "—", "•" or "₱".
  final regular = pw.Font.ttf(
    await rootBundle.load('assets/fonts/Inter-Regular.ttf'),
  );
  final bold = pw.Font.ttf(
    await rootBundle.load('assets/fonts/Inter-Bold.ttf'),
  );
  final doc = pw.Document(
    title: 'System Audit Trail Evidence',
    theme: pw.ThemeData.withFont(base: regular, bold: bold),
  );
  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4.landscape,
      margin: const pw.EdgeInsets.all(28),
      maxPages: 500,
      footer: (context) => pw.Align(
        alignment: pw.Alignment.centerRight,
        child: pw.Text(
          'Page ${context.pageNumber} of ${context.pagesCount}',
          style: const pw.TextStyle(fontSize: 7),
        ),
      ),
      build: (context) => [
        pw.Text(
          'System Audit Trail Evidence',
          style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold),
        ),
        pw.Text(
          '$companyName · $scope',
          style: const pw.TextStyle(fontSize: 9),
        ),
        pw.Text(
          'Timezone: Asia/Manila · Generated: '
          '${formatManilaInstant(generatedAt)} · '
          'Records: ${auditCountText(page.rows.length, page)}',
          style: const pw.TextStyle(fontSize: 9),
        ),
        if (page.truncated || page.rows.length < page.total)
          pw.Text(
            'The latest entries only. The CSV export holds up to '
            '$auditExportLimit.',
            style: const pw.TextStyle(fontSize: 9),
          ),
        pw.SizedBox(height: 8),
        pw.TableHelper.fromTextArray(
          headers: const [
            'Date/time',
            'User',
            'Module',
            'Action',
            'Activity/reference',
          ],
          data: [
            for (final row in page.rows)
              [
                formatManilaInstant(row.createdAt),
                _cell(row.user),
                row.module,
                row.action,
                _cell(
                  [
                    row.activity,
                    if (row.reference != null) row.reference!,
                  ].join(' · '),
                ),
              ],
          ],
          columnWidths: const {
            0: pw.FlexColumnWidth(2),
            1: pw.FlexColumnWidth(2),
            2: pw.FlexColumnWidth(1.6),
            3: pw.FlexColumnWidth(1.1),
            4: pw.FlexColumnWidth(5),
          },
          cellAlignment: pw.Alignment.topLeft,
          cellStyle: const pw.TextStyle(fontSize: 8),
          headerStyle: pw.TextStyle(
            fontSize: 8,
            fontWeight: pw.FontWeight.bold,
          ),
        ),
      ],
    ),
  );
  return doc.save();
}
