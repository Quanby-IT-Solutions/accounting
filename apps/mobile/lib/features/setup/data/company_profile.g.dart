// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'company_profile.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(companyProfileRepository)
const companyProfileRepositoryProvider = CompanyProfileRepositoryProvider._();

final class CompanyProfileRepositoryProvider
    extends
        $FunctionalProvider<
          CompanyProfileRepository,
          CompanyProfileRepository,
          CompanyProfileRepository
        >
    with $Provider<CompanyProfileRepository> {
  const CompanyProfileRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'companyProfileRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$companyProfileRepositoryHash();

  @$internal
  @override
  $ProviderElement<CompanyProfileRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  CompanyProfileRepository create(Ref ref) {
    return companyProfileRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CompanyProfileRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CompanyProfileRepository>(value),
    );
  }
}

String _$companyProfileRepositoryHash() =>
    r'e82a5500c97ab52c7d4da3a456157737b3626305';
