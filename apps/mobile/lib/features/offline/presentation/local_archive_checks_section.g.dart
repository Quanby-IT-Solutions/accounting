// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'local_archive_checks_section.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// One page of [workspace]'s checks after [afterInvoiceId], fresh, never
/// cached (`downtime.archive.view`). A cursor belongs to the workspace it came
/// from, so after a switch the old pages ask for nothing (P03).

@ProviderFor(localArchiveChecks)
const localArchiveChecksProvider = LocalArchiveChecksFamily._();

/// One page of [workspace]'s checks after [afterInvoiceId], fresh, never
/// cached (`downtime.archive.view`). A cursor belongs to the workspace it came
/// from, so after a switch the old pages ask for nothing (P03).

final class LocalArchiveChecksProvider
    extends
        $FunctionalProvider<
          AsyncValue<LocalArchiveChecksPage?>,
          LocalArchiveChecksPage?,
          FutureOr<LocalArchiveChecksPage?>
        >
    with
        $FutureModifier<LocalArchiveChecksPage?>,
        $FutureProvider<LocalArchiveChecksPage?> {
  /// One page of [workspace]'s checks after [afterInvoiceId], fresh, never
  /// cached (`downtime.archive.view`). A cursor belongs to the workspace it came
  /// from, so after a switch the old pages ask for nothing (P03).
  const LocalArchiveChecksProvider._({
    required LocalArchiveChecksFamily super.from,
    required (Workspace, int?) super.argument,
  }) : super(
         retry: _noRetry,
         name: r'localArchiveChecksProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$localArchiveChecksHash();

  @override
  String toString() {
    return r'localArchiveChecksProvider'
        ''
        '$argument';
  }

  @$internal
  @override
  $FutureProviderElement<LocalArchiveChecksPage?> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<LocalArchiveChecksPage?> create(Ref ref) {
    final argument = this.argument as (Workspace, int?);
    return localArchiveChecks(ref, argument.$1, argument.$2);
  }

  @override
  bool operator ==(Object other) {
    return other is LocalArchiveChecksProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$localArchiveChecksHash() =>
    r'e1431ee9699ead0bfe0ec6eb257d6842af50a3e9';

/// One page of [workspace]'s checks after [afterInvoiceId], fresh, never
/// cached (`downtime.archive.view`). A cursor belongs to the workspace it came
/// from, so after a switch the old pages ask for nothing (P03).

final class LocalArchiveChecksFamily extends $Family
    with
        $FunctionalFamilyOverride<
          FutureOr<LocalArchiveChecksPage?>,
          (Workspace, int?)
        > {
  const LocalArchiveChecksFamily._()
    : super(
        retry: _noRetry,
        name: r'localArchiveChecksProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// One page of [workspace]'s checks after [afterInvoiceId], fresh, never
  /// cached (`downtime.archive.view`). A cursor belongs to the workspace it came
  /// from, so after a switch the old pages ask for nothing (P03).

  LocalArchiveChecksProvider call(Workspace workspace, int? afterInvoiceId) =>
      LocalArchiveChecksProvider._(
        argument: (workspace, afterInvoiceId),
        from: this,
      );

  @override
  String toString() => r'localArchiveChecksProvider';
}
