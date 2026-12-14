import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:dio_cookie_manager/dio_cookie_manager.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/services/api/app_version_interceptor.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/session_interceptor.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
import 'package:mobile/services/storage/secure_cookie_storage.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'api_client.g.dart';

/// Creates a configured [Dio] client.
///
/// - Sets the base URL from [ApiConstants].
/// - Attaches a [PersistCookieJar] backed by [SecureCookieStorage] (Keychain or
///   Keystore), so the Better Auth session cookie survives app restarts without
///   ever sitting in a plain file.
///
/// The jar is the SINGLE cookie store. A second interceptor used
/// to copy the session cookie into secure storage and re-inject it as a header,
/// which duplicated the credential and re-serialised it badly: it joined every
/// `set-cookie` value with `'; '`, so cookie ATTRIBUTES (Path, HttpOnly,
/// SameSite, Max-Age) became name=value pairs in the request header, and the
/// scoping the server asked for was discarded. It also overwrote whatever
/// [CookieManager] had negotiated. One store, one serialiser, no duplicate on
/// disk to purge.
Future<Dio> createDio(
  SecureStorageService storage, {
  required PersistCookieJar cookieJar,
  WorkspaceInterceptor? workspaceInterceptor,
  ContextGenerationInterceptor? contextGenerationInterceptor,
  SessionInterceptor? sessionInterceptor,
}) async {
  // Better Auth performs CSRF validation on POST requests by checking
  // the Origin header against its trustedOrigins list. Native mobile
  // HTTP clients don't send an Origin header by default, so we set one
  // explicitly to the backend's own address (already trusted).
  final backendOrigin = Uri.parse(ApiConstants.baseUrl).origin;

  final dio = Dio(
    BaseOptions(
      baseUrl: ApiConstants.baseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 10),
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Origin': backendOrigin,
      },
    ),
  );

  // Persistent cookie jar — cookies are stored on disk so Better Auth
  // session cookies survive between app launches. Supplied by the caller so
  // the same instance is reachable for the sign-out purge.
  // First, so it sees how every request ends.
  dio.interceptors.add(ConnectionMonitorInterceptor(connectionMonitor));
  // The build's version and platform, and a 426 for an old one (REL-8).
  dio.interceptors.add(AppVersionInterceptor(appUpdateGate));
  dio.interceptors.add(CookieManager(cookieJar));

  // Workspace headers, shared cancellation and 403 handling (MOB-2).
  if (workspaceInterceptor != null) dio.interceptors.add(workspaceInterceptor);

  // `Idempotency-Key` on registered writes (WSP-3, P09).
  dio.interceptors.add(IdempotencyInterceptor());

  // Activity-driven renewal and 401 revocation (FND-3).
  if (sessionInterceptor != null) dio.interceptors.add(sessionInterceptor);

  // Drops answers sent for an earlier workspace context (WSP-1, RF-2). After
  // the session interceptor, so a stale 401 still reports a revoked session.
  if (contextGenerationInterceptor != null) {
    dio.interceptors.add(contextGenerationInterceptor);
  }

  return dio;
}

/// A configured [Dio] together with the cookie jar it uses.
///
/// The jar was previously unreachable outside [createDio], so
/// nothing could purge it and the session cookie survived sign-out on disk.
/// Returning it makes the single store addressable by the code that must
/// clear it.
class ApiClient {
  const ApiClient({
    required this.dio,
    required this.cookieJar,
    required this.workspaceInterceptor,
    required this.contextGenerationInterceptor,
    required this.sessionInterceptor,
  });

  final Dio dio;
  final PersistCookieJar cookieJar;
  final WorkspaceInterceptor workspaceInterceptor;
  final ContextGenerationInterceptor contextGenerationInterceptor;
  final SessionInterceptor sessionInterceptor;
}

/// Build the [Dio] client and hand back its jar alongside it.
Future<ApiClient> createApiClient(SecureStorageService storage) async {
  final cookieJar = PersistCookieJar(storage: SecureCookieStorage());
  final workspaceInterceptor = WorkspaceInterceptor();
  final contextGenerationInterceptor = ContextGenerationInterceptor();
  final sessionInterceptor = SessionInterceptor();
  return ApiClient(
    dio: await createDio(
      storage,
      cookieJar: cookieJar,
      workspaceInterceptor: workspaceInterceptor,
      contextGenerationInterceptor: contextGenerationInterceptor,
      sessionInterceptor: sessionInterceptor,
    ),
    cookieJar: cookieJar,
    workspaceInterceptor: workspaceInterceptor,
    contextGenerationInterceptor: contextGenerationInterceptor,
    sessionInterceptor: sessionInterceptor,
  );
}

/// Provider for the app's single cookie jar.
///
/// Overridden in main.dart with the jar the live [Dio] is using, so sign-out
/// purges the same store the client writes to.
@Riverpod(keepAlive: true)
PersistCookieJar cookieJar(Ref ref) {
  throw UnimplementedError(
    'cookieJarProvider must be overridden in ProviderScope',
  );
}

/// Provider for [Dio].
///
/// Overridden in main.dart with an eagerly created instance so the client
/// is available synchronously via `ref.read`.
@Riverpod(keepAlive: true)
Dio dio(Ref ref) {
  throw UnimplementedError('dioProvider must be overridden in ProviderScope');
}

/// Provider for the interceptor that binds requests to the workspace.
///
/// Overridden in main.dart with the instance installed on the live [Dio].
@Riverpod(keepAlive: true)
WorkspaceInterceptor workspaceInterceptor(Ref ref) {
  throw UnimplementedError(
    'workspaceInterceptorProvider must be overridden in ProviderScope',
  );
}

/// Provider for the interceptor that drops answers for an earlier workspace
/// context (WSP-1).
///
/// Overridden in main.dart with the instance installed on the live [Dio]. The
/// default is installed on no client, so tests that never override it still
/// see the generation advance.
@Riverpod(keepAlive: true)
ContextGenerationInterceptor contextGenerationInterceptor(Ref ref) =>
    ContextGenerationInterceptor();

/// Provider for the interceptor that reports activity and revocation (FND-3).
///
/// Overridden in main.dart with the instance installed on the live [Dio].
/// The default is a fresh interceptor installed on no client: it sees no
/// traffic, so code that wires its callbacks works unchanged in tests.
@Riverpod(keepAlive: true)
SessionInterceptor sessionInterceptor(Ref ref) => SessionInterceptor();
