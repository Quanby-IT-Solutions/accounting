import 'package:mobile/features/invoices/presentation/widgets/balance_adjustment.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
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
import 'package:mobile/features/collections/presentation/providers/collection_provider.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/identifier_text.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';

const _deniedMessage =
    'Your account can’t take collections on this invoice in this '
    'workspace.';

/// Collect a payment on a charge invoice (COL-1, M12, F4). The balance and
/// the collections already recorded come fresh from the server (AC2); cash
/// received, the amount applied, the change and the withholding are
/// separate. Online only (AC4). The server allocates the receipt.
class CollectionScreen extends ConsumerWidget {
  const CollectionScreen({super.key, required this.invoiceId});

  final int invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (actionAvailability(access, Capability.collectionPaymentRecord) ==
        ActionAvailability.hidden) {
      return const StateView(ViewState.denied, message: _deniedMessage);
    }
    final source = ref.watch(collectionSourceProvider(invoiceId));
    return source.when(
      loading: () => const StateView(ViewState.loading),
      // Not granted here (a read-only or All branches workspace) shows
      // why; a server refusal is denied; anything else, offline included,
      // is its own state and nothing can be collected (AC4).
      error: (error, _) => error is CollectionNotGranted
          ? StateView(
              ViewState.denied,
              message:
                  disabledReason(
                    actionAvailability(
                      access,
                      Capability.collectionPaymentRecord,
                    ),
                  ) ??
                  _deniedMessage,
            )
          : isRefusal(error)
          ? const StateView(ViewState.denied, message: _deniedMessage)
          : StateView(
              viewStateForError(error),
              onRetry: () =>
                  ref.invalidate(collectionSourceProvider(invoiceId)),
            ),
      data: (value) => _CollectionForm(source: value),
    );
  }
}

class _CollectionForm extends ConsumerStatefulWidget {
  const _CollectionForm({required this.source});

  final CollectionSource source;

  @override
  ConsumerState<_CollectionForm> createState() => _CollectionFormState();
}

class _CollectionFormState extends ConsumerState<_CollectionForm> {
  final _received = TextEditingController();
  final _applied = TextEditingController();
  final _withholding = TextEditingController();
  final _reference = TextEditingController();
  CollectionTender _tender = CollectionTender.cash;

  // The two blocks trade a column for a row when the window is turned; their
  // keys keep the focused field and its keyboard (REL-2).
  final _entryBlock = GlobalKey();
  final _appliedBlock = GlobalKey();
  bool _appliedEdited = false;
  bool _showProblems = false;

  int get _invoiceId => widget.source.invoice.id;

  @override
  void initState() {
    super.initState();
    for (final c in [_applied, _withholding, _reference]) {
      c.addListener(() => setState(() {}));
    }
    _received.addListener(_suggestApplied);
    _withholding.addListener(_suggestApplied);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        ref.read(collectionProvider(_invoiceId).notifier).restore();
      }
    });
  }

  /// Until the applied amount is typed, it follows what was received, up to
  /// the balance less the withholding (the server's default).
  void _suggestApplied() {
    if (!_appliedEdited) {
      final received = scaledDecimal(_received.text, moneyPlaces);
      final withholding = _withholding.text.trim().isEmpty
          ? BigInt.zero
          : scaledDecimal(_withholding.text, moneyPlaces);
      if (received != null && withholding != null) {
        final room = widget.source.balanceCents - withholding;
        final cap = room < BigInt.zero ? BigInt.zero : room;
        _applied.text = unscaled(received < cap ? received : cap, moneyPlaces);
      } else {
        _applied.text = '';
      }
    }
    setState(() {});
  }

  /// What settles the invoice: the server's balance less the withholding
  /// typed, or null when there is nothing to receive.
  BigInt? get _fullBalance {
    final withholding = _withholding.text.trim().isEmpty
        ? BigInt.zero
        : scaledDecimal(_withholding.text, moneyPlaces);
    if (withholding == null) return null;
    final room = widget.source.balanceCents - withholding;
    return room > BigInt.zero ? room : null;
  }

  void _payFullBalance() {
    final full = _fullBalance;
    if (full == null) return;
    // The applied amount follows again, up to the balance.
    _appliedEdited = false;
    _received.text = unscaled(full, moneyPlaces);
  }

  @override
  void dispose() {
    for (final c in [_received, _applied, _withholding, _reference]) {
      c.dispose();
    }
    super.dispose();
  }

  CollectionDraft get _draft => CollectionDraft(
    source: widget.source,
    tender: _tender,
    received: _received.text,
    applied: _applied.text,
    withholding: _withholding.text,
    reference: _reference.text,
  );

  Future<void> _confirm(CollectionDraft draft) async {
    final change = draft.changeCents ?? BigInt.zero;
    final after = draft.balanceAfterCents;
    final withholding = draft.withholdingCents ?? BigInt.zero;
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Confirm this collection?'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Invoice ${widget.source.invoice.number}'),
              const SizedBox(height: 8),
              _DialogFact('Tender', _tender.label),
              _DialogFact(
                'Received',
                formatMoney(unscaled(draft.receivedCents!, 2)),
              ),
              _DialogFact(
                'Applied',
                formatMoney(unscaled(draft.appliedCents!, 2)),
              ),
              if (withholding > BigInt.zero)
                _DialogFact(
                  'Withholding',
                  formatMoney(unscaled(withholding, 2)),
                ),
              if (_tender.isCash)
                _DialogFact('Change', formatMoney(unscaled(change, 2))),
              if (after != null)
                _DialogFact('Balance after', formatMoney(unscaled(after, 2))),
              const SizedBox(height: 8),
              const Text(
                'The server checks the amounts again and issues the receipt.',
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Confirm'),
          ),
        ],
      ),
    );
    if (ok == true && mounted) {
      await ref.read(collectionProvider(_invoiceId).notifier).submit(draft);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final source = widget.source;
    final invoice = source.invoice;
    final state = ref.watch(collectionProvider(_invoiceId));
    final access = ref.watch(accessProvider).value!;
    final availability = actionAvailability(
      access,
      Capability.collectionPaymentRecord,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    if (state.phase == CollectionPhase.recorded && state.receipt != null) {
      return _Recorded(receipt: state.receipt!, invoiceId: _invoiceId);
    }
    final collectable = canCollect(invoice);
    final draft = _draft;
    final problems = draft.problems;
    final locked = state.locked;
    final unknown = state.phase == CollectionPhase.unknown;
    String? error(CollectionProblem p) =>
        _showProblems && problems.contains(p) ? p.message : null;

    void submit() {
      if (problems.isNotEmpty) {
        setState(() => _showProblems = true);
        return;
      }
      _confirm(draft);
    }

    final change = draft.changeCents;
    final after = draft.balanceAfterCents;
    final notice = disabledReason(availability);
    final waiting = unknown && state.pending != null;
    final applying = draft.appliedCents;
    // UIUX-P5: the invoice and what is due, then the amount received as the
    // one large field, the tender, how it is applied, and the single action
    // in the bottom bar. The server's other figures follow below.
    return ActionFooterLayout(
      actions: [
        if (collectable) ...[
          if (notice != null) ...[
            ReasonLine(notice),
            const SizedBox(height: AppSpacing.s8),
          ],
          if (unknown)
            // The same collection again; the server records it once (P09).
            FilledButton(
              style: primaryActionStyle(),
              onPressed: availability == ActionAvailability.enabled
                  ? () => ref
                        .read(collectionProvider(_invoiceId).notifier)
                        .retry()
                  : null,
              child: const Text('Try again'),
            )
          else
            FilledButton.icon(
              style: primaryActionStyle(),
              onPressed: availability != ActionAvailability.enabled || locked
                  ? null
                  : submit,
              icon: state.sending
                  ? const SizedBox.square(
                      dimension: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.point_of_sale_outlined),
              label: state.sending
                  ? const Text('Sending…')
                  // With what is applied to the invoice, in exact cents.
                  : Wrap(
                      alignment: WrapAlignment.center,
                      spacing: AppSpacing.s4,
                      children: [
                        const Text('Collect payment'),
                        if (applying != null && applying > BigInt.zero)
                          Text(formatMoney(unscaled(applying, moneyPlaces))),
                      ],
                    ),
            ),
        ],
      ],
      builder: (context, inline) => ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        children: [
          ShellHeading(
            child: Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.s12),
              child: Semantics(
                header: true,
                child: Text(
                  'Collect payment',
                  style: AppTypography.subScreenTitle(theme),
                ),
              ),
            ),
          ),
          _InvoiceStrip(invoice: invoice),
          const SizedBox(height: AppSpacing.s8),
          Text(
            'Online only: the balance is read from the server and it issues '
            'the receipt.',
            style: AppTypography.helper(theme),
          ),
          const SizedBox(height: AppSpacing.s16),
          if (!collectable)
            const AppEmptyState(
              kind: EmptyKind.noData,
              icon: Icons.point_of_sale_outlined,
              message:
                  'Only an issued charge invoice with a balance can take a '
                  'collection. This one has nothing left to collect here.',
            )
          else ...[
            if (unknown) ...[
              UnknownOutcomeCard(
                state.checksFirst
                    ? collectionCheckedUnknownMessage
                    : collectionUnknownMessage,
              ),
              const SizedBox(height: AppSpacing.s16),
            ],
            if (waiting)
              _PendingSummary(state.pending!)
            else
              _FieldBlocks(
                entry: KeyedSubtree(
                  key: _entryBlock,
                  child: _entry(theme, locked: locked, error: error),
                ),
                applied: KeyedSubtree(
                  key: _appliedBlock,
                  child: _applies(
                    theme,
                    locked: locked,
                    error: error,
                    change: change,
                    after: after,
                    settled:
                        _showProblems &&
                        problems.contains(CollectionProblem.settled),
                  ),
                ),
              ),
            if (state.failure case final failure?) ...[
              const SizedBox(height: AppSpacing.s12),
              ErrorLine(failure.message),
            ],
            const SizedBox(height: AppSpacing.s16),
          ],
          const AppGroupLabel('From the server'),
          FactGroup([
            Fact('Total due', formatMoney(invoice.totalDue)),
            Fact('Paid so far', formatMoney(invoice.paid)),
            Fact(
              'Withholding on the invoice',
              formatMoney(invoice.withholding),
            ),
            if (balanceAdjustment(invoice) case final adjustment?)
              Fact(adjustmentLabel, adjustment),
          ], plain: true),
          const SizedBox(height: AppSpacing.s16),
          const AppGroupLabel('Collections recorded'),
          if (source.history.isEmpty)
            Container(
              padding: const EdgeInsets.all(AppSpacing.s16),
              decoration: AppSurfaces.card(theme.colorScheme),
              child: Text('None yet.', style: AppTypography.helper(theme)),
            )
          else
            FactGroup([
              for (final entry in source.history)
                Fact(
                  [
                    if (entry.receivedAt != null)
                      BusinessDate.todayInManila(entry.receivedAt!).label,
                    entry.method.replaceAll('_', ' '),
                    if (entry.referenceNo != null) entry.referenceNo!,
                  ].join(' · '),
                  formatMoney(entry.amount),
                ),
            ], plain: true),
          ...inline,
        ],
      ),
    );
  }

  /// What was received, how, and its reference.
  Widget _entry(
    ThemeData theme, {
    required bool locked,
    required String? Function(CollectionProblem) error,
  }) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      TextField(
        controller: _received,
        enabled: !locked,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        style: AppTypography.moneyHero(theme).copyWith(fontSize: 34),
        decoration: InputDecoration(
          labelText: _tender.isCash ? 'Cash received' : 'Amount received',
          floatingLabelBehavior: FloatingLabelBehavior.always,
          prefixText: '₱ ',
          hintText: '0.00',
          errorText: error(CollectionProblem.received),
          errorMaxLines: 3,
        ),
      ),
      const SizedBox(height: AppSpacing.s4),
      Align(
        alignment: AlignmentDirectional.centerEnd,
        child: OutlinedButton.icon(
          onPressed: locked || _fullBalance == null ? null : _payFullBalance,
          icon: const Icon(Icons.account_balance_wallet_outlined, size: 18),
          label: const Text('Pay full balance'),
        ),
      ),
      const AppGroupLabel('Tender'),
      _TenderTiles(
        selected: _tender,
        onSelected: locked ? null : (t) => setState(() => _tender = t),
      ),
      const SizedBox(height: AppSpacing.s16),
      TextField(
        controller: _reference,
        enabled: !locked,
        decoration: InputDecoration(
          labelText: _tender.isCash
              ? 'Reference (optional)'
              : 'Reference number',
          errorText: error(CollectionProblem.reference),
        ),
      ),
    ],
  );

  /// How it lands on the invoice: two amounts to type, two to read.
  Widget _applies(
    ThemeData theme, {
    required bool locked,
    required String? Function(CollectionProblem) error,
    required BigInt? change,
    required BigInt? after,
    required bool settled,
  }) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      const AppGroupLabel('How it is applied'),
      Material(
        color: AppSurfaces.cardFill(theme.colorScheme),
        shape: AppSurfaces.cardShape(theme.colorScheme),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: _applied,
                enabled: !locked,
                onChanged: (_) => _appliedEdited = true,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                decoration: InputDecoration(
                  labelText: 'Amount applied to the invoice',
                  errorText:
                      error(CollectionProblem.applied) ??
                      error(CollectionProblem.exact),
                  errorMaxLines: 4,
                ),
              ),
              const SizedBox(height: AppSpacing.s16),
              TextField(
                controller: _withholding,
                enabled: !locked,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                decoration: InputDecoration(
                  labelText: 'Withholding tax (optional)',
                  helperText: 'Withheld by the buyer; not cash received.',
                  helperMaxLines: 4,
                  errorText: error(CollectionProblem.withholding),
                  errorMaxLines: 3,
                ),
              ),
            ],
          ),
        ),
      ),
      const SizedBox(height: AppSpacing.s8),
      FactGroup([
        if (_tender.isCash)
          Fact(
            'Change',
            change == null ? '—' : formatMoney(unscaled(change, 2)),
          ),
        Fact(
          'Balance after',
          after == null ? '—' : formatMoney(unscaled(after, 2)),
          strong: true,
        ),
      ], plain: true),
      if (settled) ...[
        const SizedBox(height: AppSpacing.s12),
        ErrorLine(CollectionProblem.settled.message),
      ],
    ],
  );
}

/// The two blocks of the form (RON-381): one under the other, or side by
/// side on an expanded window.
class _FieldBlocks extends StatelessWidget {
  const _FieldBlocks({required this.entry, required this.applied});

  final Widget entry;
  final Widget applied;

  @override
  Widget build(BuildContext context) =>
      AppWidthClass.of(context) == AppWidthClass.expanded
      ? Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: entry),
            const SizedBox(width: AppSpacing.s24),
            Expanded(child: applied),
          ],
        )
      : Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            entry,
            const SizedBox(height: AppSpacing.s16),
            applied,
          ],
        );
}

/// The tenders as tiles on one line, two to a line at large text: an icon
/// and its name, the chosen one outlined and announced as selected.
class _TenderTiles extends StatelessWidget {
  const _TenderTiles({required this.selected, required this.onSelected});

  final CollectionTender selected;

  /// Null: locked.
  final ValueChanged<CollectionTender>? onSelected;

  static IconData _icon(CollectionTender tender) => switch (tender) {
    CollectionTender.cash => Icons.payments_outlined,
    CollectionTender.card => Icons.credit_card_outlined,
    CollectionTender.bankTransfer => Icons.account_balance_outlined,
    CollectionTender.ewallet => Icons.account_balance_wallet_outlined,
    CollectionTender.check => Icons.edit_note_outlined,
  };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final scaler = MediaQuery.textScalerOf(context);
    const tenders = CollectionTender.values;
    final perLine = scaler.scale(1) > 1.3 ? 2 : tenders.length;
    final name = theme.textTheme.labelMedium?.copyWith(
      fontWeight: FontWeight.w600,
      color: colors.onSurface,
    );
    // Every name gets two lines of room, so the tiles are equally high.
    final nameHeight =
        scaler.scale(name?.fontSize ?? 12) * (name?.height ?? 1.3) * 2;

    Widget tile(CollectionTender tender) {
      final chosen = tender == selected;
      final ink = colors.primary;
      return ChoiceChip(
        selected: chosen,
        showCheckmark: false,
        materialTapTargetSize: MaterialTapTargetSize.padded,
        padding: EdgeInsets.zero,
        // The chosen tile's outline is 1 wider; its padding gives that back.
        labelPadding: EdgeInsets.symmetric(
          horizontal: chosen ? 1 : 2,
          vertical: chosen ? AppSpacing.s8 - 1 : AppSpacing.s8,
        ),
        backgroundColor: AppSurfaces.cardFill(colors),
        selectedColor: BrandColors.avatar(colors).$1,
        shape: RoundedRectangleBorder(borderRadius: AppRadii.mediumRadius),
        side: chosen
            ? BorderSide(color: ink, width: 2)
            : AppSurfaces.hairline(colors),
        label: SizedBox(
          // The tile's whole width, however short its name.
          width: double.infinity,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                _icon(tender),
                size: 20,
                color: chosen ? ink : colors.onSurfaceVariant,
              ),
              const SizedBox(height: AppSpacing.s4),
              ConstrainedBox(
                constraints: BoxConstraints(minHeight: nameHeight),
                child: Center(
                  heightFactor: 1,
                  child: Text(
                    tender.label,
                    maxLines: 3,
                    softWrap: true,
                    textAlign: TextAlign.center,
                    style: name,
                  ),
                ),
              ),
            ],
          ),
        ),
        onSelected: onSelected == null ? null : (_) => onSelected!(tender),
      );
    }

    return Semantics(
      container: true,
      label: 'Tender',
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var start = 0; start < tenders.length; start += perLine) ...[
            if (start > 0) const SizedBox(height: AppSpacing.s8),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (var i = start; i < start + perLine; i++) ...[
                  if (i > start) const SizedBox(width: AppSpacing.s8),
                  Expanded(
                    child: i < tenders.length
                        ? tile(tenders[i])
                        : const SizedBox.shrink(),
                  ),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// The invoice being collected on (UIUX-P5): who and which, with the
/// server's balance due as the figure.
class _InvoiceStrip extends StatelessWidget {
  const _InvoiceStrip({required this.invoice});

  final InvoiceDetail invoice;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final buyer = invoice.buyer;
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    final who = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        // The number is whole on one line (UIUX-P5): scaled down, never
        // broken in the middle.
        IdentifierText(
          'Invoice ${invoice.number}',
          style: AppTypography.rowTitle(theme),
        ),
        if (buyer != null)
          Text(
            buyer,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.helper(theme),
          ),
      ],
    );
    final label = Text('Balance due', style: AppTypography.helper(theme));
    final figure = AmountText(
      invoice.balance,
      style: AppTypography.moneyKpi(theme),
      alignment: stacked
          ? AlignmentDirectional.centerStart
          : AlignmentDirectional.centerEnd,
    );
    // The invoice and buyer have the strip's width; the balance due is a
    // label and figure line under them, so neither squeezes the other.
    final due = Semantics(
      container: true,
      label: 'Balance due ${formatMoney(invoice.balance)}',
      excludeSemantics: true,
      child: stacked
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [label, figure],
            )
          : Row(
              crossAxisAlignment: CrossAxisAlignment.baseline,
              textBaseline: TextBaseline.alphabetic,
              children: [
                label,
                const SizedBox(width: AppSpacing.s12),
                Expanded(child: figure),
              ],
            ),
    );
    return Container(
      padding: const EdgeInsets.all(AppSpacing.s16),
      decoration: AppSurfaces.card(theme.colorScheme),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (stacked)
            who
          else
            Row(
              children: [
                buyer == null
                    ? const AppAvatar(icon: Icons.receipt_long_outlined)
                    : AppAvatar(name: buyer),
                const SizedBox(width: AppSpacing.s12),
                Expanded(child: who),
              ],
            ),
          SizedBox(height: stacked ? AppSpacing.s8 : AppSpacing.s12),
          due,
        ],
      ),
    );
  }
}

/// The unanswered collection being reconciled, as it was sent.
class _PendingSummary extends StatelessWidget {
  const _PendingSummary(this.payload);

  final Map<String, Object?> payload;

  @override
  Widget build(BuildContext context) {
    String money(String key) =>
        payload[key] is String ? formatMoney(payload[key] as String) : '—';
    final tender = CollectionTender.values
        .where((t) => t.wire == payload['tenderType'])
        .firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppGroupLabel('Collection waiting for an answer'),
        FactGroup([
          Fact('Tender', tender?.label ?? '—'),
          Fact('Received', money('amountTendered')),
          Fact('Applied', money('amountApplied')),
          if (payload['withholdingApplied'] != null)
            Fact('Withholding', money('withholdingApplied')),
        ], plain: true),
      ],
    );
  }
}

/// The server's answer, shown as it says it (UIUX-P5): the result centred,
/// then its figures, with Done in the bottom bar.
class _Recorded extends StatelessWidget {
  const _Recorded({required this.receipt, required this.invoiceId});

  final CollectionReceipt receipt;
  final int invoiceId;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (wash, ink) = BrandColors.status(
      theme.colorScheme,
      StatusHue.positive,
    );
    return ActionFooterLayout(
      actions: [
        FilledButton(
          style: primaryActionStyle(),
          onPressed: () => context.canPop()
              ? context.pop()
              : context.go('/invoices/$invoiceId'),
          child: const Text('Done'),
        ),
      ],
      builder: (context, inline) => ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 24, 16, 32),
        ),
        children: [
          Center(
            child: Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(color: wash, shape: BoxShape.circle),
              child: ExcludeSemantics(
                child: Icon(Icons.check, size: 28, color: ink),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.s12),
          Semantics(
            header: true,
            liveRegion: true,
            child: Text(
              'Collection recorded',
              textAlign: TextAlign.center,
              style: AppTypography.subScreenTitle(theme),
            ),
          ),
          const SizedBox(height: AppSpacing.s16),
          SummaryHeader(
            centered: true,
            label: 'Applied to the invoice',
            amount: receipt.amountApplied,
            semanticsLabel: 'Applied ${formatMoney(receipt.amountApplied)}',
            caption: 'From the server.',
          ),
          const SizedBox(height: AppSpacing.s16),
          FactGroup([
            if (receipt.receiptNo.isNotEmpty)
              Fact('Receipt', receipt.receiptNo),
            Fact('Received', formatMoney(receipt.amountTendered)),
            Fact('Withholding', formatMoney(receipt.withholdingApplied)),
            Fact('Change', formatMoney(receipt.changeAmount), strong: true),
            Fact(
              'Balance due now',
              formatMoney(receipt.balanceDueAfter),
              strong: true,
            ),
          ], plain: true),
          ...inline,
        ],
      ),
    );
  }
}

/// A line of the confirmation dialog, read as one node.
class _DialogFact extends StatelessWidget {
  const _DialogFact(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      container: true,
      label: '$label $value',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Wrap(
          alignment: WrapAlignment.spaceBetween,
          spacing: 8,
          children: [
            Text(label),
            Text(
              value,
              style: theme.textTheme.titleSmall?.copyWith(
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
