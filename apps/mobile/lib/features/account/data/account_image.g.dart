// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'account_image.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(accountImagePicker)
final accountImagePickerProvider = AccountImagePickerProvider._();

final class AccountImagePickerProvider
    extends
        $FunctionalProvider<
          AccountImagePicker,
          AccountImagePicker,
          AccountImagePicker
        >
    with $Provider<AccountImagePicker> {
  AccountImagePickerProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'accountImagePickerProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$accountImagePickerHash();

  @$internal
  @override
  $ProviderElement<AccountImagePicker> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  AccountImagePicker create(Ref ref) {
    return accountImagePicker(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(AccountImagePicker value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<AccountImagePicker>(value),
    );
  }
}

String _$accountImagePickerHash() =>
    r'ec292fb6dd84fb21050c5b2c3d2e21a9430ec9e8';

/// [cleanSignature], replaceable in widget tests (decoding needs real time).

@ProviderFor(signatureCleaner)
final signatureCleanerProvider = SignatureCleanerProvider._();

/// [cleanSignature], replaceable in widget tests (decoding needs real time).

final class SignatureCleanerProvider
    extends
        $FunctionalProvider<
          Future<PreparedImage> Function(PreparedImage),
          Future<PreparedImage> Function(PreparedImage),
          Future<PreparedImage> Function(PreparedImage)
        >
    with $Provider<Future<PreparedImage> Function(PreparedImage)> {
  /// [cleanSignature], replaceable in widget tests (decoding needs real time).
  SignatureCleanerProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'signatureCleanerProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$signatureCleanerHash();

  @$internal
  @override
  $ProviderElement<Future<PreparedImage> Function(PreparedImage)>
  $createElement($ProviderPointer pointer) => $ProviderElement(pointer);

  @override
  Future<PreparedImage> Function(PreparedImage) create(Ref ref) {
    return signatureCleaner(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(
    Future<PreparedImage> Function(PreparedImage) value,
  ) {
    return $ProviderOverride(
      origin: this,
      providerOverride:
          $SyncValueProvider<Future<PreparedImage> Function(PreparedImage)>(
            value,
          ),
    );
  }
}

String _$signatureCleanerHash() => r'e8f69c421e2b756f0160c5c73366b64aa705af40';
