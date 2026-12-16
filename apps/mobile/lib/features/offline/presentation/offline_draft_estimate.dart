import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/features/offline/presentation/offline_draft_slip.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';

/// RON-341: the live estimate under the offline draft form, and its layout
/// preview. Both are made on the phone, with no network.

const estimateTitle = 'Estimated totals';
const estimateConfirmedText =
    'Estimates made on this phone. The server confirms them when the draft '
    'syncs.';
const estimateIncompleteText =
    'The estimate shows once each line has a quantity and a unit price.';
const noEstimateText = 'No estimate:';
const showDraftLayoutLabel = 'Show draft layout';
const hideDraftLayoutLabel = 'Hide draft layout';
const draftLayoutHelpText =
    'The provisional slip of what is entered, made on this phone. The printed '
    'invoice layout needs a connection.';

/// Why a line with no tax treatment matters.
String untaxedLineText(int line, {required bool nonVatSeller}) =>
    'Line $line has no tax treatment'
    '${nonVatSeller ? '.' : ', so it is counted as VAT-exempt.'} Pick one '
    'under Unit, discount and tax.';

class OfflineEstimateCard extends StatelessWidget {
  const OfflineEstimateCard({
    super.key,
    required this.result,
    this.untaxed = const [],
    this.nonVatSeller = false,
  });

  final OfflineTotalsResult result;
  final List<int> untaxed;
  final bool nonVatSeller;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final result = this.result;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const OfflineSectionTitle(estimateTitle),
        for (final line in untaxed) ...[
          OfflineNote(
            untaxedLineText(line, nonVatSeller: nonVatSeller),
            icon: Icons.warning_amber_outlined,
            tone: OfflineTone.caution,
          ),
          const SizedBox(height: AppSpacing.s8),
        ],
        switch (result) {
          OfflineTotalsRefused(:final message) => OfflineNote(
            '$noEstimateText $message',
            icon: Icons.warning_amber_outlined,
            tone: OfflineTone.caution,
            live: true,
          ),
          OfflineTotals() => Card(
            margin: EdgeInsets.zero,
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (final (label, value) in estimateRows(result)) ...[
                    FactRow(label, formatMoney(value)),
                    const SizedBox(height: AppSpacing.s4),
                  ],
                  FactRow(
                    'Estimated amount due',
                    formatMoney(result.amountDue),
                    strong: true,
                  ),
                ],
              ),
            ),
          ),
        },
        const SizedBox(height: AppSpacing.s8),
        Text(estimateConfirmedText, style: AppTypography.helper(theme)),
      ],
    );
  }
}

/// Offered once the entries can be priced, and closed until asked for. While
/// open it shows the slip of the entries, made again when they change.
class OfflineDraftLayout extends StatefulWidget {
  const OfflineDraftLayout({super.key, required this.slip});

  /// The slip of what is entered, or `null` while a line is incomplete.
  final OfflineDraftSlip? slip;

  @override
  State<OfflineDraftLayout> createState() => _OfflineDraftLayoutState();
}

class _OfflineDraftLayoutState extends State<OfflineDraftLayout> {
  bool _open = false;
  String? _asked;
  Uint8List? _pdf;
  int _request = 0;

  /// What the slip prints, so an unchanged one is not made again.
  String _key(OfflineDraftSlip slip) => jsonEncode([
    slip.sellerName,
    slip.buyer,
    for (final l in slip.lines)
      [l.description, l.quantity, l.unitPrice, l.discount],
    switch (slip.totals) {
      final OfflineTotals totals => totals.toJson(),
      OfflineTotalsRefused(:final message) => message,
      null => null,
    },
  ]);

  Future<void> _render(OfflineDraftSlip slip) async {
    final request = ++_request;
    Uint8List? pdf;
    try {
      pdf = await offlineDraftSlipPdf(slip);
    } catch (_) {
      pdf = null;
    }
    if (mounted && request == _request) setState(() => _pdf = pdf);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final slip = widget.slip;
    // Nothing to show yet: no button to stop at.
    if (slip == null && !_open) return const SizedBox.shrink();
    if (_open && slip != null) {
      final key = _key(slip);
      if (key != _asked) {
        _asked = key;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && _asked == key) unawaited(_render(slip));
        });
      }
    }
    final pdf = slip == null ? null : _pdf;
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
            onPressed: () => setState(() {
              _open = !_open;
              _asked = null;
              _pdf = null;
              _request++;
            }),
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
          else if (pdf == null)
            const LinearProgressIndicator(
              semanticsLabel: 'Making the draft layout',
            )
          else
            // An A5 page at the width of the form.
            LayoutBuilder(
              builder: (context, box) => SizedBox(
                height: box.maxWidth * 1.414 + AppSpacing.s48,
                child: PdfPages(key: ObjectKey(pdf), bytes: pdf),
              ),
            ),
        ],
      ],
    );
  }
}
