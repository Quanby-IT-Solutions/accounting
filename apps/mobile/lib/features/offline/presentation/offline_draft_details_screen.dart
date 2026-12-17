import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/format/trim_number.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_draft_slip.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Everything entered for one offline draft, read from this phone with no
/// network (owner, 2026-12-17). It never shows an invoice number, and its
/// totals are the provisional slip's estimate.
class OfflineDraftDetailsScreen extends ConsumerWidget {
  const OfflineDraftDetailsScreen({super.key, required this.operationUuid});

  final String operationUuid;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final drafts = ref.watch(offlineDraftsProvider);
    if (!drafts.hasValue) {
      return drafts.hasError
          ? StateView(
              ViewState.failed,
              onRetry: () => ref.invalidate(offlineDraftsProvider),
            )
          : const StateView(ViewState.loading);
    }
    final draft = drafts.value!
        .where((d) => d.operationUuid == operationUuid)
        .firstOrNull;
    if (draft == null) {
      return const StateView(
        ViewState.empty,
        message: 'This draft is no longer on this phone.',
      );
    }
    final decoded = jsonDecode(draft.payloadJson);
    final payload = decoded is Map ? decoded : const <Object?, Object?>{};
    String text(String key) => '${payload[key] ?? ''}'.trim();
    final customer = ref
        .watch(offlineCustomersProvider)
        .value
        ?.where((c) => c.id == payload['customerId'])
        .firstOrNull;
    final slip = offlineDraftSlip(
      draft,
      sellerName: ref.watch(currentWorkspaceProvider)?.companyName ?? '',
      customerName: customer?.name,
      taxes: ref.watch(offlineTaxesProvider).value,
      items: ref.watch(offlineItemsProvider).value ?? const [],
    );
    final typed = payload[offlineBuyerKey];
    String buyer(String key) =>
        typed is Map ? '${typed[key] ?? ''}'.trim() : '';
    final notes = text(offlineNotesKey).isEmpty
        ? text('notes')
        : text(offlineNotesKey);
    final totals = slip.totals;
    Widget group(String label, List<(String, String)> facts, {String? strong}) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          AppGroupLabel(label),
          GroupedListCard(
            children: [
              for (final (name, value) in facts)
                if (value.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.s16,
                      vertical: AppSpacing.s12,
                    ),
                    child: FactRow(name, value, strong: name == strong),
                  ),
            ],
          ),
        ],
      );
    }

    const gap = SizedBox(height: AppSpacing.s16);
    return ListView(
      padding: AppLayout.scrollPadding(
        context,
        const EdgeInsets.fromLTRB(16, 12, 16, 24),
      ),
      children: [
        GroupedListCard(
          children: [OfflineDraftTile(draft: draft, opensDetails: false)],
        ),
        gap,
        group('Buyer', [
          ('Registered name', slip.buyer),
          ('TIN', buyer('tin')),
          ('Business address', buyer('address')),
          ('Buyer email', text('buyerEmail')),
        ]),
        gap,
        group('Details', [
          ('Invoice No.', 'Given when the invoice is posted'),
          (
            'Invoice type',
            InvoiceDocumentType.fromWire(payload['documentType']).label,
          ),
          (
            'Date',
            BusinessDate.tryParse(text('transactionDate'))?.label ??
                BusinessDate.todayInManila(draft.capturedAt).label,
          ),
          (
            'Sales type',
            payload['salesType'] == 'credit' ? 'Charge sale' : 'Cash sale',
          ),
          ('Due date', BusinessDate.tryParse(text('dueDate'))?.label ?? ''),
          ('Terms', text('terms')),
          ('Reference invoice', text('referenceInvoiceNo')),
          ('Notes', notes),
        ]),
        gap,
        group('Lines (${slip.lines.length})', [
          for (final (index, line) in slip.lines.indexed)
            (
              '${index + 1}. '
                  '${line.description.isEmpty ? 'Item' : line.description} '
                  '(${formatTrimmed(line.quantity)} × '
                  '${formatMoney(line.unitPrice)}'
                  '${line.discount.isEmpty ? '' : ', less ${formatMoney(line.discount)}'})',
              line.estimate == null ? '—' : formatMoney(line.estimate!),
            ),
        ]),
        gap,
        if (totals is OfflineTotals)
          group('Estimated totals', [
            for (final (label, value) in estimateRows(totals))
              (label, formatMoney(value)),
            ('Estimated amount due', formatMoney(totals.amountDue)),
          ], strong: 'Estimated amount due')
        else
          group('Estimated totals', [
            (
              'Estimate',
              slip.estimate == null ? '—' : formatMoney(slip.estimate!),
            ),
          ], strong: 'Estimate'),
        const SizedBox(height: AppSpacing.s8),
        Text(
          totals is OfflineTotals ? slipTotalsNote : slipEstimateNote,
          style: AppTypography.helper(Theme.of(context)),
        ),
      ],
    );
  }
}
