import 'dart:async';
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:file_picker/file_picker.dart';
import 'package:flutter/services.dart';
import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mobile/features/invoices/data/ocr_capture.dart';
import 'package:mobile/features/invoices/data/ocr_upload.dart' show isHeic;
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'account_image.g.dart';

/// ACC-6: picking, checking and reading the avatar and signature images.

/// The server's limit for one uploaded file.
const accountImageMaxBytes = 5 * 1024 * 1024;

/// The URL form the upload answers with and the profile stores.
const uploadedFilePrefix = '/upload/file?key=';

/// The longest side a picked photo is scaled to.
const avatarMaxSide = 1024.0;
const signatureMaxSide = 1600.0;

enum AccountImageType {
  jpeg('image/jpeg', 'jpg'),
  png('image/png', 'png'),
  webp('image/webp', 'webp');

  const AccountImageType(this.mime, this.extension);

  final String mime;
  final String extension;
}

/// A picked image checked and ready to upload.
class PreparedImage {
  const PreparedImage({required this.bytes, required this.type});

  final Uint8List bytes;
  final AccountImageType type;
}

/// Why a picked image cannot be uploaded, found on the phone.
class AccountImageProblem implements Exception {
  const AccountImageProblem(this.message);

  final String message;
}

const _unsupported = AccountImageProblem('Use a JPEG, PNG or WebP image.');

bool _starts(Uint8List bytes, List<int> prefix, [int offset = 0]) {
  if (bytes.length < offset + prefix.length) return false;
  for (var i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] != prefix[i]) return false;
  }
  return true;
}

/// The type of [bytes] from its signature (the server's checks), or `null`.
AccountImageType? sniffImageType(Uint8List bytes) {
  if (_starts(bytes, const [0xff, 0xd8, 0xff])) return AccountImageType.jpeg;
  if (_starts(bytes, const [137, 80, 78, 71, 13, 10, 26, 10])) {
    return AccountImageType.png;
  }
  if (_starts(bytes, ascii.encode('RIFF')) &&
      _starts(bytes, ascii.encode('WEBP'), 8)) {
    return AccountImageType.webp;
  }
  return null;
}

/// HEIC photos become JPEG; then the content must be JPEG, PNG or WebP of at
/// most 5 MB. Throws an [AccountImageProblem] otherwise.
Future<PreparedImage> prepareAccountImage(
  Uint8List bytes, {
  required Future<Uint8List> Function(Uint8List heic) convertHeic,
}) async {
  var data = bytes;
  if (isHeic(data)) {
    try {
      data = await convertHeic(data);
    } on Object {
      throw _unsupported;
    }
  }
  final type = sniffImageType(data);
  if (type == null) throw _unsupported;
  if (data.length > accountImageMaxBytes) {
    throw const AccountImageProblem(
      'This image is larger than 5 MB. Choose a smaller one or take a photo.',
    );
  }
  return PreparedImage(bytes: data, type: type);
}

/// The web's signature clean-up (`signature-field.tsx`): near-white paper
/// becomes transparent and the strokes black, as a PNG. Unlike the web, an
/// image that is not mostly near-white (a photo of greyish paper) is left as
/// picked, so it never turns into a black block; so is one that can't be read.
Future<PreparedImage> cleanSignature(PreparedImage image) async {
  try {
    final codec = await ui.instantiateImageCodec(image.bytes);
    final decoded = (await codec.getNextFrame()).image;
    final width = decoded.width;
    final height = decoded.height;
    final data = await decoded.toByteData(
      format: ui.ImageByteFormat.rawStraightRgba,
    );
    decoded.dispose();
    codec.dispose();
    if (data == null) return image;
    final pixels = data.buffer.asUint8List(
      data.offsetInBytes,
      data.lengthInBytes,
    );
    var background = 0;
    for (var i = 0; i < pixels.length; i += 4) {
      final white =
          pixels[i] > 240 && pixels[i + 1] > 240 && pixels[i + 2] > 240;
      if (white || pixels[i + 3] == 0) background++;
    }
    if (background * 2 < pixels.length ~/ 4) return image;
    for (var i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 240 && pixels[i + 1] > 240 && pixels[i + 2] > 240) {
        pixels[i + 3] = 0;
      }
      // Black either way; black is the same straight or premultiplied.
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
    }
    final done = Completer<ui.Image>();
    ui.decodeImageFromPixels(
      pixels,
      width,
      height,
      ui.PixelFormat.rgba8888,
      done.complete,
    );
    final cleaned = await done.future;
    final png = await cleaned.toByteData(format: ui.ImageByteFormat.png);
    cleaned.dispose();
    if (png == null || png.lengthInBytes > accountImageMaxBytes) return image;
    return PreparedImage(
      bytes: png.buffer.asUint8List(png.offsetInBytes, png.lengthInBytes),
      type: AccountImageType.png,
    );
  } on Object {
    return image;
  }
}

/// The bytes of a `data:image/...;base64,` value (an older signature), or
/// `null` when [value] is not one.
Uint8List? inlineImageBytes(String value) {
  final match = RegExp(
    r'^data:image/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$',
  ).firstMatch(value);
  if (match == null) return null;
  try {
    return base64Decode(match.group(1)!);
  } on FormatException {
    return null;
  }
}

/// The storage key of an uploaded file's URL, or `null`. Other URLs are never
/// fetched: the session cookie stays with this app's own server (P14).
String? uploadedFileKey(String value) {
  if (!value.startsWith(uploadedFilePrefix)) return null;
  final key = Uri.tryParse(value)?.queryParameters['key'];
  return key == null || key.isEmpty ? null : key;
}

/// The camera, photos and files. Each returns the picked bytes, or `null`
/// when the user backed out; a refused permission throws an
/// [OcrCaptureProblem].
abstract class AccountImagePicker {
  Future<Uint8List?> takePhoto(double maxSide);
  Future<Uint8List?> choosePhoto(double maxSide);

  /// The fallback that needs no camera or photo permission.
  Future<Uint8List?> chooseFile();

  Future<Uint8List> convertHeic(Uint8List heic);
}

class DeviceAccountImagePicker implements AccountImagePicker {
  ImagePicker? _images;

  Future<Uint8List?> _image(ImageSource source, double maxSide) async {
    try {
      final photo = await (_images ??= ImagePicker()).pickImage(
        source: source,
        maxWidth: maxSide,
        maxHeight: maxSide,
        imageQuality: 90,
        requestFullMetadata: false,
      );
      return await photo?.readAsBytes();
    } on PlatformException catch (error) {
      throw captureProblemOf(error);
    } on Object {
      throw const OcrCaptureProblem(OcrCaptureProblemKind.unreadable);
    }
  }

  @override
  Future<Uint8List?> takePhoto(double maxSide) =>
      _image(ImageSource.camera, maxSide);

  @override
  Future<Uint8List?> choosePhoto(double maxSide) =>
      _image(ImageSource.gallery, maxSide);

  @override
  Future<Uint8List?> chooseFile() async {
    try {
      final file = await FilePicker.pickFile(
        type: FileType.custom,
        allowedExtensions: const ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'],
      );
      if (file == null) return null;
      final size = file.lengthSync() ?? await file.length();
      // Refused before it is read; a HEIC may shrink, so allow some room.
      if (size != null && size > accountImageMaxBytes * 4) {
        throw const AccountImageProblem(
          'This image is larger than 5 MB. Choose a smaller one or take a '
          'photo.',
        );
      }
      return await file.readAsBytes();
    } on AccountImageProblem {
      rethrow;
    } on Object {
      throw const OcrCaptureProblem(OcrCaptureProblemKind.unreadable);
    }
  }

  @override
  Future<Uint8List> convertHeic(Uint8List heic) =>
      FlutterImageCompress.compressWithList(
        heic,
        minWidth: signatureMaxSide.toInt(),
        minHeight: signatureMaxSide.toInt(),
        quality: 90,
        format: CompressFormat.jpeg,
      );
}

@riverpod
AccountImagePicker accountImagePicker(Ref ref) => DeviceAccountImagePicker();

/// [cleanSignature], replaceable in widget tests (decoding needs real time).
@riverpod
Future<PreparedImage> Function(PreparedImage) signatureCleaner(Ref ref) =>
    cleanSignature;
