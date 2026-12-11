import 'package:dio/dio.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/account/data/account_image.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'account_profile.g.dart';

/// The server answered something that is not the expected account data.
class MalformedAccountAnswer implements Exception {
  const MalformedAccountAnswer();
}

/// The profile fields a user may change on their own account: the server's
/// self-service list (`selfFields` in `users.service.ts`), without `image`,
/// which the avatar section saves. Anything else (email, role, branch) is an
/// administrator's change and would end sessions.
const selfProfileKeys = [
  'name',
  'firstname',
  'lastname',
  'fullname',
  'phoneNumber',
  'address',
  'nationality',
  'birthdate',
  'gender',
];

/// The signed-in user's own record (`users.get`), reduced to what the Account
/// screen shows.
class AccountProfile {
  const AccountProfile({
    required this.email,
    required this.fields,
    required this.image,
  });

  final String email;

  /// Every [selfProfileKeys] value; unset ones are empty.
  final Map<String, String> fields;

  /// The saved avatar, or `null`.
  final String? image;
}

AccountProfile parseAccountProfile(Object? json) {
  if (json is! Map || json['email'] is! String || json['name'] is! String) {
    throw const MalformedAccountAnswer();
  }
  final image = json['image'];
  return AccountProfile(
    email: json['email'] as String,
    fields: {
      for (final key in selfProfileKeys)
        key: json[key] is String ? json[key] as String : '',
    },
    image: image is String && image.isNotEmpty ? image : null,
  );
}

/// `users.get/update/getEsign/setEsign` and the upload adapter, for one user:
/// the callers pass the signed-in user's ID, never a chosen one (the server
/// also refuses another user's signature).
class AccountRepository {
  AccountRepository(this._dio);

  final Dio _dio;

  static const _uploadTimeout = Duration(seconds: 60);

  static Options _noStore() => Options(headers: {'Cache-Control': 'no-store'});

  Future<AccountProfile> load(String userId) async {
    final response = await _dio.get<Object?>(
      ApiConstants.user(userId),
      options: _noStore(),
    );
    return parseAccountProfile(response.data);
  }

  /// Sends only [changes]: a field left out is not changed.
  Future<AccountProfile> update(
    String userId,
    Map<String, Object?> changes, {
    required String key,
  }) => sendWrite(WriteOperation.accountUpdateProfile, (options) async {
    final response = await _dio.patch<Object?>(
      ApiConstants.user(userId),
      data: changes,
      options: options,
    );
    return parseAccountProfile(response.data);
  }, key: key);

  /// The saved signature, or `null`.
  Future<String?> signature(String userId) async {
    final response = await _dio.get<Object?>(
      ApiConstants.userEsign(userId),
      options: _noStore(),
    );
    final data = response.data;
    if (data is! Map || !data.containsKey('esign')) {
      throw const MalformedAccountAnswer();
    }
    final esign = data['esign'];
    return esign is String && esign.isNotEmpty ? esign : null;
  }

  /// Saves [esign] (an uploaded file's URL), or removes the signature.
  Future<void> setSignature(
    String userId,
    String? esign, {
    required String key,
  }) => sendWrite(WriteOperation.accountSetSignature, (options) async {
    await _dio.post<Object?>(
      ApiConstants.userEsign(userId),
      data: {'esign': esign},
      options: options,
    );
  }, key: key);

  /// Uploads [image] to [folder] (`profile` or `signatures`) and returns the
  /// stored file's `/upload/file?key=` URL.
  Future<String> upload(PreparedImage image, {required String folder}) =>
      sendWrite(WriteOperation.accountUploadImage, (options) async {
        final response = await _dio.post<Object?>(
          ApiConstants.uploadSingle,
          queryParameters: {'folder': folder},
          // The server accepts the file part only, no other fields.
          data: FormData.fromMap({
            'file': MultipartFile.fromBytes(
              image.bytes,
              filename: '$folder.${image.type.extension}',
              contentType: DioMediaType.parse(image.type.mime),
            ),
          }),
          options: options.copyWith(
            sendTimeout: _uploadTimeout,
            receiveTimeout: _uploadTimeout,
          ),
        );
        final data = response.data;
        final url = data is Map ? data['url'] : null;
        if (url is! String || !url.startsWith(uploadedFilePrefix)) {
          throw const MalformedAccountAnswer();
        }
        return url;
      });

  /// The bytes of a stored file, authorised for the signed-in user.
  Future<List<int>> file(String key) async {
    final response = await _dio.get<List<int>>(
      ApiConstants.uploadContent,
      queryParameters: {'key': key},
      options: Options(
        responseType: ResponseType.bytes,
        receiveTimeout: _uploadTimeout,
        headers: {'Cache-Control': 'no-store'},
      ),
    );
    return response.data ?? (throw const MalformedAccountAnswer());
  }
}

/// What to show for a failed account write, or `null` when the answer belongs
/// to an earlier workspace and is dropped (RF-2). A server problem or a lost
/// answer never reads like an expired session (P01). Server text is shown
/// only for a refused request (a validation or upload-limit message).
String? accountFailureMessage(Object error) {
  if (error is! DioException) {
    return 'Not saved. The server answered something unexpected. Your '
        'entries are kept. Try again.';
  }
  if (error.error is StaleContextResponse) return null;
  if (error.error is WritesPaused) return 'Not saved: $checkingAccessReason';
  final status = error.response?.statusCode;
  if (status == 401) {
    return 'Not saved. Your session has expired. Sign in again.';
  }
  if (status == 403) {
    return 'Not saved. The server did not allow this change for your account '
        'in this workspace.';
  }
  if (status != null && status >= 400 && status < 500) {
    final body = error.response?.data;
    final nested = body is Map ? body['error'] : null;
    final message = nested is Map
        ? nested['message']
        : body is Map
        ? body['message']
        : null;
    if (message is String && message.trim().isNotEmpty) {
      return 'Not saved: ${message.trim()}';
    }
    return 'Not saved. The server did not accept this change.';
  }
  if (status == null &&
      (responseLost(error) ||
          error.type == DioExceptionType.connectionTimeout)) {
    return 'No answer from the server, so this may not be saved. Your '
        'entries are kept. Check your connection and save again.';
  }
  return 'Not saved. The server had a temporary problem. Your entries are '
      'kept. Try again shortly.';
}

@riverpod
AccountRepository accountRepository(Ref ref) =>
    AccountRepository(ref.watch(dioProvider));
