// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'customers_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The current workspace's customers, fresh from the server. A switch starts
/// from loading, so another company's customers are never shown (P03).

@ProviderFor(customers)
const customersProvider = CustomersProvider._();

/// The current workspace's customers, fresh from the server. A switch starts
/// from loading, so another company's customers are never shown (P03).

final class CustomersProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<Customer>>,
          List<Customer>,
          FutureOr<List<Customer>>
        >
    with $FutureModifier<List<Customer>>, $FutureProvider<List<Customer>> {
  /// The current workspace's customers, fresh from the server. A switch starts
  /// from loading, so another company's customers are never shown (P03).
  const CustomersProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'customersProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$customersHash();

  @$internal
  @override
  $FutureProviderElement<List<Customer>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<Customer>> create(Ref ref) {
    return customers(ref);
  }
}

String _$customersHash() => r'ad830b45d1f7136cb7729738c0a0ff79ea53359b';
