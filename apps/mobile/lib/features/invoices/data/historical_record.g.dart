// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'historical_record.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(historicalRecordRepository)
const historicalRecordRepositoryProvider =
    HistoricalRecordRepositoryProvider._();

final class HistoricalRecordRepositoryProvider
    extends
        $FunctionalProvider<
          HistoricalRecordRepository,
          HistoricalRecordRepository,
          HistoricalRecordRepository
        >
    with $Provider<HistoricalRecordRepository> {
  const HistoricalRecordRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'historicalRecordRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$historicalRecordRepositoryHash();

  @$internal
  @override
  $ProviderElement<HistoricalRecordRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  HistoricalRecordRepository create(Ref ref) {
    return historicalRecordRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(HistoricalRecordRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<HistoricalRecordRepository>(value),
    );
  }
}

String _$historicalRecordRepositoryHash() =>
    r'31188dfe5d9ee431488feef2b5503f6273a79965';
