// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'setup_readiness_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// Setup readiness for the current workspace (`GET /setup/state`). A switch
/// starts from loading, so a previous seller's readiness is never shown (P03).

@ProviderFor(setupReadiness)
const setupReadinessProvider = SetupReadinessProvider._();

/// Setup readiness for the current workspace (`GET /setup/state`). A switch
/// starts from loading, so a previous seller's readiness is never shown (P03).

final class SetupReadinessProvider
    extends
        $FunctionalProvider<
          AsyncValue<SetupReadiness>,
          SetupReadiness,
          FutureOr<SetupReadiness>
        >
    with $FutureModifier<SetupReadiness>, $FutureProvider<SetupReadiness> {
  /// Setup readiness for the current workspace (`GET /setup/state`). A switch
  /// starts from loading, so a previous seller's readiness is never shown (P03).
  const SetupReadinessProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'setupReadinessProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$setupReadinessHash();

  @$internal
  @override
  $FutureProviderElement<SetupReadiness> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<SetupReadiness> create(Ref ref) {
    return setupReadiness(ref);
  }
}

String _$setupReadinessHash() => r'b3e8eabc8743c7af3385ae695216797a80aa33a8';
