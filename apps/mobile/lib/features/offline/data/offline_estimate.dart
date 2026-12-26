/// RON-341: the estimate of one offline draft, from its payload and what was
/// saved on the phone, for the draft form and the invoice view.
library;

import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';

const estimateNeedsTaxesText =
    'The tax treatments are not saved on this phone yet. Open the Offline '
    'Queue once while online.';

const estimateUnreadableText =
    'The totals couldn’t be estimated on this phone.';

/// Prices [payload] as the sync will. A line that becomes a new catalog item
/// is priced as that item, with its type.
OfflineTotalsResult estimateOfflineTotals(
  Map<Object?, Object?> payload,
  OfflineTaxes taxes,
  List<OfflineItem> items, {
  String? transactionDate,
}) {
  if (taxes.sellerType.isEmpty && taxes.options.isEmpty) {
    return const OfflineTotalsRefused(estimateNeedsTaxesText);
  }
  try {
    final body = (offlineServerPayload(payload) as Map).cast<String, Object?>();
    final lines = [...body['lineItems'] as List];
    final added = <OfflineItem>[];
    for (final entry in offlineNewItems(payload)) {
      final index = entry['line'] as int;
      final line = {...lines[index] as Map};
      final id = -(index + 1);
      added.add(
        OfflineItem(
          id: id,
          name: '${line['description']}',
          type: '${entry['type']}',
          taxConfigId: line['taxConfigId'] as int?,
        ),
      );
      lines[index] = {...line, 'productServiceId': id};
    }
    body['lineItems'] = lines;
    return computeOfflineTotals(
      body,
      OfflineTotalsCatalog.fromSaved(taxes, [...items, ...added]),
      transactionDate: transactionDate,
    );
  } catch (_) {
    return const OfflineTotalsRefused(estimateUnreadableText);
  }
}

/// 1-based line numbers in [payload] that have no tax treatment of their own
/// or from their item.
List<int> untaxedLines(Map<Object?, Object?> payload, List<OfflineItem> items) {
  final lines = payload['lineItems'];
  if (lines is! List) return const [];
  return [
    for (final (index, line) in lines.indexed)
      if (line is Map &&
          line['taxConfigId'] == null &&
          items
                  .where((item) => item.id == line['productServiceId'])
                  .firstOrNull
                  ?.taxConfigId ==
              null)
        index + 1,
  ];
}
