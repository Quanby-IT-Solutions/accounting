import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/data/invoice_data_download.dart';
import 'package:mobile/features/invoices/presentation/providers/data_download_provider.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';

/// One row of [DataDownloadsGroup]: the download and whether it may run now
/// (`actionAvailability`; never [ActionAvailability.hidden], which the
/// caller leaves out).
typedef DataDownloadItem = (DataDownloadRequest, ActionAvailability);

/// "Data downloads" (INV-15, CRD-7, UIUX-P5): the record's data files, one
/// outlined pill each, under a group label. A tap asks the server once,
/// checks the answer is JSON and opens the share sheet; the file is deleted
/// afterwards. Online only: a refusal, a review answer or no connection is a fixed message
/// under the group, never the server's words (P14).
class DataDownloadsGroup extends ConsumerWidget {
  const DataDownloadsGroup({
    super.key,
    required this.record,
    required this.items,
  });

  /// The record's key for [dataDownloadsProvider] (`invoice-<id>`).
  final String record;
  final List<DataDownloadItem> items;

  static IconData _icon(DataDownloadKind kind) => switch (kind) {
    DataDownloadKind.invoiceJson => Icons.data_object,
    DataDownloadKind.salesData => Icons.table_chart_outlined,
    DataDownloadKind.auditHistory => Icons.history,
    DataDownloadKind.creditMemoJson => Icons.data_object,
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (items.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final state = ref.watch(dataDownloadsProvider(record));
    final message = state.message;
    final failure =
        state.outcome == DataDownloadOutcome.denied ||
        state.outcome == DataDownloadOutcome.unsafe ||
        state.outcome == DataDownloadOutcome.failed;
    // Every row needs the same reason when off; it is said once.
    final reasons = {
      for (final (_, availability) in items) ?disabledReason(availability),
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppGroupLabel('Data downloads'),
        Text(
          'Each file is the server’s JSON, shared unchanged. Needs a '
          'connection.',
          style: AppTypography.helper(theme),
        ),
        for (final (request, availability) in items) ...[
          const SizedBox(height: AppSpacing.s8),
          _button(context, ref, state, request, availability),
        ],
        for (final reason in reasons)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s8),
            child: ActionNote(reason),
          ),
        if (message != null)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s8),
            child: ActionNote(
              message,
              tone: failure ? ActionNoteTone.danger : ActionNoteTone.info,
              live: true,
            ),
          ),
      ],
    );
  }

  /// UIUX-P5: a secondary action is an outlined pill.
  Widget _button(
    BuildContext context,
    WidgetRef ref,
    DataDownloadState state,
    DataDownloadRequest request,
    ActionAvailability availability,
  ) {
    final kind = request.kind;
    final busy = state.busy == kind;
    final enabled =
        availability == ActionAvailability.enabled && state.busy == null;
    void tap() {
      final box = context.findRenderObject() as RenderBox?;
      final origin = box == null
          ? null
          : box.localToGlobal(Offset.zero) & box.size;
      ref
          .read(dataDownloadsProvider(record).notifier)
          .download(request, origin: origin);
    }

    return OutlinedButton.icon(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size.fromHeight(AppSizes.controlSmall),
        shape: const StadiumBorder(),
        alignment: AlignmentDirectional.centerStart,
      ),
      onPressed: enabled ? tap : null,
      icon: busy
          ? const SizedBox.square(
              dimension: 18,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          : Icon(_icon(kind)),
      label: Text(busy ? kind.busyLabel : kind.label),
    );
  }
}
