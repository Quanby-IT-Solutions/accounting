import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/setup/data/branch_requests.dart';
import 'package:mobile/features/setup/presentation/providers/branch_requests_provider.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// One document of a branch request, shown from memory: a PDF as its pages,
/// with share and print (the web's download), an image as itself.
class BranchDocumentView extends ConsumerWidget {
  const BranchDocumentView({
    super.key,
    required this.requestId,
    required this.document,
    required this.reviewer,
  });

  final String requestId;

  /// Null: the request has no such document.
  final BranchRequestDocument? document;

  /// Whether it is read through the reviewer's route.
  final bool reviewer;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final document = this.document;
    if (document == null) {
      return const StateView(
        ViewState.empty,
        title: 'Document not found',
        message: 'This document isn’t in the request.',
      );
    }
    final key = (request: requestId, document: document.id, reviewer: reviewer);
    return ref
        .watch(branchDocumentProvider(key))
        .when(
          loading: () => const StateView(ViewState.loading),
          error: (error, _) => StateView(
            viewStateForError(error),
            onRetry: () => ref.invalidate(branchDocumentProvider(key)),
          ),
          data: (bytes) {
            if (document.isPdf) {
              final pdf = ref.read(pdfPlatformProvider);
              return Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.all(AppSpacing.s16),
                    child: OfflinePdfActions(
                      onShare: () => pdf.share(bytes, document.name),
                      onPrint: () => pdf.print(bytes, document.name),
                    ),
                  ),
                  Expanded(child: PdfPages(bytes: bytes)),
                ],
              );
            }
            return InteractiveViewer(
              maxScale: 6,
              child: Center(
                child: Image.memory(
                  bytes,
                  semanticLabel: document.kind.label,
                  errorBuilder: (_, _, _) => const StateView(
                    ViewState.failed,
                    message: 'This image could not be shown.',
                  ),
                ),
              ),
            );
          },
        );
  }
}
