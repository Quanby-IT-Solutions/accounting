// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_register_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The register's filters for the current workspace. A new workspace starts
/// from none.

@ProviderFor(InvoiceRegisterFilters)
const invoiceRegisterFiltersProvider = InvoiceRegisterFiltersProvider._();

/// The register's filters for the current workspace. A new workspace starts
/// from none.
final class InvoiceRegisterFiltersProvider
    extends $NotifierProvider<InvoiceRegisterFilters, RegisterFilters> {
  /// The register's filters for the current workspace. A new workspace starts
  /// from none.
  const InvoiceRegisterFiltersProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'invoiceRegisterFiltersProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceRegisterFiltersHash();

  @$internal
  @override
  InvoiceRegisterFilters create() => InvoiceRegisterFilters();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(RegisterFilters value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<RegisterFilters>(value),
    );
  }
}

String _$invoiceRegisterFiltersHash() =>
    r'0b159ccf2356e642a43118f39fcbbd283b4cf95d';

/// The register's filters for the current workspace. A new workspace starts
/// from none.

abstract class _$InvoiceRegisterFilters extends $Notifier<RegisterFilters> {
  RegisterFilters build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<RegisterFilters, RegisterFilters>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<RegisterFilters, RegisterFilters>,
              RegisterFilters,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// The register for the current workspace and filters, from the server,
/// page by page (`salesInvoices.list` in register mode). The first page is
/// also saved in the encrypted workspace cache (WSP-2), only to show while
/// a fresh one loads or when there is no connection.

@ProviderFor(InvoiceRegister)
const invoiceRegisterProvider = InvoiceRegisterProvider._();

/// The register for the current workspace and filters, from the server,
/// page by page (`salesInvoices.list` in register mode). The first page is
/// also saved in the encrypted workspace cache (WSP-2), only to show while
/// a fresh one loads or when there is no connection.
final class InvoiceRegisterProvider
    extends $AsyncNotifierProvider<InvoiceRegister, RegisterState> {
  /// The register for the current workspace and filters, from the server,
  /// page by page (`salesInvoices.list` in register mode). The first page is
  /// also saved in the encrypted workspace cache (WSP-2), only to show while
  /// a fresh one loads or when there is no connection.
  const InvoiceRegisterProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'invoiceRegisterProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceRegisterHash();

  @$internal
  @override
  InvoiceRegister create() => InvoiceRegister();
}

String _$invoiceRegisterHash() => r'f1008409c9c566c801e396f4926e1c79dbd6fcbf';

/// The register for the current workspace and filters, from the server,
/// page by page (`salesInvoices.list` in register mode). The first page is
/// also saved in the encrypted workspace cache (WSP-2), only to show while
/// a fresh one loads or when there is no connection.

abstract class _$InvoiceRegister extends $AsyncNotifier<RegisterState> {
  FutureOr<RegisterState> build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<AsyncValue<RegisterState>, RegisterState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<RegisterState>, RegisterState>,
              AsyncValue<RegisterState>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

@ProviderFor(cachedRegisterPage)
const cachedRegisterPageProvider = CachedRegisterPageProvider._();

final class CachedRegisterPageProvider
    extends
        $FunctionalProvider<
          AsyncValue<CachedRegisterPage?>,
          CachedRegisterPage?,
          FutureOr<CachedRegisterPage?>
        >
    with
        $FutureModifier<CachedRegisterPage?>,
        $FutureProvider<CachedRegisterPage?> {
  const CachedRegisterPageProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'cachedRegisterPageProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$cachedRegisterPageHash();

  @$internal
  @override
  $FutureProviderElement<CachedRegisterPage?> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<CachedRegisterPage?> create(Ref ref) {
    return cachedRegisterPage(ref);
  }
}

String _$cachedRegisterPageHash() =>
    r'549b4e7e70bd7b2c9bef2a7c306c8bd522c0f1bd';

/// A link to the register without `invoice.register.view`: the server is
/// still asked, so it decides and audits a refusal; the app shows only the
/// denied state, whatever it answers.

@ProviderFor(invoiceRegisterDeniedProbe)
const invoiceRegisterDeniedProbeProvider =
    InvoiceRegisterDeniedProbeProvider._();

/// A link to the register without `invoice.register.view`: the server is
/// still asked, so it decides and audits a refusal; the app shows only the
/// denied state, whatever it answers.

final class InvoiceRegisterDeniedProbeProvider
    extends $FunctionalProvider<AsyncValue<void>, void, FutureOr<void>>
    with $FutureModifier<void>, $FutureProvider<void> {
  /// A link to the register without `invoice.register.view`: the server is
  /// still asked, so it decides and audits a refusal; the app shows only the
  /// denied state, whatever it answers.
  const InvoiceRegisterDeniedProbeProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'invoiceRegisterDeniedProbeProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceRegisterDeniedProbeHash();

  @$internal
  @override
  $FutureProviderElement<void> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<void> create(Ref ref) {
    return invoiceRegisterDeniedProbe(ref);
  }
}

String _$invoiceRegisterDeniedProbeHash() =>
    r'44b8abcfc78472faf613e1fa1e06f1ce6c2481d2';

/// One invoice opened from the register or an old link
/// (`salesInvoices.get`). The server checks company and branch; a row from
/// another branch is refused there.

@ProviderFor(openedInvoice)
const openedInvoiceProvider = OpenedInvoiceFamily._();

/// One invoice opened from the register or an old link
/// (`salesInvoices.get`). The server checks company and branch; a row from
/// another branch is refused there.

final class OpenedInvoiceProvider
    extends
        $FunctionalProvider<
          AsyncValue<RegisterRow>,
          RegisterRow,
          FutureOr<RegisterRow>
        >
    with $FutureModifier<RegisterRow>, $FutureProvider<RegisterRow> {
  /// One invoice opened from the register or an old link
  /// (`salesInvoices.get`). The server checks company and branch; a row from
  /// another branch is refused there.
  const OpenedInvoiceProvider._({
    required OpenedInvoiceFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'openedInvoiceProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$openedInvoiceHash();

  @override
  String toString() {
    return r'openedInvoiceProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<RegisterRow> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<RegisterRow> create(Ref ref) {
    final argument = this.argument as int;
    return openedInvoice(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is OpenedInvoiceProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$openedInvoiceHash() => r'7ba5ccad37b935749fc5b956c7e8131b85ebcd93';

/// One invoice opened from the register or an old link
/// (`salesInvoices.get`). The server checks company and branch; a row from
/// another branch is refused there.

final class OpenedInvoiceFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<RegisterRow>, int> {
  const OpenedInvoiceFamily._()
    : super(
        retry: _noRetry,
        name: r'openedInvoiceProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// One invoice opened from the register or an old link
  /// (`salesInvoices.get`). The server checks company and branch; a row from
  /// another branch is refused there.

  OpenedInvoiceProvider call(int id) =>
      OpenedInvoiceProvider._(argument: id, from: this);

  @override
  String toString() => r'openedInvoiceProvider';
}
