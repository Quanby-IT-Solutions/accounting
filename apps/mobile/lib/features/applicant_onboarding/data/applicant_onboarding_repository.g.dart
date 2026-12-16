// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'applicant_onboarding_repository.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(applicantOnboardingRepository)
const applicantOnboardingRepositoryProvider =
    ApplicantOnboardingRepositoryProvider._();

final class ApplicantOnboardingRepositoryProvider
    extends
        $FunctionalProvider<
          ApplicantOnboardingRepository,
          ApplicantOnboardingRepository,
          ApplicantOnboardingRepository
        >
    with $Provider<ApplicantOnboardingRepository> {
  const ApplicantOnboardingRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'applicantOnboardingRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$applicantOnboardingRepositoryHash();

  @$internal
  @override
  $ProviderElement<ApplicantOnboardingRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  ApplicantOnboardingRepository create(Ref ref) {
    return applicantOnboardingRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(ApplicantOnboardingRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<ApplicantOnboardingRepository>(
        value,
      ),
    );
  }
}

String _$applicantOnboardingRepositoryHash() =>
    r'862db7630b34be6bd0ba6beb24aa0d6c41608a0d';
