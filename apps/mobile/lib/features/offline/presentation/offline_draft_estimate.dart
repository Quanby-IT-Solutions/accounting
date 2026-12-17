import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/presentation/offline_draft_slip.dart';
import 'package:mobile/features/offline/presentation/offline_invoice_view.dart';
import 'package:mobile/features/setup/presentation/widgets/template_live_preview.dart';

/// RON-341: the live estimate under the offline draft form, and its layout
/// preview. Both are made on the phone, with no network.

const estimateConfirmedText =
    'Estimates made on this phone. The server confirms them when the draft '
    'syncs.';
const estimateIncompleteText =
    'The estimate shows once each line has a quantity and a unit price.';
const noEstimateText = 'No estimate:';
const showDraftLayoutLabel = 'Show draft layout';
const hideDraftLayoutLabel = 'Hide draft layout';
const draftLayoutHelpText =
    'What is entered, on your invoice layout. It is a draft, not an issued '
    'invoice, and the amounts are estimates.';

/// Said while the phone holds no tax treatments.
const offlineNoTaxesText =
    'Tax treatments are saved on this phone while online. Until then each '
    'item\u2019s own tax setting is used.';

/// Offered once the entries can be priced, and closed until asked for. While
/// open it shows the entries on the company's invoice layout.
class OfflineDraftLayout extends StatefulWidget {
  const OfflineDraftLayout({super.key, required this.slip});

  /// The slip of what is entered, or `null` while a line is incomplete.
  final OfflineDraftSlip? slip;

  @override
  State<OfflineDraftLayout> createState() => _OfflineDraftLayoutState();
}

class _OfflineDraftLayoutState extends State<OfflineDraftLayout> {
  bool _open = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final slip = widget.slip;
    // Nothing to show yet: no button to stop at.
    if (slip == null && !_open) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(48, AppSizes.controlSmall),
            ),
            onPressed: () => setState(() => _open = !_open),
            icon: Icon(
              _open ? Icons.visibility_off_outlined : Icons.article_outlined,
            ),
            label: Text(_open ? hideDraftLayoutLabel : showDraftLayoutLabel),
          ),
        ),
        if (_open) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(draftLayoutHelpText, style: AppTypography.helper(theme)),
          const SizedBox(height: AppSpacing.s8),
          if (slip == null)
            Text(estimateIncompleteText, style: AppTypography.helper(theme))
          else
            PaperThumbnail(
              paper: OfflineInvoicePaper(slip: slip),
              label: 'Invoice preview. Opens it larger.',
              title: 'Invoice preview',
            ),
        ],
      ],
    );
  }
}
