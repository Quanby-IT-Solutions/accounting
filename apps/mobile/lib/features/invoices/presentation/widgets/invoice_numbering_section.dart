import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/features/setup/presentation/widgets/invoice_series_setup.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

/// No automatic retry: a failed read shows its state and Retry (P11).
Duration? _noRetry(int retryCount, Object error) => null;

/// Whether this workspace has a number range for a document type. A switch
/// asks again (P03).
final invoiceNumberingProvider = FutureProvider.autoDispose
    .family<InvoiceNumbering, String>((ref, documentType) {
      ref.watch(currentWorkspaceProvider);
      return loadInvoiceNumbering(ref.read(dioProvider), documentType);
    }, retry: _noRetry);

/// RON-414: the top of the web's create form. Nothing while a range is
/// saved. Without one, an administrator adds it here and goes on; a branch
/// with its own series gets the link to Branch & Numbering; everyone else
/// reads who can add it.
class InvoiceNumberingSection extends ConsumerWidget {
  const InvoiceNumberingSection({
    super.key,
    required this.documentType,
    required this.digits,
  });

  final String documentType;

  /// The template's invoice number length.
  final int? digits;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final numbering = ref.watch(invoiceNumberingProvider(documentType));
    final access = ref.watch(accessProvider).value;
    final theme = Theme.of(context);
    Widget card(List<Widget> children) => Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: children,
      ),
    );
    switch (numbering) {
      case AsyncError() when !numbering.isLoading:
        return card([
          Semantics(
            liveRegion: true,
            child: Text(
              'Unable to load invoice numbering. Please retry.',
              style: TextStyle(color: theme.colorScheme.error),
            ),
          ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () =>
                  ref.invalidate(invoiceNumberingProvider(documentType)),
              child: const Text('Retry'),
            ),
          ),
        ]);
      case AsyncData(value: final InvoiceNumberingMissing missing)
          when access != null:
        final branchLink = shellDestinations
            .where((d) => d.id == 'branch-numbering' && d.visible(access))
            .firstOrNull;
        return card([
          Semantics(liveRegion: true, child: Text(missing.message)),
          const SizedBox(height: AppSpacing.s12),
          if (!missing.branch)
            InvoiceSeriesSetup(
              key: ValueKey('numbering-$documentType'),
              documentType: documentType,
              branchSeries: null,
              branchSeriesFailed: false,
              canEdit: access.facts.administrator && !access.readOnly,
              access: access,
              digits: digits,
              rangeOnly: true,
              onSaved: () =>
                  ref.invalidate(invoiceNumberingProvider(documentType)),
            )
          else if (branchLink != null)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton(
                onPressed: () => context.go(branchLink.path),
                child: const Text('Open Branch & Numbering'),
              ),
            ),
        ]);
      default:
        return const SizedBox.shrink();
    }
  }
}
