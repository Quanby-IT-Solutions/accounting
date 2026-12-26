/// The Contact form's attachment (the web's Attachment field). A `mailto:`
/// link can't carry a file, so an email with one goes through the phone's mail
/// composer. Nothing is uploaded, kept or logged by the app.
library;

import 'package:file_picker/file_picker.dart';
import 'package:flutter/services.dart';
import 'package:flutter_email_sender/flutter_email_sender.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The web's size limit.
const supportAttachmentMaxBytes = 25 * 1024 * 1024;

/// The web's `accept`: PDF, image, text or Word.
const supportAttachmentExtensions = [
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'heic',
  'txt',
  'doc',
  'docx',
];

typedef SupportAttachment = ({String name, String path, int size});

/// The picked file, or `null` when the user backed out.
final supportAttachmentPickerProvider =
    Provider<Future<SupportAttachment?> Function()>(
      (ref) => () async {
        final file = await FilePicker.pickFile(
          type: FileType.custom,
          allowedExtensions: supportAttachmentExtensions,
        );
        final path = file?.path;
        if (file == null) return null;
        if (path == null) throw PlatformException(code: 'no_path');
        final size = await file.length();
        if (size == null) throw PlatformException(code: 'no_size');
        return (name: file.name, path: path, size: size);
      },
    );

/// Opens the mail composer with the file attached; `false` when the phone has
/// no mail app that can take it.
final supportMailerProvider = Provider<Future<bool> Function(Email)>(
  (ref) => (email) async {
    try {
      await FlutterEmailSender.send(email);
      return true;
    } on FlutterEmailSenderException {
      return false;
    }
  },
);
