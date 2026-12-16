import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/features/setup/data/pos_terminals.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// RON-335: the web's saved workspace (`offline-shell.ts`): read-only copies of
/// the records an invoice seller needs, kept encrypted on the phone for one
/// user, company and branch (P03), to browse and search with no connection.
/// Nothing here is ever a source for a write, a total or a filed return.

/// One saved view: its name, what it reads and the grants that allow it (any
/// one of them, as the web's `allowed`).
class SavedDataset {
  const SavedDataset(
    this.id,
    this.label,
    this.grants,
    this.requests, {
    this.monthly = false,
  });

  final String id;
  final String label;
  final List<String> grants;

  /// The `GET`s of this view, for the company on screen and today in Manila.
  final List<SavedRequest> Function(Workspace workspace, BusinessDate today)
  requests;

  /// Saved for the month to date, as the web's pages open.
  final bool monthly;

  String get resource => 'saved.$id';

  bool allowedFor(Access access) => grants.any(access.grant);
}

class SavedRequest {
  const SavedRequest(this.path, [this.query = const {}]);

  /// Under the versioned API.
  final String path;
  final Map<String, String> query;
}

const _invoiceGrants = [
  GrantRoutes.salesInvoice,
  '/accounting/sales-invoice-official-receipt',
];

const _documentTypes = [
  'sales_invoice',
  'service_invoice',
  'commercial_invoice',
];

const _templateTypes = [
  'vat_invoice',
  'non_vat_invoice',
  'non_vat_mixed_invoice',
];

/// The invoice list is kept in register pages, newest first.
const savedInvoicePageSize = 100;
const savedInvoicePages = 5;

Map<String, String> _monthToDate(BusinessDate today) => {
  'from': today.startOfMonth.toIso(),
  'to': today.toIso(),
};

/// The web's `refresh()` list and the downtime views it keeps once visited,
/// on the endpoints the app reads.
final savedDatasets = <SavedDataset>[
  SavedDataset(
    'invoices',
    'Sales Invoices',
    _invoiceGrants,
    (_, _) => const [SavedRequest('/sales-invoice-official-receipt/invoices')],
  ),
  SavedDataset(
    'customers',
    'Customers',
    const [GrantRoutes.customers, ..._invoiceGrants],
    (_, _) => const [SavedRequest('/workspace-data/customers')],
  ),
  SavedDataset(
    'products',
    'Products and Services',
    const [GrantRoutes.productsServices, ..._invoiceGrants],
    (_, _) => const [SavedRequest('/workspace-data/products-services')],
  ),
  SavedDataset(
    'branches',
    'Branches',
    _invoiceGrants,
    (_, _) => const [SavedRequest('/workspace-data/branches')],
  ),
  SavedDataset(
    'terminals',
    'POS Terminals',
    _invoiceGrants,
    (_, _) => const [SavedRequest(posTerminalsReadPath)],
  ),
  SavedDataset(
    'numbering',
    'Invoice numbering',
    _invoiceGrants,
    (_, _) => [
      const SavedRequest('/einvoice/branch-series'),
      for (final type in _documentTypes)
        SavedRequest('/workspace-data/resolve-document-series', {
          'documentType': type,
        }),
    ],
  ),
  SavedDataset(
    'setup',
    'Invoice setup',
    _invoiceGrants,
    (workspace, _) => [
      const SavedRequest('/workspace-data/issuing-scope'),
      const SavedRequest('/setup/module-records', {
        'module': 'company-profile',
      }),
      for (final type in _templateTypes)
        SavedRequest(
          '/sales-invoice-official-receipt/receipt-template/'
          '${Uri.encodeComponent(workspace.companyId)}',
          {'templateType': type},
        ),
    ],
  ),
  // The three below follow the server's grant rules, as their live screens
  // (OFF-5, OFF-6, OFF-7). Blocks are read only; nothing reserves one.
  SavedDataset(
    'manual-invoices',
    'Manual Invoices',
    const [GrantRoutes.manualInvoices, GrantRoutes.salesInvoice],
    (_, today) => [
      SavedRequest('/einvoice/manual-invoices', _monthToDate(today)),
    ],
    monthly: true,
  ),
  SavedDataset(
    'offline-blocks',
    'Offline number blocks',
    const [GrantRoutes.salesInvoice],
    (_, _) => const [SavedRequest('/einvoice/offline-blocks')],
  ),
  SavedDataset(
    'downtime-report',
    'Downtime report and paper records',
    const [
      GrantRoutes.downtimeReport,
      GrantRoutes.salesInvoice,
      GrantRoutes.manualInvoices,
    ],
    (_, today) => [
      SavedRequest('/einvoice/downtime-invoices', _monthToDate(today)),
    ],
    monthly: true,
  ),
];

/// One saved copy as it is read back.
class SavedCopy {
  const SavedCopy({
    required this.dataset,
    required this.savedAt,
    required this.data,
  });

  final SavedDataset dataset;
  final DateTime savedAt;
  final Object? data;
}

/// The rows of a saved answer, as the web's `records` finds them.
List<Map<String, Object?>> savedRows(Object? data) {
  Map<String, Object?>? object(Object? value) =>
      value is Map ? value.map((k, v) => MapEntry('$k', v)) : null;
  if (data is List) return [for (final row in data) ?object(row)];
  final record = object(data);
  if (record == null) return const [];
  // `rows`: the downtime report.
  for (final key in const [
    'records',
    'items',
    'results',
    'data',
    'json',
    'rows',
  ]) {
    final nested = record[key];
    if (nested is List) return savedRows(nested);
    if (nested is Map) {
      final found = savedRows(nested);
      if (found.isNotEmpty) return found;
    }
  }
  return [record];
}

/// The rows of every answer in a copy.
List<Map<String, Object?>> rowsOfCopy(SavedCopy copy) {
  final data = copy.data;
  if (data is! List) return const [];
  return [for (final part in data) ...savedRows(part)];
}

/// The server's totals of a saved downtime report, or `null`.
Map<String, Object?>? savedTotals(SavedCopy copy) {
  final data = copy.data;
  if (data is! List) return null;
  for (final part in data) {
    if (part is Map && part['totals'] is Map) {
      return (part['totals'] as Map).map((k, v) => MapEntry('$k', v));
    }
  }
  return null;
}

/// The keys the web's table puts first.
const _preferredColumns = [
  'referenceNo',
  'formNumber',
  'name',
  'description',
  'status',
  'transactionDate',
  'period',
  'totalAmountDue',
  'balanceDue',
];

/// The web's table columns: the preferred keys, then the others, of those
/// holding a single value in some row; seven at most.
List<String> savedColumns(List<Map<String, Object?>> rows) {
  final scalar = <String>{
    for (final row in rows)
      for (final MapEntry(:key, :value) in row.entries)
        if (value != null && value is! Map && value is! List) key,
  };
  return [
    ..._preferredColumns.where(scalar.contains),
    ...scalar.where((k) => !_preferredColumns.contains(k)),
  ].take(7).toList();
}

/// The web's `labelText`: `totalAmountDue` → `Total Amount Due`.
String savedLabel(String key) {
  final words = key
      .replaceAllMapped(RegExp('([a-z])([A-Z])'), (m) => '${m[1]} ${m[2]}')
      .replaceAll(RegExp('[_-]'), ' ');
  return words.isEmpty ? words : words[0].toUpperCase() + words.substring(1);
}

final _moneyKey = RegExp(
  'amount|total|balance|price|vat|exempt|zerorated|gross|net|discount|due|'
  'paid|payable|limit|sales',
  caseSensitive: false,
);
final _notMoneyKey = RegExp(
  r'(id|no|number|date|rate|count|percent|type|status|code|days|registered)$',
  caseSensitive: false,
);
final _instant = RegExp(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}');

/// Longer text (an image kept as text) is cut; the download has all of it.
const _longestValue = 300;

/// One saved value as it is read: amounts digit for digit (P05), dates as
/// business dates and instants in Manila time (P06).
String savedValue(String key, Object? value) {
  if (value == null) return '—';
  if (value is bool) return value ? 'Yes' : 'No';
  final text = '$value'.trim();
  if (text.isEmpty) return '—';
  if (_moneyKey.hasMatch(key) &&
      !_notMoneyKey.hasMatch(key) &&
      isDecimalString(text)) {
    return formatMoney(text);
  }
  if (value is! String) return text;
  final day = BusinessDate.tryParse(text);
  if (day != null) return day.label;
  if (_instant.hasMatch(text)) {
    final at = DateTime.tryParse(text);
    if (at != null) return formatManilaInstant(at);
  }
  return text.length > _longestValue
      ? '${text.substring(0, _longestValue)}…'
      : text;
}

/// The web's size limit for one saved answer.
const savedAnswerLimit = 3000000;

class SavedRecords {
  SavedRecords(this._cache, this._dio, {DateTime Function()? clock})
    : _clock = clock ?? DateTime.now;

  final WorkspaceCacheStore _cache;
  final Dio _dio;
  final DateTime Function() _clock;

  /// The copies of exactly [context] this account may still see.
  Future<List<SavedCopy>> list(CacheContext context, Access access) async {
    final copies = <SavedCopy>[];
    for (final dataset in savedDatasets) {
      if (!dataset.allowedFor(access)) continue;
      final kept = await _cache.read(context, dataset.resource);
      if (kept is! Map) continue;
      final at = DateTime.tryParse('${kept['savedAt']}');
      if (at == null) continue;
      copies.add(SavedCopy(dataset: dataset, savedAt: at, data: kept['data']));
    }
    return copies;
  }

  /// Reads every allowed view from the server and saves it. Returns how many
  /// reads failed. A refused view (401, 403) loses its copy; with no answer
  /// the older copies stay, with their older times.
  Future<int> refresh(Workspace workspace, Access access) async {
    final context = CacheContext.of(workspace);
    final today = BusinessDate.todayInManila(_clock());
    var unavailable = 0;
    for (final dataset in savedDatasets) {
      if (!dataset.allowedFor(access)) continue;
      final reads = dataset.id == 'invoices'
          ? [_invoices]
          : [
              for (final request in dataset.requests(workspace, today))
                () => _get(request),
            ];
      final answers = <Object?>[];
      var refused = false;
      for (final read in reads) {
        try {
          answers.add(await read());
        } on DioException catch (error) {
          unavailable++;
          final status = error.response?.statusCode;
          // Nothing else will get through either.
          if (status == null && noServerAnswer(error)) return unavailable;
          if (status == 401 || status == 403) {
            refused = true;
            break;
          }
        }
      }
      if (refused) {
        await _cache.remove(context, dataset.resource);
        continue;
      }
      // One view of several failing leaves the others saved, as on the web.
      if (answers.isEmpty) continue;
      if (jsonEncode(answers).length > savedAnswerLimit) {
        unavailable++;
        continue;
      }
      final at = _clock().toUtc();
      await _cache.write(
        context,
        dataset.resource,
        {'savedAt': at.toIso8601String(), 'data': answers},
        expiresAt: _clock().add(OfflineSessionStore.lease),
      );
    }
    return unavailable;
  }

  /// The newest invoices, in register pages, as one list.
  Future<Object?> _invoices() async {
    final rows = <Object?>[];
    for (var page = 0; page < savedInvoicePages; page++) {
      final answer = await _get(
        SavedRequest('/sales-invoice-official-receipt/invoices', {
          'limit': '$savedInvoicePageSize',
          'offset': '${page * savedInvoicePageSize}',
        }),
      );
      if (answer is! List) break;
      rows.addAll(answer);
      if (answer.length < savedInvoicePageSize) break;
    }
    return rows;
  }

  /// Fresh from the server: an earlier kept answer must never be saved again
  /// under a new time.
  Future<Object?> _get(SavedRequest request) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}${request.path}',
      queryParameters: request.query.isEmpty ? null : request.query,
      options: Options(
        headers: {'Cache-Control': 'no-store'},
        extra: {noKeptAnswerExtra: true},
      ),
    );
    return response.data;
  }
}

final savedRecordsProvider = Provider<SavedRecords>(
  (ref) => SavedRecords(
    ref.watch(workspaceCacheStoreProvider),
    ref.watch(dioProvider),
  ),
);

/// The file name of a downloaded copy, as the web names it.
String savedCopyFileName(SavedDataset dataset) =>
    'invoices-ph-${dataset.label.toLowerCase().replaceAll(RegExp('[^a-z0-9]+'), '-')}'
    '-saved.json';

String savedCopyJson(SavedCopy copy) =>
    const JsonEncoder.withIndent('  ').convert({
      'label': copy.dataset.label,
      'savedAt': copy.savedAt.toUtc().toIso8601String(),
      'data': copy.data,
    });
