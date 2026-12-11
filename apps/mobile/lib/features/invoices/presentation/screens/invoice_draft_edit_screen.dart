import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_edit_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_editor_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_editor_screen.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Shown on a forced open without `invoice.post.write` (INV-8 AC5).
const editDraftDeniedMessage =
    'Your account can\u2019t edit or post invoices in this workspace. Ask '
    'your administrator if you need it.';

/// `/invoices/:id/edit` (INV-8): a saved draft in the editor, in Save & Post
/// mode. Gated like `/invoices/new` (grant, resume check, setup readiness,
/// concrete branch); the record is loaded fresh and only an eligible draft
/// opens. A posted invoice shows why it can't be edited (AC4, P10).
class InvoiceDraftEditScreen extends ConsumerWidget {
  const InvoiceDraftEditScreen({super.key, required this.id});

  final int id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.invoicePostWrite) ||
        !access.can(Capability.invoiceDraftWrite)) {
      return const StateView(ViewState.denied, message: editDraftDeniedMessage);
    }
    final availability = actionAvailability(
      access,
      Capability.invoicePostWrite,
      revalidation: ref.watch(resumeRevalidationProvider),
      readiness: issueReadinessOf(ref.watch(setupReadinessProvider)),
    );
    switch (availability) {
      case ActionAvailability.enabled:
        break;
      case ActionAvailability.hidden:
        return const StateView(
          ViewState.denied,
          message: editDraftDeniedMessage,
        );
      case ActionAvailability.checking:
      case ActionAvailability.setupChecking:
        return StateView(
          ViewState.loading,
          message: disabledReason(availability),
        );
      default:
        return StateView(
          ViewState.empty,
          title: editorDisabledTitle,
          message: disabledReason(availability),
        );
    }
    final loaded = ref.watch(editableDraftProvider(id));
    final template = ref.watch(invoiceTemplateProvider);
    return loaded.when(
      loading: () => const StateView(ViewState.loading),
      error: (error, _) => isRefusal(error)
          ? const StateView(ViewState.denied, message: editDraftDeniedMessage)
          : StateView(
              viewStateForError(error),
              onRetry: () => ref.invalidate(editableDraftProvider(id)),
            ),
      data: (result) {
        final block = result.block;
        if (block != null) {
          return StateView(
            ViewState.empty,
            title: block.title,
            message: block.message,
          );
        }
        return switch (template) {
          AsyncData(:final value) when value.companyId == workspace.companyId =>
            InvoiceDraftScreen(
              key: ValueKey(
                'invoice-edit-$id-${workspace.companyId}-'
                '${workspace.branchId}-${workspace.generation}',
              ),
              template: value,
              draft: result.draft,
              draftBuyer: result.buyer,
            ),
          AsyncError(:final error) when !template.isLoading => StateView(
            viewStateForError(error),
            onRetry: () => ref.invalidate(invoiceTemplateProvider),
          ),
          _ => const StateView(
            ViewState.loading,
            message: templateLoadingMessage,
          ),
        };
      },
    );
  }
}
