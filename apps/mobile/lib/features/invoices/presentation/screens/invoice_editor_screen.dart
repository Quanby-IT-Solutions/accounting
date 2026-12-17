import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_editor_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The title of the editor's disabled state.
const editorDisabledTitle = 'You can\u2019t create an invoice here yet';

/// Shown while the seller's template loads: no branding (AC1).
const templateLoadingMessage = 'Loading this company\u2019s invoice template.';

/// `/invoices/new` (INV-5). The route itself is gated, so a deep link gets
/// the same rules as the New invoice button: the grant, the resume check
/// (WSP-4), setup readiness (WSP-3) and a concrete branch (P04). When the
/// editor can't open, the reason is shown (AC4). When it can, the seller's
/// template is loaded first, then [InvoiceDraftScreen] shows it.
class InvoiceEditorScreen extends ConsumerStatefulWidget {
  const InvoiceEditorScreen({super.key});

  @override
  ConsumerState<InvoiceEditorScreen> createState() =>
      _InvoiceEditorScreenState();
}

class _InvoiceEditorScreenState extends ConsumerState<InvoiceEditorScreen> {
  /// Which form this workspace got, once shown: a connection that comes or
  /// goes while typing never swaps the form under the user. The app learns
  /// that it is offline from a request that fails, often only after the online
  /// form is open, so that form offers "Continue offline" with its entries
  /// (owner, 2026-12-17).
  bool _online = false;
  bool _offline = false;
  Object? _workspace;

  /// The online form's entries, taken over by the offline form.
  InvoiceDraftController? _entries;

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (_workspace != workspace) {
      _workspace = workspace;
      _online = _offline = false;
      _entries = null;
    }
    // No connection and a live offline lease: the offline draft form, which
    // needs no setup check (the server checks the draft when it syncs).
    if (!_online &&
        (_offline ||
            (ref.watch(serverUnreachableProvider) &&
                ref.watch(offlineCaptureReadyProvider)))) {
      _offline = true;
      return OfflineDraftScreen(entries: _entries);
    }
    // Readiness is asked only when the grant is there, as on the shell's
    // New invoice button.
    final granted = access.can(Capability.invoiceDraftWrite);
    final availability = actionAvailability(
      access,
      Capability.invoiceDraftWrite,
      revalidation: ref.watch(resumeRevalidationProvider),
      readiness: granted
          ? watchIssueReadiness(ref, access)
          : IssueReadiness.notApplicable,
    );
    // No connection in All branches without what capture needs: say so.
    if (availability == ActionAvailability.allBranches &&
        ref.watch(serverUnreachableProvider) &&
        mayCaptureOffline(access, workspace)) {
      return const StateView(
        ViewState.empty,
        title: editorDisabledTitle,
        message: offlineGoOnlineOnce,
      );
    }
    switch (availability) {
      case ActionAvailability.enabled:
        break;
      case ActionAvailability.hidden:
        return const StateView(ViewState.denied, message: draftDeniedMessage);
      case ActionAvailability.checking:
      case ActionAvailability.setupChecking:
        return StateView(
          ViewState.loading,
          message: disabledReason(availability),
        );
      case ActionAvailability.setupUnavailable:
        return StateView(
          ViewState.failed,
          title: editorDisabledTitle,
          message: disabledReason(availability),
          onRetry: () => ref.invalidate(setupReadinessProvider),
        );
      default:
        return StateView(
          ViewState.empty,
          title: editorDisabledTitle,
          message: disabledReason(availability),
        );
    }
    final unreachable = ref.watch(serverUnreachableProvider);
    final ready = ref.watch(offlineCaptureReadyProvider);
    final template = ref.watch(invoiceTemplateProvider);
    return switch (template) {
      AsyncData(:final value) when value.companyId == workspace.companyId =>
        _committed(
          InvoiceDraftScreen(
            key: ValueKey(
              'invoice-draft-${workspace.companyId}-${workspace.branchId}-'
              '${workspace.generation}',
            ),
            template: value,
            offlineReason: unreachable ? offlineGoOnlineOnce : null,
            onContinueOffline: unreachable && ready
                ? (entries) => setState(() {
                    _entries = entries;
                    _online = false;
                    _offline = true;
                  })
                : null,
          ),
        ),
      AsyncError(:final error) when !template.isLoading => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(invoiceTemplateProvider),
      ),
      _ => const StateView(ViewState.loading, message: templateLoadingMessage),
    };
  }

  Widget _committed(Widget form) {
    _online = true;
    return form;
  }
}
