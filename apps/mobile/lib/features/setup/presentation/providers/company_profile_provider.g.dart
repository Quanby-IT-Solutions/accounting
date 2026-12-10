// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'company_profile_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The saved Company Profile for the current workspace. A switch starts from
/// loading, so another company's values are never shown (P03, RF-2).

@ProviderFor(companyProfile)
const companyProfileProvider = CompanyProfileProvider._();

/// The saved Company Profile for the current workspace. A switch starts from
/// loading, so another company's values are never shown (P03, RF-2).

final class CompanyProfileProvider
    extends
        $FunctionalProvider<
          AsyncValue<CompanyProfile>,
          CompanyProfile,
          FutureOr<CompanyProfile>
        >
    with $FutureModifier<CompanyProfile>, $FutureProvider<CompanyProfile> {
  /// The saved Company Profile for the current workspace. A switch starts from
  /// loading, so another company's values are never shown (P03, RF-2).
  const CompanyProfileProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'companyProfileProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$companyProfileHash();

  @$internal
  @override
  $FutureProviderElement<CompanyProfile> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<CompanyProfile> create(Ref ref) {
    return companyProfile(ref);
  }
}

String _$companyProfileHash() => r'c26b5901261192c5422a6c76e201fa138ad5d8af';
