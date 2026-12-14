// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'applicant_document_picker.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(applicantDocumentPicker)
const applicantDocumentPickerProvider = ApplicantDocumentPickerProvider._();

final class ApplicantDocumentPickerProvider
    extends
        $FunctionalProvider<
          ApplicantDocumentPicker,
          ApplicantDocumentPicker,
          ApplicantDocumentPicker
        >
    with $Provider<ApplicantDocumentPicker> {
  const ApplicantDocumentPickerProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'applicantDocumentPickerProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$applicantDocumentPickerHash();

  @$internal
  @override
  $ProviderElement<ApplicantDocumentPicker> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  ApplicantDocumentPicker create(Ref ref) {
    return applicantDocumentPicker(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(ApplicantDocumentPicker value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<ApplicantDocumentPicker>(value),
    );
  }
}

String _$applicantDocumentPickerHash() =>
    r'34a75ddb95768cc21ba1bb601f84f96779da23f8';
