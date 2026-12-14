// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_layout_preview.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(invoiceLayoutRepository)
const invoiceLayoutRepositoryProvider = InvoiceLayoutRepositoryProvider._();

final class InvoiceLayoutRepositoryProvider
    extends
        $FunctionalProvider<
          InvoiceLayoutRepository,
          InvoiceLayoutRepository,
          InvoiceLayoutRepository
        >
    with $Provider<InvoiceLayoutRepository> {
  const InvoiceLayoutRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'invoiceLayoutRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceLayoutRepositoryHash();

  @$internal
  @override
  $ProviderElement<InvoiceLayoutRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  InvoiceLayoutRepository create(Ref ref) {
    return invoiceLayoutRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(InvoiceLayoutRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<InvoiceLayoutRepository>(value),
    );
  }
}

String _$invoiceLayoutRepositoryHash() =>
    r'0933515f254cee3dbc55aaa68fa18708c982d095';
