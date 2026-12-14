// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'document_retry_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The pauses between the read-only checks that follow an accepted retry.
/// They only read the version list; no check ever sends another retry.

@ProviderFor(documentRetryFollowUps)
const documentRetryFollowUpsProvider = DocumentRetryFollowUpsProvider._();

/// The pauses between the read-only checks that follow an accepted retry.
/// They only read the version list; no check ever sends another retry.

final class DocumentRetryFollowUpsProvider
    extends $FunctionalProvider<List<Duration>, List<Duration>, List<Duration>>
    with $Provider<List<Duration>> {
  /// The pauses between the read-only checks that follow an accepted retry.
  /// They only read the version list; no check ever sends another retry.
  const DocumentRetryFollowUpsProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'documentRetryFollowUpsProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$documentRetryFollowUpsHash();

  @$internal
  @override
  $ProviderElement<List<Duration>> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  List<Duration> create(Ref ref) {
    return documentRetryFollowUps(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(List<Duration> value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<List<Duration>>(value),
    );
  }
}

String _$documentRetryFollowUpsHash() =>
    r'50132d0844b584df1a26cb8e57c963195e394f7e';

/// Retry of a failed saved PDF (INV-3, `invoice.document.retry`).
///
/// - One request per tap; the button stays disabled until the answer arrives.
/// - After an answer that was lost, the next tap first refreshes the version
///   list and sends a retry only if the version is still failed (P08).
/// - A workspace switch rebuilds this from nothing (P03).

@ProviderFor(DocumentRetry)
const documentRetryProvider = DocumentRetryFamily._();

/// Retry of a failed saved PDF (INV-3, `invoice.document.retry`).
///
/// - One request per tap; the button stays disabled until the answer arrives.
/// - After an answer that was lost, the next tap first refreshes the version
///   list and sends a retry only if the version is still failed (P08).
/// - A workspace switch rebuilds this from nothing (P03).
final class DocumentRetryProvider
    extends $NotifierProvider<DocumentRetry, DocumentRetryState> {
  /// Retry of a failed saved PDF (INV-3, `invoice.document.retry`).
  ///
  /// - One request per tap; the button stays disabled until the answer arrives.
  /// - After an answer that was lost, the next tap first refreshes the version
  ///   list and sends a retry only if the version is still failed (P08).
  /// - A workspace switch rebuilds this from nothing (P03).
  const DocumentRetryProvider._({
    required DocumentRetryFamily super.from,
    required int super.argument,
  }) : super(
         retry: null,
         name: r'documentRetryProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$documentRetryHash();

  @override
  String toString() {
    return r'documentRetryProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  DocumentRetry create() => DocumentRetry();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DocumentRetryState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DocumentRetryState>(value),
    );
  }

  @override
  bool operator ==(Object other) {
    return other is DocumentRetryProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$documentRetryHash() => r'efa0a09cd4f381e318e2371c637bfbbe628a94fb';

/// Retry of a failed saved PDF (INV-3, `invoice.document.retry`).
///
/// - One request per tap; the button stays disabled until the answer arrives.
/// - After an answer that was lost, the next tap first refreshes the version
///   list and sends a retry only if the version is still failed (P08).
/// - A workspace switch rebuilds this from nothing (P03).

final class DocumentRetryFamily extends $Family
    with
        $ClassFamilyOverride<
          DocumentRetry,
          DocumentRetryState,
          DocumentRetryState,
          DocumentRetryState,
          int
        > {
  const DocumentRetryFamily._()
    : super(
        retry: null,
        name: r'documentRetryProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Retry of a failed saved PDF (INV-3, `invoice.document.retry`).
  ///
  /// - One request per tap; the button stays disabled until the answer arrives.
  /// - After an answer that was lost, the next tap first refreshes the version
  ///   list and sends a retry only if the version is still failed (P08).
  /// - A workspace switch rebuilds this from nothing (P03).

  DocumentRetryProvider call(int invoiceId) =>
      DocumentRetryProvider._(argument: invoiceId, from: this);

  @override
  String toString() => r'documentRetryProvider';
}

/// Retry of a failed saved PDF (INV-3, `invoice.document.retry`).
///
/// - One request per tap; the button stays disabled until the answer arrives.
/// - After an answer that was lost, the next tap first refreshes the version
///   list and sends a retry only if the version is still failed (P08).
/// - A workspace switch rebuilds this from nothing (P03).

abstract class _$DocumentRetry extends $Notifier<DocumentRetryState> {
  late final _$args = ref.$arg as int;
  int get invoiceId => _$args;

  DocumentRetryState build(int invoiceId);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args);
    final ref = this.ref as $Ref<DocumentRetryState, DocumentRetryState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<DocumentRetryState, DocumentRetryState>,
              DocumentRetryState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
