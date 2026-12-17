import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/data/number_limit.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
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
      final workspace = ref.watch(currentWorkspaceProvider);
      return loadInvoiceNumbering(ref.read(dioProvider), documentType).then((
        numbering,
      ) {
        if (ref.mounted && workspace != null) {
          unawaited(keepNumbering(ref, workspace, {documentType: numbering}));
        }
        return numbering;
      });
    }, retry: _noRetry);

/// How many numbers are left for [documentType]: the server's answer, or
/// what this phone kept while there is none.
NumberLimit watchNumberLimit(
  WidgetRef ref,
  String documentType, {
  String? except,
}) {
  final kept = ref.watch(keptNumberingProvider).value ?? const {};
  return numberLimitOf(
    documentType,
    numbering:
        ref.watch(invoiceNumberingProvider(documentType)).value ??
        kept[documentType],
    kept: kept,
    queued: ref.watch(queuedWritesProvider).value ?? const [],
    except: except,
  );
}

/// The warning while a few numbers are left, or why none can be used.
class NumberLimitNote extends StatelessWidget {
  const NumberLimitNote(this.limit, {super.key});

  final NumberLimit limit;

  @override
  Widget build(BuildContext context) {
    final text = limit.blocked ?? limit.warning;
    if (text == null) return const SizedBox.shrink();
    final blocked = limit.blocked != null;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s16),
      child: OfflineNote(
        text,
        key: const ValueKey('number-limit'),
        icon: blocked ? Icons.error_outline : Icons.warning_amber_outlined,
        tone: blocked ? OfflineTone.danger : OfflineTone.caution,
      ),
    );
  }
}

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
        // Owner, 2026-12-17: a few numbers left, or all taken by the posts
        // waiting on this phone.
        return NumberLimitNote(watchNumberLimit(ref, documentType));
    }
  }
}
