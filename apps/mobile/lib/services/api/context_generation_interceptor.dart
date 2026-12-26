import 'package:dio/dio.dart';

/// An answer to a request sent for an earlier workspace context. It is
/// dropped, never shown (RF-2, P03).
///
/// For a read that is the whole story: the screen loads again for
/// the new context. A write (any other method) that already reached the server
/// may have happened, so it is reported as [unconfirmed]: the caller must
/// reconcile before any retry, never treat it as not sent (P08, RF-3).
class StaleContextResponse implements Exception {
  const StaleContextResponse({this.unconfirmed = false});

  /// A write whose outcome is unknown: it may have been applied.
  final bool unconfirmed;
}

/// A write refused on the device because the session and workspace are being
/// rechecked after the app came back (WSP-4). It never reached the server.
class WritesPaused implements Exception {
  const WritesPaused();
}

/// Tags every request with the workspace context generation it was sent
/// under, and discards any answer that arrives after the generation moved on
/// (WSP-1, risky flow RF-2).
///
/// While [writesPaused] is set (a resume revalidation is running or could not
/// finish, WSP-4), every write outside `/auth`
/// is refused here, before it is sent, with [WritesPaused]. Nothing is queued
/// or replayed later: the caller sees the refusal and the screen keeps its
/// entered values.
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

  static bool _isRead(RequestOptions options) {
    final method = options.method.toUpperCase();
    return method == 'GET' ||
        method == 'HEAD' ||
        (method == 'POST' &&
            RegExp(
              r'^/api/v\d+/accounting-audit-entries/search$',
            ).hasMatch(options.uri.path));
  }

  /// A discarded read is a cancellation. A discarded write that may have
  /// reached the server ([reachedServer]) is unconfirmed, never a
  /// cancellation.
  DioException _discarded(
    RequestOptions options, {
    required bool reachedServer,
  }) {
    final unconfirmed = reachedServer && !_isRead(options);
    return DioException(
      requestOptions: options,
      type: unconfirmed ? DioExceptionType.unknown : DioExceptionType.cancel,
      error: StaleContextResponse(unconfirmed: unconfirmed),
      message: unconfirmed
          ? 'A change sent for an earlier workspace may have been applied'
          : 'Answer for an earlier workspace discarded',
    );
  }

  /// Writes are refused until the session and workspace are confirmed again
  /// (WSP-4).
  bool writesPaused = false;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final auth = _isAuth(options.uri.path);
    if (writesPaused && !auth && !_isRead(options)) {
      return handler.reject(
        DioException(
          requestOptions: options,
          type: DioExceptionType.cancel,
          error: const WritesPaused(),
          message: 'Changes are paused while access is checked again',
        ),
      );
    }
    if (!auth) options.extra[_key] = _generation;
    handler.next(options);
  }

  @override
  void onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) {
    if (isStale(response.requestOptions)) {
      return handler.reject(
        _discarded(response.requestOptions, reachedServer: true),
        true,
      );
    }
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    if (err.type != DioExceptionType.cancel && isStale(err.requestOptions)) {
      // An error answer means the server saw it; a timeout might have
      // reached it too. Only a connection that never opened did not.
      return handler.next(
        _discarded(
          err.requestOptions,
          reachedServer: err.type != DioExceptionType.connectionError,
        ),
      );
    }
    handler.next(err);
  }
}
