// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'public_buyer_invoice_screen.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The bound invoice for [token] (`publicInvoice`). Disposed with the screen
/// and never cached, so the token lives only while the buyer view is open.

@ProviderFor(publicBuyerInvoice)
const publicBuyerInvoiceProvider = PublicBuyerInvoiceFamily._();

/// The bound invoice for [token] (`publicInvoice`). Disposed with the screen
/// and never cached, so the token lives only while the buyer view is open.

final class PublicBuyerInvoiceProvider
    extends
        $FunctionalProvider<
          AsyncValue<PublicBuyerInvoice>,
          PublicBuyerInvoice,
          FutureOr<PublicBuyerInvoice>
        >
    with
        $FutureModifier<PublicBuyerInvoice>,
        $FutureProvider<PublicBuyerInvoice> {
  /// The bound invoice for [token] (`publicInvoice`). Disposed with the screen
  /// and never cached, so the token lives only while the buyer view is open.
  const PublicBuyerInvoiceProvider._({
    required PublicBuyerInvoiceFamily super.from,
    required String super.argument,
  }) : super(
         retry: _noRetry,
         name: r'publicBuyerInvoiceProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$publicBuyerInvoiceHash();

  @override
  String toString() {
    return r'publicBuyerInvoiceProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<PublicBuyerInvoice> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<PublicBuyerInvoice> create(Ref ref) {
    final argument = this.argument as String;
    return publicBuyerInvoice(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is PublicBuyerInvoiceProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$publicBuyerInvoiceHash() =>
    r'fc50c11016275f4e8d50d66b84d70a82a9ab28e6';

/// The bound invoice for [token] (`publicInvoice`). Disposed with the screen
/// and never cached, so the token lives only while the buyer view is open.

final class PublicBuyerInvoiceFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<PublicBuyerInvoice>, String> {
  const PublicBuyerInvoiceFamily._()
    : super(
        retry: _noRetry,
        name: r'publicBuyerInvoiceProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// The bound invoice for [token] (`publicInvoice`). Disposed with the screen
  /// and never cached, so the token lives only while the buyer view is open.

  PublicBuyerInvoiceProvider call(String token) =>
      PublicBuyerInvoiceProvider._(argument: token, from: this);

  @override
  String toString() => r'publicBuyerInvoiceProvider';
}

/// Its PDF (`publicInvoicePdf`), read only after the invoice answered.

@ProviderFor(publicBuyerPdf)
const publicBuyerPdfProvider = PublicBuyerPdfFamily._();

/// Its PDF (`publicInvoicePdf`), read only after the invoice answered.

final class PublicBuyerPdfProvider
    extends
        $FunctionalProvider<
          AsyncValue<PublicBuyerPdf>,
          PublicBuyerPdf,
          FutureOr<PublicBuyerPdf>
        >
    with $FutureModifier<PublicBuyerPdf>, $FutureProvider<PublicBuyerPdf> {
  /// Its PDF (`publicInvoicePdf`), read only after the invoice answered.
  const PublicBuyerPdfProvider._({
    required PublicBuyerPdfFamily super.from,
    required String super.argument,
  }) : super(
         retry: _noRetry,
         name: r'publicBuyerPdfProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$publicBuyerPdfHash();

  @override
  String toString() {
    return r'publicBuyerPdfProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<PublicBuyerPdf> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<PublicBuyerPdf> create(Ref ref) {
    final argument = this.argument as String;
    return publicBuyerPdf(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is PublicBuyerPdfProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$publicBuyerPdfHash() => r'8f55f68e3a51cfe219306c52f19d1427c95b8411';

/// Its PDF (`publicInvoicePdf`), read only after the invoice answered.

final class PublicBuyerPdfFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<PublicBuyerPdf>, String> {
  const PublicBuyerPdfFamily._()
    : super(
        retry: _noRetry,
        name: r'publicBuyerPdfProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Its PDF (`publicInvoicePdf`), read only after the invoice answered.

  PublicBuyerPdfProvider call(String token) =>
      PublicBuyerPdfProvider._(argument: token, from: this);

  @override
  String toString() => r'publicBuyerPdfProvider';
}
