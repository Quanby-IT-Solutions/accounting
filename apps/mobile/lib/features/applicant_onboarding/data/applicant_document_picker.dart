import 'dart:convert';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/invoices/data/ocr_capture.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'applicant_document_picker.g.dart';

/// ACC-9: picking and checking an applicant document. The checks are the
/// web's (`chooseFile` in `marketing-onboarding.tsx`); the server checks the
/// content again. The bytes stay in memory and are never logged.

/// The longest side a photographed document is scaled to; the JPEG stays
/// well under 5 MB.
const applicantPhotoMaxSide = 2400.0;

/// The web's two refusals.
const applicantDocumentSizeMessage =
    'Choose a non-empty PDF, JPG or PNG up to 5 MB.';
const applicantDocumentTypeMessage = 'Choose a PDF, JPG or PNG.';

/// The file picker's filter (the web's `accept`).
const applicantFileExtensions = ['pdf', 'jpg', 'jpeg', 'png'];

/// Why a picked document can't be uploaded, found on the phone.
class ApplicantDocumentProblem implements Exception {
  const ApplicantDocumentProblem(this.message);

  final String message;

  @override
  String toString() => 'ApplicantDocumentProblem';
}

/// A document the user picked, not checked yet. [fromFile] is a file the
/// user named (its name is checked as on the web); a photo is named here.
class PickedApplicantDocument {
  const PickedApplicantDocument({
    required this.name,
    required this.bytes,
    this.fromFile = false,
  });

  final String name;
  final Uint8List bytes;
  final bool fromFile;
}

/// A checked document, ready to upload.
class PreparedApplicantDocument {
  const PreparedApplicantDocument({
    required this.name,
    required this.bytes,
    required this.type,
  });

  final String name;
  final Uint8List bytes;
  final ApplicantDocumentType type;
}

bool _starts(Uint8List bytes, List<int> prefix) {
  if (bytes.length < prefix.length) return false;
  for (var i = 0; i < prefix.length; i++) {
    if (bytes[i] != prefix[i]) return false;
  }
  return true;
}

/// The type of [bytes] from its signature, or `null`.
ApplicantDocumentType? sniffApplicantDocument(Uint8List bytes) {
  if (_starts(bytes, ascii.encode('%PDF-'))) return ApplicantDocumentType.pdf;
  if (_starts(bytes, const [0xff, 0xd8, 0xff])) {
    return ApplicantDocumentType.jpeg;
  }
  if (_starts(bytes, const [137, 80, 78, 71, 13, 10, 26, 10])) {
    return ApplicantDocumentType.png;
  }
  return null;
}

final _allowedName = RegExp(r'\.(pdf|jpe?g|png)$', caseSensitive: false);

/// Checks [picked] as the web does: not empty, at most 5 MB, a PDF, JPG or
/// PNG name, and (on the phone) content of that type. A photo gets the name
/// "Photo.jpg" (or ".png") when its own name is not one of those.
PreparedApplicantDocument prepareApplicantDocument(
  PickedApplicantDocument picked,
) {
  final bytes = picked.bytes;
  if (bytes.isEmpty || bytes.length > applicantDocumentMaxBytes) {
    throw const ApplicantDocumentProblem(applicantDocumentSizeMessage);
  }
  if (picked.fromFile && !_allowedName.hasMatch(picked.name)) {
    throw const ApplicantDocumentProblem(applicantDocumentTypeMessage);
  }
  final type = sniffApplicantDocument(bytes);
  if (type == null) {
    throw const ApplicantDocumentProblem(applicantDocumentTypeMessage);
  }
  final name = _allowedName.hasMatch(picked.name)
      ? picked.name
      : 'Photo.${type.extension}';
  return PreparedApplicantDocument(name: name, bytes: bytes, type: type);
}

/// The camera, photos and files. Each returns the picked document, or
/// `null` when the user backed out; a refused permission throws an
/// [OcrCaptureProblem], a file over 5 MB an [ApplicantDocumentProblem].
abstract class ApplicantDocumentPicker {
  Future<PickedApplicantDocument?> takePhoto();
  Future<PickedApplicantDocument?> choosePhoto();

  /// The way in that needs no camera or photo permission.
  Future<PickedApplicantDocument?> chooseFile();
}

class DeviceApplicantDocumentPicker implements ApplicantDocumentPicker {
  ImagePicker? _images;

  Future<PickedApplicantDocument?> _image(ImageSource source) async {
    try {
      final photo = await (_images ??= ImagePicker()).pickImage(
        source: source,
        maxWidth: applicantPhotoMaxSide,
        maxHeight: applicantPhotoMaxSide,
        imageQuality: 90,
        requestFullMetadata: false,
      );
      if (photo == null) return null;
      return PickedApplicantDocument(
        name: photo.name,
        bytes: await photo.readAsBytes(),
      );
    } on PlatformException catch (error) {
      throw captureProblemOf(error);
    } on Object {
      throw const OcrCaptureProblem(OcrCaptureProblemKind.unreadable);
    }
  }

  @override
  Future<PickedApplicantDocument?> takePhoto() => _image(ImageSource.camera);

  @override
  Future<PickedApplicantDocument?> choosePhoto() => _image(ImageSource.gallery);

  @override
  Future<PickedApplicantDocument?> chooseFile() async {
    final PlatformFile? file;
    try {
      file = await FilePicker.pickFile(
        type: FileType.custom,
        allowedExtensions: applicantFileExtensions,
      );
    } on PlatformException {
      throw const OcrCaptureProblem(OcrCaptureProblemKind.unreadable);
    }
    if (file == null) return null;
    final size = file.lengthSync() ?? await file.length();
    // Refused before it is read.
    if (size != null && (size == 0 || size > applicantDocumentMaxBytes)) {
      throw const ApplicantDocumentProblem(applicantDocumentSizeMessage);
    }
    try {
      return PickedApplicantDocument(
        name: file.name,
        bytes: await file.readAsBytes(),
        fromFile: true,
      );
    } on Object {
      throw const OcrCaptureProblem(OcrCaptureProblemKind.unreadable);
    }
  }
}

@riverpod
ApplicantDocumentPicker applicantDocumentPicker(Ref ref) =>
    DeviceApplicantDocumentPicker();
