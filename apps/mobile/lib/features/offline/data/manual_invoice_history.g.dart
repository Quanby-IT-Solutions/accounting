// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'manual_invoice_history.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(manualInvoiceHistoryRepository)
const manualInvoiceHistoryRepositoryProvider =
    ManualInvoiceHistoryRepositoryProvider._();

final class ManualInvoiceHistoryRepositoryProvider
    extends
        $FunctionalProvider<
          ManualInvoiceHistoryRepository,
          ManualInvoiceHistoryRepository,
          ManualInvoiceHistoryRepository
        >
    with $Provider<ManualInvoiceHistoryRepository> {
  const ManualInvoiceHistoryRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'manualInvoiceHistoryRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$manualInvoiceHistoryRepositoryHash();

  @$internal
  @override
  $ProviderElement<ManualInvoiceHistoryRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  ManualInvoiceHistoryRepository create(Ref ref) {
    return manualInvoiceHistoryRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(ManualInvoiceHistoryRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<ManualInvoiceHistoryRepository>(
        value,
      ),
    );
  }
}

String _$manualInvoiceHistoryRepositoryHash() =>
    r'57adc8225a68473753ba960e51a1ef8c555d4659';
