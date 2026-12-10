// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'dashboard_export_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(csvSharePlatform)
const csvSharePlatformProvider = CsvSharePlatformProvider._();

final class CsvSharePlatformProvider
    extends
        $FunctionalProvider<
          CsvSharePlatform,
          CsvSharePlatform,
          CsvSharePlatform
        >
    with $Provider<CsvSharePlatform> {
  const CsvSharePlatformProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'csvSharePlatformProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$csvSharePlatformHash();

  @$internal
  @override
  $ProviderElement<CsvSharePlatform> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  CsvSharePlatform create(Ref ref) {
    return csvSharePlatform(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CsvSharePlatform value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CsvSharePlatform>(value),
    );
  }
}

String _$csvSharePlatformHash() => r'3c6fc8b97ed0b9ba768fc7c39c70169548d9d3a3';

/// Where an export is written for the moment it is shared: an `exports`
/// folder inside the workspace's cache directory (WSP-2), so a switch,
/// sign-out or access loss purges it with the workspace.

@ProviderFor(csvExportDirectory)
const csvExportDirectoryProvider = CsvExportDirectoryProvider._();

/// Where an export is written for the moment it is shared: an `exports`
/// folder inside the workspace's cache directory (WSP-2), so a switch,
/// sign-out or access loss purges it with the workspace.

final class CsvExportDirectoryProvider
    extends
        $FunctionalProvider<
          Future<Directory> Function(Workspace),
          Future<Directory> Function(Workspace),
          Future<Directory> Function(Workspace)
        >
    with $Provider<Future<Directory> Function(Workspace)> {
  /// Where an export is written for the moment it is shared: an `exports`
  /// folder inside the workspace's cache directory (WSP-2), so a switch,
  /// sign-out or access loss purges it with the workspace.
  const CsvExportDirectoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'csvExportDirectoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$csvExportDirectoryHash();

  @$internal
  @override
  $ProviderElement<Future<Directory> Function(Workspace)> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  Future<Directory> Function(Workspace) create(Ref ref) {
    return csvExportDirectory(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(Future<Directory> Function(Workspace) value) {
    return $ProviderOverride(
      origin: this,
      providerOverride:
          $SyncValueProvider<Future<Directory> Function(Workspace)>(value),
    );
  }
}

String _$csvExportDirectoryHash() =>
    r'da6b4d526abfaa0cbdbf1c2dcd9601fece9e5236';

@ProviderFor(csvExporter)
const csvExporterProvider = CsvExporterProvider._();

final class CsvExporterProvider
    extends $FunctionalProvider<CsvExporter, CsvExporter, CsvExporter>
    with $Provider<CsvExporter> {
  const CsvExporterProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'csvExporterProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$csvExporterHash();

  @$internal
  @override
  $ProviderElement<CsvExporter> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  CsvExporter create(Ref ref) {
    return csvExporter(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CsvExporter value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CsvExporter>(value),
    );
  }
}

String _$csvExporterHash() => r'ac1dd6596086174780fe65b7669705372bcbc130';

/// The dashboard's CSV export (DSH-2). A new workspace or new filters start
/// it again from nothing; an answer for the old ones is dropped (P03).

@ProviderFor(DashboardExport)
const dashboardExportProvider = DashboardExportProvider._();

/// The dashboard's CSV export (DSH-2). A new workspace or new filters start
/// it again from nothing; an answer for the old ones is dropped (P03).
final class DashboardExportProvider
    extends $NotifierProvider<DashboardExport, DashboardExportState> {
  /// The dashboard's CSV export (DSH-2). A new workspace or new filters start
  /// it again from nothing; an answer for the old ones is dropped (P03).
  const DashboardExportProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'dashboardExportProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$dashboardExportHash();

  @$internal
  @override
  DashboardExport create() => DashboardExport();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DashboardExportState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DashboardExportState>(value),
    );
  }
}

String _$dashboardExportHash() => r'72fa091c7de4c795d9a5d8d7f5a70003ec516aa3';

/// The dashboard's CSV export (DSH-2). A new workspace or new filters start
/// it again from nothing; an answer for the old ones is dropped (P03).

abstract class _$DashboardExport extends $Notifier<DashboardExportState> {
  DashboardExportState build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<DashboardExportState, DashboardExportState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<DashboardExportState, DashboardExportState>,
              DashboardExportState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
