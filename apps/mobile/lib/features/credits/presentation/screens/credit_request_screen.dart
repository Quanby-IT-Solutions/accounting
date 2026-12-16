import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/credit_memo_source.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/providers/credit_request_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/credit_invoice_picker.dart';
import 'package:mobile/features/credits/presentation/widgets/credit_memo_paper.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

const _ineligibleMessage =
    'This invoice is no longer eligible in your current company and branch. '
    'Select another invoice or refresh the list.';
const _offlineMessage =
    'Connect to the internet to create a credit memo. It is never queued '
    'offline.';

/// What the list says once a memo is posted, in the web's words.
String creditMemoPostedMessage(CreditMemo memo) =>
    'Credit memo ${memo.documentNo ?? memo.returnNo} was created and posted.';

/// New credit memo (RON-406, the web's credit memo editor): find the issued
/// invoice, fill in the credit, then create and post it in one step. Opened
/// from an invoice, that invoice is already picked.
class CreditRequestScreen extends ConsumerStatefulWidget {
  const CreditRequestScreen({super.key, this.invoiceId});

  final int? invoiceId;

  @override
  ConsumerState<CreditRequestScreen> createState() =>
      _CreditRequestScreenState();
}

class _CreditRequestScreenState extends ConsumerState<CreditRequestScreen> {
  late int? _invoiceId = widget.invoiceId;

  /// The number the picker showed, until the invoice itself is read.
  String? _pickedNo;

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.creditMemoRequest)) {
      return StateView(
        ViewState.denied,
        message: CreditRequestFailure.denied.message,
      );
    }
    // Another invoice is another credit memo: the form starts over.
    return _CreditMemoForm(
      key: ValueKey(_invoiceId),
      access: access,
      invoiceId: _invoiceId,
      pickedNo: _pickedNo,
      preselected: widget.invoiceId != null && widget.invoiceId == _invoiceId,
      onPicked: (id, number) => setState(() {
        _invoiceId = id;
        _pickedNo = number;
      }),
    );
  }
}

class _CreditMemoForm extends ConsumerStatefulWidget {
  const _CreditMemoForm({
    super.key,
    required this.access,
    required this.invoiceId,
    required this.pickedNo,
    required this.preselected,
    required this.onPicked,
  });

  final Access access;
  final int? invoiceId;
  final String? pickedNo;
  final bool preselected;
  final void Function(int id, String number) onPicked;

  @override
  ConsumerState<_CreditMemoForm> createState() => _CreditMemoFormState();
}

class _CreditMemoFormState extends ConsumerState<_CreditMemoForm> {
  final _quantity = TextEditingController(text: '1');
  final _amount = TextEditingController();
  final _reason = TextEditingController();
  // What a fully credited line shows instead of the typed quantity.
  final _none = TextEditingController(text: '0');

  /// Null until the user picks one: the invoice's first line.
  int? _lineId;
  CreditKind _kind = CreditKind.quantityReturn;
  // UX-011: the pre-filled quantity, 1 or what is left when less than 1.
  String _defaultQuantity = '1';
  ItemCondition _condition = ItemCondition.good;
  bool _restock = false;
  bool _showProblems = false;

  /// Until the user types one, the amount follows the most allowed.
  bool _amountTyped = false;

  /// The unanswered memo the fields show; each new one rebuilds the menus.
  Map<String, Object?>? _shown;
  int _version = 0;

  @override
  void initState() {
    super.initState();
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

  void _afterFrame(VoidCallback change) =>
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) change();
      });

  /// Shows what was sent and never answered, as it was sent.
  void _show(Map<String, Object?> sent) {
    String text(Object? value, int places, {bool trim = false}) {
      final scaled = scaledDecimal('$value', places);
      return scaled == null ? '' : unscaled(scaled, places, trim: trim);
    }

    setState(() {
      _shown = sent;
      _version++;
      _kind = CreditKind.values.firstWhere(
        (kind) => kind.wire == sent['memoKind'],
        orElse: () => _kind,
      );
      _lineId = sent['salesInvoiceLineId'] as int?;
      _condition = ItemCondition.values.firstWhere(
        (condition) => condition.wire == sent['itemCondition'],
        orElse: () => _condition,
      );
      _restock = sent['restock'] == true;
      _amountTyped = true;
    });
    if (_kind == CreditKind.quantityReturn) {
      _quantity.text = text(
        sent['quantityReturned'],
        quantityPlaces,
        trim: true,
      );
    }
    _amount.text = text(sent['returnAmount'], moneyPlaces);
    _reason.text = '${sent['returnReason'] ?? ''}';
  }

  void _reloadHistories() {
    final id = widget.invoiceId;
    if (id == null) return;
    ref
      ..invalidate(invoiceCreditMemosProvider(id))
      ..invalidate(invoiceRefundsProvider(id));
  }

  Future<void> _pick({required bool dirty}) async {
    if (dirty &&
        !await confirmDiscardChanges(context, formName: 'credit memo')) {
      return;
    }
    if (!mounted) return;
    final row = await pickCreditInvoice(context);
    if (row != null && mounted) widget.onPicked(row.id, row.number);
  }

  Future<void> _cancel() async {
    final router = GoRouter.of(context);
    if (!await Navigator.of(context).maybePop()) router.go('/credit-memos');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final id = widget.invoiceId;
    final request = id == null
        ? const CreditRequestState()
        : ref.watch(creditRequestProvider(id));
    final invoiceRead = id == null
        ? null
        : ref.watch(creditRequestSourceProvider(id));
    final memos = id == null
        ? const AsyncData(<CreditMemo>[])
        : ref.watch(invoiceCreditMemosProvider(id));
    final refunds = id == null
        ? const AsyncData(<CreditRefund>[])
        : ref.watch(invoiceRefundsProvider(id));
    if (id != null) {
      ref.listen(creditRequestProvider(id), (previous, next) {
        final memo = next.memo;
        if (next.phase != CreditRequestPhase.posted || memo == null) return;
        final messenger = ScaffoldMessenger.of(context);
        context.go('/credit-memos');
        messenger.showSnackBar(
          SnackBar(
            behavior: SnackBarBehavior.floating,
            content: Text(creditMemoPostedMessage(memo)),
          ),
        );
      });
      final pending = request.pending;
      if (pending != null && !identical(pending, _shown)) {
        _afterFrame(() => _show(pending));
      }
    }

    final refusedRead =
        isCreditRefusal(invoiceRead?.error) ||
        isCreditRefusal(memos.error) ||
        isCreditRefusal(refunds.error);
    final loaded = invoiceRead != null && !invoiceRead.hasError
        ? invoiceRead.value
        : null;
    final eligible = !refusedRead && loaded != null && canRequestCredit(loaded);
    final invoice = eligible ? loaded : null;
    final history = creditHistoryReadiness(memos, refunds);
    final ready = invoice != null && history == HistoryReadiness.ready;
    final saved = memos.value ?? const <CreditMemo>[];
    final lines = [
      for (final line in invoice?.lines ?? const <InvoiceLine>[])
        if (line.id != null) line,
    ];
    final line =
        lines.where((l) => l.id == _lineId).firstOrNull ?? lines.firstOrNull;
    final remaining = ready && line != null ? remainingFor(line, saved) : null;
    final draft = line == null || remaining == null
        ? null
        : CreditDraft(
            invoiceId: invoice!.id,
            line: line,
            remaining: remaining,
            kind: _kind,
            quantity: _quantity.text,
            amount: _amountTyped ? _amount.text : '',
            reason: _reason.text,
            condition: _condition,
            restock: _restock,
          );
    final locked = request.locked;
    final unknown = request.phase == CreditRequestPhase.unknown;
    final posted = request.phase == CreditRequestPhase.posted;
    final exhausted = !unknown && (remaining?.exhausted ?? false);
    final allExhausted =
        !unknown &&
        !posted &&
        ready &&
        lines.isNotEmpty &&
        lines.every((l) => remainingFor(l, saved)?.exhausted ?? false);

    if (remaining != null && !remaining.exhausted && !locked) {
      final one = scaledDecimal('1', quantityPlaces)!;
      final left = remaining.quantity;
      final next = left > BigInt.zero && left < one
          ? remaining.quantityText
          : '1';
      // Only a quantity nobody typed follows the line.
      if (next != _defaultQuantity && _quantity.text == _defaultQuantity) {
        _afterFrame(() {
          if (_quantity.text != _defaultQuantity) return;
          _defaultQuantity = next;
          _quantity.text = next;
        });
      }
    }
    final most = switch (draft?.hintCap) {
      final cap? when !exhausted => unscaled(cap, moneyPlaces),
      _ => '',
    };
    if (!_amountTyped && !locked && _amount.text != most) {
      _afterFrame(() {
        if (!_amountTyped) _amount.text = most;
      });
    }

    final dirty =
        !locked &&
        !posted &&
        (_quantity.text != _defaultQuantity ||
            (_amountTyped && _amount.text != most) ||
            _reason.text.isNotEmpty ||
            (line != null && line != lines.first) ||
            _kind != CreditKind.quantityReturn ||
            _condition != ItemCondition.good ||
            _restock);

    if (allExhausted && widget.preselected) {
      return AppEmptyState(
        kind: EmptyKind.noData,
        message: 'Nothing left to credit on this invoice.',
        actionLabel: 'Back to invoice',
        onAction: () => context.canPop()
            ? context.pop()
            : context.go('/credit-memos/invoices/$id'),
      );
    }

    final availability = actionAvailability(
      widget.access,
      Capability.creditMemoRequest,
      revalidation: ref.watch(resumeRevalidationProvider),
      history: id == null || refusedRead ? HistoryReadiness.ready : history,
    );
    final enabled = availability == ActionAvailability.enabled;
    final offline = ref.watch(serverUnreachableProvider);
    final open = invoice != null && !locked && !posted;
    final problems = _showProblems
        ? draft?.problems ?? const <CreditDraftProblem>[]
        : const <CreditDraftProblem>[];
    String? problem(CreditDraftProblem which) =>
        problems.contains(which) ? which.message : null;
    // Nothing is worked out from a quantity the line can't take (P6-N1).
    final amount = draft?.hintCap == null
        ? BigInt.zero
        : draft?.creditAmount ?? BigInt.zero;
    final fits =
        draft?.hintCap != null &&
        amount > BigInt.zero &&
        amount <= draft!.hintCap!;
    final unposted = saved
        .where((m) => !m.posted && m.status != CreditStatus.rejected)
        .length;

    void submit() {
      if (draft == null) return;
      if (draft.problems.isNotEmpty) {
        setState(() => _showProblems = true);
        return;
      }
      ref.read(creditRequestProvider(id!).notifier).submit(draft);
    }

    const gap = SizedBox(height: AppSpacing.s16);
    const small = SizedBox(height: AppSpacing.s8);
    return UnsavedChangesGuard(
      dirty: dirty,
      formName: 'credit memo',
      child: ActionFooterLayout(
        actions: [
          if (disabledReason(availability) case final reason?) ...[
            ReasonLine(reason),
            small,
          ] else if (offline) ...[
            const ReasonLine(_offlineMessage, icon: Icons.cloud_off_outlined),
            small,
          ],
          if (exhausted) ...[
            const ReasonLine(
              'Choose an item that still has something to credit.',
            ),
            small,
          ],
          ActionPair(
            primary: unknown
                // The same credit memo again, never a new one (P09).
                ? FilledButton(
                    style: primaryActionStyle(),
                    onPressed: enabled
                        ? () => ref
                              .read(creditRequestProvider(id!).notifier)
                              .retry()
                        : null,
                    child: const Text('Try again'),
                  )
                : FilledButton(
                    style: primaryActionStyle(),
                    onPressed:
                        enabled &&
                            open &&
                            !offline &&
                            !exhausted &&
                            draft != null
                        ? submit
                        : null,
                    child: Text(
                      request.sending
                          ? 'Posting…'
                          : 'Create & Post Credit Memo',
                      textAlign: TextAlign.center,
                    ),
                  ),
            other: OutlinedButton(
              style: outlinedActionStyle(),
              onPressed: request.sending ? null : _cancel,
              child: const Text('Cancel'),
            ),
          ),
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
                padding: const EdgeInsets.only(bottom: AppSpacing.s4),
                child: Semantics(
                  header: true,
                  child: Text(
                    'New credit memo',
                    style: AppTypography.subScreenTitle(theme),
                  ),
                ),
              ),
            ),
            Text(
              'Select the invoice, fill in the credit, then create and post '
              'it. The number is assigned automatically and the original '
              'invoice is not changed.',
              style: helper,
            ),
            gap,
            _InvoiceField(
              number: loaded?.number ?? widget.pickedNo,
              picked: id != null,
              onTap: locked || posted ? null : () => _pick(dirty: dirty),
            ),
            small,
            if (id == null)
              Text(
                'Select an invoice above to unlock these fields.',
                style: helper,
              )
            else if (refusedRead || (loaded != null && !eligible))
              const ErrorLine(_ineligibleMessage)
            else if (invoiceRead!.hasError)
              _FailedLoad(
                'The selected invoice could not be verified online. Credit '
                'details are hidden until a successful refresh.',
                retryLabel: 'Retry selected invoice',
                onRetry: () => ref.invalidate(creditRequestSourceProvider(id)),
              )
            else if (invoice == null)
              Text('Loading the invoice…', style: helper)
            else ...[
              if (allExhausted)
                const ReasonLine('Nothing left to credit on this invoice.'),
              if (lines.isEmpty)
                const ReasonLine(
                  'This invoice has no line that can be credited here.',
                ),
              if (unposted > 0 && !locked)
                ReasonLine(
                  '${unposted == 1 ? '1 earlier credit memo on this invoice is '
                            'not posted yet' : '$unposted earlier credit memos '
                            'on this invoice are not posted yet'} and already '
                  'reserves part of its value. Open it from the register to '
                  'post or reject it.',
                ),
            ],
            gap,
            Material(
              color: AppSurfaces.cardFill(theme.colorScheme),
              shape: AppSurfaces.cardShape(theme.colorScheme),
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.s16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    DropdownButtonFormField<CreditKind>(
                      key: ValueKey('kind-$_version'),
                      initialValue: _kind,
                      isExpanded: true,
                      itemHeight: null,
                      decoration: const InputDecoration(
                        labelText: 'Credit memo type',
                      ),
                      items: [
                        for (final kind in CreditKind.values)
                          DropdownMenuItem(
                            value: kind,
                            child: Text(
                              kind.label,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                      ],
                      onChanged: !open
                          ? null
                          : (kind) => setState(() {
                              _kind = kind ?? _kind;
                              _amountTyped = false;
                              _restock = false;
                            }),
                    ),
                    gap,
                    DropdownButtonFormField<int>(
                      key: ValueKey('item-$_version-${lines.length}'),
                      initialValue: line?.id,
                      isExpanded: true,
                      itemHeight: null,
                      decoration: const InputDecoration(labelText: 'Item'),
                      hint: const Text(
                        'Select an invoice first',
                        overflow: TextOverflow.ellipsis,
                      ),
                      items: [
                        for (final l in lines)
                          DropdownMenuItem(
                            value: l.id,
                            child: Text(
                              '${l.lineNo}. ${l.description}',
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                      ],
                      onChanged: !open
                          ? null
                          : (lineId) => setState(() {
                              _lineId = lineId;
                              _quantity.text = _defaultQuantity = '1';
                              _amountTyped = false;
                              _restock = false;
                            }),
                    ),
                    if (line != null && !unknown) ...[
                      small,
                      _Remaining(
                        history: history,
                        remaining: remaining,
                        onRetry: _reloadHistories,
                      ),
                    ],
                    gap,
                    if (_kind == CreditKind.quantityReturn) ...[
                      TextField(
                        controller: exhausted ? _none : _quantity,
                        enabled: open && !exhausted,
                        keyboardType: const TextInputType.numberWithOptions(
                          decimal: true,
                        ),
                        onChanged: (_) => _amountTyped = false,
                        decoration: InputDecoration(
                          labelText: 'Quantity returned',
                          errorText: problem(CreditDraftProblem.quantity),
                          errorMaxLines: 3,
                        ),
                      ),
                      gap,
                      DropdownButtonFormField<ItemCondition>(
                        key: ValueKey('condition-$_version'),
                        initialValue: _condition,
                        isExpanded: true,
                        decoration: const InputDecoration(
                          labelText: 'Item condition',
                        ),
                        items: [
                          for (final condition in ItemCondition.values)
                            DropdownMenuItem(
                              value: condition,
                              child: Text(condition.label),
                            ),
                        ],
                        onChanged: !open
                            ? null
                            : (condition) => setState(
                                () => _condition = condition ?? _condition,
                              ),
                      ),
                      small,
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text('Restore returned goods to stock'),
                        subtitle: const Text(
                          'Needs the original inventory movement and cost. '
                          'Leave off to credit the amount only.',
                        ),
                        value: _restock,
                        onChanged: !open
                            ? null
                            : (value) => setState(() => _restock = value),
                      ),
                      small,
                    ] else ...[
                      Text(
                        'Returned quantity is zero. This amount reduction '
                        'does not restore stock.',
                        style: helper,
                      ),
                      gap,
                    ],
                    TextField(
                      controller: _amount,
                      enabled: open && !exhausted,
                      keyboardType: const TextInputType.numberWithOptions(
                        decimal: true,
                      ),
                      onChanged: (_) => _amountTyped = true,
                      decoration: InputDecoration(
                        labelText: 'Credit amount (including any VAT)',
                        // P6-N1: no VAT figure for an amount the line can't
                        // take.
                        helperText: remaining != null && fits
                            ? 'VAT in this credit: '
                                  '${formatMoney(unscaled(remaining.vatFor(amount), moneyPlaces))}. '
                                  'The final VAT comes from the original '
                                  'invoice when posted.'
                            : null,
                        helperMaxLines: 4,
                        errorText: problem(CreditDraftProblem.amount),
                        errorMaxLines: 3,
                      ),
                    ),
                    gap,
                    TextField(
                      controller: _reason,
                      enabled: open,
                      maxLines: 2,
                      decoration: InputDecoration(
                        labelText: 'Reason',
                        hintText: 'Why this credit is given',
                        errorText: problem(CreditDraftProblem.reason),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            small,
            Text(
              'Do not use a credit memo for withholding tax (CWT) corrections '
              'only. They must not reduce sales or output VAT.',
              style: helper,
            ),
            if (unknown) ...[
              gap,
              UnknownOutcomeCard(request.error ?? creditUnknownMessage),
            ] else if (request.error case final error?) ...[
              gap,
              ErrorLine(error),
            ],
            // Large text or a short screen: the actions end the form, and the
            // preview follows them.
            ...inline,
            if (invoice != null) ...[
              gap,
              const AppGroupLabel('Credit memo preview'),
              _Preview(
                invoice: invoice,
                line: line,
                kind: _kind,
                reason: _reason.text,
                quantity: _quantity.text,
                amount: amount,
                vat: remaining?.vatFor(amount) ?? BigInt.zero,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// The memo as it will print, from what is typed so far. The issued PDF
/// always comes from the server.
class _Preview extends ConsumerWidget {
  const _Preview({
    required this.invoice,
    required this.line,
    required this.kind,
    required this.reason,
    required this.quantity,
    required this.amount,
    required this.vat,
  });

  final InvoiceDetail invoice;
  final InvoiceLine? line;
  final CreditKind kind;
  final String reason;
  final String quantity;
  final BigInt amount;
  final BigInt vat;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final source = ref.watch(creditMemoSourceProvider(invoice.id));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (source.hasError) ...[
          _FailedLoad(
            'The buyer and seller details could not be loaded.',
            retryLabel: 'Try again',
            onRetry: () => ref.invalidate(creditMemoSourceProvider(invoice.id)),
          ),
          const SizedBox(height: AppSpacing.s8),
        ],
        CreditMemoPaper(
          CreditMemoPreviewData(
            source: source.hasError ? null : source.value,
            line: line,
            invoiceNo: invoice.number,
            invoiceDate: invoice.date?.toIso() ?? '',
            kind: kind,
            reason: reason,
            quantity: kind == CreditKind.priceReduction
                ? '0'
                : '${quantity.trim()} ${line?.unit ?? ''}'.trim(),
            amount: amount,
            vat: vat,
            issueDate: BusinessDate.todayInManila().toIso(),
          ),
        ),
      ],
    );
  }
}

/// The picked invoice, or the way to find one.
class _InvoiceField extends StatelessWidget {
  const _InvoiceField({
    required this.number,
    required this.picked,
    required this.onTap,
  });

  final String? number;
  final bool picked;

  /// Null while a memo is on its way or unconfirmed.
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final text = !picked
        ? 'Find an invoice'
        : number == null || number!.isEmpty
        ? 'Loading…'
        : number!;
    return Semantics(
      button: true,
      enabled: onTap != null,
      label: 'Original invoice, $text',
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        borderRadius: AppRadii.fieldRadius,
        onTap: onTap,
        child: InputDecorator(
          decoration: InputDecoration(
            labelText: 'Original invoice',
            floatingLabelBehavior: FloatingLabelBehavior.always,
            suffixIcon: const Icon(Icons.search),
            enabled: onTap != null,
          ),
          child: Text(
            text,
            style: picked ? null : TextStyle(color: colors.onSurfaceVariant),
          ),
        ),
      ),
    );
  }
}

/// A read that failed, with its retry under the words.
class _FailedLoad extends StatelessWidget {
  const _FailedLoad(
    this.message, {
    required this.retryLabel,
    required this.onRetry,
  });

  final String message;
  final String retryLabel;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    mainAxisSize: MainAxisSize.min,
    children: [
      ErrorLine(message),
      TextButton(onPressed: onRetry, child: Text(retryLabel)),
    ],
  );
}

/// What is left to credit on the chosen item, or why it is not shown yet.
class _Remaining extends StatelessWidget {
  const _Remaining({
    required this.history,
    required this.remaining,
    required this.onRetry,
  });

  final HistoryReadiness history;
  final LineRemaining? remaining;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    if (history == HistoryReadiness.failed) {
      return _FailedLoad(
        'This invoice’s credit history could not be loaded.',
        retryLabel: 'Refresh credit history',
        onRetry: onRetry,
      );
    }
    final helper = AppTypography.helper(Theme.of(context));
    if (history != HistoryReadiness.ready) {
      return Text('Loading the remaining values…', style: helper);
    }
    final left = remaining;
    if (left == null) {
      return const ErrorLine(
        'This line’s remaining values can’t be worked out here.',
      );
    }
    return Text(
      'Remaining quantity ${left.quantityText}; remaining credit '
      '${formatMoney(left.valueText)}.',
      style: helper,
    );
  }
}
