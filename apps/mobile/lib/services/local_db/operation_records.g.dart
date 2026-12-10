// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'operation_records.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The operation store, in the user's encrypted local database (the same
/// `LocalDatabase(env,user)` as the WSP-2 cache, so a sign-out purge removes
/// it too).

@ProviderFor(operationRecordStore)
const operationRecordStoreProvider = OperationRecordStoreProvider._();

/// The operation store, in the user's encrypted local database (the same
/// `LocalDatabase(env,user)` as the WSP-2 cache, so a sign-out purge removes
/// it too).

final class OperationRecordStoreProvider
    extends
        $FunctionalProvider<
          OperationRecordStore,
          OperationRecordStore,
          OperationRecordStore
        >
    with $Provider<OperationRecordStore> {
  /// The operation store, in the user's encrypted local database (the same
  /// `LocalDatabase(env,user)` as the WSP-2 cache, so a sign-out purge removes
  /// it too).
  const OperationRecordStoreProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'operationRecordStoreProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$operationRecordStoreHash();

  @$internal
  @override
  $ProviderElement<OperationRecordStore> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  OperationRecordStore create(Ref ref) {
    return operationRecordStore(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(OperationRecordStore value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<OperationRecordStore>(value),
    );
  }
}

String _$operationRecordStoreHash() =>
    r'74d4d896b2c523adff13dcc1ab79e2c558cd1c23';
