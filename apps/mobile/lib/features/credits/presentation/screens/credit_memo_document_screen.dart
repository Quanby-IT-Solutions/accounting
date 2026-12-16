import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/credit_memo_source.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/credit_memo_paper.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

const _deniedMessage =
    'This credit memo is not in your current workspace, or your account does '
    'not have access to it.';

/// One credit memo of the register as its document (RON-407, the web's
/// credit memo dialog): the issued PDF once posted, else a draft page that
/// says where it stands.
class CreditMemoDocumentScreen extends ConsumerWidget {
  const CreditMemoDocumentScreen({super.key, required this.memoId});

  final int memoId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.creditMemoView)) {
      return const StateView(ViewState.denied, message: _deniedMessage);
    }
    final register = ref.watch(creditMemoRegisterProvider);
    // A refresh, or one that failed, leaves the open memo on screen.
    final memo = register.value?.where((m) => m.id == memoId).firstOrNull;
    if (isCreditRefusal(register.error)) {
      return const StateView(ViewState.denied, message: _deniedMessage);
    }
    if (memo != null) {
      return memo.posted
          ? _IssuedMemo(memo: memo)
          : _UnpostedMemo(memo: memo, access: access);
    }
    if (register.isLoading) return const StateView(ViewState.loading);
    if (register.hasError) {
      return _Failed(() => ref.invalidate(creditMemoRegisterProvider));
    }
    return const StateView(ViewState.denied, message: _deniedMessage);
  }
}

/// The memo's number, and under it what an unposted one is.
class _Heading extends StatelessWidget {
  const _Heading(this.memo, {this.actions = const []});

  final CreditMemo memo;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Semantics(
                header: true,
                child: Text(
                  'Credit memo ${memo.documentNo ?? memo.returnNo}',
                  style: AppTypography.subScreenTitle(theme),
                ),
              ),
              if (!memo.posted)
                Text(
                  memo.status == CreditStatus.rejected
                      ? 'Rejected. This credit memo was never issued.'
                      : 'Not posted yet. It has no official number.',
                  style: AppTypography.helper(theme),
                ),
            ],
          ),
        ),
        ...actions,
      ],
    );
  }
}

/// The issued PDF: the server's bytes, read once per opening.
class _IssuedMemo extends ConsumerWidget {
  const _IssuedMemo({required this.memo});

  final CreditMemo memo;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = creditMemoPdfProvider(memo.id);
    final pdf = ref.watch(provider);
    final ready = pdf.value;
    return CappedHeader(
      header: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
        child: _Heading(
          memo,
          actions: [
            if (ready != null) ...[
              IconButton(
                tooltip: 'Share or save',
                icon: const Icon(Icons.ios_share),
                onPressed: () => ref
                    .read(pdfPlatformProvider)
                    .share(ready.bytes, ready.fileName),
              ),
              IconButton(
                tooltip: 'Print',
                icon: const Icon(Icons.print_outlined),
                onPressed: () => ref
                    .read(pdfPlatformProvider)
                    .print(ready.bytes, ready.fileName),
              ),
            ],
          ],
        ),
      ),
      body: pdf.when(
        loading: () => const StateView(ViewState.loading),
        error: (error, _) => isCreditRefusal(error)
            ? const StateView(ViewState.denied, message: _deniedMessage)
            : _Failed(() => ref.invalidate(provider)),
        data: (file) => PdfPages(bytes: file.bytes),
      ),
    );
  }
}

/// The memo as it would print, with the way to post or reject it.
class _UnpostedMemo extends ConsumerWidget {
  const _UnpostedMemo({required this.memo, required this.access});

  final CreditMemo memo;
  final Access access;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final sourceProvider = creditMemoSourceProvider(memo.salesInvoiceId);
    final invoiceProvider = creditMemoInvoiceProvider(memo.salesInvoiceId);
    final source = ref.watch(sourceProvider);
    final invoice = ref.watch(invoiceProvider);
    final line = invoice.value?.lines
        .where((l) => l.id != null && l.id == memo.lineId)
        .firstOrNull;
    final rejected = memo.status == CreditStatus.rejected;
    // The memo's own screen says why it is waiting, if it is.
    final manage =
        !rejected &&
        switch (actionAvailability(access, Capability.creditMemoPost)) {
          ActionAvailability.hidden || ActionAvailability.readOnly => false,
          _ => true,
        };

    final Widget page;
    if (isCreditRefusal(source.error) || isCreditRefusal(invoice.error)) {
      page = const StateView(ViewState.denied, message: _deniedMessage);
    } else if (source.hasError ||
        invoice.hasError ||
        (invoice.hasValue && line == null)) {
      page = _Failed(
        () => ref
          ..invalidate(sourceProvider)
          ..invalidate(invoiceProvider),
      );
    } else if (!source.hasValue || line == null) {
      page = const Padding(
        padding: EdgeInsets.all(AppSpacing.s24),
        child: Center(
          child: CircularProgressIndicator(
            semanticsLabel: 'Loading the credit memo…',
          ),
        ),
      );
    } else {
      final returned = scaledDecimal(memo.quantityReturned, quantityPlaces);
      page = CreditMemoPaper(
        CreditMemoPreviewData(
          source: source.value,
          line: line,
          kind: memo.priceReduction
              ? CreditKind.priceReduction
              : CreditKind.quantityReturn,
          reason: memo.reason,
          quantity: memo.priceReduction || returned == null
              ? '0'
              : '${unscaled(returned, quantityPlaces, trim: true)} '
                        '${line.unit}'
                    .trim(),
          amount: scaledDecimal(memo.amount, moneyPlaces) ?? BigInt.zero,
          vat: scaledDecimal(memo.vat, moneyPlaces) ?? BigInt.zero,
          // The issue date is set when it is posted.
          showBalance: !rejected,
        ),
      );
    }
    return ActionFooterLayout(
      actions: [
        if (manage)
          FilledButton(
            style: primaryActionStyle(),
            onPressed: () => context.go(
              '/credit-memos/invoices/${memo.salesInvoiceId}/memos/${memo.id}',
            ),
            child: const Text('Post or reject'),
          ),
      ],
      builder: (context, inline) => ListView(
        padding: AppLayout.scrollPadding(context, const EdgeInsets.all(16)),
        children: [
          _Heading(memo),
          const SizedBox(height: AppSpacing.s16),
          page,
          ...inline,
        ],
      ),
    );
  }
}

class _Failed extends StatelessWidget {
  const _Failed(this.onRetry);

  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const ErrorLine('This credit memo could not be loaded.'),
          const SizedBox(height: AppSpacing.s12),
          OutlinedButton(
            style: outlinedActionStyle(),
            onPressed: onRetry,
            child: const Text('Try again'),
          ),
        ],
      ),
    ),
  );
}
