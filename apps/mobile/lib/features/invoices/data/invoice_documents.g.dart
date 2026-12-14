// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_documents.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(invoiceDocumentsRepository)
const invoiceDocumentsRepositoryProvider =
    InvoiceDocumentsRepositoryProvider._();

final class InvoiceDocumentsRepositoryProvider
    extends
        $FunctionalProvider<
          InvoiceDocumentsRepository,
          InvoiceDocumentsRepository,
          InvoiceDocumentsRepository
        >
    with $Provider<InvoiceDocumentsRepository> {
  const InvoiceDocumentsRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'invoiceDocumentsRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceDocumentsRepositoryHash();

  @$internal
  @override
  $ProviderElement<InvoiceDocumentsRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  InvoiceDocumentsRepository create(Ref ref) {
    return invoiceDocumentsRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(InvoiceDocumentsRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<InvoiceDocumentsRepository>(value),
    );
  }
}

String _$invoiceDocumentsRepositoryHash() =>
    r'2b184ae6a6b8eb95392d680cd51498c67b5e5c7a';
