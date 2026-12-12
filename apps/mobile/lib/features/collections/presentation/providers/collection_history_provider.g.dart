// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'collection_history_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// An invoice's collections (COL-2, AC2), oldest first, always fresh.

@ProviderFor(collectionHistory)
const collectionHistoryProvider = CollectionHistoryFamily._();

/// An invoice's collections (COL-2, AC2), oldest first, always fresh.

final class CollectionHistoryProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<CollectionEntry>>,
          List<CollectionEntry>,
          FutureOr<List<CollectionEntry>>
        >
    with
        $FutureModifier<List<CollectionEntry>>,
        $FutureProvider<List<CollectionEntry>> {
  /// An invoice's collections (COL-2, AC2), oldest first, always fresh.
  const CollectionHistoryProvider._({
    required CollectionHistoryFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'collectionHistoryProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$collectionHistoryHash();

  @override
  String toString() {
    return r'collectionHistoryProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<CollectionEntry>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<CollectionEntry>> create(Ref ref) {
    final argument = this.argument as int;
    return collectionHistory(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is CollectionHistoryProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$collectionHistoryHash() => r'164792144702bc3e69e89ee546ff270933655fc7';

/// An invoice's collections (COL-2, AC2), oldest first, always fresh.

final class CollectionHistoryFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<CollectionEntry>>, int> {
  const CollectionHistoryFamily._()
    : super(
        retry: _noRetry,
        name: r'collectionHistoryProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// An invoice's collections (COL-2, AC2), oldest first, always fresh.

  CollectionHistoryProvider call(int invoiceId) =>
      CollectionHistoryProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'collectionHistoryProvider';
}

/// One collection's receipt facts (`payments.get`), always fresh.

@ProviderFor(collectionEntry)
const collectionEntryProvider = CollectionEntryFamily._();

/// One collection's receipt facts (`payments.get`), always fresh.

final class CollectionEntryProvider
    extends
        $FunctionalProvider<
          AsyncValue<CollectionEntry>,
          CollectionEntry,
          FutureOr<CollectionEntry>
        >
    with $FutureModifier<CollectionEntry>, $FutureProvider<CollectionEntry> {
  /// One collection's receipt facts (`payments.get`), always fresh.
  const CollectionEntryProvider._({
    required CollectionEntryFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'collectionEntryProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$collectionEntryHash();

  @override
  String toString() {
    return r'collectionEntryProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<CollectionEntry> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<CollectionEntry> create(Ref ref) {
    final argument = this.argument as int;
    return collectionEntry(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is CollectionEntryProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$collectionEntryHash() => r'c44e04eba54271114010c76d7a5e644d6474afbe';

/// One collection's receipt facts (`payments.get`), always fresh.

final class CollectionEntryFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<CollectionEntry>, int> {
  const CollectionEntryFamily._()
    : super(
        retry: _noRetry,
        name: r'collectionEntryProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// One collection's receipt facts (`payments.get`), always fresh.

  CollectionEntryProvider call(int paymentId) =>
      CollectionEntryProvider._(argument: paymentId, from: this);

  @override
  String toString() => r'collectionEntryProvider';
}

/// Its archived receipt PDFs, each with its own document status (AC3).

@ProviderFor(receiptDocuments)
const receiptDocumentsProvider = ReceiptDocumentsFamily._();

/// Its archived receipt PDFs, each with its own document status (AC3).

final class ReceiptDocumentsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<SavedDocument>>,
          List<SavedDocument>,
          FutureOr<List<SavedDocument>>
        >
    with
        $FutureModifier<List<SavedDocument>>,
        $FutureProvider<List<SavedDocument>> {
  /// Its archived receipt PDFs, each with its own document status (AC3).
  const ReceiptDocumentsProvider._({
    required ReceiptDocumentsFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'receiptDocumentsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$receiptDocumentsHash();

  @override
  String toString() {
    return r'receiptDocumentsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<SavedDocument>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<SavedDocument>> create(Ref ref) {
    final argument = this.argument as int;
    return receiptDocuments(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is ReceiptDocumentsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$receiptDocumentsHash() => r'594c4908dbb0bc93a5257e298d44f58ea65265b4';

/// Its archived receipt PDFs, each with its own document status (AC3).

final class ReceiptDocumentsFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<SavedDocument>>, int> {
  const ReceiptDocumentsFamily._()
    : super(
        retry: _noRetry,
        name: r'receiptDocumentsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Its archived receipt PDFs, each with its own document status (AC3).

  ReceiptDocumentsProvider call(int paymentId) =>
      ReceiptDocumentsProvider._(argument: paymentId, from: this);

  @override
  String toString() => r'receiptDocumentsProvider';
}
