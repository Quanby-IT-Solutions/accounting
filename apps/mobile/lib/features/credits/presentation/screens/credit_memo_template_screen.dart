import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The credit memo template (CRD-9, the web's "View template"): the server's
/// layout with example data, every page, with share (which also saves to
/// Files) and print. Not a real credit memo; never cached.
class CreditMemoTemplateScreen extends ConsumerWidget {
  const CreditMemoTemplateScreen({super.key});

  static const fileName = 'credit-memo-template.pdf';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final allowed = access?.can(Capability.creditMemoView) ?? false;
    final pdf = allowed ? ref.watch(creditMemoTemplatePdfProvider) : null;
    final ready = pdf?.value;
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppCompactHeader.sub(
        leading: BackButton(
          onPressed: () =>
              context.canPop() ? context.pop() : context.go('/credit-memos'),
        ),
        title: 'Credit memo template',
        actions: [
          if (ready != null) ...[
            IconButton(
              tooltip: 'Share or save',
              icon: const Icon(Icons.ios_share),
              onPressed: () =>
                  ref.read(pdfPlatformProvider).share(ready, fileName),
            ),
            IconButton(
              tooltip: 'Print',
              icon: const Icon(Icons.print_outlined),
              onPressed: () =>
                  ref.read(pdfPlatformProvider).print(ready, fileName),
            ),
          ],
        ],
      ),
      body: SafeArea(
        child: access == null
            ? const StateView(ViewState.loading)
            : !allowed || pdf == null
            ? const StateView(ViewState.denied)
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.s16,
                      AppSpacing.s8,
                      AppSpacing.s16,
                      AppSpacing.s8,
                    ),
                    child: Text(
                      'The credit memo layout, shown with example data. '
                      'It is not a credit memo.',
                      style: AppTypography.helper(theme),
                    ),
                  ),
                  Expanded(
                    child: pdf.when(
                      loading: () => const StateView(ViewState.loading),
                      error: (error, _) => isCreditRefusal(error)
                          ? const StateView(ViewState.denied)
                          : StateView(
                              viewStateForError(error),
                              message:
                                  'Could not load the credit memo template.',
                              onRetry: () =>
                                  ref.invalidate(creditMemoTemplatePdfProvider),
                            ),
                      data: (bytes) => PdfPages(bytes: bytes),
                    ),
                  ),
                ],
              ),
      ),
    );
  }
}
