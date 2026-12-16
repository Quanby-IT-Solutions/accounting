import 'dart:convert';

import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/local_db/local_database.dart';

/// RON-316: the web's "Download unsynced drafts", a JSON copy of what waits on
/// this device. Offline drafts and queued saves of the current workspace,
/// under the web's keys.

const unsyncedDraftsFileName = 'invoices-ph-unsynced-drafts.json';

/// The drafts that are still only on the phone.
bool isUnsynced(OfflineDraft draft) =>
    draft.status != 'synced' && draft.status != 'discarded';

String unsyncedDraftsJson({
  required String companyId,
  required DateTime exportedAt,
  required List<OfflineDraft> drafts,
  required List<QueuedWrite> queued,
}) => const JsonEncoder.withIndent('  ').convert({
  'exportedAt': exportedAt.toUtc().toIso8601String(),
  'companyId': companyId,
  'drafts': [
    for (final draft in drafts.where(isUnsynced))
      {
        'id': draft.operationUuid,
        'kind': 'sales-draft',
        'payload': jsonDecode(draft.payloadJson),
        'createdAt': draft.createdAt,
        'offlineReference': draft.offReference,
        'status': draft.status,
        'error': ?draft.lastError,
      },
    for (final write in queued)
      {
        'id': write.key,
        'kind': 'request',
        'title': write.title,
        'payload': {
          'method': write.method,
          'url': '/api/v1${write.path}',
          'body': write.body,
        },
        'status': write.status.name,
      },
  ],
});
