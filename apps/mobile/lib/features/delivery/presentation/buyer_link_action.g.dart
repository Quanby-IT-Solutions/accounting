// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'buyer_link_action.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(BuyerLinkCreation)
const buyerLinkCreationProvider = BuyerLinkCreationFamily._();

final class BuyerLinkCreationProvider
    extends $NotifierProvider<BuyerLinkCreation, BuyerLinkState> {
  const BuyerLinkCreationProvider._({
    required BuyerLinkCreationFamily super.from,
    required int super.argument,
  }) : super(
         retry: null,
         name: r'buyerLinkCreationProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$buyerLinkCreationHash();

  @override
  String toString() {
    return r'buyerLinkCreationProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  BuyerLinkCreation create() => BuyerLinkCreation();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(BuyerLinkState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<BuyerLinkState>(value),
    );
  }

  @override
  bool operator ==(Object other) {
    return other is BuyerLinkCreationProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$buyerLinkCreationHash() => r'893d81214cd0275cccbe99285931c637559b781f';

final class BuyerLinkCreationFamily extends $Family
    with
        $ClassFamilyOverride<
          BuyerLinkCreation,
          BuyerLinkState,
          BuyerLinkState,
          BuyerLinkState,
          int
        > {
  const BuyerLinkCreationFamily._()
    : super(
        retry: null,
        name: r'buyerLinkCreationProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  BuyerLinkCreationProvider call(int invoiceId) =>
      BuyerLinkCreationProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'buyerLinkCreationProvider';
}

abstract class _$BuyerLinkCreation extends $Notifier<BuyerLinkState> {
  late final _$args = ref.$arg as int;
  int get invoiceId => _$args;

  BuyerLinkState build(int invoiceId);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args);
    final ref = this.ref as $Ref<BuyerLinkState, BuyerLinkState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<BuyerLinkState, BuyerLinkState>,
              BuyerLinkState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// The clock a share's expiry is checked against (tests move it).

@ProviderFor(buyerLinkClock)
const buyerLinkClockProvider = BuyerLinkClockProvider._();

/// The clock a share's expiry is checked against (tests move it).

final class BuyerLinkClockProvider
    extends
        $FunctionalProvider<
          DateTime Function(),
          DateTime Function(),
          DateTime Function()
        >
    with $Provider<DateTime Function()> {
  /// The clock a share's expiry is checked against (tests move it).
  const BuyerLinkClockProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'buyerLinkClockProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$buyerLinkClockHash();

  @$internal
  @override
  $ProviderElement<DateTime Function()> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  DateTime Function() create(Ref ref) {
    return buyerLinkClock(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DateTime Function() value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DateTime Function()>(value),
    );
  }
}

String _$buyerLinkClockHash() => r'29e7f1690f6d4cd89aa68b7ea00a380784d954d3';
