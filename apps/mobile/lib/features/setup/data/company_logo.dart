import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'company_logo.g.dart';

/// SET-2: the company logo. A picked file is checked on the phone, then sent
/// the way the web sends it: `POST /setup/prepare-company-logo-upload`, then
/// the multipart upload `POST /upload/single?folder=profile`. The answer's
/// URL is only used once the profile is saved (`logoUrl`).
///
/// Neither request is a registered write: no `Idempotency-Key`, and neither
/// is resent automatically.

/// The server's limit for one upload (`MAX_UPLOAD_BYTES`).
const logoMaxFileBytes = 5 * 1024 * 1024;

/// How long the phone waits while a 5 MB logo is sent.
const logoUploadTimeout = Duration(seconds: 60);

/// The extensions the file picker offers.
const logoPickerExtensions = ['png', 'jpg', 'jpeg', 'webp'];

/// Why a picked logo is refused before anything is sent.
enum LogoProblemKind { empty, tooBig, unsupported, unreadable, photosDenied }

class LogoProblem implements Exception {
  const LogoProblem(this.kind);

  final LogoProblemKind kind;

  String get message => switch (kind) {
    LogoProblemKind.empty => 'This file is empty. Choose another one.',
    LogoProblemKind.tooBig =>
      'This image is larger than 5 MB. Choose a smaller one.',
    LogoProblemKind.unsupported => 'Choose a PNG, JPG or WebP image.',
    LogoProblemKind.unreadable => 'This image could not be read. Choose again.',
    LogoProblemKind.photosDenied =>
      'Photo access is off for this app. Allow it in your phone’s '
          'settings, or choose a file instead.',
  };

  @override
  String toString() => 'LogoProblem($kind)';
}

/// A checked logo, ready to send.
class LogoFile {
  const LogoFile({
    required this.bytes,
    required this.mime,
    required this.extension,
  });

  final Uint8List bytes;
  final String mime;
  final String extension;

  /// A fixed name with the extension the content really has, as the web does.
  String get name => 'company-logo.$extension';
}

bool _starts(Uint8List bytes, List<int> prefix, [int offset = 0]) {
  if (bytes.length < offset + prefix.length) return false;
  for (var i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] != prefix[i]) return false;
  }
  return true;
}

/// Checks [bytes] by their content, never by the file name: PNG, JPEG or
/// WebP, at most 5 MB. Throws a [LogoProblem] otherwise.
LogoFile checkLogo(Uint8List bytes) {
  if (bytes.isEmpty) throw const LogoProblem(LogoProblemKind.empty);
  if (bytes.length > logoMaxFileBytes) {
    throw const LogoProblem(LogoProblemKind.tooBig);
  }
  if (_starts(bytes, const [137, 80, 78, 71, 13, 10, 26, 10])) {
    return LogoFile(bytes: bytes, mime: 'image/png', extension: 'png');
  }
  if (_starts(bytes, const [0xff, 0xd8, 0xff])) {
    return LogoFile(bytes: bytes, mime: 'image/jpeg', extension: 'jpg');
  }
  if (_starts(bytes, const [0x52, 0x49, 0x46, 0x46]) &&
      _starts(bytes, const [0x57, 0x45, 0x42, 0x50], 8)) {
    return LogoFile(bytes: bytes, mime: 'image/webp', extension: 'webp');
  }
  throw const LogoProblem(LogoProblemKind.unsupported);
}

/// The phone's photos and files. Each returns the picked bytes, or `null`
/// when the user backed out.
abstract class LogoPicker {
  Future<Uint8List?> choosePhoto();

  /// A file over 5 MB is refused before it is read.
  Future<Uint8List?> chooseFile();
}

class DeviceLogoPicker implements LogoPicker {
  @override
  Future<Uint8List?> choosePhoto() async {
    try {
      final photo = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        requestFullMetadata: false,
      );
      if (photo == null) return null;
      if (await photo.length() > logoMaxFileBytes) {
        throw const LogoProblem(LogoProblemKind.tooBig);
      }
      return await photo.readAsBytes();
    } on PlatformException catch (error) {
      throw LogoProblem(
        error.code == 'photo_access_denied'
            ? LogoProblemKind.photosDenied
            : LogoProblemKind.unreadable,
      );
    }
  }

  @override
  Future<Uint8List?> chooseFile() async {
    try {
      final file = await FilePicker.pickFile(
        type: FileType.custom,
        allowedExtensions: logoPickerExtensions,
      );
      if (file == null) return null;
      final size = file.lengthSync() ?? await file.length();
      if (size != null && size > logoMaxFileBytes) {
        throw const LogoProblem(LogoProblemKind.tooBig);
      }
      return await file.readAsBytes();
    } on PlatformException {
      throw const LogoProblem(LogoProblemKind.unreadable);
    }
  }
}

/// The server answered something that is not an uploaded file.
class MalformedLogoAnswer implements Exception {
  const MalformedLogoAnswer();
}

/// The storage key in a saved logo URL (`/upload/file?key=...`), or `null`
/// for any other URL.
String? logoStorageKey(String url) {
  final uri = Uri.tryParse(url);
  if (uri == null || uri.hasAuthority || uri.path != '/upload/file') {
    return null;
  }
  return uri.queryParameters['key'];
}

class CompanyLogoRepository {
  CompanyLogoRepository(this._dio);

  final Dio _dio;

  /// Prepares the company, uploads [file] and returns the URL the profile
  /// saves. [stillHere] is asked between the two requests: after a workspace
  /// switch nothing is uploaded, and the answer is `null`.
  Future<String?> upload(
    LogoFile file, {
    required bool Function() stillHere,
  }) async {
    await _dio.post<Object?>(
      '${ApiConstants.versionedUrl}/setup/prepare-company-logo-upload',
      data: const <String, Object?>{},
    );
    if (!stillHere()) return null;
    final response = await _dio.post<Object?>(
      '${ApiConstants.versionedUrl}/upload/single',
      queryParameters: const {'folder': 'profile'},
      data: FormData.fromMap({
        'file': MultipartFile.fromBytes(
          file.bytes,
          filename: file.name,
          contentType: DioMediaType.parse(file.mime),
        ),
      }),
      options: Options(
        contentType: Headers.multipartFormDataContentType,
        sendTimeout: logoUploadTimeout,
        receiveTimeout: logoUploadTimeout,
      ),
    );
    final data = response.data;
    final url = data is Map ? data['url'] : null;
    if (url is! String || url.trim().isEmpty) throw const MalformedLogoAnswer();
    return url;
  }

  /// The saved logo's bytes, for the preview.
  Future<Uint8List> download(String key) async {
    final response = await _dio.get<List<int>>(
      '${ApiConstants.versionedUrl}/upload/content',
      queryParameters: {'key': key},
      options: Options(responseType: ResponseType.bytes),
    );
    final data = response.data;
    if (data == null || data.isEmpty) throw const MalformedLogoAnswer();
    return Uint8List.fromList(data);
  }
}

@riverpod
CompanyLogoRepository companyLogoRepository(Ref ref) =>
    CompanyLogoRepository(ref.watch(dioProvider));

@riverpod
LogoPicker logoPicker(Ref ref) => DeviceLogoPicker();
