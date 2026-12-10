import 'package:file_picker/file_picker.dart';
import 'package:flutter/services.dart';
import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mobile/features/invoices/data/ocr_upload.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'ocr_capture.g.dart';

/// INV-12: where a source document comes from. Each source returns the
/// picked bytes, or `null` when the user backed out. Nothing is sent here:
/// [prepareOcrFile] checks the bytes, then [OcrUploadClient] sends them.

/// The longest side a photo is scaled to. OCR reads an invoice well at this
/// size, and the JPEG stays far below the 5 MB limit.
const ocrPhotoMaxSide = 3000.0;

/// The JPEG quality a photo is saved at.
const ocrPhotoQuality = 90;

/// Why a source could not give a document (AC4). File upload stays
/// available for every one of them.
enum OcrCaptureProblemKind { cameraDenied, noCamera, photosDenied, unreadable }

class OcrCaptureProblem implements Exception {
  const OcrCaptureProblem(this.kind);

  final OcrCaptureProblemKind kind;

  String get message => switch (kind) {
    OcrCaptureProblemKind.cameraDenied =>
      'Camera access is off for this app. Allow it in your phone\u2019s '
          'settings, or choose a file instead.',
    OcrCaptureProblemKind.noCamera =>
      'No camera is available on this phone. Choose a file instead.',
    OcrCaptureProblemKind.photosDenied =>
      'Photo access is off for this app. Allow it in your phone\u2019s '
          'settings, or choose a file instead.',
    OcrCaptureProblemKind.unreadable =>
      'This image could not be read. Take the photo again or choose a file.',
  };

  @override
  String toString() => 'OcrCaptureProblem($kind)';
}

/// A document the user picked, not checked yet.
class PickedOcrSource {
  const PickedOcrSource({required this.name, required this.bytes});

  final String name;
  final Uint8List bytes;
}

/// The phone's camera, photos and files.
abstract class OcrSourcePicker {
  /// Takes a photo with the camera.
  Future<PickedOcrSource?> takePhoto();

  /// Picks a photo from the phone's photos.
  Future<PickedOcrSource?> choosePhoto();

  /// Picks a JPEG, PNG, TIFF, PDF, HEIC or HEIF file. A file over 5 MB
  /// that is not a HEIC photo is refused before it is read.
  Future<PickedOcrSource?> chooseFile();

  /// Turns a HEIC or HEIF photo into JPEG.
  Future<Uint8List> convertHeic(Uint8List heic);
}

/// The [OcrCaptureProblem] for an image_picker error code.
OcrCaptureProblem captureProblemOf(PlatformException error) =>
    switch (error.code) {
      'camera_access_denied' => const OcrCaptureProblem(
        OcrCaptureProblemKind.cameraDenied,
      ),
      'no_available_camera' => const OcrCaptureProblem(
        OcrCaptureProblemKind.noCamera,
      ),
      'photo_access_denied' => const OcrCaptureProblem(
        OcrCaptureProblemKind.photosDenied,
      ),
      _ => const OcrCaptureProblem(OcrCaptureProblemKind.unreadable),
    };

/// HEIC files can be larger than 5 MB before they become JPEG.
bool _mayShrink(String name) {
  final lower = name.toLowerCase();
  return lower.endsWith('.heic') || lower.endsWith('.heif');
}

class DeviceOcrSourcePicker implements OcrSourcePicker {
  DeviceOcrSourcePicker({ImagePicker? images}) : _images = images;

  ImagePicker? _images;

  ImagePicker get _picker => _images ??= ImagePicker();

  Future<PickedOcrSource?> _image(ImageSource source) async {
    final XFile? photo;
    try {
      photo = await _picker.pickImage(
        source: source,
        maxWidth: ocrPhotoMaxSide,
        maxHeight: ocrPhotoMaxSide,
        imageQuality: ocrPhotoQuality,
        requestFullMetadata: false,
      );
    } on PlatformException catch (error) {
      throw captureProblemOf(error);
    }
    if (photo == null) return null;
    try {
      return PickedOcrSource(
        name: photo.name,
        bytes: await photo.readAsBytes(),
      );
    } on Object {
      throw const OcrCaptureProblem(OcrCaptureProblemKind.unreadable);
    }
  }

  @override
  Future<PickedOcrSource?> takePhoto() => _image(ImageSource.camera);

  @override
  Future<PickedOcrSource?> choosePhoto() => _image(ImageSource.gallery);

  @override
  Future<PickedOcrSource?> chooseFile() async {
    final PlatformFile? file;
    try {
      file = await FilePicker.pickFile(
        type: FileType.custom,
        allowedExtensions: ocrPickerExtensions,
      );
    } on PlatformException {
      throw const OcrCaptureProblem(OcrCaptureProblemKind.unreadable);
    }
    if (file == null) return null;
    final size = file.lengthSync() ?? await file.length();
    if (size != null && size > ocrMaxFileBytes && !_mayShrink(file.name)) {
      throw const OcrFileProblem(OcrFileProblemKind.tooBig);
    }
    try {
      return PickedOcrSource(name: file.name, bytes: await file.readAsBytes());
    } on Object {
      throw const OcrCaptureProblem(OcrCaptureProblemKind.unreadable);
    }
  }

  @override
  Future<Uint8List> convertHeic(Uint8List heic) =>
      FlutterImageCompress.compressWithList(
        heic,
        minWidth: ocrPhotoMaxSide.toInt(),
        minHeight: ocrPhotoMaxSide.toInt(),
        quality: ocrPhotoQuality,
        format: CompressFormat.jpeg,
      );
}

@riverpod
OcrSourcePicker ocrSourcePicker(Ref ref) => DeviceOcrSourcePicker();
