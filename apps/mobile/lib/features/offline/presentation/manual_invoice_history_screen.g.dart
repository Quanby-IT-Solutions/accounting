// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'manual_invoice_history_screen.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The clock "this month" is taken from (tests move it).

@ProviderFor(manualHistoryClock)
const manualHistoryClockProvider = ManualHistoryClockProvider._();

/// The clock "this month" is taken from (tests move it).

final class ManualHistoryClockProvider
    extends
        $FunctionalProvider<
          DateTime Function(),
          DateTime Function(),
          DateTime Function()
        >
    with $Provider<DateTime Function()> {
  /// The clock "this month" is taken from (tests move it).
  const ManualHistoryClockProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'manualHistoryClockProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$manualHistoryClockHash();

  @$internal
  @override
  $ProviderElement<DateTime Function()> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  DateTime Function() create(Ref ref) {
    return manualHistoryClock(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DateTime Function() value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DateTime Function()>(value),
    );
  }
}

String _$manualHistoryClockHash() =>
    r'd8126f2d0b80eae33964403c5e36ac51f3206026';

/// The period for the current workspace; a new workspace starts again from
/// this month in Manila.

@ProviderFor(ManualHistoryFilters)
const manualHistoryFiltersProvider = ManualHistoryFiltersProvider._();

/// The period for the current workspace; a new workspace starts again from
/// this month in Manila.
final class ManualHistoryFiltersProvider
    extends $NotifierProvider<ManualHistoryFilters, ManualHistoryPeriod> {
  /// The period for the current workspace; a new workspace starts again from
  /// this month in Manila.
  const ManualHistoryFiltersProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'manualHistoryFiltersProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$manualHistoryFiltersHash();

  @$internal
  @override
  ManualHistoryFilters create() => ManualHistoryFilters();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(ManualHistoryPeriod value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<ManualHistoryPeriod>(value),
    );
  }
}

String _$manualHistoryFiltersHash() =>
    r'acb652e11f076c0520392d76cee7e0e1a7cabbf0';

/// The period for the current workspace; a new workspace starts again from
/// this month in Manila.

abstract class _$ManualHistoryFilters extends $Notifier<ManualHistoryPeriod> {
  ManualHistoryPeriod build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<ManualHistoryPeriod, ManualHistoryPeriod>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<ManualHistoryPeriod, ManualHistoryPeriod>,
              ManualHistoryPeriod,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// The history of the period, fresh from the server, never cached. Legacy
/// rows come for the workspace branch; the paper register only in All
/// branches, because it has no verified branch (M25).

@ProviderFor(manualInvoiceHistory)
const manualInvoiceHistoryProvider = ManualInvoiceHistoryProvider._();

/// The history of the period, fresh from the server, never cached. Legacy
/// rows come for the workspace branch; the paper register only in All
/// branches, because it has no verified branch (M25).

final class ManualInvoiceHistoryProvider
    extends
        $FunctionalProvider<
          AsyncValue<ManualInvoiceHistory?>,
          ManualInvoiceHistory?,
          FutureOr<ManualInvoiceHistory?>
        >
    with
        $FutureModifier<ManualInvoiceHistory?>,
        $FutureProvider<ManualInvoiceHistory?> {
  /// The history of the period, fresh from the server, never cached. Legacy
  /// rows come for the workspace branch; the paper register only in All
  /// branches, because it has no verified branch (M25).
  const ManualInvoiceHistoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'manualInvoiceHistoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$manualInvoiceHistoryHash();

  @$internal
  @override
  $FutureProviderElement<ManualInvoiceHistory?> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<ManualInvoiceHistory?> create(Ref ref) {
    return manualInvoiceHistory(ref);
  }
}

String _$manualInvoiceHistoryHash() =>
    r'25f1a4a889f3fe5fd747798cab106d7f555a1f6e';

/// Opening the history without `downtime.manual.view` (AC4): the server is
/// still asked, so it decides and audits; the app shows only denied.

@ProviderFor(manualHistoryDeniedProbe)
const manualHistoryDeniedProbeProvider = ManualHistoryDeniedProbeProvider._();

/// Opening the history without `downtime.manual.view` (AC4): the server is
/// still asked, so it decides and audits; the app shows only denied.

final class ManualHistoryDeniedProbeProvider
    extends $FunctionalProvider<AsyncValue<void>, void, FutureOr<void>>
    with $FutureModifier<void>, $FutureProvider<void> {
  /// Opening the history without `downtime.manual.view` (AC4): the server is
  /// still asked, so it decides and audits; the app shows only denied.
  const ManualHistoryDeniedProbeProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'manualHistoryDeniedProbeProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$manualHistoryDeniedProbeHash();

  @$internal
  @override
  $FutureProviderElement<void> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<void> create(Ref ref) {
    return manualHistoryDeniedProbe(ref);
  }
}

String _$manualHistoryDeniedProbeHash() =>
    r'24b0eb79de9b00c5e21da646813d71d2abfa9a63';

/// A paper register record's source-record copy, as the server rendered it.
/// Never cached; rebuilt (and so dropped) on a workspace change.

@ProviderFor(paperSourceCopy)
const paperSourceCopyProvider = PaperSourceCopyFamily._();

/// A paper register record's source-record copy, as the server rendered it.
/// Never cached; rebuilt (and so dropped) on a workspace change.

final class PaperSourceCopyProvider
    extends
        $FunctionalProvider<
          AsyncValue<Uint8List>,
          Uint8List,
          FutureOr<Uint8List>
        >
    with $FutureModifier<Uint8List>, $FutureProvider<Uint8List> {
  /// A paper register record's source-record copy, as the server rendered it.
  /// Never cached; rebuilt (and so dropped) on a workspace change.
  const PaperSourceCopyProvider._({
    required PaperSourceCopyFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'paperSourceCopyProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$paperSourceCopyHash();

  @override
  String toString() {
    return r'paperSourceCopyProvider'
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
    return paperSourceCopy(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is PaperSourceCopyProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$paperSourceCopyHash() => r'de2906fd551dab2aedd12ec4c385d0e45cde58dc';

/// A paper register record's source-record copy, as the server rendered it.
/// Never cached; rebuilt (and so dropped) on a workspace change.

final class PaperSourceCopyFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<Uint8List>, int> {
  const PaperSourceCopyFamily._()
    : super(
        retry: _noRetry,
        name: r'paperSourceCopyProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// A paper register record's source-record copy, as the server rendered it.
  /// Never cached; rebuilt (and so dropped) on a workspace change.

  PaperSourceCopyProvider call(int id) =>
      PaperSourceCopyProvider._(argument: id, from: this);

  @override
  String toString() => r'paperSourceCopyProvider';
}
