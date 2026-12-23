import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/delivery/data/buyer_delivery.dart';
import 'package:mobile/features/delivery/data/buyer_link.dart';
import 'package:mobile/features/delivery/presentation/buyer_email_section.dart';
import 'package:mobile/features/delivery/presentation/buyer_link_action.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/qr_code_view.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

/// The channel a register delivery badge opens (RON-331), as the web's
/// `DeliveryHistoryMode`.
enum DeliveryHistoryMode {
  email('Email'),
  link('Link'),
  qr('QR'),
  legacy('Link / QR');

  const DeliveryHistoryMode(this.label);
  final String label;

  /// The mode of a register badge (`RegisterRow.deliveryBadges`).
  static DeliveryHistoryMode ofBadge(String badge) {
    if (badge.startsWith('Link / QR')) return legacy;
    if (badge.startsWith('Link')) return link;
    if (badge.startsWith('QR')) return qr;
    return email; // "Email …", "Received", "Delivery delayed", "Marked as spam", and "Legacy delivery".
  }
}

/// One channel's delivery history of an invoice, as the web's dialog opened
/// from a register badge. [shareable] is the server's sharing rule for the
/// row; only then can a link or QR be shown or made.
Future<void> showDeliveryHistorySheet(
  BuildContext context, {
  required int invoiceId,
  required String invoiceNumber,
  required DeliveryHistoryMode mode,
  required bool shareable,
}) => showModalBottomSheet<void>(
  context: context,
  useRootNavigator: true,
  useSafeArea: true,
  isScrollControlled: true,
  showDragHandle: true,
  builder: (_) => DeliveryHistorySheet(
    invoiceId: invoiceId,
    invoiceNumber: invoiceNumber,
    mode: mode,
    shareable: shareable,
  ),
);

/// The invoice's active buyer QR, shown only (the web's view-only QR dialog
/// of the register): nothing is created here.
Future<void> showBuyerQrSheet(
  BuildContext context, {
  required int invoiceId,
  required String invoiceNumber,
}) => showModalBottomSheet<void>(
  context: context,
  useRootNavigator: true,
  useSafeArea: true,
  isScrollControlled: true,
  showDragHandle: true,
  builder: (_) =>
      BuyerQrSheet(invoiceId: invoiceId, invoiceNumber: invoiceNumber),
);

/// Closes the sheet when the workspace changes: nothing of the old one
/// stays on screen (P03).
void _closeOnWorkspaceChange(BuildContext context, WidgetRef ref) {
  ref.listen(currentWorkspaceProvider, (previous, next) {
    if (previous != null && previous != next) {
      final route = ModalRoute.of(context);
      if (route != null) Navigator.of(context).removeRoute(route);
    }
  });
}

/// The invoice's still-valid share of [channel], shown again by the server;
/// null when there is none.
Future<BuyerLink?> _activeShare(
  WidgetRef ref,
  int invoiceId,
  String channel,
  List<BuyerShareEvent> shares,
) async {
  final repository = ref.read(buyerLinkRepositoryProvider);
  final now = ref.read(buyerLinkClockProvider);
  for (final share in shares) {
    if (share.channel != channel || !share.revealableAt(now())) continue;
    final link = await repository.reveal(invoiceId, share.id);
    if (link != null &&
        (channel != 'qr' || link.qrUrl != null) &&
        link.expiresAt.isAfter(now())) {
      return link;
    }
  }
  return null;
}

String _loadFailure(Object error) =>
    error is DioException && error.response?.statusCode == 403
    ? BuyerLinkFailure.denied.message
    : 'The buyer link could not be loaded. Try again.';

Widget _title(ThemeData theme, String text) => Semantics(
  header: true,
  child: Text(text, style: AppTypography.sectionTitle(theme)),
);

Widget _close(BuildContext context) => OutlinedButton(
  style: OutlinedButton.styleFrom(
    minimumSize: const Size.fromHeight(AppSizes.controlSmall),
  ),
  onPressed: () => Navigator.of(context).pop(),
  child: const Text('Close'),
);

const _sheetPadding = EdgeInsets.fromLTRB(
  AppSpacing.s24,
  0,
  AppSpacing.s24,
  AppSpacing.s24,
);

/// The register's per-row "Buyer QR code": the active share, or that there
/// is none. The link lives only in this state (P14).
class BuyerQrSheet extends ConsumerStatefulWidget {
  const BuyerQrSheet({
    super.key,
    required this.invoiceId,
    required this.invoiceNumber,
  });

  final int invoiceId;
  final String invoiceNumber;

  @override
  ConsumerState<BuyerQrSheet> createState() => _BuyerQrSheetState();
}

class _BuyerQrSheetState extends ConsumerState<BuyerQrSheet> {
  late Future<BuyerLink?> _link = _load();

  Future<BuyerLink?> _load() async {
    final history = await ref
        .read(buyerDeliveryRepositoryProvider)
        .history(widget.invoiceId);
    return _activeShare(ref, widget.invoiceId, 'qr', history.shares);
  }

  @override
  Widget build(BuildContext context) {
    _closeOnWorkspaceChange(context, ref);
    final theme = Theme.of(context);
    return FutureBuilder<BuyerLink?>(
      future: _link,
      builder: (context, snapshot) {
        final link = snapshot.data;
        if (snapshot.connectionState == ConnectionState.done && link != null) {
          return BuyerLinkSheet(link: link);
        }
        return SafeArea(
          child: SingleChildScrollView(
            padding: _sheetPadding,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                _title(
                  theme,
                  'Buyer QR code for invoice ${widget.invoiceNumber}',
                ),
                const SizedBox(height: AppSpacing.s16),
                if (snapshot.connectionState != ConnectionState.done)
                  const LinearProgressIndicator()
                else if (snapshot.hasError) ...[
                  ActionNote(
                    _loadFailure(snapshot.error!),
                    live: true,
                    tone: ActionNoteTone.danger,
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  TextButton(
                    onPressed: () => setState(() {
                      _link = _load();
                    }),
                    child: const Text('Try again'),
                  ),
                ] else
                  const ActionNote(
                    'No active buyer QR code is available for this invoice.',
                    live: true,
                  ),
                const SizedBox(height: AppSpacing.s16),
                _close(context),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// One channel's history: the shares made and their first openings, the
/// buyer's openings, or the email attempts; for Link and QR the active share
/// too. Always fresh from the server.
class DeliveryHistorySheet extends ConsumerWidget {
  const DeliveryHistorySheet({
    super.key,
    required this.invoiceId,
    required this.invoiceNumber,
    required this.mode,
    required this.shareable,
  });

  final int invoiceId;
  final String invoiceNumber;
  final DeliveryHistoryMode mode;
  final bool shareable;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    _closeOnWorkspaceChange(context, ref);
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final history = ref.watch(buyerDeliveryHistoryProvider(invoiceId));
    final sharing =
        shareable &&
        (mode == DeliveryHistoryMode.link || mode == DeliveryHistoryMode.qr);
    return SafeArea(
      child: SingleChildScrollView(
        padding: _sheetPadding,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            _title(theme, '${mode.label} history — $invoiceNumber'),
            const SizedBox(height: AppSpacing.s4),
            Text(
              mode == DeliveryHistoryMode.email
                  ? 'SMTP acceptance records the mail server’s handoff. Buyer '
                        'receipt remains unconfirmed at that stage. Times are '
                        'in Philippine time.'
                  : 'Times are in Philippine time.',
              style: helper,
            ),
            const SizedBox(height: AppSpacing.s16),
            ...history.when(
              loading: () => const [LinearProgressIndicator()],
              error: (error, _) => [
                ActionNote(
                  error is DeliveryNotGranted
                      ? 'Your account can’t see this invoice’s delivery '
                            'history.'
                      : 'Delivery history could not be loaded. Try refreshing '
                            'it.',
                  live: true,
                  tone: ActionNoteTone.danger,
                ),
              ],
              data: (history) => [
                if (sharing) ...[
                  _ShareBlock(
                    invoiceId: invoiceId,
                    mode: mode,
                    shares: history.shares,
                  ),
                  const SizedBox(height: AppSpacing.s16),
                ],
                ..._events(context, history),
              ],
            ),
            const SizedBox(height: AppSpacing.s16),
            OutlinedButton(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(AppSizes.controlSmall),
              ),
              onPressed: history.isLoading
                  ? null
                  : () =>
                        ref.invalidate(buyerDeliveryHistoryProvider(invoiceId)),
              child: const Text('Refresh delivery history'),
            ),
            const SizedBox(height: AppSpacing.s8),
            _close(context),
          ],
        ),
      ),
    );
  }

  List<Widget> _events(BuildContext context, BuyerHistory history) {
    final theme = Theme.of(context);
    final channel = switch (mode) {
      DeliveryHistoryMode.email => 'email-link',
      DeliveryHistoryMode.link => 'link',
      DeliveryHistoryMode.qr => 'qr',
      DeliveryHistoryMode.legacy => 'link-or-qr',
    };
    final email = mode == DeliveryHistoryMode.email;
    final attempts = email ? attemptsOf(history.emails) : <DeliveryAttempt>[];
    final accesses = [
      for (final event in history.accesses)
        if (event.channel == channel) event,
    ];
    final created = [
      for (final share in history.shares)
        if (share.channel == channel) share,
    ];
    // Shares older than opening tracking have no first opening of their own:
    // the channel's first recorded one is shown instead, as on the web.
    final firstRecorded =
        (mode == DeliveryHistoryMode.link || mode == DeliveryHistoryMode.qr) &&
            (created.isEmpty || created.any((share) => !share.tracksOpening))
        ? accesses
              .map((event) => event.firstOpenedAt)
              .whereType<DateTime>()
              .firstOrNull
        : null;
    Widget fact(String label, String value) => MergeSemantics(
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s12,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(label, style: AppTypography.helper(theme)),
            Text(value, style: theme.textTheme.bodyMedium),
          ],
        ),
      ),
    );
    final sections = <Widget>[
      for (final share in created)
        GroupedListCard(
          children: [
            fact('Created', formatManilaInstant(share.occurredAt)),
            fact(
              'First opened',
              share.firstOpenedAt != null
                  ? formatManilaInstant(share.firstOpenedAt!)
                  : share.tracksOpening
                  ? 'Not opened yet'
                  : 'Unavailable for this share',
            ),
          ],
        ),
      if (firstRecorded != null)
        GroupedListCard(
          children: [
            fact(
              'First recorded opening for this channel',
              formatManilaInstant(firstRecorded),
            ),
          ],
        ),
      if (attempts.isNotEmpty) EmailAttemptList(attempts: attempts),
      if (accesses.isNotEmpty) BuyerAccessGroup(events: accesses),
    ];
    if (sections.isEmpty) {
      return const [ActionNote('No recorded events for this channel.')];
    }
    return [
      for (final (index, section) in sections.indexed) ...[
        if (index > 0) const SizedBox(height: AppSpacing.s12),
        section,
      ],
    ];
  }
}

/// The active buyer link or QR of this channel, or making a new one (the
/// web's `InvoiceBuyerShareHistory`).
class _ShareBlock extends ConsumerStatefulWidget {
  const _ShareBlock({
    required this.invoiceId,
    required this.mode,
    required this.shares,
  });

  final int invoiceId;
  final DeliveryHistoryMode mode;
  final List<BuyerShareEvent> shares;

  @override
  ConsumerState<_ShareBlock> createState() => _ShareBlockState();
}

class _ShareBlockState extends ConsumerState<_ShareBlock> {
  late Future<BuyerLink?> _active = _load();

  bool get _qr => widget.mode == DeliveryHistoryMode.qr;
  String get _noun => _qr ? 'buyer QR code' : 'buyer link';

  Future<BuyerLink?> _load() =>
      _activeShare(ref, widget.invoiceId, _qr ? 'qr' : 'link', widget.shares);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final creation = ref.watch(buyerLinkCreationProvider(widget.invoiceId));
    // Watched here, not inside the builder below.
    final access = ref.watch(accessProvider).value;
    final availability = access == null
        ? ActionAvailability.hidden
        : actionAvailability(
            access,
            Capability.invoiceDeliverySend,
            revalidation: ref.watch(resumeRevalidationProvider),
          );
    return FutureBuilder<BuyerLink?>(
      future: _active,
      builder: (context, snapshot) {
        final loading = snapshot.connectionState != ConnectionState.done;
        final link = creation.link ?? (loading ? null : snapshot.data);
        final url = _qr ? link?.qrUrl : link?.url;
        return Container(
          padding: const EdgeInsets.all(AppSpacing.s16),
          decoration: AppSurfaces.card(theme.colorScheme),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (url != null)
                ..._shown(context, link!, url)
              else if (loading)
                const LinearProgressIndicator()
              else ...[
                if (snapshot.hasError)
                  ActionNote(
                    _loadFailure(snapshot.error!),
                    live: true,
                    tone: ActionNoteTone.danger,
                  )
                else
                  ActionNote('No active $_noun is available.'),
                const SizedBox(height: AppSpacing.s8),
                if (snapshot.hasError)
                  OutlinedButton(
                    onPressed: () => setState(() {
                      _active = _load();
                    }),
                    child: Text('Retry $_noun'),
                  )
                else
                  _createButton(availability, creation.creating),
              ],
              if (creation.failure case final failure?) ...[
                const SizedBox(height: AppSpacing.s8),
                ActionNote(
                  failure.message,
                  live: true,
                  tone:
                      failure == BuyerLinkFailure.unconfirmed ||
                          failure == BuyerLinkFailure.paused
                      ? ActionNoteTone.unknown
                      : ActionNoteTone.danger,
                ),
              ],
            ],
          ),
        );
      },
    );
  }

  /// Making a link is a write: the grant, the context and the recheck decide
  /// (P11).
  Widget _createButton(ActionAvailability availability, bool creating) {
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final reason = disabledReason(availability);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        OutlinedButton(
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.controlSmall),
          ),
          onPressed: availability == ActionAvailability.enabled && !creating
              ? () => unawaited(
                  ref
                      .read(
                        buyerLinkCreationProvider(widget.invoiceId).notifier,
                      )
                      .create(),
                )
              : null,
          child: Text(creating ? 'Creating…' : 'Create new $_noun'),
        ),
        if (reason != null) ActionNote(reason),
      ],
    );
  }

  List<Widget> _shown(BuildContext context, BuyerLink link, String url) {
    final theme = Theme.of(context);
    return [
      if (_qr)
        Center(
          child: QrCodeView(
            data: url,
            semanticsLabel: 'Buyer QR code for invoice ${link.invoiceNo}',
          ),
        )
      else ...[
        Semantics(
          container: true,
          label: 'Buyer link',
          child: SelectableText(url, style: theme.textTheme.bodyMedium),
        ),
        const SizedBox(height: AppSpacing.s8),
        OutlinedButton.icon(
          onPressed: () async {
            await ref.read(buyerLinkSharerProvider).copy(url);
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
      ],
      const SizedBox(height: AppSpacing.s8),
      Text(
        buyerLinkExpires(link.expiresAt)
            ? 'Expires ${formatManilaInstant(link.expiresAt)}, Philippine time'
            : 'This link does not expire.',
        textAlign: TextAlign.center,
        style: AppTypography.helper(theme),
      ),
    ];
  }
}
