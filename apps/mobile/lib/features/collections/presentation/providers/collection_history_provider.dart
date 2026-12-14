import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/collections/data/collection.dart';
import 'package:mobile/features/collections/presentation/providers/collection_provider.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'collection_history_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

Future<void> _requireCollections(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null ||
      access == null ||
      !access.can(Capability.collectionPaymentRecord)) {
    throw const CollectionNotGranted();
  }
}

/// An invoice's collections (COL-2, AC2), oldest first, always fresh.
@Riverpod(retry: _noRetry)
Future<List<CollectionEntry>> collectionHistory(Ref ref, int invoiceId) async {
  await _requireCollections(ref);
  return ref.read(collectionRepositoryProvider).history(invoiceId);
}

/// One collection's receipt facts (`payments.get`), always fresh.
@Riverpod(retry: _noRetry)
Future<CollectionEntry> collectionEntry(Ref ref, int paymentId) async {
  await _requireCollections(ref);
  return ref.read(collectionRepositoryProvider).entry(paymentId);
}

/// Its archived receipt PDFs, each with its own document status (AC3).
@Riverpod(retry: _noRetry)
Future<List<SavedDocument>> receiptDocuments(Ref ref, int paymentId) async {
  await _requireCollections(ref);
  return ref
      .read(invoiceDocumentsRepositoryProvider)
      .receiptDocuments(paymentId);
}
