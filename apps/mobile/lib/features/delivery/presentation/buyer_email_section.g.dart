// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'buyer_email_section.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// An invoice's buyer delivery history (email attempts, and since DLV-5 the
/// buyer's openings and the recorded shares), always fresh (never cached).

@ProviderFor(buyerDeliveryHistory)
const buyerDeliveryHistoryProvider = BuyerDeliveryHistoryFamily._();

/// An invoice's buyer delivery history (email attempts, and since DLV-5 the
/// buyer's openings and the recorded shares), always fresh (never cached).

final class BuyerDeliveryHistoryProvider
    extends
        $FunctionalProvider<
          AsyncValue<BuyerHistory>,
          BuyerHistory,
          FutureOr<BuyerHistory>
        >
    with $FutureModifier<BuyerHistory>, $FutureProvider<BuyerHistory> {
  /// An invoice's buyer delivery history (email attempts, and since DLV-5 the
  /// buyer's openings and the recorded shares), always fresh (never cached).
  const BuyerDeliveryHistoryProvider._({
    required BuyerDeliveryHistoryFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'buyerDeliveryHistoryProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$buyerDeliveryHistoryHash();

  @override
  String toString() {
    return r'buyerDeliveryHistoryProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<BuyerHistory> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<BuyerHistory> create(Ref ref) {
    final argument = this.argument as int;
    return buyerDeliveryHistory(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is BuyerDeliveryHistoryProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$buyerDeliveryHistoryHash() =>
    r'8650d0de55fedc71c9ae8ad13922151478c2c0e3';

/// An invoice's buyer delivery history (email attempts, and since DLV-5 the
/// buyer's openings and the recorded shares), always fresh (never cached).

final class BuyerDeliveryHistoryFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<BuyerHistory>, int> {
  const BuyerDeliveryHistoryFamily._()
    : super(
        retry: _noRetry,
        name: r'buyerDeliveryHistoryProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// An invoice's buyer delivery history (email attempts, and since DLV-5 the
  /// buyer's openings and the recorded shares), always fresh (never cached).

  BuyerDeliveryHistoryProvider call(int invoiceId) =>
      BuyerDeliveryHistoryProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'buyerDeliveryHistoryProvider';
}

/// Emails one invoice to the buyer (DLV-2, RF-3): the `operation_record`
/// (UUID and payload `{id}`) is saved first and its UUID is the
/// `Idempotency-Key`. A lost answer is shown as unknown and never resent
/// automatically (AC3); Check again re-reads the history. Starts over for
/// every workspace (P03).

@ProviderFor(BuyerEmail)
const buyerEmailProvider = BuyerEmailFamily._();

/// Emails one invoice to the buyer (DLV-2, RF-3): the `operation_record`
/// (UUID and payload `{id}`) is saved first and its UUID is the
/// `Idempotency-Key`. A lost answer is shown as unknown and never resent
/// automatically (AC3); Check again re-reads the history. Starts over for
/// every workspace (P03).
final class BuyerEmailProvider
    extends $NotifierProvider<BuyerEmail, BuyerEmailState> {
  /// Emails one invoice to the buyer (DLV-2, RF-3): the `operation_record`
  /// (UUID and payload `{id}`) is saved first and its UUID is the
  /// `Idempotency-Key`. A lost answer is shown as unknown and never resent
  /// automatically (AC3); Check again re-reads the history. Starts over for
  /// every workspace (P03).
  const BuyerEmailProvider._({
    required BuyerEmailFamily super.from,
    required int super.argument,
  }) : super(
         retry: null,
         name: r'buyerEmailProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$buyerEmailHash();

  @override
  String toString() {
    return r'buyerEmailProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  BuyerEmail create() => BuyerEmail();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(BuyerEmailState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<BuyerEmailState>(value),
    );
  }

  @override
  bool operator ==(Object other) {
    return other is BuyerEmailProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$buyerEmailHash() => r'20591406fadbbc4b73e7cb1ea8aca93e7a08d921';

/// Emails one invoice to the buyer (DLV-2, RF-3): the `operation_record`
/// (UUID and payload `{id}`) is saved first and its UUID is the
/// `Idempotency-Key`. A lost answer is shown as unknown and never resent
/// automatically (AC3); Check again re-reads the history. Starts over for
/// every workspace (P03).

final class BuyerEmailFamily extends $Family
    with
        $ClassFamilyOverride<
          BuyerEmail,
          BuyerEmailState,
          BuyerEmailState,
          BuyerEmailState,
          int
        > {
  const BuyerEmailFamily._()
    : super(
        retry: null,
        name: r'buyerEmailProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Emails one invoice to the buyer (DLV-2, RF-3): the `operation_record`
  /// (UUID and payload `{id}`) is saved first and its UUID is the
  /// `Idempotency-Key`. A lost answer is shown as unknown and never resent
  /// automatically (AC3); Check again re-reads the history. Starts over for
  /// every workspace (P03).

  BuyerEmailProvider call(int invoiceId) =>
      BuyerEmailProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'buyerEmailProvider';
}

/// Emails one invoice to the buyer (DLV-2, RF-3): the `operation_record`
/// (UUID and payload `{id}`) is saved first and its UUID is the
/// `Idempotency-Key`. A lost answer is shown as unknown and never resent
/// automatically (AC3); Check again re-reads the history. Starts over for
/// every workspace (P03).

abstract class _$BuyerEmail extends $Notifier<BuyerEmailState> {
  late final _$args = ref.$arg as int;
  int get invoiceId => _$args;

  BuyerEmailState build(int invoiceId);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args);
    final ref = this.ref as $Ref<BuyerEmailState, BuyerEmailState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<BuyerEmailState, BuyerEmailState>,
              BuyerEmailState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
