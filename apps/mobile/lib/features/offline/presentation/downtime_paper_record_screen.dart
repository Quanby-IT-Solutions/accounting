import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/data/downtime_paper_record.dart';
import 'package:mobile/features/offline/presentation/downtime_report_screen.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'downtime_paper_record_screen.g.dart';

/// The paper register form (More → Downtime Report → Record paper invoice).
const downtimePaperRecordPath = '$downtimeReportPath/record';

/// Where a paper record is (P08).
enum PaperRecordPhase { editing, sending, recorded, unknown, refused }

/// Why a record was refused, by status only (never server text).
enum PaperRecordFailure {
  denied(
    'Your account can’t record paper invoices in this workspace. Nothing '
    'was recorded.',
  ),
  conflict(
    'This booklet serial is already recorded with different facts, or has a '
    'legacy manual invoice. The saved evidence was not changed; check it in '
    'the downtime report.',
  ),
  invalid(
    'The server refused these facts. Check the serial, the printed date or '
    'time and the amounts.',
  ),
  paused('Checking your session and workspace. Try again when it finishes.'),
  notSaved(
    'The record could not be saved on this phone, so it was not sent. Try '
    'again.',
  );

  const PaperRecordFailure(this.message);
  final String message;
}

const paperUnknownMessage =
    'No answer from the server, so this paper invoice may or may not be '
    'recorded. Try again sends the same facts, which the server records once.';

class PaperRecordState {
  const PaperRecordState({
    this.phase = PaperRecordPhase.editing,
    this.result,
    this.failure,
  });

  final PaperRecordPhase phase;
  final PaperRecordResult? result;
  final PaperRecordFailure? failure;

  /// Fixed while a record is on its way or its outcome is unknown: changed
  /// facts would be a new intent (P09).
  bool get locked =>
      phase == PaperRecordPhase.sending || phase == PaperRecordPhase.unknown;
}

/// Sends one paper record (AC1, AC3): the `operation_record` (UUID and the
/// exact payload) is saved first, then the write is sent with that UUID as
/// `Idempotency-Key`. Starts over for every workspace (P03).
@riverpod
class DowntimePaperRecordSend extends _$DowntimePaperRecordSend {
  OperationRecord? _operation;
  CacheContext? _context;

  @override
  PaperRecordState build() {
    ref.watch(currentWorkspaceProvider);
    _operation = null;
    _context = null;
    return const PaperRecordState();
  }

  /// Saves and sends [payload]. A tap while one is on its way, or while the
  /// last outcome is unknown, does nothing.
  Future<void> submit(Map<String, Object?> payload) async {
    if (state.locked) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    state = const PaperRecordState(phase: PaperRecordPhase.sending);
    final context = CacheContext.of(workspace);
    final uuid = newIdempotencyKey();
    final OperationRecord operation;
    try {
      operation = await ref
          .read(operationRecordStoreProvider)
          .begin(
            context,
            operation: WriteOperation.downtimePaperRecord,
            payload: payload,
            operationUuid: uuid,
          );
    } catch (_) {
      if (!ref.mounted) return;
      state = const PaperRecordState(
        phase: PaperRecordPhase.refused,
        failure: PaperRecordFailure.notSaved,
      );
      return;
    }
    if (!ref.mounted) return;
    _operation = operation;
    _context = context;
    await _dispatch();
  }

  /// After an unknown outcome: the same UUID and stored payload again. Only
  /// the user's tap does this.
  Future<void> retry() async {
    if (state.phase != PaperRecordPhase.unknown || _operation == null) return;
    state = const PaperRecordState(phase: PaperRecordPhase.sending);
    await _dispatch();
  }

  /// Back to editing after a refusal (the entered facts are kept).
  void edit() {
    if (state.phase == PaperRecordPhase.refused) {
      state = const PaperRecordState();
    }
  }

  Future<void> _dispatch() async {
    final operation = _operation!, context = _context!;
    final records = ref.read(operationRecordStoreProvider);
    final uuid = operation.operationUuid;

    Future<void> refused(PaperRecordFailure failure) async {
      await records.settle(context, uuid, OperationState.refused);
      if (!ref.mounted) return;
      _operation = null;
      _context = null;
      state = PaperRecordState(
        phase: PaperRecordPhase.refused,
        failure: failure,
      );
    }

    Future<void> unknown() async {
      await records.settle(context, uuid, OperationState.unknown);
      if (!ref.mounted) return;
      state = const PaperRecordState(phase: PaperRecordPhase.unknown);
    }

    try {
      await records.markAttempt(context, uuid);
      final result = await ref
          .read(downtimePaperRecordRepositoryProvider)
          .record(OperationRecordStore.payloadOf(operation), uuid);
      await records.settle(
        context,
        uuid,
        OperationState.confirmed,
        serverRecordId: '${result.id}',
      );
      if (!ref.mounted) return;
      _operation = null;
      _context = null;
      ref.invalidate(downtimeReportProvider);
      state = PaperRecordState(
        phase: PaperRecordPhase.recorded,
        result: result,
      );
    } on DioException catch (error) {
      if (error.error is WritesPaused) {
        return refused(PaperRecordFailure.paused);
      }
      final status = error.response?.statusCode;
      if (status == 403) return refused(PaperRecordFailure.denied);
      // The key's payload never changes, so a 409 is the server's register:
      // the serial is kept with other facts, or has a legacy invoice (AC3).
      if (status == 409) return refused(PaperRecordFailure.conflict);
      if (status != null &&
          status >= 400 &&
          status < 500 &&
          !const {408, 429}.contains(status)) {
        return refused(PaperRecordFailure.invalid);
      }
      return unknown();
    } on MalformedPaperRecord {
      return unknown();
    }
  }
}

/// The clock used only to refuse a future date (tests move it).
@riverpod
DateTime Function() paperRecordClock(Ref ref) => DateTime.now;

class DowntimePaperRecordScreen extends ConsumerStatefulWidget {
  const DowntimePaperRecordScreen({super.key});

  @override
  ConsumerState<DowntimePaperRecordScreen> createState() =>
      _DowntimePaperRecordScreenState();
}

class _DowntimePaperRecordScreenState
    extends ConsumerState<DowntimePaperRecordScreen> {
  final _serial = TextEditingController();
  final _time = TextEditingController();
  final _device = TextEditingController();
  final _customer = TextEditingController();
  final _tin = TextEditingController();
  final _details = TextEditingController();
  final _vatable = TextEditingController();
  final _vat = TextEditingController();
  final _exempt = TextEditingController();
  final _zeroRated = TextEditingController();
  final _total = TextEditingController();
  final _scroll = ScrollController();
  BusinessDate? _date;
  List<PaperDraftProblem> _problems = const [];

  bool get _dirty =>
      _date != null ||
      [
        _serial,
        _time,
        _device,
        _customer,
        _tin,
        _details,
        _vatable,
        _vat,
        _exempt,
        _zeroRated,
        _total,
      ].any((c) => c.text.isNotEmpty);

  /// The banner is at the top of the form.
  void _showBanner() {
    if (_scroll.hasClients) {
      _scroll.animateTo(
        0,
        duration: AppMotion.of(context, AppMotion.durationStandard),
        curve: AppMotion.enterCurve,
      );
    }
  }

  @override
  void dispose() {
    for (final c in [
      _serial,
      _time,
      _device,
      _customer,
      _tin,
      _details,
      _vatable,
      _vat,
      _exempt,
      _zeroRated,
      _total,
    ]) {
      c.dispose();
    }
    _scroll.dispose();
    super.dispose();
  }

  PaperRecordDraft get _draft => PaperRecordDraft(
    bookletSerial: _serial.text,
    date: _date,
    time: _time.text,
    deviceId: _device.text,
    customerName: _customer.text,
    customerTin: _tin.text,
    details: _details.text,
    vatable: _vatable.text,
    vat: _vat.text,
    exempt: _exempt.text,
    zeroRated: _zeroRated.text,
    total: _total.text,
  );

  Future<void> _pickDate() async {
    final now = ref.read(paperRecordClockProvider)();
    final today = BusinessDate.todayInManila(now);
    final picked = await showDatePicker(
      context: context,
      initialDate: (_date ?? today).toUtcMidnight(),
      firstDate: DateTime.utc(2000),
      lastDate: today.toUtcMidnight(),
      helpText: 'Date printed on the paper (Philippine date)',
    );
    if (picked != null && mounted) {
      setState(() => _date = BusinessDate.fromPicked(picked));
    }
  }

  Future<void> _save() async {
    final draft = _draft;
    final problems = draft.problems(ref.read(paperRecordClockProvider)());
    setState(() => _problems = problems);
    if (problems.isNotEmpty) return _showBanner();
    final when = draft.hasTime
        ? '${draft.date!.label}, ${_time.text.trim()} (Philippine time)'
        : '${draft.date!.label} (time unknown: kept date-only)';
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Record this paper invoice?'),
        content: Text(
          'Booklet serial ${draft.bookletSerial.trim()}\n'
          'Printed $when\n'
          'Total ${formatMoney(draft.totalLabel!)}\n\n'
          'This records report-only evidence. It creates no sale, VAT, '
          'payment, inventory movement or buyer link, and no electronic '
          'serial.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Record'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await ref
        .read(downtimePaperRecordSendProvider.notifier)
        .submit(draft.payload());
  }

  Widget _field(
    TextEditingController controller,
    String label, {
    bool amount = false,
    int? maxLength,
    int maxLines = 1,
    String? hint,
    String? helper,
  }) => TextField(
    controller: controller,
    enabled: !ref.watch(downtimePaperRecordSendProvider).locked,
    keyboardType: amount
        ? const TextInputType.numberWithOptions(decimal: true)
        : null,
    maxLength: maxLength,
    maxLines: maxLines,
    decoration: InputDecoration(
      labelText: label,
      hintText: hint,
      helperText: helper,
      helperMaxLines: 2,
    ),
    onChanged: (_) {
      ref.read(downtimePaperRecordSendProvider.notifier).edit();
      // Also so the discard guard sees the input (U2).
      setState(() => _problems = const []);
    },
  );

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    final availability = actionAvailability(
      access,
      Capability.downtimePaperRecord,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    if (availability == ActionAvailability.hidden) {
      return const StateView(
        ViewState.denied,
        message: 'Your account can’t record paper invoices here.',
      );
    }
    ref.listen(downtimePaperRecordSendProvider, (previous, next) {
      if (next.phase == PaperRecordPhase.refused) _showBanner();
    });
    final send = ref.watch(downtimePaperRecordSendProvider);
    final theme = Theme.of(context);
    final reason = disabledReason(availability);

    if (send.phase == PaperRecordPhase.recorded) {
      final result = send.result!;
      return ListView(
        padding: AppLayout.scrollPadding(context, const EdgeInsets.all(16)),
        children: [
          Semantics(
            liveRegion: true,
            child: Text(
              'Paper invoice recorded',
              style: theme.textTheme.headlineSmall,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Booklet serial ${result.bookletSerial}, total '
            '${formatMoney(result.total)}. It is report-only evidence: no '
            'sale, VAT, payment or buyer link was created.',
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: () => context.go(downtimeReportPath),
            child: const Text('Back to the downtime report'),
          ),
        ],
      );
    }

    final dateText = _date == null ? 'Not picked yet' : _date!.label;
    final error = _problems.isNotEmpty
        ? _problems.map((p) => p.message).join('\n')
        : send.phase == PaperRecordPhase.refused
        ? send.failure?.message
        : null;
    final sections = <Widget>[
      if (error != null) FormErrorBanner(message: error),
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            header: true,
            child: Text(
              'Record a paper invoice',
              style: theme.textTheme.titleLarge,
            ),
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(
            'Enter the facts printed on the paper original. This is evidence '
            'for the downtime report only: no sale, VAT, payment or '
            'electronic serial is created.',
            style: AppTypography.helper(theme),
          ),
        ],
      ),
      FormSection(
        title: 'Paper reference',
        children: [
          _field(_serial, 'Booklet serial', maxLength: 40),
          Semantics(
            container: true,
            button: true,
            label: 'Printed date, $dateText. Change',
            excludeSemantics: true,
            child: InkWell(
              onTap: send.locked ? null : _pickDate,
              child: InputDecorator(
                decoration: const InputDecoration(
                  labelText: 'Printed date (Philippine date)',
                  suffixIcon: Icon(Icons.event),
                ),
                child: Text(dateText),
              ),
            ),
          ),
          _field(
            _time,
            'Printed time',
            hint: 'HH:MM',
            helper: 'Leave blank if unknown: the record stays date-only.',
          ),
        ],
      ),
      FormSection(
        title: 'Amounts',
        children: [
          _field(_vatable, 'VATable amount', amount: true),
          _field(_vat, 'VAT', amount: true),
          _field(_exempt, 'VAT-exempt amount', amount: true),
          _field(_zeroRated, 'Zero-rated amount', amount: true),
          _field(
            _total,
            'Total (optional; must equal the four amounts)',
            amount: true,
          ),
        ],
      ),
      FormSection(
        title: 'Customer and details',
        children: [
          _field(_customer, 'Customer name (optional)', maxLength: 160),
          _field(_tin, 'Customer TIN (optional)', maxLength: 40),
          _field(_device, 'Device (optional)', maxLength: 64),
          _field(_details, 'Details (optional)', maxLength: 500, maxLines: 3),
        ],
      ),
    ];
    final actions = <Widget>[
      if (send.phase == PaperRecordPhase.unknown) ...[
        Semantics(
          liveRegion: true,
          child: Text(
            paperUnknownMessage,
            style: TextStyle(color: theme.colorScheme.error),
          ),
        ),
        const SizedBox(height: 8),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size(48, 52)),
          onPressed: availability == ActionAvailability.enabled
              ? () => ref.read(downtimePaperRecordSendProvider.notifier).retry()
              : null,
          child: const Text('Try again'),
        ),
      ] else ...[
        if (reason != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(reason),
          ),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size(48, 52)),
          onPressed:
              availability == ActionAvailability.enabled &&
                  send.phase != PaperRecordPhase.sending
              ? _save
              : null,
          child: Text(
            send.phase == PaperRecordPhase.sending
                ? 'Recording…'
                : 'Record paper invoice',
          ),
        ),
      ],
    ];
    return UnsavedChangesGuard(
      dirty: _dirty,
      formName: 'paper record',
      child: ActionFooterLayout(
        actions: actions,
        builder: (context, inline) => ListView(
          controller: _scroll,
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(16, 16, 16, 24),
          ),
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          children: [
            for (final (i, section) in sections.indexed) ...[
              if (i > 0) const SizedBox(height: AppSpacing.s16),
              section,
            ],
            ...inline,
          ],
        ),
      ),
    );
  }
}
