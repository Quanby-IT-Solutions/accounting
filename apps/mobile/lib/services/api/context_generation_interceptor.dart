import 'package:dio/dio.dart';

/// An answer to a request sent for an earlier workspace context. It is
/// dropped, never shown (RF-2, P03).
class StaleContextResponse implements Exception {
  const StaleContextResponse();
}

/// Tags every request with the workspace context generation it was sent
/// under, and discards any answer that arrives after the generation moved on
/// (WSP-1, risky flow RF-2).
///
/// Cancelling in-flight requests on a switch ([WorkspaceInterceptor.reset])
/// stops most late answers; this catches the rest: a response already on its
/// way, or one whose request had its own cancel token. A discarded answer
/// becomes a cancelled [DioException] carrying [StaleContextResponse], so
/// callers treat it like any other cancellation and nothing from the old
/// context reaches a screen.
///
/// Auth calls (`/auth/...`) are not workspace data and are never tagged.
class ContextGenerationInterceptor extends Interceptor {
  int _generation = 0;

  /// The current context generation.
  int get generation => _generation;

  /// Starts a new context: every request already sent is now stale.
  int advance() => ++_generation;

  static const _key = 'contextGeneration';

  static bool _isAuth(String path) =>
      RegExp(r'/api/v\d+/auth(?:/|$)').hasMatch(path);

  /// Whether [options] was sent under an earlier generation.
  bool isStale(RequestOptions options) {
    final sent = options.extra[_key];
    return sent is int && sent != _generation;
  }

  DioException _discarded(
    RequestOptions options,
    Response<dynamic>? response,
  ) => DioException(
    requestOptions: options,
    response: response,
    type: DioExceptionType.cancel,
    error: const StaleContextResponse(),
    message: 'Answer for an earlier workspace discarded',
  );

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    if (!_isAuth(options.uri.path)) options.extra[_key] = _generation;
    handler.next(options);
  }

  @override
  void onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) {
    if (isStale(response.requestOptions)) {
      return handler.reject(_discarded(response.requestOptions, null), true);
    }
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    if (err.type != DioExceptionType.cancel && isStale(err.requestOptions)) {
      return handler.next(_discarded(err.requestOptions, null));
    }
    handler.next(err);
  }
}
