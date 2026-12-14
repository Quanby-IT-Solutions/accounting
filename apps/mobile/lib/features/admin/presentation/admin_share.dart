import 'dart:convert';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:share_plus/share_plus.dart';

/// Opens the OS share sheet for one file (the web's download). Behind a
/// provider so tests use a fake.
class AdminSharePlatform {
  const AdminSharePlatform();

  Future<void> share(File file, String name, String mimeType) =>
      SharePlus.instance.share(
        ShareParams(
          files: [XFile(file.path, mimeType: mimeType, name: name)],
          fileNameOverrides: [name],
          subject: name,
        ),
      );
}

final adminSharePlatformProvider = Provider<AdminSharePlatform>(
  (ref) => const AdminSharePlatform(),
);

/// Writes [text] as [name] to the workspace's export folder, shares it and
/// deletes it. False when it could not be shared.
Future<bool> shareAdminText(
  WidgetRef ref, {
  required String name,
  required String mimeType,
  required String text,
}) async {
  final workspace = ref.read(currentWorkspaceProvider);
  if (workspace == null) return false;
  final platform = ref.read(adminSharePlatformProvider);
  File? file;
  try {
    final directory = await ref.read(csvExportDirectoryProvider)(workspace);
    file = File('${directory.path}/$name');
    await file.writeAsBytes(utf8.encode(text), flush: true);
    await platform.share(file, name, mimeType);
    return true;
  } catch (_) {
    return false;
  } finally {
    try {
      if (file != null && file.existsSync()) await file.delete();
    } catch (_) {}
  }
}
