// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_template.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(invoiceTemplateRepository)
const invoiceTemplateRepositoryProvider = InvoiceTemplateRepositoryProvider._();

final class InvoiceTemplateRepositoryProvider
    extends
        $FunctionalProvider<
          InvoiceTemplateRepository,
          InvoiceTemplateRepository,
          InvoiceTemplateRepository
        >
    with $Provider<InvoiceTemplateRepository> {
  const InvoiceTemplateRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'invoiceTemplateRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceTemplateRepositoryHash();

  @$internal
  @override
  $ProviderElement<InvoiceTemplateRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  InvoiceTemplateRepository create(Ref ref) {
    return invoiceTemplateRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(InvoiceTemplateRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<InvoiceTemplateRepository>(value),
    );
  }
}

String _$invoiceTemplateRepositoryHash() =>
    r'66f568b122d6b18d7116d5f7dd9088160462d80b';
