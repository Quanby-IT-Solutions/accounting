// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_scan.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(invoiceScanRepository)
const invoiceScanRepositoryProvider = InvoiceScanRepositoryProvider._();

final class InvoiceScanRepositoryProvider
    extends
        $FunctionalProvider<
          InvoiceScanRepository,
          InvoiceScanRepository,
          InvoiceScanRepository
        >
    with $Provider<InvoiceScanRepository> {
  const InvoiceScanRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'invoiceScanRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceScanRepositoryHash();

  @$internal
  @override
  $ProviderElement<InvoiceScanRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  InvoiceScanRepository create(Ref ref) {
    return invoiceScanRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(InvoiceScanRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<InvoiceScanRepository>(value),
    );
  }
}

String _$invoiceScanRepositoryHash() =>
    r'd76add713e6087791ddfb328ac2c0c6459e6edb0';
