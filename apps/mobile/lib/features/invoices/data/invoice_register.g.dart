// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_register.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(invoiceRegisterRepository)
const invoiceRegisterRepositoryProvider = InvoiceRegisterRepositoryProvider._();

final class InvoiceRegisterRepositoryProvider
    extends
        $FunctionalProvider<
          InvoiceRegisterRepository,
          InvoiceRegisterRepository,
          InvoiceRegisterRepository
        >
    with $Provider<InvoiceRegisterRepository> {
  const InvoiceRegisterRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'invoiceRegisterRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceRegisterRepositoryHash();

  @$internal
  @override
  $ProviderElement<InvoiceRegisterRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  InvoiceRegisterRepository create(Ref ref) {
    return invoiceRegisterRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(InvoiceRegisterRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<InvoiceRegisterRepository>(value),
    );
  }
}

String _$invoiceRegisterRepositoryHash() =>
    r'7a54c4084dbf27c967756d2ac1e7c94f4e387c32';
