// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_template_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// [format] `null` picks the default for the company's registration, which
/// the server tells with the VAT template (the layout is chosen before
/// anything is shown). The seller the server reports must be the workspace's
/// company before anything can be edited.

@ProviderFor(invoiceTemplate)
const invoiceTemplateProvider = InvoiceTemplateFamily._();

/// [format] `null` picks the default for the company's registration, which
/// the server tells with the VAT template (the layout is chosen before
/// anything is shown). The seller the server reports must be the workspace's
/// company before anything can be edited.

final class InvoiceTemplateProvider
    extends
        $FunctionalProvider<
          AsyncValue<InvoiceTemplateData>,
          InvoiceTemplateData,
          FutureOr<InvoiceTemplateData>
        >
    with
        $FutureModifier<InvoiceTemplateData>,
        $FutureProvider<InvoiceTemplateData> {
  /// [format] `null` picks the default for the company's registration, which
  /// the server tells with the VAT template (the layout is chosen before
  /// anything is shown). The seller the server reports must be the workspace's
  /// company before anything can be edited.
  const InvoiceTemplateProvider._({
    required InvoiceTemplateFamily super.from,
    required InvoiceFormat? super.argument,
  }) : super(
         retry: _noRetry,
         name: r'invoiceTemplateProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$invoiceTemplateHash();

  @override
  String toString() {
    return r'invoiceTemplateProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<InvoiceTemplateData> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<InvoiceTemplateData> create(Ref ref) {
    final argument = this.argument as InvoiceFormat?;
    return invoiceTemplate(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is InvoiceTemplateProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$invoiceTemplateHash() => r'66e57f6af7e9d5ec7763c6ae322f2b02b4bfbea4';

/// [format] `null` picks the default for the company's registration, which
/// the server tells with the VAT template (the layout is chosen before
/// anything is shown). The seller the server reports must be the workspace's
/// company before anything can be edited.

final class InvoiceTemplateFamily extends $Family
    with
        $FunctionalFamilyOverride<
          FutureOr<InvoiceTemplateData>,
          InvoiceFormat?
        > {
  const InvoiceTemplateFamily._()
    : super(
        retry: _noRetry,
        name: r'invoiceTemplateProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// [format] `null` picks the default for the company's registration, which
  /// the server tells with the VAT template (the layout is chosen before
  /// anything is shown). The seller the server reports must be the workspace's
  /// company before anything can be edited.

  InvoiceTemplateProvider call(InvoiceFormat? format) =>
      InvoiceTemplateProvider._(argument: format, from: this);

  @override
  String toString() => r'invoiceTemplateProvider';
}

/// The saved series, for the read-only overview.

@ProviderFor(invoiceBranchSeries)
const invoiceBranchSeriesProvider = InvoiceBranchSeriesProvider._();

/// The saved series, for the read-only overview.

final class InvoiceBranchSeriesProvider
    extends
        $FunctionalProvider<
          AsyncValue<BranchSeries>,
          BranchSeries,
          FutureOr<BranchSeries>
        >
    with $FutureModifier<BranchSeries>, $FutureProvider<BranchSeries> {
  /// The saved series, for the read-only overview.
  const InvoiceBranchSeriesProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'invoiceBranchSeriesProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceBranchSeriesHash();

  @$internal
  @override
  $FutureProviderElement<BranchSeries> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<BranchSeries> create(Ref ref) {
    return invoiceBranchSeries(ref);
  }
}

String _$invoiceBranchSeriesHash() =>
    r'd2177547d8732d45c57e5f1d4379fc800dac0b8b';

@ProviderFor(logoPicker)
const logoPickerProvider = LogoPickerProvider._();

final class LogoPickerProvider
    extends $FunctionalProvider<LogoPicker, LogoPicker, LogoPicker>
    with $Provider<LogoPicker> {
  const LogoPickerProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'logoPickerProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$logoPickerHash();

  @$internal
  @override
  $ProviderElement<LogoPicker> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  LogoPicker create(Ref ref) {
    return logoPicker(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(LogoPicker value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<LogoPicker>(value),
    );
  }
}

String _$logoPickerHash() => r'945272e54a562fbef03ad97b1207441e3cc1a283';
