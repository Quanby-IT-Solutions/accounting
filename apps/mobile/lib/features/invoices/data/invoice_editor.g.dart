// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_editor.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(invoiceEditorRepository)
const invoiceEditorRepositoryProvider = InvoiceEditorRepositoryProvider._();

final class InvoiceEditorRepositoryProvider
    extends
        $FunctionalProvider<
          InvoiceEditorRepository,
          InvoiceEditorRepository,
          InvoiceEditorRepository
        >
    with $Provider<InvoiceEditorRepository> {
  const InvoiceEditorRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'invoiceEditorRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceEditorRepositoryHash();

  @$internal
  @override
  $ProviderElement<InvoiceEditorRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  InvoiceEditorRepository create(Ref ref) {
    return invoiceEditorRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(InvoiceEditorRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<InvoiceEditorRepository>(value),
    );
  }
}

String _$invoiceEditorRepositoryHash() =>
    r'c0ef3034bb9b0a715d90f94ae5d58646d93805bf';
