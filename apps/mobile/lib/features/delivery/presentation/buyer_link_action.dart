import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/delivery/data/buyer_link.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'buyer_link_action.g.dart';

/// Why a buyer link was not made, by status and type only (never text).
enum BuyerLinkFailure {
  /// 403: the account may not share this invoice here.
  denied(
    'Your account can’t create buyer links for this invoice in this '
    'workspace.',
  ),

  /// 400/404/409: the server says this invoice can't be shared.
  refused('This invoice can’t be shared with a buyer.'),

  /// Changes are paused while access is rechecked (WSP-4).
  paused('Checking your session and workspace. Try again when it finishes.'),

  /// No answer, or the answer was lost: nothing is confirmed. Never resent.
  unconfirmed(
    'No link was confirmed. Check your connection and try again. Each try '
    'makes a new link that expires in 7 days.',
  ),

  /// 5xx or an unusable answer.
  failed('The buyer link could not be created. Try again.');

  const BuyerLinkFailure(this.message);
  final String message;
}

BuyerLinkFailure buyerLinkFailureOf(Object error) {
  if (error is DioException) {
    if (error.error is WritesPaused) return BuyerLinkFailure.paused;
    final status = error.response?.statusCode;
    if (status == 403) return BuyerLinkFailure.denied;
    if (status == 400 || status == 404 || status == 409) {
      return BuyerLinkFailure.refused;
    }
    if (status == null) return BuyerLinkFailure.unconfirmed;
  }
  return BuyerLinkFailure.failed;
}

/// The buyer link flow for one invoice: idle, creating (taps ignored, P08),
/// the link, or why it failed. Starts over for every workspace (P03); the
/// link lives only here, in memory.
class BuyerLinkState {
  const BuyerLinkState({this.creating = false, this.link, this.failure});

  final bool creating;
  final BuyerLink? link;
  final BuyerLinkFailure? failure;
}

@riverpod
class BuyerLinkCreation extends _$BuyerLinkCreation {
  @override
  BuyerLinkState build(int invoiceId) {
    ref.watch(currentWorkspaceProvider);
    return const BuyerLinkState();
  }

  /// One request per tap; a tap while one is on its way does nothing.
  Future<BuyerLink?> create() async {
    if (state.creating) return null;
    state = const BuyerLinkState(creating: true);
    try {
      final link = await ref
          .read(buyerLinkRepositoryProvider)
          .create(invoiceId);
      if (!ref.mounted) return null;
      state = BuyerLinkState(link: link);
      return link;
    } catch (error) {
      if (!ref.mounted) return null;
      state = BuyerLinkState(failure: buyerLinkFailureOf(error));
      return null;
    }
  }
}

/// "Create buyer link" for an issued electronic invoice (DLV-1): shown only
/// with `invoice.delivery.send` (disabled with the reason when only the
/// context blocks it); the caller decides eligibility (`canShareWithBuyer`).
class BuyerLinkButton extends ConsumerWidget {
  const BuyerLinkButton({super.key, required this.invoiceId});

  final int invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final availability = actionAvailability(
      access,
      Capability.invoiceDeliverySend,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final state = ref.watch(buyerLinkCreationProvider(invoiceId));
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FilledButton.tonalIcon(
          style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed:
              availability != ActionAvailability.enabled || state.creating
              ? null
              : () => createAndShowBuyerLink(context, ref, invoiceId),
          icon: state.creating
              ? const SizedBox.square(
                  dimension: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.link),
          label: Text(state.creating ? 'Creating link…' : 'Create buyer link'),
        ),
        if (disabledReason(availability) case final reason?)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(reason, style: theme.textTheme.bodySmall),
          ),
        if (state.failure case final failure?)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Semantics(
              liveRegion: true,
              child: Text(
                failure.message,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            ),
          ),
      ],
    );
  }
}

/// Creates the link and, once the server answers, shows it in a sheet. A
/// failure stays on the invoice (`BuyerLinkButton`); from the register
/// ([messageOnFailure]) it shows as a message.
Future<void> createAndShowBuyerLink(
  BuildContext context,
  WidgetRef ref,
  int invoiceId, {
  bool messageOnFailure = false,
}) async {
  final notifier = ref.read(buyerLinkCreationProvider(invoiceId).notifier);
  final link = await notifier.create();
  if (!context.mounted) return;
  if (link == null) {
    final failure = ref.read(buyerLinkCreationProvider(invoiceId)).failure;
    if (failure != null && messageOnFailure) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          content: Text(failure.message),
        ),
      );
    }
    return;
  }
  await showModalBottomSheet<void>(
    useRootNavigator: true,
    useSafeArea: true,

    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (_) => BuyerLinkSheet(link: link),
  );
}

/// The link, its expiry, Copy and Share (OS share sheet).
class BuyerLinkSheet extends ConsumerWidget {
  const BuyerLinkSheet({super.key, required this.link});

  final BuyerLink link;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final expires = '${formatManilaInstant(link.expiresAt)}, Philippine time';
    final sharer = ref.read(buyerLinkSharerProvider);
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              header: true,
              child: Text(
                'Buyer link for invoice ${link.invoiceNo}',
                style: theme.textTheme.titleLarge,
              ),
            ),
            const SizedBox(height: 12),
            Semantics(
              container: true,
              label: 'Buyer link',
              child: SelectableText(
                link.url,
                style: theme.textTheme.bodyMedium,
              ),
            ),
            const SizedBox(height: 12),
            Semantics(
              container: true,
              label: 'Expires $expires',
              excludeSemantics: true,
              child: Text(
                'Expires $expires',
                style: theme.textTheme.titleSmall,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'Anyone with this link can view this invoice until it expires. '
              'It does not give permanent access.',
              style: theme.textTheme.bodySmall,
            ),
            const SizedBox(height: 16),
            Wrap(
              spacing: 12,
              runSpacing: 8,
              children: [
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: () async {
                    await sharer.copy(link.url);
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          behavior: SnackBarBehavior.floating,
                          content: Text('Link copied'),
                        ),
                      );
                    }
                  },
                  icon: const Icon(Icons.copy),
                  label: const Text('Copy link'),
                ),
                Builder(
                  builder: (button) => FilledButton.icon(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: () {
                      final box = button.findRenderObject() as RenderBox?;
                      sharer.share(
                        link.url,
                        subject: 'Invoice ${link.invoiceNo}',
                        origin: box == null
                            ? null
                            : box.localToGlobal(Offset.zero) & box.size,
                      );
                    },
                    icon: const Icon(Icons.ios_share),
                    label: const Text('Share link'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
