// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_draft_edit.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(invoiceDraftEditRepository)
const invoiceDraftEditRepositoryProvider =
    InvoiceDraftEditRepositoryProvider._();

final class InvoiceDraftEditRepositoryProvider
    extends
        $FunctionalProvider<
          InvoiceDraftEditRepository,
          InvoiceDraftEditRepository,
          InvoiceDraftEditRepository
        >
    with $Provider<InvoiceDraftEditRepository> {
  const InvoiceDraftEditRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'invoiceDraftEditRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceDraftEditRepositoryHash();

  @$internal
  @override
  $ProviderElement<InvoiceDraftEditRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  InvoiceDraftEditRepository create(Ref ref) {
    return invoiceDraftEditRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(InvoiceDraftEditRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<InvoiceDraftEditRepository>(value),
    );
  }
}

String _$invoiceDraftEditRepositoryHash() =>
    r'52390f1430fa29b44ceda6275d0eae4b7d754d67';
