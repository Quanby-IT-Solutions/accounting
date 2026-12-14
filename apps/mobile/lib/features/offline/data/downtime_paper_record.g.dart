// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'downtime_paper_record.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(downtimePaperRecordRepository)
const downtimePaperRecordRepositoryProvider =
    DowntimePaperRecordRepositoryProvider._();

final class DowntimePaperRecordRepositoryProvider
    extends
        $FunctionalProvider<
          DowntimePaperRecordRepository,
          DowntimePaperRecordRepository,
          DowntimePaperRecordRepository
        >
    with $Provider<DowntimePaperRecordRepository> {
  const DowntimePaperRecordRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'downtimePaperRecordRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$downtimePaperRecordRepositoryHash();

  @$internal
  @override
  $ProviderElement<DowntimePaperRecordRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  DowntimePaperRecordRepository create(Ref ref) {
    return downtimePaperRecordRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DowntimePaperRecordRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DowntimePaperRecordRepository>(
        value,
      ),
    );
  }
}

String _$downtimePaperRecordRepositoryHash() =>
    r'5adcb5b0b8915fd72798e9f49d95d33f4c59083c';
