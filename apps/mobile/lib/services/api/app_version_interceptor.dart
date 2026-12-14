import 'package:dio/dio.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';

/// Tells the server which build is asking (REL-8): `X-App-Version` and
/// `X-App-Platform`, only on Android and iOS and only once the build is
/// known. A write refused with 426 names the minimum version; the gate
/// then shows the update screen.
class AppVersionInterceptor extends Interceptor {
  AppVersionInterceptor(this.gate);

  final AppUpdateGate gate;

  static const versionHeader = 'X-App-Version';
  static const platformHeader = 'X-App-Platform';

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final app = gate.installed;
    if (app != null && (app.platform == 'android' || app.platform == 'ios')) {
      options.headers[versionHeader] = app.version;
      options.headers[platformHeader] = app.platform;
    }
    handler.next(options);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    if (err.response?.statusCode == 426) {
      final body = err.response?.data;
      final error = body is Map ? body['error'] : null;
      final details = error is Map ? error['details'] : null;
      final minimum = details is Map ? details['minimumVersion'] : null;
      if (minimum is String) gate.require(minimum);
    }
    handler.next(err);
  }
}
