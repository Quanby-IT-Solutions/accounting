// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'collection_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The invoice and its recorded collections (AC2): loaded fresh from the
/// server every time, never from a cache. Without a connection it fails, so
/// nothing can be collected offline (AC4).

@ProviderFor(collectionSource)
const collectionSourceProvider = CollectionSourceFamily._();

/// The invoice and its recorded collections (AC2): loaded fresh from the
/// server every time, never from a cache. Without a connection it fails, so
/// nothing can be collected offline (AC4).

final class CollectionSourceProvider
    extends
        $FunctionalProvider<
          AsyncValue<CollectionSource>,
          CollectionSource,
          FutureOr<CollectionSource>
        >
    with $FutureModifier<CollectionSource>, $FutureProvider<CollectionSource> {
  /// The invoice and its recorded collections (AC2): loaded fresh from the
  /// server every time, never from a cache. Without a connection it fails, so
  /// nothing can be collected offline (AC4).
  const CollectionSourceProvider._({
    required CollectionSourceFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'collectionSourceProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$collectionSourceHash();

  @override
  String toString() {
    return r'collectionSourceProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<CollectionSource> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<CollectionSource> create(Ref ref) {
    final argument = this.argument as int;
    return collectionSource(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is CollectionSourceProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$collectionSourceHash() => r'82fc629a694e3bfd692270907cf8685a8f90f5e2';

/// The invoice and its recorded collections (AC2): loaded fresh from the
/// server every time, never from a cache. Without a connection it fails, so
/// nothing can be collected offline (AC4).

final class CollectionSourceFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<CollectionSource>, int> {
  const CollectionSourceFamily._()
    : super(
        retry: _noRetry,
        name: r'collectionSourceProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// The invoice and its recorded collections (AC2): loaded fresh from the
  /// server every time, never from a cache. Without a connection it fails, so
  /// nothing can be collected offline (AC4).

  CollectionSourceProvider call(int invoiceId) =>
      CollectionSourceProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'collectionSourceProvider';
}

/// Records one collection on [invoiceId] (AC3, RF-3): the `operation_record`
/// (UUID and exact payload) is saved first, and its UUID is the
/// `Idempotency-Key`. An unanswered collection, also one left from an
/// earlier visit, locks the form until Try again settles it. Starts over per
/// workspace.

@ProviderFor(Collection)
const collectionProvider = CollectionFamily._();

/// Records one collection on [invoiceId] (AC3, RF-3): the `operation_record`
/// (UUID and exact payload) is saved first, and its UUID is the
/// `Idempotency-Key`. An unanswered collection, also one left from an
/// earlier visit, locks the form until Try again settles it. Starts over per
/// workspace.
final class CollectionProvider
    extends $NotifierProvider<Collection, CollectionState> {
  /// Records one collection on [invoiceId] (AC3, RF-3): the `operation_record`
  /// (UUID and exact payload) is saved first, and its UUID is the
  /// `Idempotency-Key`. An unanswered collection, also one left from an
  /// earlier visit, locks the form until Try again settles it. Starts over per
  /// workspace.
  const CollectionProvider._({
    required CollectionFamily super.from,
    required int super.argument,
  }) : super(
         retry: null,
         name: r'collectionProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$collectionHash();

  @override
  String toString() {
    return r'collectionProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  Collection create() => Collection();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CollectionState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CollectionState>(value),
    );
  }

  @override
  bool operator ==(Object other) {
    return other is CollectionProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$collectionHash() => r'9df2a9ee68c35b1560170955ecae7aaccd6e1b69';

/// Records one collection on [invoiceId] (AC3, RF-3): the `operation_record`
/// (UUID and exact payload) is saved first, and its UUID is the
/// `Idempotency-Key`. An unanswered collection, also one left from an
/// earlier visit, locks the form until Try again settles it. Starts over per
/// workspace.

final class CollectionFamily extends $Family
    with
        $ClassFamilyOverride<
          Collection,
          CollectionState,
          CollectionState,
          CollectionState,
          int
        > {
  const CollectionFamily._()
    : super(
        retry: null,
        name: r'collectionProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Records one collection on [invoiceId] (AC3, RF-3): the `operation_record`
  /// (UUID and exact payload) is saved first, and its UUID is the
  /// `Idempotency-Key`. An unanswered collection, also one left from an
  /// earlier visit, locks the form until Try again settles it. Starts over per
  /// workspace.

  CollectionProvider call(int invoiceId) =>
      CollectionProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'collectionProvider';
}

/// Records one collection on [invoiceId] (AC3, RF-3): the `operation_record`
/// (UUID and exact payload) is saved first, and its UUID is the
/// `Idempotency-Key`. An unanswered collection, also one left from an
/// earlier visit, locks the form until Try again settles it. Starts over per
/// workspace.

abstract class _$Collection extends $Notifier<CollectionState> {
  late final _$args = ref.$arg as int;
  int get invoiceId => _$args;

  CollectionState build(int invoiceId);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args);
    final ref = this.ref as $Ref<CollectionState, CollectionState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<CollectionState, CollectionState>,
              CollectionState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
