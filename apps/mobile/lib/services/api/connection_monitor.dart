import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

/// Whether the app last reached the server: true (online), false (no
/// answer: timeout or no connection) or null (nothing asked yet). It only
/// reports what the app's own requests found; it never starts one, and a
/// refusal or a server error still counts as online, because the server
/// answered.
class ConnectionMonitor extends ValueNotifier<bool?> {
  ConnectionMonitor() : super(null);

  void answered() => value = true;

  void unreachable() => value = false;
}

/// The one monitor the API client reports to and the header reads.
final connectionMonitor = ConnectionMonitor();

/// Tells [monitor] how each request ended. It changes no request and no
/// response.
class ConnectionMonitorInterceptor extends Interceptor {
  ConnectionMonitorInterceptor(this.monitor);

  final ConnectionMonitor monitor;

  @override
  void onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) {
    monitor.answered();
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    switch (err.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.connectionError:
        monitor.unreachable();
      case DioExceptionType.badResponse:
        monitor.answered();
      case DioExceptionType.badCertificate:
      case DioExceptionType.cancel:
      case DioExceptionType.unknown:
        break;
    }
    handler.next(err);
  }
}
