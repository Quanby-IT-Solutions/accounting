// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'downtime_paper_record_screen.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// Sends one paper record (AC1, AC3): the `operation_record` (UUID and the
/// exact payload) is saved first, then the write is sent with that UUID as
/// `Idempotency-Key`. Starts over for every workspace (P03).

@ProviderFor(DowntimePaperRecordSend)
const downtimePaperRecordSendProvider = DowntimePaperRecordSendProvider._();

/// Sends one paper record (AC1, AC3): the `operation_record` (UUID and the
/// exact payload) is saved first, then the write is sent with that UUID as
/// `Idempotency-Key`. Starts over for every workspace (P03).
final class DowntimePaperRecordSendProvider
    extends $NotifierProvider<DowntimePaperRecordSend, PaperRecordState> {
  /// Sends one paper record (AC1, AC3): the `operation_record` (UUID and the
  /// exact payload) is saved first, then the write is sent with that UUID as
  /// `Idempotency-Key`. Starts over for every workspace (P03).
  const DowntimePaperRecordSendProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'downtimePaperRecordSendProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$downtimePaperRecordSendHash();

  @$internal
  @override
  DowntimePaperRecordSend create() => DowntimePaperRecordSend();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(PaperRecordState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<PaperRecordState>(value),
    );
  }
}

String _$downtimePaperRecordSendHash() =>
    r'e19f015b29221a0aad4d4fb736ab2009fdeea623';

/// Sends one paper record (AC1, AC3): the `operation_record` (UUID and the
/// exact payload) is saved first, then the write is sent with that UUID as
/// `Idempotency-Key`. Starts over for every workspace (P03).

abstract class _$DowntimePaperRecordSend extends $Notifier<PaperRecordState> {
  PaperRecordState build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<PaperRecordState, PaperRecordState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<PaperRecordState, PaperRecordState>,
              PaperRecordState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// The clock used only to refuse a future date (tests move it).

@ProviderFor(paperRecordClock)
const paperRecordClockProvider = PaperRecordClockProvider._();

/// The clock used only to refuse a future date (tests move it).

final class PaperRecordClockProvider
    extends
        $FunctionalProvider<
          DateTime Function(),
          DateTime Function(),
          DateTime Function()
        >
    with $Provider<DateTime Function()> {
  /// The clock used only to refuse a future date (tests move it).
  const PaperRecordClockProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'paperRecordClockProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$paperRecordClockHash();

  @$internal
  @override
  $ProviderElement<DateTime Function()> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  DateTime Function() create(Ref ref) {
    return paperRecordClock(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DateTime Function() value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DateTime Function()>(value),
    );
  }
}

String _$paperRecordClockHash() => r'594453c2bb8f8fd2f6652cce1d088423d2631b02';
