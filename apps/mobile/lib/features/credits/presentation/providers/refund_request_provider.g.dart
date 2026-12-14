// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'refund_request_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The server's refund caps for one posted memo (AC1), always fresh.

@ProviderFor(refundCap)
const refundCapProvider = RefundCapFamily._();

/// The server's refund caps for one posted memo (AC1), always fresh.

final class RefundCapProvider
    extends
        $FunctionalProvider<
          AsyncValue<RefundCap>,
          RefundCap,
          FutureOr<RefundCap>
        >
    with $FutureModifier<RefundCap>, $FutureProvider<RefundCap> {
  /// The server's refund caps for one posted memo (AC1), always fresh.
  const RefundCapProvider._({
    required RefundCapFamily super.from,
    required (int, String) super.argument,
  }) : super(
         retry: _noRetry,
         name: r'refundCapProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$refundCapHash();

  @override
  String toString() {
    return r'refundCapProvider'
        ''
        '$argument';
  }

  @$internal
  @override
  $FutureProviderElement<RefundCap> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<RefundCap> create(Ref ref) {
    final argument = this.argument as (int, String);
    return refundCap(ref, argument.$1, argument.$2);
  }

  @override
  bool operator ==(Object other) {
    return other is RefundCapProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$refundCapHash() => r'351bbc2ad1b3935c5a87384cd2d439d77cf4f68c';

/// The server's refund caps for one posted memo (AC1), always fresh.

final class RefundCapFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<RefundCap>, (int, String)> {
  const RefundCapFamily._()
    : super(
        retry: _noRetry,
        name: r'refundCapProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// The server's refund caps for one posted memo (AC1), always fresh.

  RefundCapProvider call(int invoiceId, String returnNo) =>
      RefundCapProvider._(argument: (invoiceId, returnNo), from: this);

  @override
  String toString() => r'refundCapProvider';
}

/// The source invoice, for its outstanding balance (AC4), always fresh.

@ProviderFor(refundSourceInvoice)
const refundSourceInvoiceProvider = RefundSourceInvoiceFamily._();

/// The source invoice, for its outstanding balance (AC4), always fresh.

final class RefundSourceInvoiceProvider
    extends
        $FunctionalProvider<
          AsyncValue<InvoiceDetail>,
          InvoiceDetail,
          FutureOr<InvoiceDetail>
        >
    with $FutureModifier<InvoiceDetail>, $FutureProvider<InvoiceDetail> {
  /// The source invoice, for its outstanding balance (AC4), always fresh.
  const RefundSourceInvoiceProvider._({
    required RefundSourceInvoiceFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'refundSourceInvoiceProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$refundSourceInvoiceHash();

  @override
  String toString() {
    return r'refundSourceInvoiceProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<InvoiceDetail> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<InvoiceDetail> create(Ref ref) {
    final argument = this.argument as int;
    return refundSourceInvoice(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is RefundSourceInvoiceProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$refundSourceInvoiceHash() =>
    r'466fd08082edc6e886dd76026acc5a0a13000dfd';

/// The source invoice, for its outstanding balance (AC4), always fresh.

final class RefundSourceInvoiceFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<InvoiceDetail>, int> {
  const RefundSourceInvoiceFamily._()
    : super(
        retry: _noRetry,
        name: r'refundSourceInvoiceProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// The source invoice, for its outstanding balance (AC4), always fresh.

  RefundSourceInvoiceProvider call(int invoiceId) =>
      RefundSourceInvoiceProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'refundSourceInvoiceProvider';
}

/// Sends one refund request for [invoiceId] (AC3, RF-3): the
/// `operation_record` (UUID and exact payload) is saved first; its UUID is
/// the `requestId` and the `Idempotency-Key`. Starts over per workspace.

@ProviderFor(RefundRequest)
const refundRequestProvider = RefundRequestFamily._();

/// Sends one refund request for [invoiceId] (AC3, RF-3): the
/// `operation_record` (UUID and exact payload) is saved first; its UUID is
/// the `requestId` and the `Idempotency-Key`. Starts over per workspace.
final class RefundRequestProvider
    extends $NotifierProvider<RefundRequest, RefundRequestState> {
  /// Sends one refund request for [invoiceId] (AC3, RF-3): the
  /// `operation_record` (UUID and exact payload) is saved first; its UUID is
  /// the `requestId` and the `Idempotency-Key`. Starts over per workspace.
  const RefundRequestProvider._({
    required RefundRequestFamily super.from,
    required int super.argument,
  }) : super(
         retry: null,
         name: r'refundRequestProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$refundRequestHash();

  @override
  String toString() {
    return r'refundRequestProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  RefundRequest create() => RefundRequest();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(RefundRequestState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<RefundRequestState>(value),
    );
  }

  @override
  bool operator ==(Object other) {
    return other is RefundRequestProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$refundRequestHash() => r'997c44fc11ba49bd9d1e1a76f2533d991b17e58e';

/// Sends one refund request for [invoiceId] (AC3, RF-3): the
/// `operation_record` (UUID and exact payload) is saved first; its UUID is
/// the `requestId` and the `Idempotency-Key`. Starts over per workspace.

final class RefundRequestFamily extends $Family
    with
        $ClassFamilyOverride<
          RefundRequest,
          RefundRequestState,
          RefundRequestState,
          RefundRequestState,
          int
        > {
  const RefundRequestFamily._()
    : super(
        retry: null,
        name: r'refundRequestProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Sends one refund request for [invoiceId] (AC3, RF-3): the
  /// `operation_record` (UUID and exact payload) is saved first; its UUID is
  /// the `requestId` and the `Idempotency-Key`. Starts over per workspace.

  RefundRequestProvider call(int invoiceId) =>
      RefundRequestProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'refundRequestProvider';
}

/// Sends one refund request for [invoiceId] (AC3, RF-3): the
/// `operation_record` (UUID and exact payload) is saved first; its UUID is
/// the `requestId` and the `Idempotency-Key`. Starts over per workspace.

abstract class _$RefundRequest extends $Notifier<RefundRequestState> {
  late final _$args = ref.$arg as int;
  int get invoiceId => _$args;

  RefundRequestState build(int invoiceId);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args);
    final ref = this.ref as $Ref<RefundRequestState, RefundRequestState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<RefundRequestState, RefundRequestState>,
              RefundRequestState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
