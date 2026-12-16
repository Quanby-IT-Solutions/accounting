// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_documents_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The invoice's saved facts, loaded fresh for the current workspace (AC1).

@ProviderFor(invoiceDetail)
const invoiceDetailProvider = InvoiceDetailFamily._();

/// The invoice's saved facts, loaded fresh for the current workspace (AC1).

final class InvoiceDetailProvider
    extends
        $FunctionalProvider<
          AsyncValue<InvoiceDetail>,
          InvoiceDetail,
          FutureOr<InvoiceDetail>
        >
    with $FutureModifier<InvoiceDetail>, $FutureProvider<InvoiceDetail> {
  /// The invoice's saved facts, loaded fresh for the current workspace (AC1).
  const InvoiceDetailProvider._({
    required InvoiceDetailFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'invoiceDetailProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$invoiceDetailHash();

  @override
  String toString() {
    return r'invoiceDetailProvider'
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
    return invoiceDetail(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is InvoiceDetailProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$invoiceDetailHash() => r'b6be16cf2e4bcc4485b66f9cd41fd55c3a06e307';

/// The invoice's saved facts, loaded fresh for the current workspace (AC1).

final class InvoiceDetailFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<InvoiceDetail>, int> {
  const InvoiceDetailFamily._()
    : super(
        retry: _noRetry,
        name: r'invoiceDetailProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// The invoice's saved facts, loaded fresh for the current workspace (AC1).

  InvoiceDetailProvider call(int id) =>
      InvoiceDetailProvider._(argument: id, from: this);

  @override
  String toString() => r'invoiceDetailProvider';
}

/// Its saved PDF versions, newest first as the server sends them. The screen
/// shows only the one [selectInvoicePdf] picks (RON-420).

@ProviderFor(invoiceDocuments)
const invoiceDocumentsProvider = InvoiceDocumentsFamily._();

/// Its saved PDF versions, newest first as the server sends them. The screen
/// shows only the one [selectInvoicePdf] picks (RON-420).

final class InvoiceDocumentsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<SavedDocument>>,
          List<SavedDocument>,
          FutureOr<List<SavedDocument>>
        >
    with
        $FutureModifier<List<SavedDocument>>,
        $FutureProvider<List<SavedDocument>> {
  /// Its saved PDF versions, newest first as the server sends them. The screen
  /// shows only the one [selectInvoicePdf] picks (RON-420).
  const InvoiceDocumentsProvider._({
    required InvoiceDocumentsFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'invoiceDocumentsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$invoiceDocumentsHash();

  @override
  String toString() {
    return r'invoiceDocumentsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<SavedDocument>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<SavedDocument>> create(Ref ref) {
    final argument = this.argument as int;
    return invoiceDocuments(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is InvoiceDocumentsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$invoiceDocumentsHash() => r'a4c4f1dd3760bd2a7ede84a8aeb8adbedcc4c9f6';

/// Its saved PDF versions, newest first as the server sends them. The screen
/// shows only the one [selectInvoicePdf] picks (RON-420).

final class InvoiceDocumentsFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<SavedDocument>>, int> {
  const InvoiceDocumentsFamily._()
    : super(
        retry: _noRetry,
        name: r'invoiceDocumentsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Its saved PDF versions, newest first as the server sends them. The screen
  /// shows only the one [selectInvoicePdf] picks (RON-420).

  InvoiceDocumentsProvider call(int invoiceId) =>
      InvoiceDocumentsProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'invoiceDocumentsProvider';
}

/// A saved version's exact bytes (AC2, RF-4).
///
/// Always asked of the server first. A copy is kept in this workspace's PDF
/// directory (WSP-2), purged with the workspace. If the server refuses (403 or
/// 404) the kept copy is deleted and the denied state shows: nothing is ever
/// shown in place of a refused document, and nothing is rendered locally
/// (AC4). Only when the server cannot be reached is the kept copy shown,
/// marked as such.

@ProviderFor(savedPdf)
const savedPdfProvider = SavedPdfFamily._();

/// A saved version's exact bytes (AC2, RF-4).
///
/// Always asked of the server first. A copy is kept in this workspace's PDF
/// directory (WSP-2), purged with the workspace. If the server refuses (403 or
/// 404) the kept copy is deleted and the denied state shows: nothing is ever
/// shown in place of a refused document, and nothing is rendered locally
/// (AC4). Only when the server cannot be reached is the kept copy shown,
/// marked as such.

final class SavedPdfProvider
    extends
        $FunctionalProvider<AsyncValue<PdfBytes>, PdfBytes, FutureOr<PdfBytes>>
    with $FutureModifier<PdfBytes>, $FutureProvider<PdfBytes> {
  /// A saved version's exact bytes (AC2, RF-4).
  ///
  /// Always asked of the server first. A copy is kept in this workspace's PDF
  /// directory (WSP-2), purged with the workspace. If the server refuses (403 or
  /// 404) the kept copy is deleted and the denied state shows: nothing is ever
  /// shown in place of a refused document, and nothing is rendered locally
  /// (AC4). Only when the server cannot be reached is the kept copy shown,
  /// marked as such.
  const SavedPdfProvider._({
    required SavedPdfFamily super.from,
    required String super.argument,
  }) : super(
         retry: _noRetry,
         name: r'savedPdfProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$savedPdfHash();

  @override
  String toString() {
    return r'savedPdfProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<PdfBytes> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<PdfBytes> create(Ref ref) {
    final argument = this.argument as String;
    return savedPdf(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is SavedPdfProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$savedPdfHash() => r'374c06bdf4c8c929886d12250829680cf9b8483a';

/// A saved version's exact bytes (AC2, RF-4).
///
/// Always asked of the server first. A copy is kept in this workspace's PDF
/// directory (WSP-2), purged with the workspace. If the server refuses (403 or
/// 404) the kept copy is deleted and the denied state shows: nothing is ever
/// shown in place of a refused document, and nothing is rendered locally
/// (AC4). Only when the server cannot be reached is the kept copy shown,
/// marked as such.

final class SavedPdfFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<PdfBytes>, String> {
  const SavedPdfFamily._()
    : super(
        retry: _noRetry,
        name: r'savedPdfProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// A saved version's exact bytes (AC2, RF-4).
  ///
  /// Always asked of the server first. A copy is kept in this workspace's PDF
  /// directory (WSP-2), purged with the workspace. If the server refuses (403 or
  /// 404) the kept copy is deleted and the denied state shows: nothing is ever
  /// shown in place of a refused document, and nothing is rendered locally
  /// (AC4). Only when the server cannot be reached is the kept copy shown,
  /// marked as such.

  SavedPdfProvider call(String documentId) =>
      SavedPdfProvider._(argument: documentId, from: this);

  @override
  String toString() => r'savedPdfProvider';
}

/// A draft's preview, rendered by the server and watermarked "DRAFT - NOT
/// ISSUED" (AC5). Never cached: it is not an issued document.

@ProviderFor(draftPdf)
const draftPdfProvider = DraftPdfFamily._();

/// A draft's preview, rendered by the server and watermarked "DRAFT - NOT
/// ISSUED" (AC5). Never cached: it is not an issued document.

final class DraftPdfProvider
    extends
        $FunctionalProvider<
          AsyncValue<Uint8List>,
          Uint8List,
          FutureOr<Uint8List>
        >
    with $FutureModifier<Uint8List>, $FutureProvider<Uint8List> {
  /// A draft's preview, rendered by the server and watermarked "DRAFT - NOT
  /// ISSUED" (AC5). Never cached: it is not an issued document.
  const DraftPdfProvider._({
    required DraftPdfFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'draftPdfProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$draftPdfHash();

  @override
  String toString() {
    return r'draftPdfProvider'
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
    return draftPdf(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is DraftPdfProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$draftPdfHash() => r'77ea39745a5c70433da9b71ef16cd9eeadba26bb';

/// A draft's preview, rendered by the server and watermarked "DRAFT - NOT
/// ISSUED" (AC5). Never cached: it is not an issued document.

final class DraftPdfFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<Uint8List>, int> {
  const DraftPdfFamily._()
    : super(
        retry: _noRetry,
        name: r'draftPdfProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// A draft's preview, rendered by the server and watermarked "DRAFT - NOT
  /// ISSUED" (AC5). Never cached: it is not an issued document.

  DraftPdfProvider call(int invoiceId) =>
      DraftPdfProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'draftPdfProvider';
}

@ProviderFor(pdfPlatform)
const pdfPlatformProvider = PdfPlatformProvider._();

final class PdfPlatformProvider
    extends $FunctionalProvider<PdfPlatform, PdfPlatform, PdfPlatform>
    with $Provider<PdfPlatform> {
  const PdfPlatformProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'pdfPlatformProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$pdfPlatformHash();

  @$internal
  @override
  $ProviderElement<PdfPlatform> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  PdfPlatform create(Ref ref) {
    return pdfPlatform(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(PdfPlatform value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<PdfPlatform>(value),
    );
  }
}

String _$pdfPlatformHash() => r'eacfe6d8335a5b127dbd95a94e2541cd5e43e4c9';
