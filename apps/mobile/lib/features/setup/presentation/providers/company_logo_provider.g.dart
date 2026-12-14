// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'company_logo_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The saved logo's bytes for the current workspace (SET-2). A switch starts
/// from loading, so another company's logo is never shown (P03).

@ProviderFor(companyLogoBytes)
const companyLogoBytesProvider = CompanyLogoBytesFamily._();

/// The saved logo's bytes for the current workspace (SET-2). A switch starts
/// from loading, so another company's logo is never shown (P03).

final class CompanyLogoBytesProvider
    extends
        $FunctionalProvider<
          AsyncValue<Uint8List>,
          Uint8List,
          FutureOr<Uint8List>
        >
    with $FutureModifier<Uint8List>, $FutureProvider<Uint8List> {
  /// The saved logo's bytes for the current workspace (SET-2). A switch starts
  /// from loading, so another company's logo is never shown (P03).
  const CompanyLogoBytesProvider._({
    required CompanyLogoBytesFamily super.from,
    required String super.argument,
  }) : super(
         retry: _noRetry,
         name: r'companyLogoBytesProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$companyLogoBytesHash();

  @override
  String toString() {
    return r'companyLogoBytesProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<Uint8List> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<Uint8List> create(Ref ref) {
    final argument = this.argument as String;
    return companyLogoBytes(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is CompanyLogoBytesProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$companyLogoBytesHash() => r'7ab7e746e17882e0e49f0d93957ce814242489f6';

/// The saved logo's bytes for the current workspace (SET-2). A switch starts
/// from loading, so another company's logo is never shown (P03).

final class CompanyLogoBytesFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<Uint8List>, String> {
  const CompanyLogoBytesFamily._()
    : super(
        retry: _noRetry,
        name: r'companyLogoBytesProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// The saved logo's bytes for the current workspace (SET-2). A switch starts
  /// from loading, so another company's logo is never shown (P03).

  CompanyLogoBytesProvider call(String key) =>
      CompanyLogoBytesProvider._(argument: key, from: this);

  @override
  String toString() => r'companyLogoBytesProvider';
}
