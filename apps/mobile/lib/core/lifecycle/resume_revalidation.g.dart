// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'resume_revalidation.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The clock the resume check measures time away with (tests move it).

@ProviderFor(revalidationClock)
const revalidationClockProvider = RevalidationClockProvider._();

/// The clock the resume check measures time away with (tests move it).

final class RevalidationClockProvider
    extends
        $FunctionalProvider<
          DateTime Function(),
          DateTime Function(),
          DateTime Function()
        >
    with $Provider<DateTime Function()> {
  /// The clock the resume check measures time away with (tests move it).
  const RevalidationClockProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'revalidationClockProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$revalidationClockHash();

  @$internal
  @override
  $ProviderElement<DateTime Function()> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  DateTime Function() create(Ref ref) {
    return revalidationClock(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(DateTime Function() value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<DateTime Function()>(value),
    );
  }
}

String _$revalidationClockHash() => r'5703526820fb1f57f5e75c457764ac9ca4338153';

/// Rechecks the session and workspace when the app comes back to the
/// foreground (WSP-4, risky flows RF-1 Session and RF-2 Workspace switch).
///
/// Away for more than [threshold]:
/// 1. writes are paused (the UI disables them and
///    [ContextGenerationInterceptor] refuses any that are sent), and screens
///    keep what they show, marked refreshing;
/// 2. `get-session`: an empty answer runs the FND-3 revocation path;
/// 3. the workspace is checked (`/branch-workspaces`) and bound again under
///    a new context generation, so every open view reloads; a workspace that
///    is gone is purged and chosen again;
/// 4. `route-access` and the session facts are read for it (FND-4), and only
///    then are writes allowed again.
///
/// No answer (offline, timeout, server failure) leaves the app signed in and
/// read-only, showing what it had with the offline or failed state; nothing
/// is replayed, and the check runs again on Retry or on the next resume.
/// A shorter absence only re-reads the grants in place (FND-4).

@ProviderFor(ResumeRevalidation)
const resumeRevalidationProvider = ResumeRevalidationProvider._();

/// Rechecks the session and workspace when the app comes back to the
/// foreground (WSP-4, risky flows RF-1 Session and RF-2 Workspace switch).
///
/// Away for more than [threshold]:
/// 1. writes are paused (the UI disables them and
///    [ContextGenerationInterceptor] refuses any that are sent), and screens
///    keep what they show, marked refreshing;
/// 2. `get-session`: an empty answer runs the FND-3 revocation path;
/// 3. the workspace is checked (`/branch-workspaces`) and bound again under
///    a new context generation, so every open view reloads; a workspace that
///    is gone is purged and chosen again;
/// 4. `route-access` and the session facts are read for it (FND-4), and only
///    then are writes allowed again.
///
/// No answer (offline, timeout, server failure) leaves the app signed in and
/// read-only, showing what it had with the offline or failed state; nothing
/// is replayed, and the check runs again on Retry or on the next resume.
/// A shorter absence only re-reads the grants in place (FND-4).
final class ResumeRevalidationProvider
    extends $NotifierProvider<ResumeRevalidation, RevalidationState> {
  /// Rechecks the session and workspace when the app comes back to the
  /// foreground (WSP-4, risky flows RF-1 Session and RF-2 Workspace switch).
  ///
  /// Away for more than [threshold]:
  /// 1. writes are paused (the UI disables them and
  ///    [ContextGenerationInterceptor] refuses any that are sent), and screens
  ///    keep what they show, marked refreshing;
  /// 2. `get-session`: an empty answer runs the FND-3 revocation path;
  /// 3. the workspace is checked (`/branch-workspaces`) and bound again under
  ///    a new context generation, so every open view reloads; a workspace that
  ///    is gone is purged and chosen again;
  /// 4. `route-access` and the session facts are read for it (FND-4), and only
  ///    then are writes allowed again.
  ///
  /// No answer (offline, timeout, server failure) leaves the app signed in and
  /// read-only, showing what it had with the offline or failed state; nothing
  /// is replayed, and the check runs again on Retry or on the next resume.
  /// A shorter absence only re-reads the grants in place (FND-4).
  const ResumeRevalidationProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'resumeRevalidationProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$resumeRevalidationHash();

  @$internal
  @override
  ResumeRevalidation create() => ResumeRevalidation();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(RevalidationState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<RevalidationState>(value),
    );
  }
}

String _$resumeRevalidationHash() =>
    r'47e61b549493060095ff67921a3262ae32579f21';

/// Rechecks the session and workspace when the app comes back to the
/// foreground (WSP-4, risky flows RF-1 Session and RF-2 Workspace switch).
///
/// Away for more than [threshold]:
/// 1. writes are paused (the UI disables them and
///    [ContextGenerationInterceptor] refuses any that are sent), and screens
///    keep what they show, marked refreshing;
/// 2. `get-session`: an empty answer runs the FND-3 revocation path;
/// 3. the workspace is checked (`/branch-workspaces`) and bound again under
///    a new context generation, so every open view reloads; a workspace that
///    is gone is purged and chosen again;
/// 4. `route-access` and the session facts are read for it (FND-4), and only
///    then are writes allowed again.
///
/// No answer (offline, timeout, server failure) leaves the app signed in and
/// read-only, showing what it had with the offline or failed state; nothing
/// is replayed, and the check runs again on Retry or on the next resume.
/// A shorter absence only re-reads the grants in place (FND-4).

abstract class _$ResumeRevalidation extends $Notifier<RevalidationState> {
  RevalidationState build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<RevalidationState, RevalidationState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<RevalidationState, RevalidationState>,
              RevalidationState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
