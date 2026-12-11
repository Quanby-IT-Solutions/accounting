// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'credit_decision_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(creditDecisionRepository)
const creditDecisionRepositoryProvider = CreditDecisionRepositoryProvider._();

final class CreditDecisionRepositoryProvider
    extends
        $FunctionalProvider<
          CreditDecisionRepository,
          CreditDecisionRepository,
          CreditDecisionRepository
        >
    with $Provider<CreditDecisionRepository> {
  const CreditDecisionRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'creditDecisionRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$creditDecisionRepositoryHash();

  @$internal
  @override
  $ProviderElement<CreditDecisionRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  CreditDecisionRepository create(Ref ref) {
    return creditDecisionRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CreditDecisionRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CreditDecisionRepository>(value),
    );
  }
}

String _$creditDecisionRepositoryHash() =>
    r'832dcdc9e17831de5587afca7084048e2613aa46';

/// One memo's approve or reject (CRD-3 AC1, AC2). One key per intent: kept
/// until the server answers, so Try again after an unknown outcome is the
/// same intent (P08, P09). Starts over for every workspace (P03).

@ProviderFor(CreditDecision)
const creditDecisionProvider = CreditDecisionFamily._();

/// One memo's approve or reject (CRD-3 AC1, AC2). One key per intent: kept
/// until the server answers, so Try again after an unknown outcome is the
/// same intent (P08, P09). Starts over for every workspace (P03).
final class CreditDecisionProvider
    extends $NotifierProvider<CreditDecision, CreditDecisionState> {
  /// One memo's approve or reject (CRD-3 AC1, AC2). One key per intent: kept
  /// until the server answers, so Try again after an unknown outcome is the
  /// same intent (P08, P09). Starts over for every workspace (P03).
  const CreditDecisionProvider._({
    required CreditDecisionFamily super.from,
    required (int, int) super.argument,
  }) : super(
         retry: null,
         name: r'creditDecisionProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$creditDecisionHash();

  @override
  String toString() {
    return r'creditDecisionProvider'
        ''
        '$argument';
  }

  @$internal
  @override
  CreditDecision create() => CreditDecision();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CreditDecisionState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CreditDecisionState>(value),
    );
  }

  @override
  bool operator ==(Object other) {
    return other is CreditDecisionProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$creditDecisionHash() => r'3bf949cd274e454bb5dd176be11732564769b411';

/// One memo's approve or reject (CRD-3 AC1, AC2). One key per intent: kept
/// until the server answers, so Try again after an unknown outcome is the
/// same intent (P08, P09). Starts over for every workspace (P03).

final class CreditDecisionFamily extends $Family
    with
        $ClassFamilyOverride<
          CreditDecision,
          CreditDecisionState,
          CreditDecisionState,
          CreditDecisionState,
          (int, int)
        > {
  const CreditDecisionFamily._()
    : super(
        retry: null,
        name: r'creditDecisionProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// One memo's approve or reject (CRD-3 AC1, AC2). One key per intent: kept
  /// until the server answers, so Try again after an unknown outcome is the
  /// same intent (P08, P09). Starts over for every workspace (P03).

  CreditDecisionProvider call(int invoiceId, int memoId) =>
      CreditDecisionProvider._(argument: (invoiceId, memoId), from: this);

  @override
  String toString() => r'creditDecisionProvider';
}

/// One memo's approve or reject (CRD-3 AC1, AC2). One key per intent: kept
/// until the server answers, so Try again after an unknown outcome is the
/// same intent (P08, P09). Starts over for every workspace (P03).

abstract class _$CreditDecision extends $Notifier<CreditDecisionState> {
  late final _$args = ref.$arg as (int, int);
  int get invoiceId => _$args.$1;
  int get memoId => _$args.$2;

  CreditDecisionState build(int invoiceId, int memoId);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args.$1, _$args.$2);
    final ref = this.ref as $Ref<CreditDecisionState, CreditDecisionState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<CreditDecisionState, CreditDecisionState>,
              CreditDecisionState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
