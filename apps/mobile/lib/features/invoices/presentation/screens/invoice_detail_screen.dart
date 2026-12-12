import 'dart:typed_data';

import 'package:mobile/core/format/trim_number.dart';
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
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/presentation/providers/document_retry_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_edit_entry.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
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
/// loaded fresh, and its saved PDF versions from the archive, original first,
/// each with its own document status (P13).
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
        final shareable = canShareWithBuyer(invoice);
        // The screen's one primary action sits in the footer: a draft's
        // edit, or an issued invoice's buyer link (DLV-1).
        final actions = <Widget>[
          if (canEditDraft(invoice, access)) InvoiceEditEntry(invoice: invoice),
          // COL-1: an issued charge invoice with a balance takes a
          // collection; the form reads the balance fresh again.
          if (canCollect(invoice) &&
              actionAvailability(access, Capability.collectionPaymentRecord) !=
                  ActionAvailability.hidden)
            CollectPaymentButton(invoiceId: invoice.id),
          if (shareable &&
              actionAvailability(access, Capability.invoiceDeliverySend) !=
                  ActionAvailability.hidden)
            BuyerLinkButton(invoiceId: invoice.id),
        ];
        // UX-009: stacked actions never touch.
        final spaced = [
          for (final (index, action) in actions.indexed) ...[
            if (index > 0) const SizedBox(height: 12),
            action,
          ],
        ];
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
                _Hero(invoice: invoice, buyerHint: buyerHint),
                // INV-8: why a posted invoice can't be edited.
                if (!invoice.isDraft) InvoiceEditEntry(invoice: invoice),
                const SizedBox(height: 16),
                // The PDFs stay on the first screen, above the facts.
                if (invoice.isDraft)
                  _DraftPreview(invoice: invoice)
                else
                  _Versions(invoiceId: invoice.id),
                const SizedBox(height: 16),
                _Facts(invoice: invoice),
                // COL-2: an issued charge invoice's payments and receipts.
                if (invoice.isCharge && !invoice.isDraft) ...[
                  const SizedBox(height: 8),
                  PaymentsAndReceiptsButton(invoiceId: invoice.id),
                ],
                // DLV-2: email to the buyer, and what happened. After the
                // saved PDFs, so they stay in reach.
                if (shareable) ...[
                  const SizedBox(height: 16),
                  Material(
                    color: Theme.of(context).colorScheme.surfaceContainer,
                    borderRadius: AppRadii.cardRadius,
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                      child: BuyerEmailSection(invoiceId: invoice.id),
                    ),
                  ),
                ],
                const SizedBox(height: 24),
                // Last: a long invoice's lines never push its PDFs out of
                // reach.
                _Lines(invoice: invoice),
                ...inline,
              ],
            ),
          ),
        );
      },
    );
  }
}

/// The soft card at the top: number, status, what is due and to whom.
class _Hero extends StatelessWidget {
  const _Hero({required this.invoice, required this.buyerHint});

  final InvoiceDetail invoice;
  final String? buyerHint;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = ReportStatusLabel.of(invoice.status);
    return Material(
      color: theme.colorScheme.surfaceContainer,
      borderRadius: AppRadii.cardRadius,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ShellHeading(
              location: '/invoices/${invoice.id}',
              title: 'Invoice ${invoice.number}',
              child: Semantics(
                header: true,
                child: Text(
                  'Invoice ${invoice.number}',
                  style: theme.textTheme.headlineSmall,
                ),
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 4,
              children: [
                if (invoice.documentLabel != 'Invoice')
                  StatusPill(invoice.documentLabel, tone: StatusTone.tag),
                StatusPill(invoice.source.label, tone: StatusTone.tag),
                Semantics(
                  label: 'Invoice status, $status',
                  excludeSemantics: true,
                  child: StatusPill(
                    'Invoice: $status',
                    tone: statusToneFor(status),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            _Row('Total due', formatMoney(invoice.totalDue), strong: true),
            _Row('Balance', formatMoney(invoice.balance), strong: true),
            _Row('Date', invoice.date?.label ?? 'No date'),
            _Row('Buyer', invoice.buyer ?? buyerHint ?? 'Not recorded'),
          ],
        ),
      ),
    );
  }
}

class _Facts extends StatelessWidget {
  const _Facts({required this.invoice});

  final InvoiceDetail invoice;

  @override
  Widget build(BuildContext context) => GroupedListCard(
    children: [
      for (final (label, value) in [
        if (invoice.dueDate != null) ('Due date', invoice.dueDate!.label),
        // INV-7: a charge sale says so, with its terms.
        if (invoice.isCharge) ('Sale', 'Charge sale'),
        if (invoice.isCharge && invoice.terms.isNotEmpty)
          ('Terms', invoice.terms),
        ('Payment', _paymentLabel(invoice.paymentStatus)),
        ('Gross', formatMoney(invoice.gross)),
        ('Discount', formatMoney(invoice.discount)),
        ('VAT', formatMoney(invoice.vat)),
        ('Net', formatMoney(invoice.net)),
        if (invoice.withholding != '0.00')
          ('Withholding tax', formatMoney(invoice.withholding)),
        ('Paid', formatMoney(invoice.paidShown)),
        if (balanceAdjustment(invoice) case final adjustment?)
          (adjustmentLabel, adjustment),
      ])
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: _Row(label, value),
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

class _Lines extends StatelessWidget {
  const _Lines({required this.invoice});

  final InvoiceDetail invoice;

  @override
  Widget build(BuildContext context) => GroupedListCard(
    title: 'Lines (${invoice.lines.length})',
    children: [
      for (final line in invoice.lines)
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: _Row(
            '${line.lineNo}. '
            '${line.description.isEmpty ? 'Item' : line.description}'
            ' (${formatTrimmed(line.quantity)} × ${formatMoney(line.unitPrice)})',
            formatMoney(line.netAmount),
          ),
        ),
      if (invoice.lines.isEmpty)
        const Padding(
          padding: EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: _Row('No lines saved', ''),
        ),
    ],
  );
}

/// Status labels shared with the register (`ReportStatus`).
abstract final class ReportStatusLabel {
  static String of(String status) => switch (status) {
    'draft' => 'Draft',
    'posted' => 'Posted',
    'paid' => 'Paid',
    'partially_paid' => 'Partially paid',
    'voided' => 'Voided',
    'refunded' => 'Refunded',
    'cancelled' => 'Cancelled',
    _ => status,
  };
}

class _Versions extends ConsumerWidget {
  const _Versions({required this.invoiceId});

  final int invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final documents = ref.watch(invoiceDocumentsProvider(invoiceId));
    final header = Semantics(
      header: true,
      child: Text('Saved PDF versions', style: theme.textTheme.titleMedium),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        header,
        const SizedBox(height: 8),
        documents.when(
          loading: () => const StateView(ViewState.loading),
          error: (error, _) => isRefusal(error)
              ? const StateView(ViewState.denied, message: _refusedMessage)
              : StateView(
                  viewStateForError(error),
                  onRetry: () =>
                      ref.invalidate(invoiceDocumentsProvider(invoiceId)),
                ),
          data: (versions) => versions.isEmpty
              ? const StateView(
                  ViewState.empty,
                  message: 'No PDF has been saved for this invoice yet.',
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // One notice for every version still being prepared.
                    if (versions.any(
                      (v) => v.status == DocumentStatus.pending,
                    )) ...[
                      const _Preparing(),
                      const SizedBox(height: 8),
                    ],
                    GroupedListCard(
                      children: [
                        for (final (index, version) in versions.indexed)
                          _VersionTile(
                            invoiceId: invoiceId,
                            version: version,
                            original: index == 0,
                          ),
                      ],
                    ),
                  ],
                ),
        ),
      ],
    );
  }
}

class _VersionTile extends ConsumerWidget {
  const _VersionTile({
    required this.invoiceId,
    required this.version,
    required this.original,
  });

  final int invoiceId;
  final SavedDocument version;
  final bool original;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final retry = ref.watch(documentRetryProvider(invoiceId));
    // The archive keeps a failed version's error code until its PDF is ready,
    // so a retry the server accepted shows as "being prepared" meanwhile.
    final status =
        version.status != DocumentStatus.ready &&
            retry.requested.contains(version.id)
        ? DocumentStatus.pending
        : version.status;
    final ready = status == DocumentStatus.ready;
    final title = original
        ? '${version.eventLabel} (original)'
        : version.eventLabel;
    final saved = 'Saved ${formatManilaInstant(version.createdAt)}';
    final note = switch (status) {
      DocumentStatus.ready => 'Open to view, share or print.',
      DocumentStatus.pending =>
        'The record is saved. Its PDF is still being prepared.',
      DocumentStatus.failed =>
        'The record is saved. Preparing its PDF failed and will be retried.',
    };
    final access = ref.watch(accessProvider).value;
    // Hidden unless the capability is granted (INV-3 AC3): a read-only
    // workspace or a missing grant shows no Retry at all.
    final availability = access == null || status != DocumentStatus.failed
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
    final busy = retry.busy.contains(version.id);
    final notice = retry.notices[version.id];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          container: true,
          button: ready,
          label: '$title, $saved, document status ${status.label}. $note',
          excludeSemantics: true,
          onTap: ready ? () => _open(context) : null,
          child: ListTile(
            enabled: true,
            onTap: ready ? () => _open(context) : null,
            leading: Icon(
              ready
                  ? Icons.picture_as_pdf_outlined
                  : status == DocumentStatus.failed
                  ? Icons.error_outline
                  : Icons.hourglass_empty,
            ),
            title: Text(title),
            subtitle: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('$saved\n$note'),
                const SizedBox(height: 6),
                StatusPill(
                  'Document: ${status.label}',
                  tone: ready
                      ? StatusTone.info
                      : status == DocumentStatus.failed
                      ? StatusTone.danger
                      : StatusTone.neutral,
                ),
              ],
            ),
            isThreeLine: true,
          ),
        ),
        if (canRetry || notice != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (canRetry)
                  FilledButton.tonalIcon(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed:
                        busy || availability != ActionAvailability.enabled
                        ? null
                        : () => ref
                              .read(documentRetryProvider(invoiceId).notifier)
                              .retry(version.id),
                    icon: busy
                        ? const SizedBox.square(
                            dimension: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.refresh),
                    label: Text(busy ? 'Retrying…' : 'Retry PDF preparation'),
                  ),
                if (canRetry && availability != ActionAvailability.enabled)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(disabledReason(availability) ?? ''),
                  ),
                if (notice != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Semantics(
                      liveRegion: true,
                      child: Text(notice.message),
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }

  void _open(BuildContext context) =>
      context.push('/invoices/$invoiceId/documents/${version.id}');
}

class _DraftPreview extends StatelessWidget {
  const _DraftPreview({required this.invoice});

  final InvoiceDetail invoice;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text('Draft PDF', style: theme.textTheme.titleMedium),
        ),
        const SizedBox(height: 8),
        Text(
          'A draft has no saved versions. Its preview is rendered by the '
          'server and marked $draftNotIssued.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 12),
        FilledButton.icon(
          onPressed: () => context.push('/invoices/${invoice.id}/draft-pdf'),
          icon: const Icon(Icons.preview_outlined),
          label: const Text('Preview draft PDF'),
        ),
      ],
    );
  }
}

class _Row extends StatelessWidget {
  const _Row(this.label, this.value, {this.strong = false});

  final String label;
  final String value;
  final bool strong;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      container: true,
      label: value.isEmpty ? label : '$label, $value',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: Text(label, style: theme.textTheme.bodyMedium)),
            const SizedBox(width: 12),
            Flexible(
              child: Text(
                value,
                textAlign: TextAlign.end,
                style: strong
                    ? theme.textTheme.bodyLarge?.copyWith(
                        fontWeight: FontWeight.w600,
                      )
                    : theme.textTheme.bodyMedium,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The one "still being prepared" notice over the versions.
class _Preparing extends StatelessWidget {
  const _Preparing();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      container: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: theme.colorScheme.surfaceContainerHigh,
          borderRadius: AppRadii.mediumRadius,
        ),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              ExcludeSemantics(
                child: Icon(
                  Icons.hourglass_empty,
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  'PDFs are being prepared. Pull down to check again.',
                  style: theme.textTheme.bodyMedium,
                ),
              ),
            ],
          ),
        ),
      ),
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
  const _Banner(this.text, {this.semantics});

  final String text;
  final String? semantics;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      container: true,
      liveRegion: true,
      label: semantics ?? text,
      excludeSemantics: true,
      child: Material(
        color: theme.colorScheme.errorContainer,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Text(
            text,
            textAlign: TextAlign.center,
            style: theme.textTheme.titleSmall?.copyWith(
              color: theme.colorScheme.onErrorContainer,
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
