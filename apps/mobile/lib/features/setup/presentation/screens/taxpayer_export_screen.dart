import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/data_download_provider.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/setup/data/taxpayer_export.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/widgets/workspace_banner.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The screen's route (More → Setup → Taxpayer Data Export).
const taxpayerExportPath = '/more/taxpayer-export';

final taxpayerExporterProvider = Provider.autoDispose<TaxpayerExporter>(
  (ref) => TaxpayerExporter(
    dio: ref.watch(dioProvider),
    platform: ref.watch(jsonSharePlatformProvider),
    directory: ref.watch(csvExportDirectoryProvider),
  ),
);

class TaxpayerExportState {
  const TaxpayerExportState({this.busy, this.last, this.result});

  /// The export in flight; the other waits.
  final TaxpayerExportMode? busy;

  /// The last export that ended, and how.
  final TaxpayerExportMode? last;
  final TaxpayerExportResult? result;

  String? get message => last == null || result == null
      ? null
      : taxpayerExportMessage(last!, result!.outcome);
}

/// The screen's exports (SET-17). A new workspace starts again from nothing;
/// an answer for the old one is dropped (P03).
class TaxpayerExportController extends Notifier<TaxpayerExportState> {
  Object _token = Object();

  @override
  TaxpayerExportState build() {
    ref.watch(currentWorkspaceProvider);
    _token = Object();
    return const TaxpayerExportState();
  }

  /// Runs [mode]. One at a time, only from All branches.
  Future<void> download(TaxpayerExportMode mode) async {
    if (state.busy != null) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null || workspace.branchId != null) return;
    final exporter = ref.read(taxpayerExporterProvider);
    final token = _token;
    bool current() => ref.mounted && identical(token, _token);
    state = TaxpayerExportState(busy: mode);
    final result = await exporter.run(
      workspace: workspace,
      mode: mode,
      stillCurrent: () =>
          current() && ref.read(currentWorkspaceProvider) == workspace,
    );
    if (!current()) return;
    state = TaxpayerExportState(last: mode, result: result);
  }
}

final taxpayerExportControllerProvider =
    NotifierProvider.autoDispose<TaxpayerExportController, TaxpayerExportState>(
      TaxpayerExportController.new,
    );

/// Taxpayer Data Export (SET-17, web parity): a company administrator in
/// the All branches workspace downloads the company's invoice records as
/// JSON, or the full export with archived PDFs. In a branch it offers the
/// switch to All branches instead.
class TaxpayerExportScreen extends ConsumerWidget {
  const TaxpayerExportScreen({super.key});

  Future<void> _switchToAll(BuildContext context, WidgetRef ref) async {
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    const label = 'All branches (reporting)';
    if (!await confirmWorkspaceSwitch(context, ref, label)) return;
    await ref
        .read(workspaceControllerProvider.notifier)
        .switchTo(workspace.companyId, allBranches: true);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.setupTaxpayerExport)) {
      return const StateView(
        ViewState.denied,
        message: 'Company administrator access is required.',
      );
    }
    final theme = Theme.of(context);
    final state = ref.watch(taxpayerExportControllerProvider);
    final revalidation = ref.watch(resumeRevalidationProvider);
    final paused = switch (revalidation.phase) {
      RevalidationPhase.idle => null,
      RevalidationPhase.checking => checkingAccessReason,
      RevalidationPhase.unconfirmed => unconfirmedAccessReason,
    };
    final allBranches = workspace.branchId == null;
    final canSwitch = switchChoices(ref, workspace).branch;
    final controller = ref.read(taxpayerExportControllerProvider.notifier);
    final blocked = state.busy != null || paused != null;

    Widget button(TaxpayerExportMode mode, {required bool primary}) {
      final label = Text(state.busy == mode ? mode.busyLabel : mode.label);
      final onPressed = blocked ? null : () => controller.download(mode);
      final style = ButtonStyle(
        minimumSize: WidgetStateProperty.all(
          const Size.fromHeight(AppSizes.control),
        ),
      );
      return primary
          ? FilledButton(style: style, onPressed: onPressed, child: label)
          : OutlinedButton(style: style, onPressed: onPressed, child: label);
    }

    final actions = <Widget>[
      if (allBranches) ...[
        button(TaxpayerExportMode.records, primary: true),
        const SizedBox(height: AppSpacing.s8),
        button(TaxpayerExportMode.archive, primary: false),
      ] else if (canSwitch)
        FilledButton(
          style: FilledButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.control),
          ),
          onPressed: () => _switchToAll(context, ref),
          child: const Text('Switch to All branches'),
        ),
    ];
    final result = state.result;
    final message = state.message;

    return ActionFooterLayout(
      actions: actions,
      builder: (context, inline) => ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          FormSection(
            title: 'Company export',
            description:
                'Download invoice records for all branches of the active '
                'company.',
            children: [
              Text(
                'The records export includes invoice data and document '
                'metadata. The full export also includes archived PDFs and '
                'requires all archived originals to be available.',
                style: theme.textTheme.bodyMedium,
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s16),
          if (!allBranches)
            OfflineNote(
              canSwitch
                  ? 'The export covers every branch, so it runs from the All '
                        'branches workspace. Switch to it to download.'
                  : 'The export runs from the All branches workspace, which '
                        'this account can’t open here.',
              icon: Icons.account_tree_outlined,
            ),
          if (paused != null) ...[
            const SizedBox(height: AppSpacing.s12),
            OfflineNote(paused, icon: Icons.hourglass_empty),
          ],
          if (message != null && result != null) ...[
            const SizedBox(height: AppSpacing.s12),
            OfflineNote(
              message,
              icon: result.outcome == TaxpayerExportOutcome.shared
                  ? Icons.verified_outlined
                  : Icons.error_outline,
              tone: result.outcome == TaxpayerExportOutcome.shared
                  ? OfflineTone.ready
                  : OfflineTone.caution,
              live: true,
            ),
          ],
          if (result?.sha256 case final digest?) ...[
            const SizedBox(height: AppSpacing.s12),
            Text('SHA-256', style: AppTypography.helper(theme)),
            const SizedBox(height: AppSpacing.s4),
            SelectableText(
              digest,
              style: theme.textTheme.bodySmall?.copyWith(
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
          ...inline,
        ],
      ),
    );
  }
}
