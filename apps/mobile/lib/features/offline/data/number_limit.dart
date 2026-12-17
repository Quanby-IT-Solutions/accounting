/// How many invoice numbers are left (owner, 2026-12-17): from the next
/// unused number to the last allowed one, minus the posts that wait on this
/// phone. With none left, nothing new is created or posted, online or
/// offline. The phone only counts; the server gives every number (P07).
library;

import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// The cache resource holding each invoice type's numbers.
const numberingResource = 'offline.numbering';

/// From this many left, the form says so.
const lowNumbersLimit = 50;

const numbersUsedUpText =
    'All invoice numbers are used. Add a new range in Branch & Numbering.';

/// The numbers are taken by posts this phone has not sent yet.
const numbersWaitingText =
    'All invoice numbers are used, counting the invoices posted on this phone '
    'that are waiting to sync. Add a new range in Branch & Numbering.';

String lowNumbersText(int left) =>
    'Only ${formatCount(left)} invoice ${left == 1 ? 'number' : 'numbers'} '
    'left. Add a new range in Branch & Numbering before they run out.';

/// What is known about the numbers of one invoice type.
class NumberLimit {
  const NumberLimit({this.left, this.blocked});

  /// Nothing known: nothing is stopped here, the server still decides.
  static const unknown = NumberLimit();

  /// Numbers left; `null` when not known.
  final int? left;

  /// Why nothing can be created or posted, or `null`.
  final String? blocked;

  /// The warning while a few numbers are left, or `null`.
  String? get warning => switch (left) {
    final left? when blocked == null && left <= lowNumbersLimit =>
      lowNumbersText(left),
    _ => null,
  };
}

/// The limit of [documentType]. Invoice types can share one series, so a
/// waiting post counts when its type's series is the same, or not known.
/// [except] is the path of the invoice asked about.
NumberLimit numberLimitOf(
  String documentType, {
  required InvoiceNumbering? numbering,
  required Map<String, InvoiceNumbering> kept,
  required Iterable<QueuedWrite> queued,
  String? except,
}) {
  switch (numbering) {
    case InvoiceNumberingMissing(:final message):
      return NumberLimit(left: 0, blocked: message);
    case InvoiceNumberingSaved(:final range?):
      var waiting = 0;
      for (final post in queued) {
        if (!post.isPost ||
            post.path == except ||
            post.status == QueuedStatus.failed) {
          continue;
        }
        final type = post.documentType;
        final other = type == null ? null : kept[type];
        if (type == documentType ||
            other is! InvoiceNumberingSaved ||
            other.range == null ||
            other.range!.series == range.series) {
          waiting++;
        }
      }
      final left = range.left - waiting;
      if (left > 0) return NumberLimit(left: left);
      return NumberLimit(
        left: 0,
        blocked: waiting == 0 ? numbersUsedUpText : numbersWaitingText,
      );
    case _:
      return NumberLimit.unknown;
  }
}

/// The numbers last read online, by invoice type.
final keptNumberingProvider =
    FutureProvider.autoDispose<Map<String, InvoiceNumbering>>((ref) async {
      final workspace = ref.watch(currentWorkspaceProvider);
      if (workspace == null) return const {};
      try {
        return _parse(
          await ref
              .read(workspaceCacheStoreProvider)
              .read(CacheContext.of(workspace), numberingResource),
        );
      } catch (_) {
        return const {};
      }
    });

Map<String, InvoiceNumbering> _parse(Object? json) => {
  if (json is Map)
    for (final MapEntry(:key, :value) in json.entries)
      if (key is String)
        if (InvoiceNumbering.fromJson(value) case final numbering?)
          key: numbering,
};

Future<void> _turn = Future<void>.value();

/// Keeps [read] for use offline. A refused or failed write keeps nothing.
Future<void> keepNumbering(
  Ref ref,
  Workspace workspace,
  Map<String, InvoiceNumbering> read,
) {
  // One at a time: each write replaces the whole row.
  return _turn = _turn.then((_) async {
    try {
      final store = ref.read(workspaceCacheStoreProvider);
      final context = CacheContext.of(workspace);
      final before = _parse(await store.read(context, numberingResource));
      await store.write(context, numberingResource, {
        for (final entry in {...before, ...read}.entries)
          entry.key: entry.value.toJson(),
      });
      if (ref.mounted) ref.invalidate(keptNumberingProvider);
    } catch (_) {
      // No local store: the server still decides at posting.
    }
  });
}

/// Reads the numbers of every invoice type while online and keeps them. No
/// answer leaves what is kept as it was.
final numberingRefreshProvider = FutureProvider.autoDispose<void>((ref) async {
  final link = ref.keepAlive();
  try {
    final workspace = ref.read(currentWorkspaceProvider);
    // "All branches" takes no numbers (P04).
    if (workspace == null || workspace.branchId == null) return;
    final dio = ref.read(dioProvider);
    final read = <String, InvoiceNumbering>{};
    for (final type in InvoiceDocumentType.values) {
      try {
        read[type.wire] = await loadInvoiceNumbering(dio, type.wire);
      } on DioException catch (error) {
        if (error.response == null) break;
      } catch (_) {}
    }
    if (read.isNotEmpty) await keepNumbering(ref, workspace, read);
  } finally {
    link.close();
  }
}, retry: (_, _) => null);

/// The limit from what is kept on this phone.
NumberLimit watchKeptNumberLimit(
  WidgetRef ref,
  String? documentType, {
  String? except,
}) {
  if (documentType == null) return NumberLimit.unknown;
  final kept = ref.watch(keptNumberingProvider).value ?? const {};
  return numberLimitOf(
    documentType,
    numbering: kept[documentType],
    kept: kept,
    queued: ref.watch(queuedWritesProvider).value ?? const [],
    except: except,
  );
}

/// The invoice type of a draft on this phone.
String? offlineDocumentTypeOf(OfflineDraft draft) {
  try {
    final payload = jsonDecode(draft.payloadJson);
    final type = payload is Map ? payload['documentType'] : null;
    return type is String ? type : null;
  } on FormatException {
    return null;
  }
}
