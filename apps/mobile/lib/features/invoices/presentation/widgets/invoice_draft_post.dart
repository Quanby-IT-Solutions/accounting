import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_numbering_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// INV-16: "Post" on a saved draft's detail, as the web's register offers
/// it (`canPost`): a draft the review finds complete, or a historical draft
/// whose evidence is confirmed, with `invoice.post.write`.
bool canPostDraft(InvoiceDetail invoice, Access? access) =>
    invoice.isDraft &&
    invoice.postAllowed &&
    (invoice.source == InvoiceSource.draft ||
        invoice.source == InvoiceSource.historical) &&
    access != null &&
    access.can(Capability.invoicePostWrite);

/// INV-19: the edit route of a saved historical draft.
String editHistoricalRoute(int id) => '/invoices/historical/$id/edit';

/// INV-19: "Edit historical record" on a historical draft, with
/// `invoice.draft.write` (the web's Edit on the same row).
bool canEditHistorical(InvoiceDetail invoice, Access? access) =>
    invoice.isDraft &&
    invoice.source == InvoiceSource.historical &&
    access != null &&
    access.can(Capability.invoiceDraftWrite);

const postDraftLabel = 'Post invoice';

/// Asked before posting (an issued invoice is never rewritten, P10).
const postDraftConfirmText =
    'Posting issues this invoice with an official number from the server. '
    'After that it can’t be edited; corrections go through a credit '
    'memo.';

/// Shown when the answer was lost.
const postDraftUnknownText =
    'We couldn’t confirm whether the invoice was posted. Try again '
    'sends the same request; the server posts a record only once.';

enum _PostPhase { idle, sending, refused, denied, unknown }

/// INV-16: the Post action. The `operation_record` (UUID and `{id}`) is
/// saved first and its UUID is the `Idempotency-Key`
/// ([WriteOperation.invoicePost], not replay-safe): a lost answer is never
/// resent on its own; Try again sends the same UUID and payload.
class InvoiceDraftPostButton extends ConsumerStatefulWidget {
  const InvoiceDraftPostButton({super.key, required this.invoice});

  final InvoiceDetail invoice;

  @override
  ConsumerState<InvoiceDraftPostButton> createState() =>
      _InvoiceDraftPostButtonState();
}

class _InvoiceDraftPostButtonState
    extends ConsumerState<InvoiceDraftPostButton> {
  _PostPhase _phase = _PostPhase.idle;
  List<String> _reasons = const [];
  OperationRecord? _operation;
  CacheContext? _context;
  Workspace? _workspace;

  Future<void> _confirmAndPost() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Post this invoice?'),
        content: const Text(postDraftConfirmText),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            key: const ValueKey('invoice-post-confirm'),
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Post'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    final cache = CacheContext.of(workspace);
    setState(() {
      _phase = _PostPhase.sending;
      _reasons = const [];
    });
    final OperationRecord operation;
    try {
      operation = await ref
          .read(operationRecordStoreProvider)
          .begin(
            cache,
            operation: WriteOperation.invoicePost,
            payload: {'id': widget.invoice.id},
          );
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _phase = _PostPhase.refused;
        _reasons = const [
          'This post could not be prepared on this phone. Nothing was sent.',
        ];
      });
      return;
    }
    _operation = operation;
    _context = cache;
    _workspace = workspace;
    await _send();
  }

  Future<void> _retry() async {
    if (_phase != _PostPhase.unknown || _operation == null) return;
    setState(() => _phase = _PostPhase.sending);
    await _send();
  }

  Future<void> _send() async {
    final operation = _operation;
    final context = _context;
    final workspace = _workspace;
    if (operation == null || context == null || workspace == null) return;
    final records = ref.read(operationRecordStoreProvider);
    final uuid = operation.operationUuid;
    final id = widget.invoice.id;
    bool current() =>
        mounted && sameWorkspace(workspace, ref.read(currentWorkspaceProvider));
    void stale() {
      if (!mounted) return;
      ref.invalidate(invoiceRegisterProvider);
      ref.invalidate(invoiceDetailProvider(id));
    }

    Future<void> refused(_PostPhase phase, List<String> reasons) async {
      await records.settle(context, uuid, OperationState.refused);
      _operation = null;
      if (!current()) return;
      setState(() {
        _phase = phase;
        _reasons = reasons;
      });
    }

    try {
      await records.markAttempt(context, uuid);
      final posted = await ref
          .read(invoiceDraftEditRepositoryProvider)
          .post(id, key: uuid);
      await records.settle(
        context,
        uuid,
        OperationState.confirmed,
        serverRecordId: '${posted.id}',
      );
      // A post left from offline has nothing more to do.
      try {
        await ref
            .read(queuedWriteStoreProvider)
            .removePosts(context, queuedPostPath(id));
      } catch (_) {
        // Sent again, the server answers with the posted invoice.
      }
      _operation = null;
      if (!current()) return;
      ref.invalidate(invoiceNumberingProvider);
      setState(() => _phase = _PostPhase.idle);
      stale();
    } on InvoicePreviewRefused catch (error) {
      await refused(_PostPhase.refused, [
        for (final reason in error.errors) reason.message,
      ]);
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 403) {
        await refused(_PostPhase.denied, const []);
      } else if (status != null &&
          status >= 400 &&
          status < 500 &&
          !const {408, 409, 429}.contains(status)) {
        await refused(_PostPhase.refused, [
          'The server refused to post this invoice (HTTP $status).',
        ]);
      } else {
        await records.settle(context, uuid, OperationState.unknown);
        if (!current()) return;
        setState(() => _phase = _PostPhase.unknown);
        stale();
      }
    } catch (_) {
      await records.settle(context, uuid, OperationState.unknown);
      if (!current()) return;
      setState(() => _phase = _PostPhase.unknown);
    }
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final availability = actionAvailability(
      access,
      Capability.invoicePostWrite,
      revalidation: ref.watch(resumeRevalidationProvider),
      readiness: watchIssueReadiness(ref, access),
    );
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    // A historical record keeps its own number and takes none.
    final numbersBlocked = widget.invoice.source == InvoiceSource.historical
        ? null
        : watchNumberLimit(
            ref,
            widget.invoice.documentType,
            except: queuedPostPath(widget.invoice.id),
          ).blocked;
    final reason = disabledReason(availability);
    final sending = _phase == _PostPhase.sending;
    final unknown = _phase == _PostPhase.unknown;
    final enabled =
        availability == ActionAvailability.enabled &&
        !sending &&
        // An unanswered post may already have its number.
        (unknown || numbersBlocked == null);
    return Column(
      key: const ValueKey('invoice-post-draft'),
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        OutlinedButton.icon(
          key: const ValueKey('invoice-post-draft-button'),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.control),
            shape: const StadiumBorder(),
          ),
          onPressed: enabled ? (unknown ? _retry : _confirmAndPost) : null,
          icon: sending
              ? const SizedBox.square(
                  dimension: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : Icon(unknown ? Icons.refresh : Icons.send_outlined),
          label: Text(unknown ? 'Try again' : postDraftLabel),
        ),
        if (reason != null)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s8),
            child: ActionNote(reason),
          )
        else if (numbersBlocked != null && !sending && !unknown)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s8),
            child: ActionNote(numbersBlocked),
          ),
        if (unknown)
          const Padding(
            padding: EdgeInsets.only(top: AppSpacing.s8),
            child: ActionNote(postDraftUnknownText),
          ),
        if (_phase == _PostPhase.denied)
          const Padding(
            padding: EdgeInsets.only(top: AppSpacing.s8),
            child: ActionNote(
              'The server refused: your account can’t post invoices '
              'here.',
            ),
          ),
        for (final message in _reasons)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s8),
            child: ActionNote(message),
          ),
      ],
    );
  }
}

/// INV-19: "Edit historical record" on a historical draft's detail.
class EditHistoricalButton extends StatelessWidget {
  const EditHistoricalButton({super.key, required this.invoiceId});

  final int invoiceId;

  @override
  Widget build(BuildContext context) => FilledButton.icon(
    key: const ValueKey('invoice-edit-historical'),
    style: FilledButton.styleFrom(
      minimumSize: const Size.fromHeight(AppSizes.control),
      shape: const StadiumBorder(),
    ),
    onPressed: () => context.push(editHistoricalRoute(invoiceId)),
    icon: const Icon(Icons.edit_outlined),
    label: const Text('Edit historical record'),
  );
}
