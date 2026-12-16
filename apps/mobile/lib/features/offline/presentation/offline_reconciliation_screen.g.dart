// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'offline_reconciliation_screen.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// Historical reserved blocks, fresh, never cached (`downtime.numbers.view`).

@ProviderFor(offlineNumberBlocks)
const offlineNumberBlocksProvider = OfflineNumberBlocksProvider._();

/// Historical reserved blocks, fresh, never cached (`downtime.numbers.view`).

final class OfflineNumberBlocksProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<OfflineNumberBlock>?>,
          List<OfflineNumberBlock>?,
          FutureOr<List<OfflineNumberBlock>?>
        >
    with
        $FutureModifier<List<OfflineNumberBlock>?>,
        $FutureProvider<List<OfflineNumberBlock>?> {
  /// Historical reserved blocks, fresh, never cached (`downtime.numbers.view`).
  const OfflineNumberBlocksProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'offlineNumberBlocksProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlineNumberBlocksHash();

  @$internal
  @override
  $FutureProviderElement<List<OfflineNumberBlock>?> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<OfflineNumberBlock>?> create(Ref ref) {
    return offlineNumberBlocks(ref);
  }
}

String _$offlineNumberBlocksHash() =>
    r'fc4d7e821581641a59c54427d6d6bb5b75583ac6';

/// Offline references mapped to server serials and the adjustment notices,
/// fresh, never cached (`downtime.reconciliation.view`). The server limits
/// assigned-branch staff to their branch (OFF-6).

@ProviderFor(offlineReconciliationRead)
const offlineReconciliationReadProvider = OfflineReconciliationReadProvider._();

/// Offline references mapped to server serials and the adjustment notices,
/// fresh, never cached (`downtime.reconciliation.view`). The server limits
/// assigned-branch staff to their branch (OFF-6).

final class OfflineReconciliationReadProvider
    extends
        $FunctionalProvider<
          AsyncValue<OfflineReconciliation?>,
          OfflineReconciliation?,
          FutureOr<OfflineReconciliation?>
        >
    with
        $FutureModifier<OfflineReconciliation?>,
        $FutureProvider<OfflineReconciliation?> {
  /// Offline references mapped to server serials and the adjustment notices,
  /// fresh, never cached (`downtime.reconciliation.view`). The server limits
  /// assigned-branch staff to their branch (OFF-6).
  const OfflineReconciliationReadProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'offlineReconciliationReadProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlineReconciliationReadHash();

  @$internal
  @override
  $FutureProviderElement<OfflineReconciliation?> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<OfflineReconciliation?> create(Ref ref) {
    return offlineReconciliationRead(ref);
  }
}

String _$offlineReconciliationReadHash() =>
    r'cfb0d9a26cd5035892ecf68d9826b19d3611a2cf';

/// Opening the screen with none of its keys (AC4): the server is still asked, so
/// it decides and audits; the app shows only denied.

@ProviderFor(reconciliationDeniedProbe)
const reconciliationDeniedProbeProvider = ReconciliationDeniedProbeProvider._();

/// Opening the screen with none of its keys (AC4): the server is still asked, so
/// it decides and audits; the app shows only denied.

final class ReconciliationDeniedProbeProvider
    extends $FunctionalProvider<AsyncValue<void>, void, FutureOr<void>>
    with $FutureModifier<void>, $FutureProvider<void> {
  /// Opening the screen with none of its keys (AC4): the server is still asked, so
  /// it decides and audits; the app shows only denied.
  const ReconciliationDeniedProbeProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'reconciliationDeniedProbeProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$reconciliationDeniedProbeHash();

  @$internal
  @override
  $FutureProviderElement<void> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<void> create(Ref ref) {
    return reconciliationDeniedProbe(ref);
  }
}

String _$reconciliationDeniedProbeHash() =>
    r'1cc14e0a6b93abc16f04d1a7c422aebf52950115';

/// A notice PDF as the server rendered it. Never cached; rebuilt (and so
/// dropped) on a workspace change.

@ProviderFor(offlineNoticePdf)
const offlineNoticePdfProvider = OfflineNoticePdfFamily._();

/// A notice PDF as the server rendered it. Never cached; rebuilt (and so
/// dropped) on a workspace change.

final class OfflineNoticePdfProvider
    extends
        $FunctionalProvider<
          AsyncValue<Uint8List>,
          Uint8List,
          FutureOr<Uint8List>
        >
    with $FutureModifier<Uint8List>, $FutureProvider<Uint8List> {
  /// A notice PDF as the server rendered it. Never cached; rebuilt (and so
  /// dropped) on a workspace change.
  const OfflineNoticePdfProvider._({
    required OfflineNoticePdfFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'offlineNoticePdfProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$offlineNoticePdfHash();

  @override
  String toString() {
    return r'offlineNoticePdfProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<Uint8List> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<Uint8List> create(Ref ref) {
    final argument = this.argument as int;
    return offlineNoticePdf(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is OfflineNoticePdfProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$offlineNoticePdfHash() => r'1f497837bc951b8af31a6e71f3d0ab87adb0329e';

/// A notice PDF as the server rendered it. Never cached; rebuilt (and so
/// dropped) on a workspace change.

final class OfflineNoticePdfFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<Uint8List>, int> {
  const OfflineNoticePdfFamily._()
    : super(
        retry: _noRetry,
        name: r'offlineNoticePdfProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// A notice PDF as the server rendered it. Never cached; rebuilt (and so
  /// dropped) on a workspace change.

  OfflineNoticePdfProvider call(int id) =>
      OfflineNoticePdfProvider._(argument: id, from: this);

  @override
  String toString() => r'offlineNoticePdfProvider';
}
