// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'ocr_capture.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(ocrSourcePicker)
const ocrSourcePickerProvider = OcrSourcePickerProvider._();

final class OcrSourcePickerProvider
    extends
        $FunctionalProvider<OcrSourcePicker, OcrSourcePicker, OcrSourcePicker>
    with $Provider<OcrSourcePicker> {
  const OcrSourcePickerProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'ocrSourcePickerProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$ocrSourcePickerHash();

  @$internal
  @override
  $ProviderElement<OcrSourcePicker> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  OcrSourcePicker create(Ref ref) {
    return ocrSourcePicker(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(OcrSourcePicker value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<OcrSourcePicker>(value),
    );
  }
}

String _$ocrSourcePickerHash() => r'a4ea3487be7a97f768d965b2cbabb85800914332';
