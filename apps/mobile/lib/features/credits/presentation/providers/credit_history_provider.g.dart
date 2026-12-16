// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'credit_history_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The source-invoice search on the Credit Memos tab. A new workspace starts
/// from none.

@ProviderFor(CreditSourceSearch)
const creditSourceSearchProvider = CreditSourceSearchProvider._();

/// The source-invoice search on the Credit Memos tab. A new workspace starts
/// from none.
final class CreditSourceSearchProvider
    extends $NotifierProvider<CreditSourceSearch, String> {
  /// The source-invoice search on the Credit Memos tab. A new workspace starts
  /// from none.
  const CreditSourceSearchProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'creditSourceSearchProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$creditSourceSearchHash();

  @$internal
  @override
  CreditSourceSearch create() => CreditSourceSearch();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(String value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<String>(value),
    );
  }
}

String _$creditSourceSearchHash() =>
    r'c98791f1f321ac3cdab49f7e1aefcef2431aba54';

/// The source-invoice search on the Credit Memos tab. A new workspace starts
/// from none.

abstract class _$CreditSourceSearch extends $Notifier<String> {
  String build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<String, String>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<String, String>,
              String,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// Invoices that can carry credits: the register (`salesInvoices.list`,
/// register mode) with `source=electronic`, keeping only issued rows
/// (INV-1 `isIssuedElectronic`). The server filters by workspace and branch.
/// Not cached: a credit's source is always read fresh.

@ProviderFor(CreditSourceInvoices)
const creditSourceInvoicesProvider = CreditSourceInvoicesProvider._();

/// Invoices that can carry credits: the register (`salesInvoices.list`,
/// register mode) with `source=electronic`, keeping only issued rows
/// (INV-1 `isIssuedElectronic`). The server filters by workspace and branch.
/// Not cached: a credit's source is always read fresh.
final class CreditSourceInvoicesProvider
    extends $AsyncNotifierProvider<CreditSourceInvoices, CreditSources> {
  /// Invoices that can carry credits: the register (`salesInvoices.list`,
  /// register mode) with `source=electronic`, keeping only issued rows
  /// (INV-1 `isIssuedElectronic`). The server filters by workspace and branch.
  /// Not cached: a credit's source is always read fresh.
  const CreditSourceInvoicesProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'creditSourceInvoicesProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$creditSourceInvoicesHash();

  @$internal
  @override
  CreditSourceInvoices create() => CreditSourceInvoices();
}

String _$creditSourceInvoicesHash() =>
    r'e255340f65f6ea1e18719abff677b22c58f1f0ba';

/// Invoices that can carry credits: the register (`salesInvoices.list`,
/// register mode) with `source=electronic`, keeping only issued rows
/// (INV-1 `isIssuedElectronic`). The server filters by workspace and branch.
/// Not cached: a credit's source is always read fresh.

abstract class _$CreditSourceInvoices extends $AsyncNotifier<CreditSources> {
  FutureOr<CreditSources> build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<AsyncValue<CreditSources>, CreditSources>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<CreditSources>, CreditSources>,
              AsyncValue<CreditSources>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// An invoice's credit memos, fresh from `invoiceCredits.listCreditMemos`
/// for the current workspace (AC1).

@ProviderFor(invoiceCreditMemos)
const invoiceCreditMemosProvider = InvoiceCreditMemosFamily._();

/// An invoice's credit memos, fresh from `invoiceCredits.listCreditMemos`
/// for the current workspace (AC1).

final class InvoiceCreditMemosProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<CreditMemo>>,
          List<CreditMemo>,
          FutureOr<List<CreditMemo>>
        >
    with $FutureModifier<List<CreditMemo>>, $FutureProvider<List<CreditMemo>> {
  /// An invoice's credit memos, fresh from `invoiceCredits.listCreditMemos`
  /// for the current workspace (AC1).
  const InvoiceCreditMemosProvider._({
    required InvoiceCreditMemosFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'invoiceCreditMemosProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$invoiceCreditMemosHash();

  @override
  String toString() {
    return r'invoiceCreditMemosProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<CreditMemo>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<CreditMemo>> create(Ref ref) {
    final argument = this.argument as int;
    return invoiceCreditMemos(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is InvoiceCreditMemosProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$invoiceCreditMemosHash() =>
    r'6039400400666ce918703d4c261f4f0c4a14261d';

/// An invoice's credit memos, fresh from `invoiceCredits.listCreditMemos`
/// for the current workspace (AC1).

final class InvoiceCreditMemosFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<CreditMemo>>, int> {
  const InvoiceCreditMemosFamily._()
    : super(
        retry: _noRetry,
        name: r'invoiceCreditMemosProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// An invoice's credit memos, fresh from `invoiceCredits.listCreditMemos`
  /// for the current workspace (AC1).

  InvoiceCreditMemosProvider call(int invoiceId) =>
      InvoiceCreditMemosProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'invoiceCreditMemosProvider';
}

/// An invoice's refunds, fresh from `invoiceCredits.listRefunds` (AC1).

@ProviderFor(invoiceRefunds)
const invoiceRefundsProvider = InvoiceRefundsFamily._();

/// An invoice's refunds, fresh from `invoiceCredits.listRefunds` (AC1).

final class InvoiceRefundsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<CreditRefund>>,
          List<CreditRefund>,
          FutureOr<List<CreditRefund>>
        >
    with
        $FutureModifier<List<CreditRefund>>,
        $FutureProvider<List<CreditRefund>> {
  /// An invoice's refunds, fresh from `invoiceCredits.listRefunds` (AC1).
  const InvoiceRefundsProvider._({
    required InvoiceRefundsFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'invoiceRefundsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$invoiceRefundsHash();

  @override
  String toString() {
    return r'invoiceRefundsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<CreditRefund>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<CreditRefund>> create(Ref ref) {
    final argument = this.argument as int;
    return invoiceRefunds(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is InvoiceRefundsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$invoiceRefundsHash() => r'6e4dc788d3f50fae1c6c5d72b1fa492cfa784647';

/// An invoice's refunds, fresh from `invoiceCredits.listRefunds` (AC1).

final class InvoiceRefundsFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<CreditRefund>>, int> {
  const InvoiceRefundsFamily._()
    : super(
        retry: _noRetry,
        name: r'invoiceRefundsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// An invoice's refunds, fresh from `invoiceCredits.listRefunds` (AC1).

  InvoiceRefundsProvider call(int invoiceId) =>
      InvoiceRefundsProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'invoiceRefundsProvider';
}

/// What a credit memo for the invoice will print (RON-406), fresh from
/// `invoiceCredits.creditMemoSource`. Never cached.

@ProviderFor(creditMemoSource)
const creditMemoSourceProvider = CreditMemoSourceFamily._();

/// What a credit memo for the invoice will print (RON-406), fresh from
/// `invoiceCredits.creditMemoSource`. Never cached.

final class CreditMemoSourceProvider
    extends
        $FunctionalProvider<
          AsyncValue<CreditMemoSource>,
          CreditMemoSource,
          FutureOr<CreditMemoSource>
        >
    with $FutureModifier<CreditMemoSource>, $FutureProvider<CreditMemoSource> {
  /// What a credit memo for the invoice will print (RON-406), fresh from
  /// `invoiceCredits.creditMemoSource`. Never cached.
  const CreditMemoSourceProvider._({
    required CreditMemoSourceFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'creditMemoSourceProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$creditMemoSourceHash();

  @override
  String toString() {
    return r'creditMemoSourceProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<CreditMemoSource> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<CreditMemoSource> create(Ref ref) {
    final argument = this.argument as int;
    return creditMemoSource(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is CreditMemoSourceProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$creditMemoSourceHash() => r'2be7028cd9385b4a3ffacfe4a96d3e524ba0ae0f';

/// What a credit memo for the invoice will print (RON-406), fresh from
/// `invoiceCredits.creditMemoSource`. Never cached.

final class CreditMemoSourceFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<CreditMemoSource>, int> {
  const CreditMemoSourceFamily._()
    : super(
        retry: _noRetry,
        name: r'creditMemoSourceProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// What a credit memo for the invoice will print (RON-406), fresh from
  /// `invoiceCredits.creditMemoSource`. Never cached.

  CreditMemoSourceProvider call(int invoiceId) =>
      CreditMemoSourceProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'creditMemoSourceProvider';
}

/// The invoice an unposted memo corrects (RON-407): its line, for the draft
/// page. Fresh from `salesInvoices.get`, never cached.

@ProviderFor(creditMemoInvoice)
const creditMemoInvoiceProvider = CreditMemoInvoiceFamily._();

/// The invoice an unposted memo corrects (RON-407): its line, for the draft
/// page. Fresh from `salesInvoices.get`, never cached.

final class CreditMemoInvoiceProvider
    extends
        $FunctionalProvider<
          AsyncValue<InvoiceDetail>,
          InvoiceDetail,
          FutureOr<InvoiceDetail>
        >
    with $FutureModifier<InvoiceDetail>, $FutureProvider<InvoiceDetail> {
  /// The invoice an unposted memo corrects (RON-407): its line, for the draft
  /// page. Fresh from `salesInvoices.get`, never cached.
  const CreditMemoInvoiceProvider._({
    required CreditMemoInvoiceFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'creditMemoInvoiceProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$creditMemoInvoiceHash();

  @override
  String toString() {
    return r'creditMemoInvoiceProvider'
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
    return creditMemoInvoice(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is CreditMemoInvoiceProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$creditMemoInvoiceHash() => r'9bc23ca9493aee03e9e614be053986173d476c1d';

/// The invoice an unposted memo corrects (RON-407): its line, for the draft
/// page. Fresh from `salesInvoices.get`, never cached.

final class CreditMemoInvoiceFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<InvoiceDetail>, int> {
  const CreditMemoInvoiceFamily._()
    : super(
        retry: _noRetry,
        name: r'creditMemoInvoiceProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// The invoice an unposted memo corrects (RON-407): its line, for the draft
  /// page. Fresh from `salesInvoices.get`, never cached.

  CreditMemoInvoiceProvider call(int invoiceId) =>
      CreditMemoInvoiceProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'creditMemoInvoiceProvider';
}

/// A posted memo's PDF from `invoiceCredits.creditMemoPdf` (AC3). Never
/// cached and never rendered on the device: the bytes are the server's.
///
/// The server audits each read, so it is read once per opening (RON-407):
/// access that was only checked again reads nothing; access taken away
/// drops the bytes.

@ProviderFor(creditMemoPdf)
const creditMemoPdfProvider = CreditMemoPdfFamily._();

/// A posted memo's PDF from `invoiceCredits.creditMemoPdf` (AC3). Never
/// cached and never rendered on the device: the bytes are the server's.
///
/// The server audits each read, so it is read once per opening (RON-407):
/// access that was only checked again reads nothing; access taken away
/// drops the bytes.

final class CreditMemoPdfProvider
    extends
        $FunctionalProvider<
          AsyncValue<CreditMemoPdf>,
          CreditMemoPdf,
          FutureOr<CreditMemoPdf>
        >
    with $FutureModifier<CreditMemoPdf>, $FutureProvider<CreditMemoPdf> {
  /// A posted memo's PDF from `invoiceCredits.creditMemoPdf` (AC3). Never
  /// cached and never rendered on the device: the bytes are the server's.
  ///
  /// The server audits each read, so it is read once per opening (RON-407):
  /// access that was only checked again reads nothing; access taken away
  /// drops the bytes.
  const CreditMemoPdfProvider._({
    required CreditMemoPdfFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'creditMemoPdfProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$creditMemoPdfHash();

  @override
  String toString() {
    return r'creditMemoPdfProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<CreditMemoPdf> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<CreditMemoPdf> create(Ref ref) {
    final argument = this.argument as int;
    return creditMemoPdf(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is CreditMemoPdfProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$creditMemoPdfHash() => r'3aaf9c48e84ff62426202eba2039362514fb9d8b';

/// A posted memo's PDF from `invoiceCredits.creditMemoPdf` (AC3). Never
/// cached and never rendered on the device: the bytes are the server's.
///
/// The server audits each read, so it is read once per opening (RON-407):
/// access that was only checked again reads nothing; access taken away
/// drops the bytes.

final class CreditMemoPdfFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<CreditMemoPdf>, int> {
  const CreditMemoPdfFamily._()
    : super(
        retry: _noRetry,
        name: r'creditMemoPdfProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// A posted memo's PDF from `invoiceCredits.creditMemoPdf` (AC3). Never
  /// cached and never rendered on the device: the bytes are the server's.
  ///
  /// The server audits each read, so it is read once per opening (RON-407):
  /// access that was only checked again reads nothing; access taken away
  /// drops the bytes.

  CreditMemoPdfProvider call(int memoId) =>
      CreditMemoPdfProvider._(argument: memoId, from: this);

  @override
  String toString() => r'creditMemoPdfProvider';
}

/// The workspace's credit memo register (CRD-8), fresh from
/// `invoiceCredits.listCreditMemos` with no invoice: the branch workspace's
/// memos, or the company's in All branches (the server scopes both).
/// Never cached.

@ProviderFor(creditMemoRegister)
const creditMemoRegisterProvider = CreditMemoRegisterProvider._();

/// The workspace's credit memo register (CRD-8), fresh from
/// `invoiceCredits.listCreditMemos` with no invoice: the branch workspace's
/// memos, or the company's in All branches (the server scopes both).
/// Never cached.

final class CreditMemoRegisterProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<CreditMemo>>,
          List<CreditMemo>,
          FutureOr<List<CreditMemo>>
        >
    with $FutureModifier<List<CreditMemo>>, $FutureProvider<List<CreditMemo>> {
  /// The workspace's credit memo register (CRD-8), fresh from
  /// `invoiceCredits.listCreditMemos` with no invoice: the branch workspace's
  /// memos, or the company's in All branches (the server scopes both).
  /// Never cached.
  const CreditMemoRegisterProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'creditMemoRegisterProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$creditMemoRegisterHash();

  @$internal
  @override
  $FutureProviderElement<List<CreditMemo>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<CreditMemo>> create(Ref ref) {
    return creditMemoRegister(ref);
  }
}

String _$creditMemoRegisterHash() =>
    r'fc6166960ae0329244533ea4eeecc06e90359b02';

/// The credit memo layout with example data (CRD-9), fresh from
/// `GET /adjustment-documents/credit-memo-template.pdf`. Never cached; the
/// bytes shown are the server's.

@ProviderFor(creditMemoTemplatePdf)
const creditMemoTemplatePdfProvider = CreditMemoTemplatePdfProvider._();

/// The credit memo layout with example data (CRD-9), fresh from
/// `GET /adjustment-documents/credit-memo-template.pdf`. Never cached; the
/// bytes shown are the server's.

final class CreditMemoTemplatePdfProvider
    extends
        $FunctionalProvider<
          AsyncValue<Uint8List>,
          Uint8List,
          FutureOr<Uint8List>
        >
    with $FutureModifier<Uint8List>, $FutureProvider<Uint8List> {
  /// The credit memo layout with example data (CRD-9), fresh from
  /// `GET /adjustment-documents/credit-memo-template.pdf`. Never cached; the
  /// bytes shown are the server's.
  const CreditMemoTemplatePdfProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'creditMemoTemplatePdfProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$creditMemoTemplatePdfHash();

  @$internal
  @override
  $FutureProviderElement<Uint8List> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<Uint8List> create(Ref ref) {
    return creditMemoTemplatePdf(ref);
  }
}

String _$creditMemoTemplatePdfHash() =>
    r'37a35b2081b0bd4ca8c541e5b2e3e38b25d59a30';
