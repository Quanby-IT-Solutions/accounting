// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'local_archive_checks.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(localArchiveChecksRepository)
const localArchiveChecksRepositoryProvider =
    LocalArchiveChecksRepositoryProvider._();

final class LocalArchiveChecksRepositoryProvider
    extends
        $FunctionalProvider<
          LocalArchiveChecksRepository,
          LocalArchiveChecksRepository,
          LocalArchiveChecksRepository
        >
    with $Provider<LocalArchiveChecksRepository> {
  const LocalArchiveChecksRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'localArchiveChecksRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$localArchiveChecksRepositoryHash();

  @$internal
  @override
  $ProviderElement<LocalArchiveChecksRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  LocalArchiveChecksRepository create(Ref ref) {
    return localArchiveChecksRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(LocalArchiveChecksRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<LocalArchiveChecksRepository>(value),
    );
  }
}

String _$localArchiveChecksRepositoryHash() =>
    r'22ba707e12b913584c9a13d46b539495f7a839da';
