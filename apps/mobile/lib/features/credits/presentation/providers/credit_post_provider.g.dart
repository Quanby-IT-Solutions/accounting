// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'credit_post_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(creditPostRepository)
const creditPostRepositoryProvider = CreditPostRepositoryProvider._();

final class CreditPostRepositoryProvider
    extends
        $FunctionalProvider<
          CreditPostRepository,
          CreditPostRepository,
          CreditPostRepository
        >
    with $Provider<CreditPostRepository> {
  const CreditPostRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'creditPostRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$creditPostRepositoryHash();

  @$internal
  @override
  $ProviderElement<CreditPostRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  CreditPostRepository create(Ref ref) {
    return creditPostRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CreditPostRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CreditPostRepository>(value),
    );
  }
}

String _$creditPostRepositoryHash() =>
    r'cf348a2d43dbd77424ae00361c103aaaa423a489';

/// Posts one unposted memo exactly once (CRD-4, RF-3). A pending one is
/// approved first, in the same step, as on the web (RON-406). The
/// `operation_record` (UUID and payload `{id}`) is saved first, and the
/// UUID is the `Idempotency-Key`. A lost answer is never resent on its own:
/// the histories are re-read first (AC2). Starts over for every workspace.

@ProviderFor(CreditPost)
const creditPostProvider = CreditPostFamily._();

/// Posts one unposted memo exactly once (CRD-4, RF-3). A pending one is
/// approved first, in the same step, as on the web (RON-406). The
/// `operation_record` (UUID and payload `{id}`) is saved first, and the
/// UUID is the `Idempotency-Key`. A lost answer is never resent on its own:
/// the histories are re-read first (AC2). Starts over for every workspace.
final class CreditPostProvider
    extends $NotifierProvider<CreditPost, CreditPostState> {
  /// Posts one unposted memo exactly once (CRD-4, RF-3). A pending one is
  /// approved first, in the same step, as on the web (RON-406). The
  /// `operation_record` (UUID and payload `{id}`) is saved first, and the
  /// UUID is the `Idempotency-Key`. A lost answer is never resent on its own:
  /// the histories are re-read first (AC2). Starts over for every workspace.
  const CreditPostProvider._({
    required CreditPostFamily super.from,
    required (int, int) super.argument,
  }) : super(
         retry: null,
         name: r'creditPostProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$creditPostHash();

  @override
  String toString() {
    return r'creditPostProvider'
        ''
        '$argument';
  }

  @$internal
  @override
  CreditPost create() => CreditPost();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CreditPostState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CreditPostState>(value),
    );
  }

  @override
  bool operator ==(Object other) {
    return other is CreditPostProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$creditPostHash() => r'f44d67eda67824a99c5579c3a19f6a2ff32cc298';

/// Posts one unposted memo exactly once (CRD-4, RF-3). A pending one is
/// approved first, in the same step, as on the web (RON-406). The
/// `operation_record` (UUID and payload `{id}`) is saved first, and the
/// UUID is the `Idempotency-Key`. A lost answer is never resent on its own:
/// the histories are re-read first (AC2). Starts over for every workspace.

final class CreditPostFamily extends $Family
    with
        $ClassFamilyOverride<
          CreditPost,
          CreditPostState,
          CreditPostState,
          CreditPostState,
          (int, int)
        > {
  const CreditPostFamily._()
    : super(
        retry: null,
        name: r'creditPostProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Posts one unposted memo exactly once (CRD-4, RF-3). A pending one is
  /// approved first, in the same step, as on the web (RON-406). The
  /// `operation_record` (UUID and payload `{id}`) is saved first, and the
  /// UUID is the `Idempotency-Key`. A lost answer is never resent on its own:
  /// the histories are re-read first (AC2). Starts over for every workspace.

  CreditPostProvider call(int invoiceId, int memoId) =>
      CreditPostProvider._(argument: (invoiceId, memoId), from: this);

  @override
  String toString() => r'creditPostProvider';
}

/// Posts one unposted memo exactly once (CRD-4, RF-3). A pending one is
/// approved first, in the same step, as on the web (RON-406). The
/// `operation_record` (UUID and payload `{id}`) is saved first, and the
/// UUID is the `Idempotency-Key`. A lost answer is never resent on its own:
/// the histories are re-read first (AC2). Starts over for every workspace.

abstract class _$CreditPost extends $Notifier<CreditPostState> {
  late final _$args = ref.$arg as (int, int);
  int get invoiceId => _$args.$1;
  int get memoId => _$args.$2;

  CreditPostState build(int invoiceId, int memoId);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args.$1, _$args.$2);
    final ref = this.ref as $Ref<CreditPostState, CreditPostState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<CreditPostState, CreditPostState>,
              CreditPostState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
