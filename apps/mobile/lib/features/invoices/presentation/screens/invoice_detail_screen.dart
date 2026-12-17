import 'dart:async';
import 'dart:typed_data';

import 'package:mobile/features/delivery/presentation/invoice_qr_action.dart';
import 'package:mobile/core/format/trim_number.dart';
import 'package:mobile/features/invoices/data/invoice_number.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/widgets/balance_adjustment.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/collections/data/collection.dart';
import 'package:mobile/features/collections/presentation/widgets/collect_payment_button.dart';
import 'package:mobile/features/delivery/data/buyer_link.dart';
import 'package:mobile/features/delivery/presentation/buyer_email_section.dart';
import 'package:mobile/features/delivery/presentation/buyer_link_action.dart';
import 'package:mobile/features/invoices/data/invoice_data_download.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/data_download_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/document_retry_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_draft_post.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_edit_entry.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_post.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/features/invoices/presentation/widgets/data_downloads_group.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/quick_action.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// The label every draft preview carries (AC5).
const draftNotIssued = 'DRAFT – NOT ISSUED';

/// Whether [error] means the server refused this invoice or document (403,
/// or 404 "not in this company and branch workspace"), or the key is missing.
bool isRefusal(Object? error) =>
    error is RegisterNotGranted ||
    (error is DioException &&
        (error.response?.statusCode == 403 ||
            error.response?.statusCode == 404));

const _refusedMessage =
    'This invoice or its saved documents are not in your current workspace, '
    'or your account does not have access to them.';

/// Invoice detail (INV-2, M11): the saved facts from `salesInvoices.get`,
/// loaded fresh, and the one saved PDF the web opens too (RON-420), with its
/// own document status when it is not ready (P13).
class InvoiceDetailScreen extends ConsumerWidget {
  const InvoiceDetailScreen({super.key, required this.id, this.buyerHint});

  final int id;

  /// The buyer name the register showed, when opened from it.
  final String? buyerHint;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.invoiceRegisterView)) {
      return const StateView(ViewState.denied, message: _refusedMessage);
    }
    final detail = ref.watch(invoiceDetailProvider(id));
    return detail.when(
      loading: () => const SingleChildScrollView(
        child: AppLoadingSkeleton(layout: SkeletonLayout.form),
      ),
      error: (error, _) => isRefusal(error)
          ? const StateView(ViewState.denied, message: _refusedMessage)
          : StateView(
              viewStateForError(error),
              onRetry: () => ref.invalidate(invoiceDetailProvider(id)),
            ),
      data: (invoice) {
        if (invoice.savedAt != null) {
          return _KeptInvoice(invoice: invoice, buyerHint: buyerHint);
        }
        final shareable = canShareWithBuyer(invoice);
        final sends =
            shareable &&
            actionAvailability(access, Capability.invoiceDeliverySend) !=
                ActionAvailability.hidden;
        // UIUX-P5: the screen's one primary action sits in the footer: a
        // draft's edit, or collecting on an issued charge invoice (COL-1;
        // the form reads the balance fresh again). Everything else is a
        // quick action under the header.
        final actions = <Widget>[
          if (canEditDraft(invoice, access)) InvoiceEditEntry(invoice: invoice),
          // INV-19: a historical draft opens in its own form.
          if (canEditHistorical(invoice, access))
            EditHistoricalButton(invoiceId: invoice.id),
          // INV-16: Post, exactly when the web's register offers it.
          if (canPostDraft(invoice, access))
            InvoiceDraftPostButton(invoice: invoice),
          if (canCollect(invoice) &&
              actionAvailability(access, Capability.collectionPaymentRecord) !=
                  ActionAvailability.hidden)
            CollectPaymentButton(
              invoiceId: invoice.id,
              balance: invoice.balance,
            ),
        ];
        // UX-009: stacked actions never touch.
        final spaced = [
          for (final (index, action) in actions.indexed) ...[
            if (index > 0) const SizedBox(height: 12),
            action,
          ],
        ];
        final receipts =
            invoice.isCharge &&
            !invoice.isDraft &&
            actionAvailability(access, Capability.collectionPaymentRecord) !=
                ActionAvailability.hidden;
        const gap = SizedBox(height: AppSpacing.s16);
        return ActionFooterLayout(
          actions: spaced,
          builder: (context, inline) => RefreshIndicator(
            color: BrandColors.accentInk(Theme.of(context).colorScheme),
            onRefresh: () async {
              ref.invalidate(invoiceDocumentsProvider(id));
              final _ = await ref.refresh(invoiceDetailProvider(id).future);
            },
            child: ListView(
              padding: AppLayout.scrollPadding(
                context,
                const EdgeInsets.fromLTRB(16, 12, 16, 24),
              ),
              children: [
                _Header(invoice: invoice),
                gap,
                // The actions the record offers, each with its own rules.
                Material(
                  color: AppSurfaces.cardFill(Theme.of(context).colorScheme),
                  shape: AppSurfaces.cardShape(Theme.of(context).colorScheme),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.s4,
                      vertical: AppSpacing.s8,
                    ),
                    child: QuickActionStrip(
                      children: [
                        if (invoice.isDraft)
                          QuickAction(
                            icon: Icons.preview_outlined,
                            label: 'Preview draft PDF',
                            onPressed: () => context.push(
                              '/invoices/${invoice.id}/draft-pdf',
                            ),
                          )
                        else
                          _ViewPdfAction(invoiceId: invoice.id),
                        // DLV-1, DLV-2: share with the buyer.
                        if (sends) BuyerEmailAction(invoiceId: invoice.id),
                        if (sends) BuyerLinkButton(invoiceId: invoice.id),
                        // COL-2: an issued charge invoice's payments and
                        // receipts.
                        if (receipts)
                          PaymentsAndReceiptsButton(invoiceId: invoice.id),
                      ],
                    ),
                  ),
                ),
                if (sends) BuyerLinkNotes(invoiceId: invoice.id),
                if (sends) BuyerEmailNotes(invoiceId: invoice.id),
                // QR-1, RON-413: the public QR printed on an issued invoice,
                // or the staff QR.
                if (!invoice.isDraft)
                  InvoiceQrRow(
                    invoiceId: invoice.id,
                    invoiceNumber: invoice.number,
                    shareable: shareable,
                  ),
                // INV-8: why a posted invoice can't be edited; for a draft,
                // what its preview is.
                if (invoice.isDraft) ...[
                  const Padding(
                    padding: EdgeInsets.only(top: AppSpacing.s12),
                    child: ActionNote(
                      'A draft has no saved versions. Its preview is rendered '
                      'by the server and marked $draftNotIssued.',
                    ),
                  ),
                  // INV-16: the web's draft review, before it can post.
                  if (invoice.incompleteFields.isNotEmpty)
                    Padding(
                      key: const ValueKey('invoice-incomplete-fields'),
                      padding: const EdgeInsets.only(top: AppSpacing.s8),
                      child: ActionNote(
                        'Before posting, complete: '
                        '${invoice.incompleteFields.join(', ')}.',
                      ),
                    ),
                ] else
                  InvoiceEditEntry(invoice: invoice),
                // Only while the saved PDF can't open yet (RON-420).
                if (!invoice.isDraft)
                  _SavedPdf(key: ValueKey(invoice.id), invoiceId: invoice.id),
                gap,
                _Buyer(name: invoice.buyer ?? buyerHint),
                gap,
                _Facts(invoice: invoice),
                gap,
                // A long invoice's lines never push its PDFs out of reach.
                _Lines(invoice: invoice),
                gap,
                _Totals(invoice: invoice),
                // INV-15: the issued invoice's data files, as on the web.
                if (canDownloadInvoiceData(invoice)) ...[
                  gap,
                  _DataDownloads(invoice: invoice),
                ],
                // DLV-2: what happened to each email, always fresh.
                if (shareable) ...[
                  gap,
                  BuyerEmailSection(invoiceId: invoice.id),
                ],
                ...inline,
              ],
            ),
          ),
        );
      },
    );
  }
}

/// The invoice with no connection (owner, 2026-12-17): the facts kept on this
/// phone and when they were saved. Every action needs the server, so none is
/// offered.
class _KeptInvoice extends ConsumerWidget {
  const _KeptInvoice({required this.invoice, required this.buyerHint});

  final InvoiceDetail invoice;
  final String? buyerHint;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    const gap = SizedBox(height: AppSpacing.s16);
    void retry() => ref.invalidate(invoiceDetailProvider(invoice.id));
    final access = ref.watch(accessProvider).value;
    final posts =
        canPostDraft(invoice, access) &&
        mayPostOffline(access, ref.watch(currentWorkspaceProvider));
    return RefreshIndicator(
      color: BrandColors.accentInk(Theme.of(context).colorScheme),
      onRefresh: () async {
        final _ = await ref.refresh(invoiceDetailProvider(invoice.id).future);
      },
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 12, 16, 24),
        ),
        children: [
          _Header(invoice: invoice),
          gap,
          OfflineNote(
            key: const ValueKey('invoice-kept-copy'),
            'You’re offline. These details were saved '
            '${formatManilaInstant(invoice.savedAt!)}, Philippine time. '
            '${!invoice.isDraft
                ? 'PDFs and other actions need'
                : posts
                ? 'Editing needs'
                : 'Editing and posting need'} '
            'a connection.',
            icon: Icons.cloud_off_outlined,
          ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              style: TextButton.styleFrom(
                minimumSize: const Size(48, AppSizes.controlSmall),
              ),
              onPressed: retry,
              child: const Text('Retry'),
            ),
          ),
          // Owner, 2026-12-17: kept on the phone and posted once online.
          if (posts) ...[
            OfflinePostAction(
              path: queuedPostPath(invoice.id),
              title: 'Post draft ${invoice.id}',
              documentType: invoice.documentType,
              wide: true,
            ),
            gap,
          ],
          _Buyer(name: invoice.buyer ?? buyerHint),
          gap,
          _Facts(invoice: invoice),
          gap,
          _Lines(invoice: invoice),
          gap,
          _Totals(invoice: invoice),
        ],
      ),
    );
  }
}

/// The top of the record (UIUX-P5): the invoice's status and tags, the
/// total due as the one figure, the balance under it, and how much of it
/// is settled when partly paid. Every figure is the server's string; the
/// bar is drawing only.
class _Header extends StatelessWidget {
  const _Header({required this.invoice});

  final InvoiceDetail invoice;

  /// How much of the total is settled, for the bar only (never a figure).
  static double? _settled(InvoiceDetail invoice) {
    if (invoice.status != 'partially_paid' &&
        invoice.paymentStatus != 'partially_paid') {
      return null;
    }
    final total = double.tryParse(invoice.totalDue);
    final balance = double.tryParse(invoice.balance);
    if (total == null || balance == null || total <= 0) return null;
    return ((total - balance) / total).clamp(0, 1).toDouble();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = invoiceStatusLabel(invoice.status);
    final settled = _settled(invoice);
    final balance = formatMoney(invoice.balance);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        ShellHeading(
          location: '/invoices/${invoice.id}',
          title: 'Invoice ${invoice.reference}',
          child: Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s4,
              0,
              AppSpacing.s4,
              AppSpacing.s12,
            ),
            child: Semantics(
              header: true,
              child: Text(
                'Invoice ${invoice.reference}',
                style: AppTypography.subScreenTitle(theme),
              ),
            ),
          ),
        ),
        SummaryHeader(
          label: 'Total due',
          amount: invoice.totalDue,
          // RON-377: the forest card. The status is the first pill, with its
          // own words for a screen reader.
          hero: true,
          tags: [
            Semantics(
              label: 'Invoice status, $status',
              excludeSemantics: true,
              child: StatusPill(
                'Invoice: $status',
                tone: statusToneFor(status),
              ),
            ),
            if (invoice.documentLabel != 'Invoice')
              StatusPill(invoice.documentLabel, tone: StatusTone.tag),
            StatusPill(invoice.source.label, tone: StatusTone.tag),
            // INV-7: a charge sale says so; its terms are in the details.
            if (invoice.isCharge)
              const StatusPill('Charge sale', tone: StatusTone.tag),
          ],
          caption: settled == null
              ? 'Balance $balance'
              : 'Balance $balance of ${formatMoney(invoice.totalDue)}',
          progress: settled,
          progressNote: settled == null
              ? null
              : 'Paid ${formatMoney(invoice.paidShown)}',
        ),
      ],
    );
  }
}

/// INV-15: the invoice's JSON (either invoice grant, the
/// server's rule) and, for a company administrator with write authority,
/// its audit history. Each waits while access is being checked again
/// (WSP-4). The BIR preview exports stay gated (REL-1) and are not offered.
class _DataDownloads extends ConsumerWidget {
  const _DataDownloads({required this.invoice});

  final InvoiceDetail invoice;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final revalidation = ref.watch(resumeRevalidationProvider);
    final read = actionAvailability(
      access,
      Capability.invoiceRegisterView,
      revalidation: revalidation,
    );
    final audit = actionAvailability(
      access,
      Capability.invoiceAuditDownload,
      revalidation: revalidation,
    );
    DataDownloadRequest request(DataDownloadKind kind) =>
        DataDownloadRequest(kind: kind, id: invoice.id, number: invoice.number);
    return DataDownloadsGroup(
      record: 'invoice-${invoice.id}',
      items: [
        if (read != ActionAvailability.hidden)
          (request(DataDownloadKind.invoiceJson), read),
        if (audit != ActionAvailability.hidden)
          (request(DataDownloadKind.auditHistory), audit),
      ],
    );
  }
}

/// "View PDF": opens the same saved PDF as the web (RON-420), once it is
/// ready. [_SavedPdf] under it says why when it is not.
class _ViewPdfAction extends ConsumerWidget {
  const _ViewPdfAction({required this.invoiceId});

  final int invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final saved = selectInvoicePdf(
      ref.watch(invoiceDocumentsProvider(invoiceId)).value ?? const [],
    );
    return QuickAction(
      icon: Icons.picture_as_pdf_outlined,
      label: 'View PDF',
      onPressed: saved?.status == DocumentStatus.ready
          ? () => context.push('/invoices/$invoiceId/documents/${saved!.id}')
          : null,
    );
  }
}

class _Buyer extends StatelessWidget {
  const _Buyer({required this.name});

  final String? name;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final buyer = name ?? noBuyerName;
    final walkIn =
        name == null || buyer.trim().toLowerCase().startsWith('walk-in');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppGroupLabel('Buyer'),
        Semantics(
          container: true,
          label: 'Buyer, $buyer',
          excludeSemantics: true,
          child: Container(
            padding: const EdgeInsets.all(AppSpacing.s16),
            decoration: AppSurfaces.card(theme.colorScheme),
            child: Row(
              children: [
                walkIn
                    ? const AppAvatar(icon: Icons.storefront_outlined)
                    : AppAvatar(name: buyer),
                const SizedBox(width: AppSpacing.s12),
                Expanded(
                  child: Text(buyer, style: AppTypography.rowTitle(theme)),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// One fact of a hairline group.
class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value, {this.strong = false});

  final String label;
  final String value;
  final bool strong;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(
      horizontal: AppSpacing.s16,
      vertical: AppSpacing.s12,
    ),
    child: FactRow(
      label,
      value,
      strong: strong,
      labelStyle: strong
          ? null
          : Theme.of(context).textTheme.bodyMedium?.copyWith(
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
    ),
  );
}

class _Facts extends StatelessWidget {
  const _Facts({required this.invoice});

  final InvoiceDetail invoice;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      const AppGroupLabel('Details'),
      GroupedListCard(
        children: [
          _Fact('Invoice No.', invoice.number),
          _Fact('Date', invoice.date?.label ?? 'No date'),
          if (invoice.dueDate != null)
            _Fact('Due date', invoice.dueDate!.label),
          // INV-7: a charge sale's terms; the header says it is one.
          if (invoice.isCharge && invoice.terms.isNotEmpty)
            _Fact('Terms', invoice.terms),
          _Fact('Payment', _paymentLabel(invoice.paymentStatus)),
          // Owner, 2026-12-17: numbers follow the posting time, so both
          // times are shown. A historical record has neither here.
          if (invoice.source != InvoiceSource.historical) ...[
            if (invoice.createdAt case final at?)
              _Fact(
                invoice.madeOffline
                    ? 'Created offline (device time)'
                    : 'Created',
                formatManilaInstant(at),
              ),
            if (invoice.syncedAt case final at?)
              _Fact('Synced', formatManilaInstant(at)),
            if (invoice.postedAt case final at?)
              _Fact('Posted', formatManilaInstant(at)),
          ],
        ],
      ),
    ],
  );

  static String _paymentLabel(String status) => switch (status) {
    'paid' => 'Paid',
    'partially_paid' => 'Partially paid',
    'unpaid' => 'Unpaid',
    _ => 'Not confirmed',
  };
}

/// The saved amounts, as the server stored them, ending on the balance.
class _Totals extends StatelessWidget {
  const _Totals({required this.invoice});

  final InvoiceDetail invoice;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      const AppGroupLabel('Totals'),
      GroupedListCard(
        children: [
          _Fact('Gross', formatMoney(invoice.gross)),
          _Fact('Discount', formatMoney(invoice.discount)),
          _Fact('VAT', formatMoney(invoice.vat)),
          _Fact('Net', formatMoney(invoice.net)),
          if (invoice.withholding != '0.00')
            _Fact('Withholding tax', formatMoney(invoice.withholding)),
          _Fact('Paid', formatMoney(invoice.paidShown)),
          if (balanceAdjustment(invoice) case final adjustment?)
            _Fact(adjustmentLabel, adjustment),
          _Fact('Balance', formatMoney(invoice.balance), strong: true),
        ],
      ),
    ],
  );
}

class _Lines extends StatelessWidget {
  const _Lines({required this.invoice});

  final InvoiceDetail invoice;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        AppGroupLabel('Lines (${invoice.lines.length})'),
        GroupedListCard(
          children: [
            for (final line in invoice.lines) _LineRow(line: line),
            if (invoice.lines.isEmpty)
              Padding(
                padding: const EdgeInsets.all(AppSpacing.s16),
                child: Text(
                  'No lines saved',
                  style: AppTypography.helper(theme),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

/// One saved line: its name, "quantity × price" muted under it, and the
/// amount at the right. Read as one sentence.
class _LineRow extends StatelessWidget {
  const _LineRow({required this.line});

  final InvoiceLine line;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final name = line.description.isEmpty ? 'Item' : line.description;
    final each = [
      formatTrimmed(line.quantity),
      if (line.unit.isNotEmpty) line.unit,
      '×',
      formatMoney(line.unitPrice),
    ].join(' ');
    final amount = formatMoney(line.netAmount);
    return Semantics(
      container: true,
      label: '${line.lineNo}. $name ($each), $amount',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s12,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              flex: 3,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    '${line.lineNo}. $name',
                    style: theme.textTheme.bodyLarge?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(each, style: AppTypography.helper(theme)),
                ],
              ),
            ),
            const SizedBox(width: AppSpacing.s12),
            Expanded(
              flex: 2,
              child: Text(
                amount,
                textAlign: TextAlign.end,
                style: theme.textTheme.bodyLarge?.copyWith(
                  fontWeight: FontWeight.w600,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// How the one saved PDF stands (RON-420), and nothing while it is ready:
/// "View PDF" opens it then. Being prepared, it is read again every five
/// seconds for a minute, as the web does; reading never retries (P13). A
/// failure shows only for this document, with its own retry.
class _SavedPdf extends ConsumerStatefulWidget {
  const _SavedPdf({super.key, required this.invoiceId});

  final int invoiceId;

  @override
  ConsumerState<_SavedPdf> createState() => _SavedPdfState();
}

class _SavedPdfState extends ConsumerState<_SavedPdf> {
  static const _pause = Duration(seconds: 5);
  static const _maxPolls = 12;

  Timer? _timer;
  int _polls = 0;

  @override
  void initState() {
    super.initState();
    ref.listenManual(
      invoiceDocumentsProvider(widget.invoiceId),
      (_, next) => _plan(next),
      fireImmediately: true,
    );
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _plan(AsyncValue<List<SavedDocument>> next) {
    if (next.isLoading) return;
    _timer?.cancel();
    if (next.hasError || _polls >= _maxPolls) return;
    final saved = selectInvoicePdf(next.value ?? const []);
    if (saved == null || saved.status == DocumentStatus.ready) return;
    _timer = Timer(_pause, () {
      _polls++;
      ref.invalidate(invoiceDocumentsProvider(widget.invoiceId));
    });
  }

  @override
  Widget build(BuildContext context) {
    final documents = ref.watch(invoiceDocumentsProvider(widget.invoiceId));
    final child = documents.when<Widget?>(
      loading: () => null,
      error: (error, _) => isRefusal(error)
          ? const StateView(ViewState.denied, message: _refusedMessage)
          : StateView(
              viewStateForError(error),
              onRetry: () =>
                  ref.invalidate(invoiceDocumentsProvider(widget.invoiceId)),
            ),
      data: (versions) {
        final saved = selectInvoicePdf(versions);
        if (saved == null) {
          return const StateView(
            ViewState.empty,
            message: 'No saved invoice PDF is available for this record.',
          );
        }
        return saved.status == DocumentStatus.ready
            ? null
            : _UnreadyPdf(invoiceId: widget.invoiceId, document: saved);
      },
    );
    if (child == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s16),
      child: child,
    );
  }
}

/// The saved PDF while it can't open: being prepared, or failed with a retry.
class _UnreadyPdf extends ConsumerWidget {
  const _UnreadyPdf({required this.invoiceId, required this.document});

  final int invoiceId;
  final SavedDocument document;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final retry = ref.watch(documentRetryProvider(invoiceId));
    // The archive keeps a failed version's error code until its PDF is ready,
    // so a retry the server accepted shows as "being prepared" meanwhile.
    final failed =
        document.status == DocumentStatus.failed &&
        !retry.requested.contains(document.id);
    final access = ref.watch(accessProvider).value;
    // Hidden unless the capability is granted (INV-3 AC3): a read-only
    // workspace or a missing grant shows no Retry at all.
    final availability = access == null || !failed
        ? ActionAvailability.hidden
        : actionAvailability(
            access,
            Capability.invoiceDocumentRetry,
            revalidation: ref.watch(resumeRevalidationProvider),
          );
    final canRetry =
        availability == ActionAvailability.enabled ||
        availability == ActionAvailability.checking ||
        availability == ActionAvailability.offline;
    final busy = retry.busy.contains(document.id);
    final notice = retry.notices[document.id];
    // The amber of "pending": a PDF on its way is not a failure (P13).
    final (wash, ink) = BrandColors.status(
      theme.colorScheme,
      failed ? StatusHue.danger : StatusHue.caution,
    );
    final body = theme.textTheme.bodyMedium?.copyWith(color: ink);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Semantics(
          container: true,
          liveRegion: true,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: wash,
              borderRadius: AppRadii.mediumRadius,
            ),
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.s12),
              child: Row(
                children: [
                  ExcludeSemantics(
                    child: Icon(
                      failed ? Icons.error_outline : Icons.hourglass_empty,
                      size: 20,
                      color: ink,
                    ),
                  ),
                  const SizedBox(width: AppSpacing.s12),
                  Expanded(
                    child: failed
                        ? Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                DocumentStatus.failed.label,
                                style: body?.copyWith(
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              Text(
                                'The record is saved. Preparing its PDF '
                                'failed and will be retried.',
                                style: body,
                              ),
                            ],
                          )
                        : Text(
                            'The saved invoice PDF is being prepared.',
                            style: body,
                          ),
                  ),
                ],
              ),
            ),
          ),
        ),
        if (canRetry) ...[
          const SizedBox(height: AppSpacing.s8),
          FilledButton.tonalIcon(
            style: FilledButton.styleFrom(
              minimumSize: const Size(48, AppSizes.controlSmall),
              shape: const StadiumBorder(),
            ),
            onPressed: busy || availability != ActionAvailability.enabled
                ? null
                : () => ref
                      .read(documentRetryProvider(invoiceId).notifier)
                      .retry(document.id),
            icon: busy
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.refresh),
            label: Text(busy ? 'Retrying…' : 'Retry PDF preparation'),
          ),
          if (availability != ActionAvailability.enabled)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s8),
              child: ActionNote(disabledReason(availability) ?? ''),
            ),
        ],
        if (notice != null)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s8),
            child: Semantics(
              liveRegion: true,
              child: Text(notice.message, style: AppTypography.helper(theme)),
            ),
          ),
      ],
    );
  }
}

/// A saved version, or a draft's preview, full-screen (AC2, AC5): every page
/// at A4 width, with share (which also saves to Files) and print. The bytes
/// shown are exactly the server's.
class PdfViewerScreen extends ConsumerWidget {
  const PdfViewerScreen.saved({
    super.key,
    required this.invoiceId,
    required String this.documentId,
  }) : draft = false;

  const PdfViewerScreen.draft({super.key, required this.invoiceId})
    : documentId = null,
      draft = true;

  final int invoiceId;
  final String? documentId;
  final bool draft;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final title = draft ? 'Draft PDF' : 'Saved PDF';
    void back() =>
        context.canPop() ? context.pop() : context.go('/invoices/$invoiceId');
    final AsyncValue<PdfBytes> pdf = draft
        ? ref
              .watch(draftPdfProvider(invoiceId))
              .whenData((bytes) => PdfBytes(bytes))
        : ref.watch(savedPdfProvider(documentId!));
    final ready = pdf.value;
    final filename = draft
        ? 'draft-invoice-$invoiceId.pdf'
        : 'invoice-$invoiceId-${documentId!.substring(0, 8)}.pdf';
    return Scaffold(
      appBar: AppCompactHeader.sub(
        leading: BackButton(onPressed: back),
        title: title,
        actions: [
          if (ready != null) ...[
            IconButton(
              tooltip: 'Share or save',
              icon: const Icon(Icons.ios_share),
              onPressed: () =>
                  ref.read(pdfPlatformProvider).share(ready.bytes, filename),
            ),
            IconButton(
              tooltip: 'Print',
              icon: const Icon(Icons.print_outlined),
              onPressed: () =>
                  ref.read(pdfPlatformProvider).print(ready.bytes, filename),
            ),
          ],
        ],
      ),
      body: SafeArea(
        child: pdf.when(
          loading: () => const StateView(ViewState.loading),
          error: (error, _) => _failure(ref, error),
          data: (bytes) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (draft)
                const _Banner(
                  draftNotIssued,
                  semantics: 'Draft, not issued. This is not an invoice.',
                ),
              if (bytes.fromCache)
                const _Banner(
                  'You’re offline. Showing the copy saved on this phone.',
                  neutral: true,
                ),
              Expanded(child: PdfPages(bytes: bytes.bytes)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _failure(WidgetRef ref, Object error) {
    void retry() => draft
        ? ref.invalidate(draftPdfProvider(invoiceId))
        : ref.invalidate(savedPdfProvider(documentId!));
    if (isRefusal(error)) {
      // Never a local rendering in place of a refused document (AC4).
      return const StateView(
        ViewState.denied,
        message:
            'This saved document is not available to your account in this '
            'workspace.',
      );
    }
    if (error is DioException && error.type == DioExceptionType.badResponse) {
      return switch (documentReadFailureOf(error)) {
        DocumentReadFailure.pending => StateView(
          ViewState.failed,
          title: 'PDF being prepared',
          message:
              'The record is saved. Its PDF is still being prepared. Try again '
              'in a moment.',
          onRetry: retry,
        ),
        DocumentReadFailure.unavailable ||
        DocumentReadFailure.integrity => StateView(
          ViewState.failed,
          title: 'PDF preparation failed',
          message:
              'The original saved PDF could not be read. The record is saved; '
              'ask your administrator to check the archive.',
          onRetry: retry,
        ),
        _ => StateView(ViewState.failed, onRetry: retry),
      };
    }
    return StateView(viewStateForError(error), onRetry: retry);
  }
}

class _Banner extends StatelessWidget {
  const _Banner(this.text, {this.semantics, this.neutral = false});

  final String text;
  final String? semantics;

  /// Information (a saved copy), not a warning: a quiet grey band.
  final bool neutral;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    // UIUX-P5: "not an invoice" keeps the danger wash; a saved copy is
    // only information.
    final (fill, ink) = neutral
        ? (colors.surfaceContainerHigh, colors.onSurface)
        : BrandColors.status(colors, StatusHue.danger);
    return Semantics(
      container: true,
      liveRegion: true,
      label: semantics ?? text,
      excludeSemantics: true,
      child: Material(
        color: fill,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Text(
            text,
            textAlign: TextAlign.center,
            style: theme.textTheme.titleSmall?.copyWith(
              color: ink,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ),
    );
  }
}

/// Every page of the PDF, in order, fitted to the screen width (A4 pages).
/// Shared by the credit memo viewer (CRD-1).
class PdfPages extends ConsumerStatefulWidget {
  const PdfPages({super.key, required this.bytes});

  final Uint8List bytes;

  @override
  ConsumerState<PdfPages> createState() => _PdfPagesState();
}

class _PdfPagesState extends ConsumerState<PdfPages> {
  final _pages = <PdfPageImage>[];
  Object? _error;
  bool _done = false;

  @override
  void initState() {
    super.initState();
    ref
        .read(pdfPlatformProvider)
        .pages(widget.bytes)
        .listen(
          (page) {
            if (mounted) setState(() => _pages.add(page));
          },
          onError: (Object error) {
            if (mounted) setState(() => _error = error);
          },
          onDone: () {
            if (mounted) setState(() => _done = true);
          },
        );
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null) {
      return const StateView(
        ViewState.failed,
        message: 'This PDF could not be displayed on this phone.',
      );
    }
    if (_pages.isEmpty && !_done) return const StateView(ViewState.loading);
    final total = _done ? _pages.length : null;
    final theme = Theme.of(context);
    return ColoredBox(
      color: theme.colorScheme.surfaceContainerLow,
      child: ListView.builder(
        padding: AppLayout.scrollPadding(context, const EdgeInsets.all(16)),
        itemCount: _pages.length + (_done ? 0 : 1),
        itemBuilder: (context, index) {
          if (index == _pages.length) {
            return const Padding(
              padding: EdgeInsets.all(16),
              child: Center(
                child: CircularProgressIndicator(
                  semanticsLabel: 'Loading pages',
                ),
              ),
            );
          }
          final page = _pages[index];
          final label = total == null
              ? 'Page ${index + 1}'
              : 'Page ${index + 1} of $total';
          return Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Semantics(
                  container: true,
                  image: true,
                  label: label,
                  child: ClipRRect(
                    borderRadius: AppRadii.mediumRadius,
                    child: AspectRatio(
                      aspectRatio: page.width / page.height,
                      child: ColoredBox(
                        // Paper: the server's page as it prints.
                        // Light in both themes: the page's ink is dark.
                        color: theme.brightness == Brightness.dark
                            ? theme.colorScheme.inverseSurface
                            : theme.colorScheme.surface,
                        child: RawImage(image: page.image, fit: BoxFit.contain),
                      ),
                    ),
                  ),
                ),
                if (total != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: ExcludeSemantics(
                      child: Text(
                        '${index + 1} of $total',
                        textAlign: TextAlign.center,
                        style: AppTypography.helper(theme),
                      ),
                    ),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}
