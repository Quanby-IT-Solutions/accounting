// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'company_logo.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(companyLogoRepository)
const companyLogoRepositoryProvider = CompanyLogoRepositoryProvider._();

final class CompanyLogoRepositoryProvider
    extends
        $FunctionalProvider<
          CompanyLogoRepository,
          CompanyLogoRepository,
          CompanyLogoRepository
        >
    with $Provider<CompanyLogoRepository> {
  const CompanyLogoRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'companyLogoRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$companyLogoRepositoryHash();

  @$internal
  @override
  $ProviderElement<CompanyLogoRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  CompanyLogoRepository create(Ref ref) {
    return companyLogoRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CompanyLogoRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CompanyLogoRepository>(value),
    );
  }
}

String _$companyLogoRepositoryHash() =>
    r'0f1bc7a7ef7cf8d64e22392bf3146b83d74b7e49';

@ProviderFor(logoPicker)
const logoPickerProvider = LogoPickerProvider._();

final class LogoPickerProvider
    extends $FunctionalProvider<LogoPicker, LogoPicker, LogoPicker>
    with $Provider<LogoPicker> {
  const LogoPickerProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'logoPickerProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$logoPickerHash();

  @$internal
  @override
  $ProviderElement<LogoPicker> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  LogoPicker create(Ref ref) {
    return logoPicker(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(LogoPicker value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<LogoPicker>(value),
    );
  }
}

String _$logoPickerHash() => r'57fe9f5ed9d7eb8211aef7f7742f42c00238fafc';
