import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/shared/widgets/display/qr_code_view.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/delivery/data/buyer_delivery.dart';
import 'package:mobile/features/delivery/data/buyer_link.dart';
import 'package:mobile/features/delivery/data/public_buyer_invoice.dart';
import 'package:mobile/features/delivery/presentation/buyer_email_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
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
    'No link was confirmed. Check your connection and try again. A try '
    'shows the invoice’s active link again, or makes a new one.',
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

  /// One tap: the invoice's active link again if the server still has one
  /// to show (DLV-5, the web's `getBuyerShare` reuse), otherwise one new
  /// link. A tap while one is on its way does nothing.
  Future<BuyerLink?> create() async {
    if (state.creating) return null;
    state = const BuyerLinkState(creating: true);
    try {
      final repository = ref.read(buyerLinkRepositoryProvider);
      final link =
          await activeBuyerLink(
            invoiceId,
            history: ref.read(buyerDeliveryRepositoryProvider).history,
            reveal: repository.reveal,
            now: ref.read(buyerLinkClockProvider),
          ) ??
          await repository.create(invoiceId);
      if (!ref.mounted) return null;
      // The history now names this share (and any opening since).
      ref.invalidate(buyerDeliveryHistoryProvider(invoiceId));
      state = BuyerLinkState(link: link);
      return link;
    } catch (error) {
      if (!ref.mounted) return null;
      state = BuyerLinkState(failure: buyerLinkFailureOf(error));
      return null;
    }
  }
}

/// The clock a share's expiry is checked against (tests move it).
@riverpod
DateTime Function() buyerLinkClock(Ref ref) => DateTime.now;

/// The invoice's active buyer link, as the web finds it before making one
/// (`findActiveBuyerQrShare`): the newest recorded QR share the server can
/// still show and that has not expired is asked for again
/// (`getBuyerShare`); the first answer with a QR link that has not expired
/// is used. Null when there is none: the caller then makes a new link.
/// Reading the fresh history first is part of the tap; a failure fails it.
Future<BuyerLink?> activeBuyerLink(
  int invoiceId, {
  required Future<BuyerHistory> Function(int invoiceId) history,
  required Future<BuyerLink?> Function(int invoiceId, int shareId) reveal,
  required DateTime Function() now,
}) async {
  final shares = (await history(invoiceId)).shares;
  for (final share in shares) {
    if (share.channel != 'qr' || !share.revealableAt(now())) continue;
    final link = await reveal(invoiceId, share.id);
    if (link != null && link.qrUrl != null && link.expiresAt.isAfter(now())) {
      return link;
    }
  }
  return null;
}

/// "Create buyer link" for an issued electronic invoice (DLV-1): shown only
/// with `invoice.delivery.send` (disabled when only the context blocks it;
/// [BuyerLinkNotes] says why); the caller decides eligibility
/// (`canShareWithBuyer`). UIUX-P5: one of the record's quick actions.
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
    final enabled =
        availability == ActionAvailability.enabled && !state.creating;
    return OutlinedButton(
      style: quickActionButtonStyle(Theme.of(context)),
      onPressed: enabled
          ? () => createAndShowBuyerLink(context, ref, invoiceId)
          : null,
      child: QuickActionFace(
        icon: Icons.link,
        label: state.creating ? 'Creating link…' : 'Create buyer link',
        enabled: enabled,
        busy: state.creating,
      ),
    );
  }
}

/// What [BuyerLinkButton] has to say, under the row of actions: why it is
/// off, or why the last try made no link. Nothing when there is nothing.
class BuyerLinkNotes extends ConsumerWidget {
  const BuyerLinkNotes({super.key, required this.invoiceId});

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
    final failure = ref.watch(buyerLinkCreationProvider(invoiceId)).failure;
    final reason = disabledReason(availability);
    if (reason == null && failure == null) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (reason != null)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s8),
            child: ActionNote(reason),
          ),
        if (failure != null)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s8),
            child: ActionNote(
              failure.message,
              live: true,
              // No answer is not a refusal: nothing is confirmed either way.
              tone:
                  failure == BuyerLinkFailure.unconfirmed ||
                      failure == BuyerLinkFailure.paused
                  ? ActionNoteTone.unknown
                  : ActionNoteTone.danger,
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

/// The in-app buyer view of [url] (DLV-4): `/buyer-invoice/<token>`, or null
/// when the link holds no usable token. The location holds the bearer token:
/// never log or keep it (P14).
String? buyerViewLocation(String url) {
  final token = Uri.tryParse(url)?.pathSegments.lastOrNull;
  return token != null && buyerTokenPattern.hasMatch(token)
      ? '$buyerInvoiceLinkPrefix$token'
      : null;
}

/// The link, its expiry, Copy, Share (OS share sheet) and, as on the web,
/// "Open buyer invoice".
class BuyerLinkSheet extends ConsumerWidget {
  const BuyerLinkSheet({super.key, required this.link});

  final BuyerLink link;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final expires = buyerLinkExpires(link.expiresAt)
        ? 'Expires ${formatManilaInstant(link.expiresAt)}, Philippine time'
        : 'This link does not expire.';
    final sharer = ref.read(buyerLinkSharerProvider);
    final colors = theme.colorScheme;
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.s24,
          0,
          AppSpacing.s24,
          AppSpacing.s24,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              header: true,
              child: Text(
                'Buyer link for invoice ${link.invoiceNo}',
                style: AppTypography.sectionTitle(theme),
              ),
            ),
            const SizedBox(height: AppSpacing.s4),
            Semantics(
              container: true,
              label: expires,
              excludeSemantics: true,
              child: Text(expires, style: AppTypography.helper(theme)),
            ),
            const SizedBox(height: AppSpacing.s16),
            // QR-1: the buyer's QR, as on the web's Share invoice dialog.
            if (link.qrUrl case final qr?) ...[
              Center(
                child: QrCodeView(
                  data: qr,
                  semanticsLabel: 'Buyer QR code for invoice ${link.invoiceNo}',
                ),
              ),
              const SizedBox(height: AppSpacing.s8),
              Text(
                'The buyer scans this to open the invoice. No sign-in.',
                textAlign: TextAlign.center,
                style: AppTypography.helper(theme),
              ),
              const SizedBox(height: AppSpacing.s16),
            ],
            // The link in its own hairline box, so it reads as the thing
            // to copy.
            Container(
              padding: const EdgeInsets.all(AppSpacing.s16),
              decoration: AppSurfaces.card(colors),
              child: Semantics(
                container: true,
                label: 'Buyer link',
                child: SelectableText(
                  link.url,
                  style: theme.textTheme.bodyMedium,
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.s12),
            ActionNote(
              buyerLinkExpires(link.expiresAt)
                  ? 'Anyone with this link or QR code can view this invoice '
                        'until it expires. '
                        'It does not give permanent access.'
                  : 'Anyone with this link or QR code can view this invoice.',
            ),
            const SizedBox(height: AppSpacing.s24),
            Builder(
              builder: (button) => FilledButton.icon(
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(AppSizes.control),
                  shape: const StadiumBorder(),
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
            const SizedBox(height: AppSpacing.s8),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(AppSizes.controlSmall),
                foregroundColor: colors.onSurface,
                side: AppSurfaces.hairline(colors),
                shape: const StadiumBorder(),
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
            // RON-330: the web's "Open buyer invoice". The app's own buyer
            // view shows what the buyer sees, so the token never reaches a
            // browser's history.
            if (buyerViewLocation(link.url) case final location?) ...[
              const SizedBox(height: AppSpacing.s8),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(AppSizes.controlSmall),
                  foregroundColor: colors.onSurface,
                  side: AppSurfaces.hairline(colors),
                  shape: const StadiumBorder(),
                ),
                onPressed: () => GoRouter.of(context).push(location),
                icon: const Icon(Icons.open_in_new),
                label: const Text('Open buyer invoice'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
