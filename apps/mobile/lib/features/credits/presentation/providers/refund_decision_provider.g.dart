// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'refund_decision_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(refundActionsRepository)
const refundActionsRepositoryProvider = RefundActionsRepositoryProvider._();

final class RefundActionsRepositoryProvider
    extends
        $FunctionalProvider<
          RefundActionsRepository,
          RefundActionsRepository,
          RefundActionsRepository
        >
    with $Provider<RefundActionsRepository> {
  const RefundActionsRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'refundActionsRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$refundActionsRepositoryHash();

  @$internal
  @override
  $ProviderElement<RefundActionsRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  RefundActionsRepository create(Ref ref) {
    return refundActionsRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(RefundActionsRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<RefundActionsRepository>(value),
    );
  }
}

String _$refundActionsRepositoryHash() =>
    r'f7b10a91c77e9b0eb5bf3fff0c95c40ea45707f4';

/// One refund's approve or reject (CRD-6 AC1, AC2). One key per intent, kept
/// until the server answers, so Try again after an unknown outcome is the
/// same intent (P08, P09). Starts over for every workspace (P03).

@ProviderFor(RefundDecision)
const refundDecisionProvider = RefundDecisionFamily._();

/// One refund's approve or reject (CRD-6 AC1, AC2). One key per intent, kept
/// until the server answers, so Try again after an unknown outcome is the
/// same intent (P08, P09). Starts over for every workspace (P03).
final class RefundDecisionProvider
    extends $NotifierProvider<RefundDecision, RefundDecisionState> {
  /// One refund's approve or reject (CRD-6 AC1, AC2). One key per intent, kept
  /// until the server answers, so Try again after an unknown outcome is the
  /// same intent (P08, P09). Starts over for every workspace (P03).
  const RefundDecisionProvider._({
    required RefundDecisionFamily super.from,
    required (int, int) super.argument,
  }) : super(
         retry: null,
         name: r'refundDecisionProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$refundDecisionHash();

  @override
  String toString() {
    return r'refundDecisionProvider'
        ''
        '$argument';
  }

  @$internal
  @override
  RefundDecision create() => RefundDecision();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(RefundDecisionState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<RefundDecisionState>(value),
    );
  }

  @override
  bool operator ==(Object other) {
    return other is RefundDecisionProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$refundDecisionHash() => r'1355e99da6e12570e2e7544a1205987972663b4b';

/// One refund's approve or reject (CRD-6 AC1, AC2). One key per intent, kept
/// until the server answers, so Try again after an unknown outcome is the
/// same intent (P08, P09). Starts over for every workspace (P03).

final class RefundDecisionFamily extends $Family
    with
        $ClassFamilyOverride<
          RefundDecision,
          RefundDecisionState,
          RefundDecisionState,
          RefundDecisionState,
          (int, int)
        > {
  const RefundDecisionFamily._()
    : super(
        retry: null,
        name: r'refundDecisionProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// One refund's approve or reject (CRD-6 AC1, AC2). One key per intent, kept
  /// until the server answers, so Try again after an unknown outcome is the
  /// same intent (P08, P09). Starts over for every workspace (P03).

  RefundDecisionProvider call(int invoiceId, int refundId) =>
      RefundDecisionProvider._(argument: (invoiceId, refundId), from: this);

  @override
  String toString() => r'refundDecisionProvider';
}

/// One refund's approve or reject (CRD-6 AC1, AC2). One key per intent, kept
/// until the server answers, so Try again after an unknown outcome is the
/// same intent (P08, P09). Starts over for every workspace (P03).

abstract class _$RefundDecision extends $Notifier<RefundDecisionState> {
  late final _$args = ref.$arg as (int, int);
  int get invoiceId => _$args.$1;
  int get refundId => _$args.$2;

  RefundDecisionState build(int invoiceId, int refundId);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args.$1, _$args.$2);
    final ref = this.ref as $Ref<RefundDecisionState, RefundDecisionState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<RefundDecisionState, RefundDecisionState>,
              RefundDecisionState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// Posts one approved refund exactly once (CRD-6 AC1, AC3, RF-3): the
/// `operation_record` (UUID and payload `{id}`) is saved first and its UUID
/// is the `Idempotency-Key`. A lost answer is never resent on its own: the
/// refund history is re-read first. Starts over for every workspace (P03).

@ProviderFor(RefundPost)
const refundPostProvider = RefundPostFamily._();

/// Posts one approved refund exactly once (CRD-6 AC1, AC3, RF-3): the
/// `operation_record` (UUID and payload `{id}`) is saved first and its UUID
/// is the `Idempotency-Key`. A lost answer is never resent on its own: the
/// refund history is re-read first. Starts over for every workspace (P03).
final class RefundPostProvider
    extends $NotifierProvider<RefundPost, RefundPostState> {
  /// Posts one approved refund exactly once (CRD-6 AC1, AC3, RF-3): the
  /// `operation_record` (UUID and payload `{id}`) is saved first and its UUID
  /// is the `Idempotency-Key`. A lost answer is never resent on its own: the
  /// refund history is re-read first. Starts over for every workspace (P03).
  const RefundPostProvider._({
    required RefundPostFamily super.from,
    required (int, int) super.argument,
  }) : super(
         retry: null,
         name: r'refundPostProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$refundPostHash();

  @override
  String toString() {
    return r'refundPostProvider'
        ''
        '$argument';
  }

  @$internal
  @override
  RefundPost create() => RefundPost();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(RefundPostState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<RefundPostState>(value),
    );
  }

  @override
  bool operator ==(Object other) {
    return other is RefundPostProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$refundPostHash() => r'02ab1295197524d829110ea4e9e62be9d99382a3';

/// Posts one approved refund exactly once (CRD-6 AC1, AC3, RF-3): the
/// `operation_record` (UUID and payload `{id}`) is saved first and its UUID
/// is the `Idempotency-Key`. A lost answer is never resent on its own: the
/// refund history is re-read first. Starts over for every workspace (P03).

final class RefundPostFamily extends $Family
    with
        $ClassFamilyOverride<
          RefundPost,
          RefundPostState,
          RefundPostState,
          RefundPostState,
          (int, int)
        > {
  const RefundPostFamily._()
    : super(
        retry: null,
        name: r'refundPostProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Posts one approved refund exactly once (CRD-6 AC1, AC3, RF-3): the
  /// `operation_record` (UUID and payload `{id}`) is saved first and its UUID
  /// is the `Idempotency-Key`. A lost answer is never resent on its own: the
  /// refund history is re-read first. Starts over for every workspace (P03).

  RefundPostProvider call(int invoiceId, int refundId) =>
      RefundPostProvider._(argument: (invoiceId, refundId), from: this);

  @override
  String toString() => r'refundPostProvider';
}

/// Posts one approved refund exactly once (CRD-6 AC1, AC3, RF-3): the
/// `operation_record` (UUID and payload `{id}`) is saved first and its UUID
/// is the `Idempotency-Key`. A lost answer is never resent on its own: the
/// refund history is re-read first. Starts over for every workspace (P03).

abstract class _$RefundPost extends $Notifier<RefundPostState> {
  late final _$args = ref.$arg as (int, int);
  int get invoiceId => _$args.$1;
  int get refundId => _$args.$2;

  RefundPostState build(int invoiceId, int refundId);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args.$1, _$args.$2);
    final ref = this.ref as $Ref<RefundPostState, RefundPostState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<RefundPostState, RefundPostState>,
              RefundPostState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
