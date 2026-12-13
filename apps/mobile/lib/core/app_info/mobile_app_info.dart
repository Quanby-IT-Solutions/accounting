import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/app_info/app_version.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';

/// `GET /mobile/app-info` answered something the app can't read.
class MalformedAppInfo implements Exception {
  const MalformedAppInfo();

  @override
  String toString() => 'MalformedAppInfo';
}

/// What the server says about itself and about the builds it accepts
/// (REL-7, REL-8). The software name is the registered one: data, shown as
/// it arrives and never written in the app.
@immutable
class MobileAppInfo {
  const MobileAppInfo({
    required this.softwareName,
    required this.softwareVersion,
    required this.softwareVersionLabel,
    this.minAndroid,
    this.minIos,
  });

  factory MobileAppInfo.fromJson(Object? json) {
    if (json is! Map) throw const MalformedAppInfo();
    String text(String key) {
      final value = json[key];
      if (value is! String || value.trim().isEmpty) {
        throw const MalformedAppInfo();
      }
      return value;
    }

    final minimums = json['minVersion'];
    if (minimums is! Map) throw const MalformedAppInfo();
    String? minimum(String platform) {
      final value = minimums[platform];
      if (value == null) return null;
      if (value is! String || parseAppVersion(value) == null) {
        throw const MalformedAppInfo();
      }
      return value;
    }

    return MobileAppInfo(
      softwareName: text('softwareName'),
      softwareVersion: text('softwareVersion'),
      softwareVersionLabel: text('softwareVersionLabel'),
      minAndroid: minimum('android'),
      minIos: minimum('ios'),
    );
  }

  final String softwareName;

  /// `x.y.z`.
  final String softwareVersion;

  /// "Version 1".
  final String softwareVersionLabel;
  final String? minAndroid;
  final String? minIos;

  /// The oldest build the server accepts on [platform] (`android` or
  /// `ios`); null when none is set or the platform is another one.
  String? minimumFor(String platform) => switch (platform) {
    'android' => minAndroid,
    'ios' => minIos,
    _ => null,
  };
}

/// Reads the server's software identity and minimum versions. Public: it
/// needs no session, and is never cached.
Future<MobileAppInfo> fetchMobileAppInfo(Dio dio) async {
  final response = await dio.get<dynamic>(
    ApiConstants.mobileAppInfo,
    options: Options(headers: {'Cache-Control': 'no-store'}),
  );
  return MobileAppInfo.fromJson(response.data);
}

/// No automatic retry: a failed load shows its row, which loads again on
/// tap.
Duration? _noRetry(int retryCount, Object error) => null;

/// The server's answer for the About screen: read when the screen opens
/// and dropped when it closes.
final mobileAppInfoProvider = FutureProvider.autoDispose<MobileAppInfo>(
  (ref) => fetchMobileAppInfo(ref.watch(dioProvider)),
  retry: _noRetry,
);
