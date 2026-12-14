// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'data_download_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(jsonSharePlatform)
const jsonSharePlatformProvider = JsonSharePlatformProvider._();

final class JsonSharePlatformProvider
    extends
        $FunctionalProvider<
          JsonSharePlatform,
          JsonSharePlatform,
          JsonSharePlatform
        >
    with $Provider<JsonSharePlatform> {
  const JsonSharePlatformProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'jsonSharePlatformProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$jsonSharePlatformHash();

  @$internal
  @override
  $ProviderElement<JsonSharePlatform> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  JsonSharePlatform create(Ref ref) {
    return jsonSharePlatform(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(JsonSharePlatform value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<JsonSharePlatform>(value),
    );
  }
}

String _$jsonSharePlatformHash() => r'bd0f5dc44c4ef61d16c6621543953a4f20f42010';

@ProviderFor(dataDownloader)
const dataDownloaderProvider = DataDownloaderProvider._();

final class DataDownloaderProvider
    extends $FunctionalProvider<DataDownloader, DataDownloader, DataDownloader>
    with $Provider<DataDownloader> {
  const DataDownloaderProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'dataDownloaderProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$dataDownloaderHash();

  @$internal
  @override
  $ProviderElement<DataDownloader> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  DataDownloader create(Ref ref) {
    return dataDownloader(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DataDownloader value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DataDownloader>(value),
    );
  }
}

String _$dataDownloaderHash() => r'7f8366962e8ad4825f577c1b7cea69628f726cc9';

/// One record's data downloads (INV-15, CRD-7), keyed by the record
/// (`invoice-<id>`, `memo-<id>`). A new workspace starts it again from
/// nothing; an answer for the old one is dropped (P03).

@ProviderFor(DataDownloads)
const dataDownloadsProvider = DataDownloadsFamily._();

/// One record's data downloads (INV-15, CRD-7), keyed by the record
/// (`invoice-<id>`, `memo-<id>`). A new workspace starts it again from
/// nothing; an answer for the old one is dropped (P03).
final class DataDownloadsProvider
    extends $NotifierProvider<DataDownloads, DataDownloadState> {
  /// One record's data downloads (INV-15, CRD-7), keyed by the record
  /// (`invoice-<id>`, `memo-<id>`). A new workspace starts it again from
  /// nothing; an answer for the old one is dropped (P03).
  const DataDownloadsProvider._({
    required DataDownloadsFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'dataDownloadsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$dataDownloadsHash();

  @override
  String toString() {
    return r'dataDownloadsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  DataDownloads create() => DataDownloads();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DataDownloadState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DataDownloadState>(value),
    );
  }

  @override
  bool operator ==(Object other) {
    return other is DataDownloadsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$dataDownloadsHash() => r'0cfe78eedd377d9ac10867d13665d5d6c3822ef4';

/// One record's data downloads (INV-15, CRD-7), keyed by the record
/// (`invoice-<id>`, `memo-<id>`). A new workspace starts it again from
/// nothing; an answer for the old one is dropped (P03).

final class DataDownloadsFamily extends $Family
    with
        $ClassFamilyOverride<
          DataDownloads,
          DataDownloadState,
          DataDownloadState,
          DataDownloadState,
          String
        > {
  const DataDownloadsFamily._()
    : super(
        retry: null,
        name: r'dataDownloadsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// One record's data downloads (INV-15, CRD-7), keyed by the record
  /// (`invoice-<id>`, `memo-<id>`). A new workspace starts it again from
  /// nothing; an answer for the old one is dropped (P03).

  DataDownloadsProvider call(String record) =>
      DataDownloadsProvider._(argument: record, from: this);

  @override
  String toString() => r'dataDownloadsProvider';
}

/// One record's data downloads (INV-15, CRD-7), keyed by the record
/// (`invoice-<id>`, `memo-<id>`). A new workspace starts it again from
/// nothing; an answer for the old one is dropped (P03).

abstract class _$DataDownloads extends $Notifier<DataDownloadState> {
  late final _$args = ref.$arg as String;
  String get record => _$args;

  DataDownloadState build(String record);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args);
    final ref = this.ref as $Ref<DataDownloadState, DataDownloadState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<DataDownloadState, DataDownloadState>,
              DataDownloadState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
