// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'credit_request_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The invoice a credit is created from: its saved lines, fresh from
/// `salesInvoices.get` for the current workspace (AC1). Never cached.
/// Throws [CreditsNotGranted] without `credit.memo.request`.

@ProviderFor(creditRequestSource)
const creditRequestSourceProvider = CreditRequestSourceFamily._();

/// The invoice a credit is created from: its saved lines, fresh from
/// `salesInvoices.get` for the current workspace (AC1). Never cached.
/// Throws [CreditsNotGranted] without `credit.memo.request`.

final class CreditRequestSourceProvider
    extends
        $FunctionalProvider<
          AsyncValue<InvoiceDetail>,
          InvoiceDetail,
          FutureOr<InvoiceDetail>
        >
    with $FutureModifier<InvoiceDetail>, $FutureProvider<InvoiceDetail> {
  /// The invoice a credit is created from: its saved lines, fresh from
  /// `salesInvoices.get` for the current workspace (AC1). Never cached.
  /// Throws [CreditsNotGranted] without `credit.memo.request`.
  const CreditRequestSourceProvider._({
    required CreditRequestSourceFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'creditRequestSourceProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$creditRequestSourceHash();

  @override
  String toString() {
    return r'creditRequestSourceProvider'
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
    return creditRequestSource(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is CreditRequestSourceProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$creditRequestSourceHash() =>
    r'83f5de47dc5f5862633ae50e505daad652474aec';

/// The invoice a credit is created from: its saved lines, fresh from
/// `salesInvoices.get` for the current workspace (AC1). Never cached.
/// Throws [CreditsNotGranted] without `credit.memo.request`.

final class CreditRequestSourceFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<InvoiceDetail>, int> {
  const CreditRequestSourceFamily._()
    : super(
        retry: _noRetry,
        name: r'creditRequestSourceProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// The invoice a credit is created from: its saved lines, fresh from
  /// `salesInvoices.get` for the current workspace (AC1). Never cached.
  /// Throws [CreditsNotGranted] without `credit.memo.request`.

  CreditRequestSourceProvider call(int invoiceId) =>
      CreditRequestSourceProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'creditRequestSourceProvider';
}

/// Creates and posts one credit memo on [invoiceId] (RON-406): the
/// `operation_record` (UUID and the exact payload) is saved first, then
/// `invoiceCredits.issueCreditMemo` is sent with that UUID as `requestId`
/// and `Idempotency-Key`. One left without an answer is picked up again when
/// the form reopens. Starts over for every workspace (P03).

@ProviderFor(CreditRequest)
const creditRequestProvider = CreditRequestFamily._();

/// Creates and posts one credit memo on [invoiceId] (RON-406): the
/// `operation_record` (UUID and the exact payload) is saved first, then
/// `invoiceCredits.issueCreditMemo` is sent with that UUID as `requestId`
/// and `Idempotency-Key`. One left without an answer is picked up again when
/// the form reopens. Starts over for every workspace (P03).
final class CreditRequestProvider
    extends $NotifierProvider<CreditRequest, CreditRequestState> {
  /// Creates and posts one credit memo on [invoiceId] (RON-406): the
  /// `operation_record` (UUID and the exact payload) is saved first, then
  /// `invoiceCredits.issueCreditMemo` is sent with that UUID as `requestId`
  /// and `Idempotency-Key`. One left without an answer is picked up again when
  /// the form reopens. Starts over for every workspace (P03).
  const CreditRequestProvider._({
    required CreditRequestFamily super.from,
    required int super.argument,
  }) : super(
         retry: null,
         name: r'creditRequestProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$creditRequestHash();

  @override
  String toString() {
    return r'creditRequestProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  CreditRequest create() => CreditRequest();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CreditRequestState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CreditRequestState>(value),
    );
  }

  @override
  bool operator ==(Object other) {
    return other is CreditRequestProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$creditRequestHash() => r'c455a3a20e314c16f827e887e842acaf42859cd6';

/// Creates and posts one credit memo on [invoiceId] (RON-406): the
/// `operation_record` (UUID and the exact payload) is saved first, then
/// `invoiceCredits.issueCreditMemo` is sent with that UUID as `requestId`
/// and `Idempotency-Key`. One left without an answer is picked up again when
/// the form reopens. Starts over for every workspace (P03).

final class CreditRequestFamily extends $Family
    with
        $ClassFamilyOverride<
          CreditRequest,
          CreditRequestState,
          CreditRequestState,
          CreditRequestState,
          int
        > {
  const CreditRequestFamily._()
    : super(
        retry: null,
        name: r'creditRequestProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Creates and posts one credit memo on [invoiceId] (RON-406): the
  /// `operation_record` (UUID and the exact payload) is saved first, then
  /// `invoiceCredits.issueCreditMemo` is sent with that UUID as `requestId`
  /// and `Idempotency-Key`. One left without an answer is picked up again when
  /// the form reopens. Starts over for every workspace (P03).

  CreditRequestProvider call(int invoiceId) =>
      CreditRequestProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'creditRequestProvider';
}

/// Creates and posts one credit memo on [invoiceId] (RON-406): the
/// `operation_record` (UUID and the exact payload) is saved first, then
/// `invoiceCredits.issueCreditMemo` is sent with that UUID as `requestId`
/// and `Idempotency-Key`. One left without an answer is picked up again when
/// the form reopens. Starts over for every workspace (P03).

abstract class _$CreditRequest extends $Notifier<CreditRequestState> {
  late final _$args = ref.$arg as int;
  int get invoiceId => _$args;

  CreditRequestState build(int invoiceId);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args);
    final ref = this.ref as $Ref<CreditRequestState, CreditRequestState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<CreditRequestState, CreditRequestState>,
              CreditRequestState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
