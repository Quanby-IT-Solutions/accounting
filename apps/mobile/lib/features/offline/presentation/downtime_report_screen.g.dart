// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'downtime_report_screen.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The clock "this month" is taken from (tests move it).

@ProviderFor(downtimeReportClock)
const downtimeReportClockProvider = DowntimeReportClockProvider._();

/// The clock "this month" is taken from (tests move it).

final class DowntimeReportClockProvider
    extends
        $FunctionalProvider<
          DateTime Function(),
          DateTime Function(),
          DateTime Function()
        >
    with $Provider<DateTime Function()> {
  /// The clock "this month" is taken from (tests move it).
  const DowntimeReportClockProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'downtimeReportClockProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$downtimeReportClockHash();

  @$internal
  @override
  $ProviderElement<DateTime Function()> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  DateTime Function() create(Ref ref) {
    return downtimeReportClock(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DateTime Function() value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DateTime Function()>(value),
    );
  }
}

String _$downtimeReportClockHash() =>
    r'87a783d3d03b68b709662e3a62c7c557f66bf3b3';

/// The filters for the current workspace; a new workspace starts again from
/// this month in Manila with no device or user filter.

@ProviderFor(DowntimeReportFilterState)
const downtimeReportFilterStateProvider = DowntimeReportFilterStateProvider._();

/// The filters for the current workspace; a new workspace starts again from
/// this month in Manila with no device or user filter.
final class DowntimeReportFilterStateProvider
    extends
        $NotifierProvider<DowntimeReportFilterState, DowntimeReportFilters> {
  /// The filters for the current workspace; a new workspace starts again from
  /// this month in Manila with no device or user filter.
  const DowntimeReportFilterStateProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'downtimeReportFilterStateProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$downtimeReportFilterStateHash();

  @$internal
  @override
  DowntimeReportFilterState create() => DowntimeReportFilterState();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DowntimeReportFilters value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DowntimeReportFilters>(value),
    );
  }
}

String _$downtimeReportFilterStateHash() =>
    r'ebd088b31945ac5176dedcba2821350e956f3889';

/// The filters for the current workspace; a new workspace starts again from
/// this month in Manila with no device or user filter.

abstract class _$DowntimeReportFilterState
    extends $Notifier<DowntimeReportFilters> {
  DowntimeReportFilters build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<DowntimeReportFilters, DowntimeReportFilters>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<DowntimeReportFilters, DowntimeReportFilters>,
              DowntimeReportFilters,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// The report for the filters, fresh from the server, never cached. The
/// server decides the branch scope (OFF-7).

@ProviderFor(downtimeReport)
const downtimeReportProvider = DowntimeReportProvider._();

/// The report for the filters, fresh from the server, never cached. The
/// server decides the branch scope (OFF-7).

final class DowntimeReportProvider
    extends
        $FunctionalProvider<
          AsyncValue<DowntimeReport?>,
          DowntimeReport?,
          FutureOr<DowntimeReport?>
        >
    with $FutureModifier<DowntimeReport?>, $FutureProvider<DowntimeReport?> {
  /// The report for the filters, fresh from the server, never cached. The
  /// server decides the branch scope (OFF-7).
  const DowntimeReportProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'downtimeReportProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$downtimeReportHash();

  @$internal
  @override
  $FutureProviderElement<DowntimeReport?> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<DowntimeReport?> create(Ref ref) {
    return downtimeReport(ref);
  }
}

String _$downtimeReportHash() => r'fa855a84418c6e873d9c05761ebed46a413ec1ec';

/// Opening the report without `downtime.report.view` (AC4): the server is
/// still asked, so it decides and audits; the app shows only denied.

@ProviderFor(downtimeReportDeniedProbe)
const downtimeReportDeniedProbeProvider = DowntimeReportDeniedProbeProvider._();

/// Opening the report without `downtime.report.view` (AC4): the server is
/// still asked, so it decides and audits; the app shows only denied.

final class DowntimeReportDeniedProbeProvider
    extends $FunctionalProvider<AsyncValue<void>, void, FutureOr<void>>
    with $FutureModifier<void>, $FutureProvider<void> {
  /// Opening the report without `downtime.report.view` (AC4): the server is
  /// still asked, so it decides and audits; the app shows only denied.
  const DowntimeReportDeniedProbeProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'downtimeReportDeniedProbeProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$downtimeReportDeniedProbeHash();

  @$internal
  @override
  $FutureProviderElement<void> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<void> create(Ref ref) {
    return downtimeReportDeniedProbe(ref);
  }
}

String _$downtimeReportDeniedProbeHash() =>
    r'f8c8a9addcaa2f0d00d5808601a129240fe6cb86';
