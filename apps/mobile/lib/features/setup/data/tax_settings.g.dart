// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'tax_settings.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(taxSettingsRepository)
const taxSettingsRepositoryProvider = TaxSettingsRepositoryProvider._();

final class TaxSettingsRepositoryProvider
    extends
        $FunctionalProvider<
          TaxSettingsRepository,
          TaxSettingsRepository,
          TaxSettingsRepository
        >
    with $Provider<TaxSettingsRepository> {
  const TaxSettingsRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'taxSettingsRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$taxSettingsRepositoryHash();

  @$internal
  @override
  $ProviderElement<TaxSettingsRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  TaxSettingsRepository create(Ref ref) {
    return taxSettingsRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(TaxSettingsRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<TaxSettingsRepository>(value),
    );
  }
}

String _$taxSettingsRepositoryHash() =>
    r'd50466b89b5875fa6e6f0c65bf00fa8119d478f9';
