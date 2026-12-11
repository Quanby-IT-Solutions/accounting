// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'tax_settings_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The current workspace's tax configurations, fresh from the server. A
/// switch starts from loading, so another company's codes are never shown
/// (P03).

@ProviderFor(taxSettings)
const taxSettingsProvider = TaxSettingsProvider._();

/// The current workspace's tax configurations, fresh from the server. A
/// switch starts from loading, so another company's codes are never shown
/// (P03).

final class TaxSettingsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<TaxConfiguration>>,
          List<TaxConfiguration>,
          FutureOr<List<TaxConfiguration>>
        >
    with
        $FutureModifier<List<TaxConfiguration>>,
        $FutureProvider<List<TaxConfiguration>> {
  /// The current workspace's tax configurations, fresh from the server. A
  /// switch starts from loading, so another company's codes are never shown
  /// (P03).
  const TaxSettingsProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'taxSettingsProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$taxSettingsHash();

  @$internal
  @override
  $FutureProviderElement<List<TaxConfiguration>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<TaxConfiguration>> create(Ref ref) {
    return taxSettings(ref);
  }
}

String _$taxSettingsHash() => r'a4dc2356920eaa99f69dfaff5c2664418405b80d';
