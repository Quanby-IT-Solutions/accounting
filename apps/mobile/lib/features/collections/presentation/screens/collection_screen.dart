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
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/app_styles.dart';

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
              _Fact('Tender', _tender.label),
              _Fact('Received', formatMoney(unscaled(draft.receivedCents!, 2))),
              _Fact('Applied', formatMoney(unscaled(draft.appliedCents!, 2))),
              if (withholding > BigInt.zero)
                _Fact('Withholding', formatMoney(unscaled(withholding, 2))),
              if (_tender.isCash)
                _Fact('Change', formatMoney(unscaled(change, 2))),
              if (after != null)
                _Fact('Balance after', formatMoney(unscaled(after, 2))),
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
    return ActionFooterLayout(
      actions: [
        if (collectable && !unknown)
          FilledButton.icon(
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(52),
            ),
            onPressed: availability != ActionAvailability.enabled || locked
                ? null
                : submit,
            icon: state.sending
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.point_of_sale_outlined),
            label: Text(state.sending ? 'Sending…' : 'Collect payment'),
          ),
      ],
      builder: (context, inline) => ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          ShellHeading(
            child: Semantics(
              header: true,
              child: Text(
                'Collect payment',
                style: theme.textTheme.headlineSmall,
              ),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Invoice ${invoice.number}. Online only: the balance is read from '
            'the server and it issues the receipt.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 16),
          FormSection(
            title: 'From the server',
            children: [
              _Fact('Total due', formatMoney(invoice.totalDue)),
              _Fact('Paid so far', formatMoney(invoice.paid)),
              _Fact(
                'Withholding on the invoice',
                formatMoney(invoice.withholding),
              ),
              if (balanceAdjustment(invoice) case final adjustment?)
                _Fact(adjustmentLabel, adjustment),
              _Fact('Balance due', formatMoney(invoice.balance), strong: true),
              const SizedBox(height: 4),
              Text('Collections recorded', style: theme.textTheme.labelLarge),
              if (source.history.isEmpty)
                const Text('None yet.')
              else
                for (final entry in source.history)
                  _Fact(
                    [
                      if (entry.receivedAt != null)
                        BusinessDate.todayInManila(entry.receivedAt!).label,
                      entry.method.replaceAll('_', ' '),
                      if (entry.referenceNo != null) entry.referenceNo!,
                    ].join(' · '),
                    formatMoney(entry.amount),
                  ),
            ],
          ),
          const SizedBox(height: 16),
          if (!collectable)
            const _Message(
              'Only an issued charge invoice with a balance can take a '
              'collection. This one has nothing left to collect here.',
            )
          else ...[
            if (unknown && state.pending != null)
              _PendingSummary(state.pending!)
            else
              FormSection(
                title: 'Collection',
                children: [
                  DropdownButtonFormField<CollectionTender>(
                    initialValue: _tender,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Tender',
                      border: OutlineInputBorder(),
                    ),
                    items: [
                      for (final t in CollectionTender.values)
                        DropdownMenuItem(value: t, child: Text(t.label)),
                    ],
                    onChanged: locked
                        ? null
                        : (t) => setState(
                            () => _tender = t ?? CollectionTender.cash,
                          ),
                  ),
                  TextField(
                    controller: _received,
                    enabled: !locked,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: InputDecoration(
                      labelText: _tender.isCash
                          ? 'Cash received'
                          : 'Amount received',
                      border: const OutlineInputBorder(),
                      errorText: error(CollectionProblem.received),
                      errorMaxLines: 3,
                    ),
                  ),
                  TextField(
                    controller: _applied,
                    enabled: !locked,
                    onChanged: (_) => _appliedEdited = true,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: InputDecoration(
                      labelText: 'Amount applied to the invoice',
                      border: const OutlineInputBorder(),
                      errorText:
                          error(CollectionProblem.applied) ??
                          error(CollectionProblem.exact),
                      errorMaxLines: 4,
                    ),
                  ),
                  TextField(
                    controller: _withholding,
                    enabled: !locked,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: InputDecoration(
                      labelText: 'Withholding tax (optional)',
                      helperText: 'Withheld by the buyer; not cash received.',
                      helperMaxLines: 2,
                      border: const OutlineInputBorder(),
                      errorText: error(CollectionProblem.withholding),
                      errorMaxLines: 3,
                    ),
                  ),
                  TextField(
                    controller: _reference,
                    enabled: !locked,
                    decoration: InputDecoration(
                      labelText: _tender.isCash
                          ? 'Reference (optional)'
                          : 'Reference number',
                      border: const OutlineInputBorder(),
                      errorText: error(CollectionProblem.reference),
                    ),
                  ),
                  if (_tender.isCash)
                    _Fact(
                      'Change',
                      change == null ? '—' : formatMoney(unscaled(change, 2)),
                      strong: true,
                    ),
                  _Fact(
                    'Balance after',
                    after == null ? '—' : formatMoney(unscaled(after, 2)),
                  ),
                  if (_showProblems &&
                      problems.contains(CollectionProblem.settled))
                    _Message(CollectionProblem.settled.message, error: true),
                ],
              ),
            const SizedBox(height: 16),
            if (unknown) ...[
              const _Message(collectionUnknownMessage, error: true),
              const SizedBox(height: 8),
              OutlinedButton(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, 48),
                ),
                onPressed: availability == ActionAvailability.enabled
                    ? () => ref
                          .read(collectionProvider(_invoiceId).notifier)
                          .retry()
                    : null,
                child: const Text('Try again'),
              ),
            ],
            if (disabledReason(availability) case final reason?)
              _Message(reason),
            if (state.failure case final failure?)
              _Message(failure.message, error: true),
          ],
          ...inline,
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
    return FormSection(
      title: 'Collection waiting for an answer',
      children: [
        _Fact('Tender', tender?.label ?? '—'),
        _Fact('Received', money('amountTendered')),
        _Fact('Applied', money('amountApplied')),
        if (payload['withholdingApplied'] != null)
          _Fact('Withholding', money('withholdingApplied')),
      ],
    );
  }
}

/// The server's answer, shown as it says it.
class _Recorded extends StatelessWidget {
  const _Recorded({required this.receipt, required this.invoiceId});

  final CollectionReceipt receipt;
  final int invoiceId;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListView(
      padding: AppLayout.scrollPadding(
        context,
        const EdgeInsets.fromLTRB(16, 16, 16, 32),
      ),
      children: [
        Semantics(
          header: true,
          liveRegion: true,
          child: Text(
            'Collection recorded',
            style: theme.textTheme.headlineSmall,
          ),
        ),
        const SizedBox(height: 16),
        FormSection(
          title: 'From the server',
          children: [
            if (receipt.receiptNo.isNotEmpty)
              _Fact('Receipt', receipt.receiptNo),
            _Fact('Received', formatMoney(receipt.amountTendered)),
            _Fact('Applied', formatMoney(receipt.amountApplied)),
            _Fact('Withholding', formatMoney(receipt.withholdingApplied)),
            _Fact('Change', formatMoney(receipt.changeAmount), strong: true),
            _Fact(
              'Balance due now',
              formatMoney(receipt.balanceDueAfter),
              strong: true,
            ),
          ],
        ),
        const SizedBox(height: 16),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          onPressed: () => context.canPop()
              ? context.pop()
              : context.go('/invoices/$invoiceId'),
          child: const Text('Done'),
        ),
      ],
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value, {this.strong = false});

  final String label;
  final String value;
  final bool strong;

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
              style: strong
                  ? theme.textTheme.titleMedium
                  : theme.textTheme.titleSmall,
            ),
          ],
        ),
      ),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message(this.text, {this.error = false});

  final String text;
  final bool error;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Semantics(
        liveRegion: true,
        child: Text(
          text,
          style: error
              ? theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.error,
                )
              : theme.textTheme.bodyMedium,
        ),
      ),
    );
  }
}
