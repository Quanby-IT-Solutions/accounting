// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'downtime_report.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(downtimeReportRepository)
const downtimeReportRepositoryProvider = DowntimeReportRepositoryProvider._();

final class DowntimeReportRepositoryProvider
    extends
        $FunctionalProvider<
          DowntimeReportRepository,
          DowntimeReportRepository,
          DowntimeReportRepository
        >
    with $Provider<DowntimeReportRepository> {
  const DowntimeReportRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'downtimeReportRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$downtimeReportRepositoryHash();

  @$internal
  @override
  $ProviderElement<DowntimeReportRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  DowntimeReportRepository create(Ref ref) {
    return downtimeReportRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DowntimeReportRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DowntimeReportRepository>(value),
    );
  }
}

String _$downtimeReportRepositoryHash() =>
    r'770c9945ddf04cca459048cd026e58167ea457cd';
