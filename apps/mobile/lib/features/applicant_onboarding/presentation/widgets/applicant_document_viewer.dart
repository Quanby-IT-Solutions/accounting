import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/presentation/admin_share.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart'
    show PdfPages;
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';
import 'package:path_provider/path_provider.dart';

/// The web's words (`marketing-onboarding-documents.tsx`).
const applicantDocumentFailed = 'We couldn’t open this file.';

/// The web's `fileDetails`: "PDF · 1.2 MB".
String applicantFileDetails(ApplicantDocument document) {
  final type = switch (document.mimeType) {
    'application/pdf' => 'PDF',
    'image/jpeg' => 'JPG',
    _ => 'PNG',
  };
  const megabyte = 1024 * 1024;
  final kilobytes = (document.size / 1024).round();
  final size = document.size < megabyte
      ? '${kilobytes < 1 ? 1 : kilobytes} KB'
      : '${(document.size / megabyte).toStringAsFixed(1)} MB';
  return '$type · $size';
}

/// One stored file's bytes, in memory only while its viewer is open.
final applicantDocumentProvider = FutureProvider.autoDispose
    .family<Uint8List, ({String userId, String documentId})>(
      (ref, key) => ref
          .watch(applicantOnboardingRepositoryProvider)
          .document(key.userId, key.documentId),
      retry: (_, _) => null,
    );

/// The phone's temporary folder: an applicant has no workspace, so no export
/// folder either. Tests give their own.
final applicantShareDirectoryProvider = Provider<Future<Directory> Function()>(
  (ref) => getTemporaryDirectory,
);

/// [name] as a file name the phone accepts.
String _safeFileName(String name) {
  final safe = name.replaceAll(RegExp(r'[\\/:*?"<>|\x00-\x1f]'), '_');
  return safe.length > 120 ? safe.substring(safe.length - 120) : safe;
}

/// An uploaded file: its name, type and size. A tap opens it (RON-396).
class ApplicantDocumentTile extends StatelessWidget {
  const ApplicantDocumentTile({
    super.key,
    required this.userId,
    required this.document,
  });

  final String userId;
  final ApplicantDocument document;

  void _open(BuildContext context) => Navigator.of(context).push<void>(
    MaterialPageRoute(
      fullscreenDialog: true,
      builder: (_) =>
          ApplicantDocumentViewer(userId: userId, document: document),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final details = applicantFileDetails(document);
    return Semantics(
      button: true,
      label: 'View ${document.name}, $details',
      excludeSemantics: true,
      onTap: () => _open(context),
      child: InkWell(
        borderRadius: AppRadii.smallRadius,
        onTap: () => _open(context),
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            minHeight: kMinInteractiveDimension,
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: AppSpacing.s4),
            child: Row(
              children: [
                Icon(
                  document.mimeType == ApplicantDocumentType.pdf.mime
                      ? Icons.description_outlined
                      : Icons.image_outlined,
                  size: 20,
                  color: theme.colorScheme.onSurfaceVariant,
                ),
                const SizedBox(width: AppSpacing.s8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(document.name, style: theme.textTheme.bodyMedium),
                      Text(
                        '$details · View',
                        style: AppTypography.helper(theme),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The stored file as the server sent it, with a way to save or share it.
/// The bytes are never cached or logged (P14).
class ApplicantDocumentViewer extends ConsumerStatefulWidget {
  const ApplicantDocumentViewer({
    super.key,
    required this.userId,
    required this.document,
  });

  final String userId;
  final ApplicantDocument document;

  @override
  ConsumerState<ApplicantDocumentViewer> createState() =>
      _ApplicantDocumentViewerState();
}

class _ApplicantDocumentViewerState
    extends ConsumerState<ApplicantDocumentViewer> {
  bool _sharing = false;

  /// Writes a temporary copy, hands it to the share sheet and deletes it.
  Future<void> _share(Uint8List bytes) async {
    if (_sharing) return;
    setState(() => _sharing = true);
    final messenger = ScaffoldMessenger.of(context);
    final platform = ref.read(adminSharePlatformProvider);
    final temporary = ref.read(applicantShareDirectoryProvider);
    final document = widget.document;
    Directory? folder;
    try {
      folder = await (await temporary()).createTemp('applicant-document-');
      final name = _safeFileName(document.name);
      final file = File('${folder.path}/$name');
      await file.writeAsBytes(bytes, flush: true);
      await platform.share(file, name, document.mimeType);
    } catch (_) {
      messenger.showSnackBar(
        const SnackBar(
          behavior: SnackBarBehavior.floating,
          content: Text('This file couldn’t be shared. Try again.'),
        ),
      );
    } finally {
      try {
        await folder?.delete(recursive: true);
      } catch (_) {}
      if (mounted) setState(() => _sharing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final document = widget.document;
    final key = (userId: widget.userId, documentId: document.id);
    final file = ref.watch(applicantDocumentProvider(key));
    final bytes = file.isLoading ? null : file.value;
    return CentredPage(
      child: Scaffold(
        appBar: AppCompactHeader.sub(
          title: document.name,
          leading: CloseButton(onPressed: () => Navigator.pop(context)),
        ),
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.s16,
                0,
                AppSpacing.s16,
                AppSpacing.s8,
              ),
              child: Text(
                '${document.kind.title} · ${applicantFileDetails(document)}',
                style: AppTypography.helper(theme),
              ),
            ),
            Expanded(
              child: bytes != null
                  ? _preview(bytes)
                  : file.isLoading
                  ? Center(
                      child: CircularProgressIndicator(
                        semanticsLabel: 'Opening ${document.name}…',
                      ),
                    )
                  : _Failed(
                      onRetry: () =>
                          ref.invalidate(applicantDocumentProvider(key)),
                    ),
            ),
            if (bytes != null)
              StickyActionBar(
                child: FilledButton.tonalIcon(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(AppSizes.controlSmall),
                  ),
                  onPressed: _sharing ? null : () => _share(bytes),
                  icon: const Icon(Icons.ios_share),
                  label: const Text('Share or save'),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _preview(Uint8List bytes) =>
      widget.document.mimeType == ApplicantDocumentType.pdf.mime
      ? PdfPages(bytes: bytes)
      : InteractiveViewer(
          maxScale: 6,
          child: Center(
            child: Image.memory(
              bytes,
              semanticLabel: widget.document.name,
              errorBuilder: (_, _, _) => const _Failed(),
            ),
          ),
        );
}

class _Failed extends StatelessWidget {
  const _Failed({this.onRetry});

  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(AppSpacing.s24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            liveRegion: true,
            child: const Text(
              applicantDocumentFailed,
              textAlign: TextAlign.center,
            ),
          ),
          if (onRetry != null) ...[
            const SizedBox(height: AppSpacing.s16),
            OutlinedButton(onPressed: onRetry, child: const Text('Try again')),
          ],
        ],
      ),
    ),
  );
}
