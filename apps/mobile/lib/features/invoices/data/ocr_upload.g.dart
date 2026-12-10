// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'ocr_upload.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(ocrUploadClient)
const ocrUploadClientProvider = OcrUploadClientProvider._();

final class OcrUploadClientProvider
    extends
        $FunctionalProvider<OcrUploadClient, OcrUploadClient, OcrUploadClient>
    with $Provider<OcrUploadClient> {
  const OcrUploadClientProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'ocrUploadClientProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$ocrUploadClientHash();

  @$internal
  @override
  $ProviderElement<OcrUploadClient> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  OcrUploadClient create(Ref ref) {
    return ocrUploadClient(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(OcrUploadClient value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<OcrUploadClient>(value),
    );
  }
}

String _$ocrUploadClientHash() => r'9146bf2b6bd197173ac3fe05392280bb9e5fdb0b';
