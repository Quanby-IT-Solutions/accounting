// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'api_client.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// Provider for the app's single cookie jar.
///
/// Overridden in main.dart with the jar the live [Dio] is using, so sign-out
/// purges the same store the client writes to.

@ProviderFor(cookieJar)
const cookieJarProvider = CookieJarProvider._();

/// Provider for the app's single cookie jar.
///
/// Overridden in main.dart with the jar the live [Dio] is using, so sign-out
/// purges the same store the client writes to.

final class CookieJarProvider
    extends
        $FunctionalProvider<
          PersistCookieJar,
          PersistCookieJar,
          PersistCookieJar
        >
    with $Provider<PersistCookieJar> {
  /// Provider for the app's single cookie jar.
  ///
  /// Overridden in main.dart with the jar the live [Dio] is using, so sign-out
  /// purges the same store the client writes to.
  const CookieJarProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'cookieJarProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$cookieJarHash();

  @$internal
  @override
  $ProviderElement<PersistCookieJar> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  PersistCookieJar create(Ref ref) {
    return cookieJar(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(PersistCookieJar value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<PersistCookieJar>(value),
    );
  }
}

String _$cookieJarHash() => r'1c4c46cda5b35f4ad4ab8572b2ac640901a3ded8';

/// Provider for [Dio].
///
/// Overridden in main.dart with an eagerly created instance so the client
/// is available synchronously via `ref.read`.

@ProviderFor(dio)
const dioProvider = DioProvider._();

/// Provider for [Dio].
///
/// Overridden in main.dart with an eagerly created instance so the client
/// is available synchronously via `ref.read`.

final class DioProvider extends $FunctionalProvider<Dio, Dio, Dio>
    with $Provider<Dio> {
  /// Provider for [Dio].
  ///
  /// Overridden in main.dart with an eagerly created instance so the client
  /// is available synchronously via `ref.read`.
  const DioProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'dioProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$dioHash();

  @$internal
  @override
  $ProviderElement<Dio> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  Dio create(Ref ref) {
    return dio(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(Dio value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<Dio>(value),
    );
  }
}

String _$dioHash() => r'2ef0206054767ce9629e26a8223f386ed0a3475d';

/// Provider for the interceptor that binds requests to the workspace.
///
/// Overridden in main.dart with the instance installed on the live [Dio].

@ProviderFor(workspaceInterceptor)
const workspaceInterceptorProvider = WorkspaceInterceptorProvider._();

/// Provider for the interceptor that binds requests to the workspace.
///
/// Overridden in main.dart with the instance installed on the live [Dio].

final class WorkspaceInterceptorProvider
    extends
        $FunctionalProvider<
          WorkspaceInterceptor,
          WorkspaceInterceptor,
          WorkspaceInterceptor
        >
    with $Provider<WorkspaceInterceptor> {
  /// Provider for the interceptor that binds requests to the workspace.
  ///
  /// Overridden in main.dart with the instance installed on the live [Dio].
  const WorkspaceInterceptorProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'workspaceInterceptorProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$workspaceInterceptorHash();

  @$internal
  @override
  $ProviderElement<WorkspaceInterceptor> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  WorkspaceInterceptor create(Ref ref) {
    return workspaceInterceptor(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(WorkspaceInterceptor value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<WorkspaceInterceptor>(value),
    );
  }
}

String _$workspaceInterceptorHash() =>
    r'ded3afa685257e1382e48a5457f537ed5d8cb3ad';

/// Provider for the interceptor that drops answers for an earlier workspace
/// context (WSP-1).
///
/// Overridden in main.dart with the instance installed on the live [Dio]. The
/// default is installed on no client, so tests that never override it still
/// see the generation advance.

@ProviderFor(contextGenerationInterceptor)
const contextGenerationInterceptorProvider =
    ContextGenerationInterceptorProvider._();

/// Provider for the interceptor that drops answers for an earlier workspace
/// context (WSP-1).
///
/// Overridden in main.dart with the instance installed on the live [Dio]. The
/// default is installed on no client, so tests that never override it still
/// see the generation advance.

final class ContextGenerationInterceptorProvider
    extends
        $FunctionalProvider<
          ContextGenerationInterceptor,
          ContextGenerationInterceptor,
          ContextGenerationInterceptor
        >
    with $Provider<ContextGenerationInterceptor> {
  /// Provider for the interceptor that drops answers for an earlier workspace
  /// context (WSP-1).
  ///
  /// Overridden in main.dart with the instance installed on the live [Dio]. The
  /// default is installed on no client, so tests that never override it still
  /// see the generation advance.
  const ContextGenerationInterceptorProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'contextGenerationInterceptorProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$contextGenerationInterceptorHash();

  @$internal
  @override
  $ProviderElement<ContextGenerationInterceptor> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  ContextGenerationInterceptor create(Ref ref) {
    return contextGenerationInterceptor(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(ContextGenerationInterceptor value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<ContextGenerationInterceptor>(value),
    );
  }
}

String _$contextGenerationInterceptorHash() =>
    r'6382559a4c80395e43f7545373d7d6c70440cf84';

/// Provider for the interceptor that reports activity and revocation (FND-3).
///
/// Overridden in main.dart with the instance installed on the live [Dio].
/// The default is a fresh interceptor installed on no client: it sees no
/// traffic, so code that wires its callbacks works unchanged in tests.

@ProviderFor(sessionInterceptor)
const sessionInterceptorProvider = SessionInterceptorProvider._();

/// Provider for the interceptor that reports activity and revocation (FND-3).
///
/// Overridden in main.dart with the instance installed on the live [Dio].
/// The default is a fresh interceptor installed on no client: it sees no
/// traffic, so code that wires its callbacks works unchanged in tests.

final class SessionInterceptorProvider
    extends
        $FunctionalProvider<
          SessionInterceptor,
          SessionInterceptor,
          SessionInterceptor
        >
    with $Provider<SessionInterceptor> {
  /// Provider for the interceptor that reports activity and revocation (FND-3).
  ///
  /// Overridden in main.dart with the instance installed on the live [Dio].
  /// The default is a fresh interceptor installed on no client: it sees no
  /// traffic, so code that wires its callbacks works unchanged in tests.
  const SessionInterceptorProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'sessionInterceptorProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$sessionInterceptorHash();

  @$internal
  @override
  $ProviderElement<SessionInterceptor> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  SessionInterceptor create(Ref ref) {
    return sessionInterceptor(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(SessionInterceptor value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<SessionInterceptor>(value),
    );
  }
}

String _$sessionInterceptorHash() =>
    r'49ef64a51e363f0ab4a60e62b447737a3f8ffdfc';
