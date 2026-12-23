import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_estimate.dart';
import 'package:mobile/features/offline/data/offline_invoice_face.dart';
import 'package:mobile/features/offline/data/offline_issue.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/features/offline/presentation/offline_invoice_pdf.dart';
// The drafts provider, refreshed after an issue (RON-470).
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

/// RON-344: issuing an official invoice on the phone, and listing what was
/// issued. The draft form's saved screen and each draft's row offer "Issue
/// invoice"; the Offline Queue lists the invoices apart from the drafts.

/// What the issue action needs of this phone, read once. Null parts mean the
/// value isn't there: nothing is guessed.
class OfflineIssueState {
  const OfflineIssueState({
    required this.access,
    required this.stock,
    required this.face,
    required this.concreteBranch,
  });

  final Access? access;
  final OfflineNumberStock? stock;
  final OfflineInvoiceFace? face;
  final bool concreteBranch;

  /// The feature has numbers on this phone (it is on, and was asked once).
  bool get offered => stock != null;

  OfflineIssueBlock? blockFor(String draftStatus) {
    final granted = access;
    if (granted == null) return OfflineIssueBlock.noGrant;
    return offlineIssueBlock(
      access: granted,
      concreteBranch: concreteBranch,
      stock: stock,
      face: face,
      draftStatus: draftStatus,
    );
  }
}

final offlineIssueStateProvider = FutureProvider.autoDispose<OfflineIssueState>(
  (ref) async {
    final workspace = ref.watch(currentWorkspaceProvider);
    Access? access;
    try {
      access = await ref.watch(accessProvider.future);
    } catch (_) {}
    OfflineNumberStock? stock;
    try {
      stock = await ref.watch(offlineNumberStockProvider.future);
    } catch (_) {}
    OfflineInvoiceFace? face;
    try {
      face = await ref.watch(offlineInvoiceFaceProvider.future);
    } catch (_) {}
    return OfflineIssueState(
      access: access,
      stock: stock,
      face: face,
      concreteBranch: workspace?.branchId != null,
    );
  },
);

/// RON-470: invoices issued on this phone in this session, by the draft's
/// operation UUID. A screen that still holds the draft as it was saved (the
/// saved-draft screen keeps its own copy) reads this, with the stored list,
/// to show the issued invoice instead of the stale draft.
final recentlyIssuedOfflineInvoicesProvider =
    NotifierProvider<
      RecentlyIssuedOfflineInvoices,
      Map<String, OfflineIssuedInvoice>
    >(RecentlyIssuedOfflineInvoices.new);

class RecentlyIssuedOfflineInvoices
    extends Notifier<Map<String, OfflineIssuedInvoice>> {
  @override
  Map<String, OfflineIssuedInvoice> build() => const {};

  void record(OfflineIssuedInvoice row) {
    state = {...state, row.operationUuid: row};
  }
}

/// The invoice issued on this phone for the draft [operationUuid], or null
/// while it is still a draft (RON-470).
OfflineIssuedInvoice? issuedOfflineInvoiceFor(
  WidgetRef ref,
  String operationUuid,
) {
  final recent = ref.watch(
    recentlyIssuedOfflineInvoicesProvider,
  )[operationUuid];
  if (recent != null) return recent;
  final stored = ref.watch(offlineIssuedInvoicesProvider).value;
  if (stored == null) return null;
  for (final row in stored) {
    if (row.operationUuid == operationUuid) return row;
  }
  return null;
}

/// The status of an issued invoice as a pill (a word, a tone and an icon), and
/// the words a screen reader hears. Needs review is neutral, never red.
({String word, StatusTone tone, IconData icon, String spoken}) issuedStatusOf(
  OfflineIssuedInvoice row,
) {
  if (row.needsReview) {
    return (
      word: 'Needs review',
      tone: StatusTone.outlined,
      icon: Icons.fact_check_outlined,
      spoken: 'Synced, needs review',
    );
  }
  return switch (row.state) {
    'synced' => (
      word: 'Synced',
      tone: StatusTone.strong,
      icon: Icons.cloud_done_outlined,
      spoken: 'Synced',
    ),
    'syncing' => (
      word: 'Syncing',
      tone: StatusTone.outlined,
      icon: Icons.sync,
      spoken: 'Syncing',
    ),
    'unconfirmed' => (
      word: 'Unconfirmed',
      tone: StatusTone.outlined,
      icon: Icons.help_outline,
      spoken: 'Unconfirmed',
    ),
    'refused' => (
      word: 'Refused',
      tone: StatusTone.danger,
      icon: Icons.error_outline,
      spoken: 'Refused by the server',
    ),
    _ => (
      word: 'Issued',
      tone: StatusTone.info,
      icon: Icons.receipt_long_outlined,
      spoken: 'Issued on this phone',
    ),
  };
}

/// The reasons a review is asked, in fixed words and the exact figures.
List<String> reviewLinesOf(OfflineIssuedInvoice row) {
  final result = row.result;
  if (result == null || !row.needsReview) return const [];
  return [
    for (final reason in result.reviewReasons) offlineReviewReasonText(reason),
    if (result.reviewReasons.isEmpty && result.hasPostingError)
      offlineReviewReasonText('posting_failed'),
    for (final mismatch in result.mismatches.take(4))
      offlineMismatchText(mismatch),
    if (result.mismatches.length > 4)
      'And ${result.mismatches.length - 4} more figures differ.',
    'The number ${row.invoiceNo} and the printed figures stay as printed.',
  ];
}

const issueInvoiceLabel = 'Issue invoice';

/// Said once, where the action is.
const issueInvoiceHelp =
    'Issuing uses one reserved official number and prints the date of this '
    'phone. The invoice is locked afterwards: it can’t be edited, removed or '
    'cancelled here. It reaches the server when you sync.';

/// The draft's buyer as the invoice prints it, or why it can't print.
({Map<String, String>? buyer, String? problem}) _buyerOf(
  Map<Object?, Object?> payload,
  List<OfflineCustomer> customers,
) {
  final typed = payload[offlineBuyerKey];
  if (typed is Map) {
    final name = '${typed['name'] ?? ''}'.trim();
    if (name.isEmpty) return (buyer: null, problem: 'The buyer has no name.');
    return (
      buyer: {
        'name': name,
        'tin': '${typed['tin'] ?? ''}'.trim(),
        'address': '${typed['address'] ?? ''}'.trim(),
      },
      problem: null,
    );
  }
  final id = payload['customerId'];
  final customer = customers.where((c) => c.id == id).firstOrNull;
  if (customer == null) {
    return (
      buyer: null,
      problem:
          'The customer isn’t saved on this phone any more, so the invoice '
          'can’t print their details. Open the Offline Queue once while '
          'online.',
    );
  }
  return (
    buyer: {
      'name': customer.name,
      'tin': customer.tin,
      'address': customer.address,
    },
    problem: null,
  );
}

Future<void> _say(BuildContext context, String message) {
  return showDialog<void>(
    context: context,
    builder: (dialog) => AlertDialog(
      scrollable: true,
      title: const Text('This can’t be issued yet'),
      content: Text(message),
      actions: [
        FilledButton(
          autofocus: true,
          onPressed: () => Navigator.of(dialog).pop(),
          child: const Text('OK'),
        ),
      ],
    ),
  );
}

/// Asks, then issues [draft] as an official invoice: one transaction takes
/// the number, locks the draft and keeps the exact figures. Then offers to
/// print or share it. With no number, no saved seller details or totals that
/// can't be worked out exactly, nothing changes and the draft stays a draft.
Future<void> issueOfflineInvoice(
  BuildContext context,
  WidgetRef ref,
  OfflineDraft draft,
) async {
  final workspace = ref.read(currentWorkspaceProvider);
  if (workspace == null) return;
  final state = await ref.read(offlineIssueStateProvider.future);
  if (!context.mounted) return;
  final block = state.blockFor(draft.status);
  final face = state.face;
  if (block != null || face == null) {
    await _say(context, (block ?? OfflineIssueBlock.noFace).message);
    return;
  }
  final decoded = jsonDecode(draft.payloadJson);
  if (decoded is! Map) return;
  final taxes = await ref.read(offlineTaxesProvider.future);
  final items = await ref.read(offlineItemsProvider.future);
  final customers = await ref.read(offlineCustomersProvider.future);
  if (!context.mounted) return;
  final buyer = _buyerOf(decoded, customers);
  if (buyer.problem != null) {
    await _say(context, buyer.problem!);
    return;
  }
  OfflineTotalsResult price(String date) =>
      estimateOfflineTotals(decoded, taxes, items, transactionDate: date);
  // The same check the transaction makes, so a refusal is explained before
  // the question.
  final today = BusinessDate.todayInManila().toIso();
  final first = price(today);
  if (first is OfflineTotalsRefused) {
    await _say(
      context,
      'The totals couldn’t be worked out exactly on this phone: '
      '${first.message} It stays a draft.',
    );
    return;
  }
  if (taxes.options.isNotEmpty) {
    final untaxed = untaxedLines(decoded, items);
    if (untaxed.isNotEmpty) {
      await _say(
        context,
        'Line ${untaxed.join(', ')} has no tax treatment, so the VAT can’t be '
        'printed exactly. It stays a draft.',
      );
      return;
    }
  }
  final own = CacheContext.of(workspace);
  final numbers = ref.read(offlineNumberStoreProvider);
  final next = await numbers.peek(
    own,
    documentType: offlineDocumentTypeOf(decoded),
  );
  if (!context.mounted) return;
  if (next == null) {
    await _say(context, OfflineIssueBlock.noNumber.message);
    return;
  }
  final total = (first as OfflineTotals).amountDue;
  final ok = await showDialog<bool>(
    context: context,
    builder: (dialog) => AlertDialog(
      scrollable: true,
      icon: const Icon(Icons.receipt_long_outlined),
      title: Text('Issue invoice ${next.invoiceNo}?'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'This uses official invoice number ${next.invoiceNo} for '
            '${formatMoney(total, symbol: 'PHP ')}, dated $today (this '
            'phone’s Philippine date). The number is used up and the '
            'invoice cannot be edited, removed or cancelled on this phone. '
            'It reaches the server when you sync.',
          ),
        ],
      ),
      actions: [
        TextButton(
          autofocus: true,
          onPressed: () => Navigator.of(dialog).pop(false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(dialog).pop(true),
          child: const Text(issueInvoiceLabel),
        ),
      ],
    ),
  );
  if (ok != true || !context.mounted) return;
  OfflineIssuedInvoice? issued;
  String? refusal;
  try {
    issued = await ref
        .read(offlineIssuedInvoiceStoreProvider)
        .issue(
          own,
          draft: draft,
          compute: price,
          buildPrint: (totals, number, issuedDate, issuedAt) => issuedPrintOf(
            draft: draft,
            payload: decoded,
            totals: totals,
            face: face,
            buyer: buyer.buyer!,
            invoiceNo: number.invoiceNo,
            issuedDate: issuedDate,
            issuedAt: issuedAt,
          ),
        );
  } on OfflineNumbersExhausted {
    refusal = OfflineIssueBlock.noNumber.message;
  } on OfflineIssueRefused catch (error) {
    refusal = '${error.message} It stays a draft.';
  } catch (_) {
    refusal = 'The invoice couldn’t be issued. It stays a draft.';
  }
  if (issued != null) {
    ref.read(recentlyIssuedOfflineInvoicesProvider.notifier).record(issued);
  }
  ref
    ..invalidate(offlineIssuedInvoicesProvider)
    ..invalidate(offlineNumberStockProvider)
    // RON-470: the draft is now issued; every draft list reads it again.
    ..invalidate(offlineDraftsProvider);
  if (!context.mounted) return;
  if (issued == null) {
    await _say(context, refusal ?? 'The invoice couldn’t be issued.');
    return;
  }
  await showIssuedInvoiceActions(context, ref, issued, justIssued: true);
}

/// Print or share [row]'s official invoice.
Future<void> showIssuedInvoiceActions(
  BuildContext context,
  WidgetRef ref,
  OfflineIssuedInvoice row, {
  bool justIssued = false,
}) async {
  final share = await showModalBottomSheet<bool>(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    builder: (sheet) => SafeArea(
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: Text(
                justIssued
                    ? 'Invoice ${row.invoiceNo} is issued. Print or share it '
                          'now: this is the official invoice for the buyer.'
                    : 'Invoice ${row.invoiceNo}: the official invoice made '
                          'on this phone.',
              ),
            ),
            ListTile(
              leading: const Icon(Icons.print_outlined),
              title: const Text('Print invoice'),
              onTap: () => Navigator.of(sheet).pop(false),
            ),
            ListTile(
              leading: const Icon(Icons.ios_share),
              title: const Text('Share invoice'),
              onTap: () => Navigator.of(sheet).pop(true),
            ),
            ListTile(
              leading: const Icon(Icons.close),
              title: Text(justIssued ? 'Not now' : 'Close'),
              onTap: () => Navigator.of(sheet).pop(),
            ),
          ],
        ),
      ),
    ),
  );
  if (share == null || !context.mounted) return;
  await printOfflineInvoice(context, ref, row, share: share);
}

/// One invoice issued on this phone, apart from the drafts (RON-344): its
/// number, date, buyer and total, its sync status, the server's review
/// reasons, and print and share. No edit, remove or discard.
class OfflineIssuedTile extends ConsumerWidget {
  const OfflineIssuedTile({super.key, required this.row});

  final OfflineIssuedInvoice row;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final printed = row.printed;
    final buyer = printed['buyer'];
    final name = buyer is Map ? '${buyer['name'] ?? ''}' : '';
    final totals = printed['totals'];
    final due = totals is Map ? '${totals['amountDue'] ?? ''}' : '';
    final status = issuedStatusOf(row);
    final review = reviewLinesOf(row);
    final error = row.lastError;
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final pill = StatusPill(status.word, tone: status.tone);
    final summary =
        'Official invoice ${row.invoiceNo}. ${status.spoken}. '
        '${printedInvoiceDate(row.issuedDate)}'
        '${name.isEmpty ? '' : '. $name'}'
        '${due.isEmpty ? '' : '. ${formatMoney(due, symbol: 'PHP ')}'}.'
        '${review.isEmpty ? '' : ' ${review.join(' ')}'}'
        '${error == null ? '' : ' $error'}';
    final indent = stacked ? 0.0 : AppSizes.avatar + AppSpacing.s12;
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            container: true,
            label: summary,
            excludeSemantics: true,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (!stacked) ...[
                  AppAvatar(icon: status.icon),
                  const SizedBox(width: AppSpacing.s12),
                ],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Text(
                              row.invoiceNo,
                              style: AppTypography.rowTitle(theme).copyWith(
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                            ),
                          ),
                          if (!stacked) ...[
                            const SizedBox(width: AppSpacing.s12),
                            pill,
                          ],
                        ],
                      ),
                      const SizedBox(height: AppSpacing.s4),
                      Text(
                        '${name.isEmpty ? '' : '$name · '}'
                        '${printedInvoiceDate(row.issuedDate)}'
                        '${due.isEmpty ? '' : ' · ${formatMoney(due, symbol: 'PHP ')}'}',
                        style: AppTypography.helper(theme),
                      ),
                      if (row.state == 'synced' &&
                          row.serverInvoiceId != null) ...[
                        const SizedBox(height: AppSpacing.s4),
                        Text(
                          'Server invoice #${row.serverInvoiceId}',
                          style: AppTypography.helper(theme),
                        ),
                      ],
                      for (final line in review) ...[
                        const SizedBox(height: AppSpacing.s4),
                        Text(line, style: theme.textTheme.bodyMedium),
                      ],
                      if (error != null && row.state != 'synced') ...[
                        const SizedBox(height: AppSpacing.s4),
                        Text(error, style: theme.textTheme.bodyMedium),
                      ],
                      const SizedBox(height: AppSpacing.s8),
                      Wrap(
                        spacing: AppSpacing.s8,
                        runSpacing: AppSpacing.s8,
                        children: [
                          if (stacked) pill,
                          const StatusPill(
                            'Official invoice',
                            tone: StatusTone.tag,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: EdgeInsetsDirectional.only(
              start: indent,
              top: AppSpacing.s12,
            ),
            child: Wrap(
              spacing: AppSpacing.s8,
              runSpacing: AppSpacing.s8,
              children: [
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, AppSizes.controlSmall),
                  ),
                  onPressed: () => showIssuedInvoiceActions(context, ref, row),
                  icon: const Icon(Icons.print_outlined),
                  label: const Text('Print or share'),
                ),
                if (row.state == 'synced' && row.serverInvoiceId != null)
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, AppSizes.controlSmall),
                    ),
                    onPressed: () =>
                        context.push('/invoices/${row.serverInvoiceId}'),
                    icon: const Icon(Icons.open_in_new),
                    label: const Text('View invoice'),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The "Issue invoice" action and its calm reason under one draft's row.
/// Nothing at all while the server's feature is off (no number was ever
/// reserved on this phone), as RON-343 leaves it.
class OfflineIssueAction extends ConsumerWidget {
  const OfflineIssueAction({super.key, required this.draft, this.indent = 0});

  final OfflineDraft draft;
  final double indent;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!const {'captured', 'pending'}.contains(draft.status)) {
      return const SizedBox.shrink();
    }
    final state = ref.watch(offlineIssueStateProvider).value;
    if (state == null || !state.offered) return const SizedBox.shrink();
    final block = state.blockFor(draft.status);
    return Padding(
      padding: EdgeInsetsDirectional.only(start: indent, top: AppSpacing.s12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: FilledButton.tonalIcon(
              style: FilledButton.styleFrom(
                minimumSize: const Size(48, AppSizes.controlSmall),
              ),
              onPressed: block != null
                  ? null
                  : () => issueOfflineInvoice(context, ref, draft),
              icon: const Icon(Icons.receipt_long_outlined),
              label: const Text(issueInvoiceLabel),
            ),
          ),
          if (block != null) ...[
            const SizedBox(height: AppSpacing.s4),
            Text(block.message, style: AppTypography.helper(Theme.of(context))),
          ] else ...[
            const SizedBox(height: AppSpacing.s4),
            Text(
              issueInvoiceHelp,
              style: AppTypography.helper(Theme.of(context)),
            ),
          ],
        ],
      ),
    );
  }
}
