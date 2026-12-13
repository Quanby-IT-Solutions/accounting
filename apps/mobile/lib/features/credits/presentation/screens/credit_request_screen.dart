import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/providers/credit_request_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/app_styles.dart';

const _deniedMessage =
    'Your account can’t request credit memos for this invoice in this '
    'workspace.';
const _notEligibleMessage =
    'Only an issued electronic invoice can be credited. Drafts, historical '
    'imports and paper records have no credit memo.';
const requestedMessage =
    'Credit memo requested. Approval and posting are separate steps.';

/// Request a credit memo for one line of an issued invoice (CRD-2, M14,
/// F5): the line's remaining quantity, value and VAT, fresh from the server
/// and net of pending and approved credits; a return or a price reduction;
/// reason, condition and an eligible restock choice. CWT-only corrections
/// are not offered.
class CreditRequestScreen extends ConsumerWidget {
  const CreditRequestScreen({super.key, required this.invoiceId});

  final int invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.creditMemoRequest)) {
      return const StateView(ViewState.denied, message: _deniedMessage);
    }
    final source = ref.watch(creditRequestSourceProvider(invoiceId));
    final memos = ref.watch(invoiceCreditMemosProvider(invoiceId));
    final refunds = ref.watch(invoiceRefundsProvider(invoiceId));
    if (isCreditRefusal(source.error) ||
        isCreditRefusal(memos.error) ||
        isCreditRefusal(refunds.error)) {
      return const StateView(ViewState.denied, message: _deniedMessage);
    }
    return switch (source) {
      AsyncData(:final value) =>
        canRequestCredit(value)
            ? _CreditRequestForm(invoice: value, memos: memos, refunds: refunds)
            : const StateView(ViewState.empty, message: _notEligibleMessage),
      AsyncError() => StateView(
        ViewState.failed,
        onRetry: () => ref.invalidate(creditRequestSourceProvider(invoiceId)),
      ),
      _ => const StateView(ViewState.loading),
    };
  }
}

class _CreditRequestForm extends ConsumerStatefulWidget {
  const _CreditRequestForm({
    required this.invoice,
    required this.memos,
    required this.refunds,
  });

  final InvoiceDetail invoice;
  final AsyncValue<List<CreditMemo>> memos;
  final AsyncValue<List<CreditRefund>> refunds;

  @override
  ConsumerState<_CreditRequestForm> createState() => _CreditRequestFormState();
}

class _CreditRequestFormState extends ConsumerState<_CreditRequestForm> {
  final _quantity = TextEditingController(text: '1');
  final _amount = TextEditingController();
  final _reason = TextEditingController();
  // What a fully credited line shows instead of the typed quantity.
  final _none = TextEditingController(text: '0');
  int? _lineId;
  CreditKind _kind = CreditKind.quantityReturn;
  // UX-011: the pre-filled quantity, 1 or what is left when less than 1.
  String _defaultQuantity = '1';
  ItemCondition _condition = ItemCondition.good;
  bool _restock = true;
  bool _showProblems = false;

  /// The form as it opens, to tell an edited form from an untouched one.
  late final int? _initialLineId;

  /// Set once the request went through: the form then leaves without asking.
  bool _requested = false;

  List<InvoiceLine> get _lines => [
    for (final line in widget.invoice.lines)
      if (line.id != null) line,
  ];

  @override
  void initState() {
    super.initState();
    _lineId = _lines.firstOrNull?.id;
    _initialLineId = _lineId;
    for (final controller in [_quantity, _amount, _reason]) {
      controller.addListener(() => setState(() {}));
    }
  }

  @override
  void dispose() {
    _quantity.dispose();
    _amount.dispose();
    _reason.dispose();
    _none.dispose();
    super.dispose();
  }

  int get _invoiceId => widget.invoice.id;

  /// P6-N2: whether anything differs from the form as it opened.
  bool get _dirty =>
      !_requested &&
      (_quantity.text != _defaultQuantity ||
          _amount.text.isNotEmpty ||
          _reason.text.isNotEmpty ||
          _lineId != _initialLineId ||
          _kind != CreditKind.quantityReturn ||
          _condition != ItemCondition.good ||
          !_restock);

  void _reloadHistories() => ref
    ..invalidate(invoiceCreditMemosProvider(_invoiceId))
    ..invalidate(invoiceRefundsProvider(_invoiceId));

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final request = ref.watch(creditRequestProvider(_invoiceId));
    ref.listen(creditRequestProvider(_invoiceId), (previous, next) {
      if (next.phase == CreditRequestPhase.requested &&
          previous?.phase != CreditRequestPhase.requested) {
        _requested = true;
        final messenger = ScaffoldMessenger.of(context);
        context.canPop()
            ? context.pop()
            : context.go('/credit-memos/invoices/$_invoiceId');
        messenger.showSnackBar(
          const SnackBar(
            behavior: SnackBarBehavior.floating,
            content: Text(requestedMessage),
          ),
        );
      }
    });
    final access = ref.watch(accessProvider).value!;
    final history = creditHistoryReadiness(widget.memos, widget.refunds);
    final availability = actionAvailability(
      access,
      Capability.creditMemoRequest,
      revalidation: ref.watch(resumeRevalidationProvider),
      history: history,
    );
    final line = _lines.where((l) => l.id == _lineId).firstOrNull;
    final remaining = history == HistoryReadiness.ready && line != null
        ? remainingFor(line, widget.memos.requireValue)
        : null;
    final draft = line == null || remaining == null
        ? null
        : CreditDraft(
            invoiceId: _invoiceId,
            line: line,
            remaining: remaining,
            kind: _kind,
            quantity: _quantity.text,
            amount: _amount.text,
            reason: _reason.text,
            condition: _condition,
            restock: _restock,
          );
    if (remaining != null && !remaining.exhausted) {
      final one = scaledDecimal('1', quantityPlaces)!;
      final left = remaining.quantity;
      final next = left > BigInt.zero && left < one
          ? remaining.quantityText
          : '1';
      // Only a quantity nobody typed follows the line.
      if (next != _defaultQuantity && _quantity.text == _defaultQuantity) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && _quantity.text == _defaultQuantity) {
            _defaultQuantity = next;
            _quantity.text = next;
          }
        });
      }
    }
    // UX-011: a line with nothing left takes no request (the server is
    // still the authority).
    final exhausted = remaining?.exhausted ?? false;
    final allExhausted =
        history == HistoryReadiness.ready &&
        _lines.isNotEmpty &&
        _lines.every(
          (l) => remainingFor(l, widget.memos.requireValue)?.exhausted ?? false,
        );
    final locked = request.locked;
    final restockOffered = CreditDraft.restockOffered(_kind, _condition);
    final problems = draft?.problems ?? const <CreditDraftProblem>[];

    void submit() {
      if (draft == null) return;
      if (problems.isNotEmpty) {
        setState(() => _showProblems = true);
        return;
      }
      ref.read(creditRequestProvider(_invoiceId).notifier).submit(draft);
    }

    final unknown = request.phase == CreditRequestPhase.unknown;
    if (allExhausted && !unknown && !_requested) {
      return AppEmptyState(
        kind: EmptyKind.noData,
        message: 'Nothing left to credit on this invoice.',
        actionLabel: 'Back to invoice',
        onAction: () => context.canPop()
            ? context.pop()
            : context.go('/credit-memos/invoices/$_invoiceId'),
      );
    }
    return UnsavedChangesGuard(
      dirty: _dirty,
      formName: 'credit memo request',
      child: ActionFooterLayout(
        actions: [
          if (!unknown)
            FilledButton.icon(
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
              ),
              onPressed:
                  availability != ActionAvailability.enabled ||
                      locked ||
                      exhausted ||
                      draft == null
                  ? null
                  : submit,
              icon: request.sending
                  ? const SizedBox.square(
                      dimension: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.send),
              label: Text(
                request.sending ? 'Requesting…' : 'Request credit memo',
              ),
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
                  'Request credit memo',
                  style: theme.textTheme.headlineSmall,
                ),
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'Invoice ${widget.invoice.number}. The original invoice stays '
              'unchanged; approval and posting are separate steps.',
              style: theme.textTheme.bodyMedium,
            ),
            const SizedBox(height: 16),
            if (exhausted) ...[
              const _FullyCredited(),
              const SizedBox(height: 16),
            ],
            FormSection(
              title: 'Line',
              children: [
                if (_lines.isEmpty)
                  const Text(
                    'This invoice has no line that can be credited here.',
                  )
                else
                  DropdownButtonFormField<int>(
                    initialValue: _lineId,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Invoice line',
                      border: OutlineInputBorder(),
                    ),
                    items: [
                      for (final l in _lines)
                        DropdownMenuItem(
                          value: l.id,
                          child: Text(
                            'Line ${l.lineNo}: '
                            '${l.description.isEmpty ? 'Item' : l.description}',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: locked
                        ? null
                        : (id) => setState(() => _lineId = id),
                  ),
                _Remaining(
                  history: history,
                  line: line,
                  remaining: remaining,
                  onRetry: _reloadHistories,
                ),
              ],
            ),
            const SizedBox(height: 16),
            FormSection(
              title: 'Type',
              children: [
                SegmentedButton<CreditKind>(
                  expandedInsets: EdgeInsets.zero,
                  segments: [
                    for (final kind in CreditKind.values)
                      ButtonSegment(value: kind, label: Text(kind.label)),
                  ],
                  selected: {_kind},
                  onSelectionChanged: locked
                      ? null
                      : (selection) => setState(() => _kind = selection.first),
                ),
              ],
            ),
            const SizedBox(height: 16),
            FormSection(
              title: 'Details',
              children: [
                if (_kind == CreditKind.quantityReturn) ...[
                  TextField(
                    controller: exhausted ? _none : _quantity,
                    enabled: !locked && !exhausted,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: InputDecoration(
                      labelText: 'Returned quantity',
                      border: const OutlineInputBorder(),
                      errorText:
                          _showProblems &&
                              problems.contains(CreditDraftProblem.quantity)
                          ? CreditDraftProblem.quantity.message
                          : null,
                      errorMaxLines: 3,
                    ),
                  ),
                ] else
                  Text(
                    'A price reduction returns no items, so the quantity is zero '
                    'and nothing goes back to stock.',
                    style: theme.textTheme.bodySmall,
                  ),
                TextField(
                  controller: _amount,
                  enabled: !locked && !exhausted,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  decoration: InputDecoration(
                    labelText: 'Credit amount (VAT included)',
                    border: const OutlineInputBorder(),
                    // P6-N1: no figure for a quantity the line can't take.
                    helperText: switch (draft?.hintCap) {
                      final cap? =>
                        'Up to ${formatMoney(unscaled(cap, moneyPlaces))}. Leave '
                            'blank to credit the most allowed.',
                      null => null,
                    },
                    helperMaxLines: 3,
                    errorText:
                        _showProblems &&
                            problems.contains(CreditDraftProblem.amount)
                        ? CreditDraftProblem.amount.message
                        : null,
                    errorMaxLines: 3,
                  ),
                ),
                if (draft?.creditAmount case final amount?
                    when remaining != null &&
                        draft?.hintCap != null &&
                        amount > BigInt.zero &&
                        amount <= draft!.hintCap!) ...[
                  const SizedBox(height: 8),
                  Text(
                    'VAT follows the saved allocation: '
                    '${formatMoney(unscaled(remaining.vatFor(amount), moneyPlaces))} '
                    'of this credit is VAT. The server confirms it.',
                    style: theme.textTheme.bodySmall,
                  ),
                ],
                DropdownButtonFormField<ItemCondition>(
                  initialValue: _condition,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'Item condition',
                    border: OutlineInputBorder(),
                  ),
                  items: [
                    for (final condition in ItemCondition.values)
                      DropdownMenuItem(
                        value: condition,
                        child: Text(condition.label),
                      ),
                  ],
                  onChanged: locked
                      ? null
                      : (condition) => setState(
                          () => _condition = condition ?? ItemCondition.good,
                        ),
                ),
                if (restockOffered)
                  // Its own Material: the shell paints a ColoredBox above the list,
                  // which would hide the tile's ink.
                  Material(
                    type: MaterialType.transparency,
                    child: SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Return items to stock'),
                      value: _restock,
                      onChanged: locked
                          ? null
                          : (v) => setState(() => _restock = v),
                    ),
                  ),
                TextField(
                  controller: _reason,
                  enabled: !locked,
                  maxLines: 2,
                  decoration: InputDecoration(
                    labelText: 'Reason',
                    border: const OutlineInputBorder(),
                    errorText:
                        _showProblems &&
                            problems.contains(CreditDraftProblem.reason)
                        ? CreditDraftProblem.reason.message
                        : null,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            if (unknown) ...[
              const _Message(creditUnknownMessage, error: true),
              const SizedBox(height: 8),
              OutlinedButton(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, 48),
                ),
                onPressed: availability == ActionAvailability.enabled
                    ? () => ref
                          .read(creditRequestProvider(_invoiceId).notifier)
                          .retry()
                    : null,
                child: const Text('Try again'),
              ),
            ],
            if (disabledReason(availability) case final reason?)
              _Message(reason),
            if (exhausted)
              const _Message(
                'Choose a line that still has something to credit.',
              ),
            if (request.failure case final failure?)
              _Message(failure.message, error: true),
            ...inline,
          ],
        ),
      ),
    );
  }
}

/// The selected line's remaining quantity, value and VAT, or why they are
/// not shown yet.
class _Remaining extends StatelessWidget {
  const _Remaining({
    required this.history,
    required this.line,
    required this.remaining,
    required this.onRetry,
  });

  final HistoryReadiness history;
  final InvoiceLine? line;
  final LineRemaining? remaining;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (history == HistoryReadiness.failed) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const _Message(
            'The credit history could not be loaded, so the remaining '
            'values are unknown.',
            error: true,
          ),
          TextButton(onPressed: onRetry, child: const Text('Retry')),
        ],
      );
    }
    if (history != HistoryReadiness.ready) {
      return const Text('Loading the remaining values…');
    }
    final r = remaining;
    if (line == null || r == null) {
      return const _Message(
        'This line’s remaining values can’t be worked out here.',
        error: true,
      );
    }
    Widget row(String label, String value) => Semantics(
      container: true,
      label: '$label $value',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          children: [
            Expanded(child: Text(label)),
            Flexible(
              child: Text(
                value,
                textAlign: TextAlign.end,
                style: theme.textTheme.titleSmall,
              ),
            ),
          ],
        ),
      ),
    );
    return Card(
      margin: EdgeInsets.zero,
      color: theme.colorScheme.surface,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Remaining after pending and approved credits',
              style: theme.textTheme.labelLarge,
            ),
            const SizedBox(height: 6),
            row('Remaining quantity', r.quantityText),
            row('Remaining value', formatMoney(r.valueText)),
            row('Remaining VAT', formatMoney(r.vatText)),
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
              : theme.textTheme.bodySmall,
        ),
      ),
    );
  }
}

/// UX-011: the chosen line has nothing left to return or reprice.
class _FullyCredited extends StatelessWidget {
  const _FullyCredited();

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Semantics(
      container: true,
      liveRegion: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: colors.surfaceContainerHigh,
          borderRadius: AppRadii.fieldRadius,
        ),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              Icon(Icons.info_outline, color: colors.onSurface),
              const SizedBox(width: 12),
              const Expanded(
                child: Text(
                  'This line is fully credited. Nothing is left to return or '
                  'reprice.',
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
