// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'dashboard_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The dashboard filters for the current workspace. A new workspace (a switch,
/// or a resume that rebinds it) starts again from the last 12 months
/// in Manila (RON-412).

@ProviderFor(DashboardFilters)
const dashboardFiltersProvider = DashboardFiltersProvider._();

/// The dashboard filters for the current workspace. A new workspace (a switch,
/// or a resume that rebinds it) starts again from the last 12 months
/// in Manila (RON-412).
final class DashboardFiltersProvider
    extends $NotifierProvider<DashboardFilters, ReportFilters> {
  /// The dashboard filters for the current workspace. A new workspace (a switch,
  /// or a resume that rebinds it) starts again from the last 12 months
  /// in Manila (RON-412).
  const DashboardFiltersProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'dashboardFiltersProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$dashboardFiltersHash();

  @$internal
  @override
  DashboardFilters create() => DashboardFilters();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(ReportFilters value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<ReportFilters>(value),
    );
  }
}

String _$dashboardFiltersHash() => r'11e304cd6ad9532025a3aff642f9120d3c7bbd77';

/// The dashboard filters for the current workspace. A new workspace (a switch,
/// or a resume that rebinds it) starts again from the last 12 months
/// in Manila (RON-412).

abstract class _$DashboardFilters extends $Notifier<ReportFilters> {
  ReportFilters build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<ReportFilters, ReportFilters>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<ReportFilters, ReportFilters>,
              ReportFilters,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// The clock "today" is taken from (tests move it).

@ProviderFor(dashboardClock)
const dashboardClockProvider = DashboardClockProvider._();

/// The clock "today" is taken from (tests move it).

final class DashboardClockProvider
    extends
        $FunctionalProvider<
          DateTime Function(),
          DateTime Function(),
          DateTime Function()
        >
    with $Provider<DateTime Function()> {
  /// The clock "today" is taken from (tests move it).
  const DashboardClockProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'dashboardClockProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$dashboardClockHash();

  @$internal
  @override
  $ProviderElement<DateTime Function()> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  DateTime Function() create(Ref ref) {
    return dashboardClock(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DateTime Function() value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DateTime Function()>(value),
    );
  }
}

String _$dashboardClockHash() => r'a633714f33c74874a9b2b983b56308b9c01caf92';

/// The server's report for the current workspace and filters. Only asked for
/// when the user holds `dashboard.report.view`; the server still decides.

@ProviderFor(dashboardReport)
const dashboardReportProvider = DashboardReportProvider._();

/// The server's report for the current workspace and filters. Only asked for
/// when the user holds `dashboard.report.view`; the server still decides.

final class DashboardReportProvider
    extends
        $FunctionalProvider<
          AsyncValue<DashboardReport?>,
          DashboardReport?,
          FutureOr<DashboardReport?>
        >
    with $FutureModifier<DashboardReport?>, $FutureProvider<DashboardReport?> {
  /// The server's report for the current workspace and filters. Only asked for
  /// when the user holds `dashboard.report.view`; the server still decides.
  const DashboardReportProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'dashboardReportProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$dashboardReportHash();

  @$internal
  @override
  $FutureProviderElement<DashboardReport?> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<DashboardReport?> create(Ref ref) {
    return dashboardReport(ref);
  }
}

String _$dashboardReportHash() => r'f244a92a1471ce6f49a0acb61c8198716d6e3e5f';

/// The branches "All branches" can be narrowed to (administrators only);
/// `null` in a branch workspace, where the branch is the workspace's.

@ProviderFor(dashboardBranches)
const dashboardBranchesProvider = DashboardBranchesProvider._();

/// The branches "All branches" can be narrowed to (administrators only);
/// `null` in a branch workspace, where the branch is the workspace's.

final class DashboardBranchesProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<BranchWorkspace>?>,
          List<BranchWorkspace>?,
          FutureOr<List<BranchWorkspace>?>
        >
    with
        $FutureModifier<List<BranchWorkspace>?>,
        $FutureProvider<List<BranchWorkspace>?> {
  /// The branches "All branches" can be narrowed to (administrators only);
  /// `null` in a branch workspace, where the branch is the workspace's.
  const DashboardBranchesProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'dashboardBranchesProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$dashboardBranchesHash();

  @$internal
  @override
  $FutureProviderElement<List<BranchWorkspace>?> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<BranchWorkspace>?> create(Ref ref) {
    return dashboardBranches(ref);
  }
}

String _$dashboardBranchesHash() => r'0f24c34ffdbb8ab4b7cdfb9fe03e1045e4df33ab';

/// A deep link to the dashboard without `dashboard.report.view` (DSH-1 AC5):
/// the server is still asked, so it decides and audits a refusal; whatever it
/// answers, the app shows only the denied state and keeps no numbers.

@ProviderFor(dashboardDeniedProbe)
const dashboardDeniedProbeProvider = DashboardDeniedProbeProvider._();

/// A deep link to the dashboard without `dashboard.report.view` (DSH-1 AC5):
/// the server is still asked, so it decides and audits a refusal; whatever it
/// answers, the app shows only the denied state and keeps no numbers.

final class DashboardDeniedProbeProvider
    extends $FunctionalProvider<AsyncValue<void>, void, FutureOr<void>>
    with $FutureModifier<void>, $FutureProvider<void> {
  /// A deep link to the dashboard without `dashboard.report.view` (DSH-1 AC5):
  /// the server is still asked, so it decides and audits a refusal; whatever it
  /// answers, the app shows only the denied state and keeps no numbers.
  const DashboardDeniedProbeProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'dashboardDeniedProbeProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$dashboardDeniedProbeHash();

  @$internal
  @override
  $FutureProviderElement<void> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<void> create(Ref ref) {
    return dashboardDeniedProbe(ref);
  }
}

String _$dashboardDeniedProbeHash() =>
    r'8395335daa2fb485cc34d7b7de95e789283465f1';
