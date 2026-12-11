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

String _$buyerLinkCreationHash() => r'312f19d3d4d3884af547492782bc2ec39bd5cd88';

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
