import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/branch_review.dart';
import 'package:mobile/features/admin/presentation/admin_widgets.dart';
import 'package:mobile/features/admin/presentation/onboarding_review_screens.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart'
    show ApplicantWriteFailure, applicantRecordContext, applicantWriteFailureOf;
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/setup/data/branch_requests.dart';
import 'package:mobile/features/setup/presentation/providers/branch_requests_provider.dart'
    show branchRequestSettleAfter;
import 'package:mobile/features/setup/presentation/widgets/branch_document_view.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

const _rowPadding = EdgeInsets.symmetric(
  horizontal: AppSpacing.s16,
  vertical: AppSpacing.s12,
);

StatusTone _tone(BranchRequest request) => switch (request.status) {
  BranchRequestStatus.submitted => StatusTone.outlined,
  BranchRequestStatus.changesRequested => StatusTone.accent,
  BranchRequestStatus.approved => StatusTone.info,
  BranchRequestStatus.cancelled => StatusTone.neutral,
};

String _title(BranchRequest request) => '${request.code} · ${request.name}';

/// The reviewer's screens. Any other account sees denied only, and the
/// server is still asked so that its refusal is audited (P15).
class _BranchReviewerGate extends StatelessWidget {
  const _BranchReviewerGate({required this.builder});

  final WidgetBuilder builder;

  @override
  Widget build(BuildContext context) =>
      ReviewerGate(denied: const _AskedAndDenied(), builder: builder);
}

class _AskedAndDenied extends ConsumerWidget {
  const _AskedAndDenied();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Whatever it answers, this account sees nothing of it.
    ref.watch(branchReviewProvider((page: 1, search: null)));
    return const StateView(ViewState.denied);
  }
}

/// RON-367: the branch requests, those waiting for a decision first, ten to
/// a page as the server pages them.
class BranchReviewScreen extends StatelessWidget {
  const BranchReviewScreen({super.key, required this.basePath});

  /// Where the applications are; these screens are under `branches`.
  final String basePath;

  @override
  Widget build(BuildContext context) =>
      _BranchReviewerGate(builder: (_) => _Queue(basePath: basePath));
}

class _Queue extends ConsumerStatefulWidget {
  const _Queue({required this.basePath});

  final String basePath;

  @override
  ConsumerState<_Queue> createState() => _QueueState();
}

class _QueueState extends ConsumerState<_Queue> {
  final _search = TextEditingController();
  BranchReviewQuery _query = (page: 1, search: null);

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _find(String text) {
    final search = text.trim();
    setState(() => _query = (page: 1, search: search.isEmpty ? null : search));
  }

  void _page(int page) =>
      setState(() => _query = (page: page, search: _query.search));

  @override
  Widget build(BuildContext context) {
    final provider = branchReviewProvider(_query);
    final queue = ref.watch(provider);
    final search = _query.search;
    return RefreshIndicator(
      onRefresh: () => ref.refresh(provider.future),
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Text(
            'Check the branch against its BIR documents, then approve it or '
            'ask for corrections.',
            style: AppTypography.helper(Theme.of(context)),
          ),
          const SizedBox(height: AppSpacing.s12),
          ListSearchField(
            controller: _search,
            labelText: 'Search branch requests',
            hintText: 'Company or branch',
            maxLength: 120,
            onSubmitted: _find,
            onCleared: () => _find(''),
          ),
          const SizedBox(height: AppSpacing.s16),
          ...queue.when(
            skipLoadingOnRefresh: false,
            loading: () => [const StateView(ViewState.loading)],
            error: (error, _) => [
              StateView(
                viewStateForError(error),
                onRetry: () => ref.invalidate(provider),
              ),
            ],
            data: (data) => [
              if (data.items.isEmpty)
                AppEmptyState(
                  kind: EmptyKind.noData,
                  message: search == null
                      ? 'No branch requests yet.'
                      : 'Nothing matches “$search”.',
                )
              else
                GroupedListCard(
                  children: [
                    for (final request in data.items)
                      EntityRowTile(
                        icon: Icons.storefront_outlined,
                        title: _title(request),
                        subtitle: request.companyName,
                        status: branchReviewStatus(request),
                        statusTone: _tone(request),
                        onTap: () => context.go(
                          '${widget.basePath}/branches/'
                          '${Uri.encodeComponent(request.id)}',
                        ),
                      ),
                  ],
                ),
              if (_query.page > 1 || data.total > branchReviewPageSize)
                _Pager(
                  page: _query.page,
                  pages: (data.total / branchReviewPageSize).ceil(),
                  onPage: _page,
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Pager extends StatelessWidget {
  const _Pager({required this.page, required this.pages, required this.onPage});

  final int page;
  final int pages;
  final ValueChanged<int> onPage;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: AppSpacing.s16),
    child: Wrap(
      spacing: AppSpacing.s8,
      runSpacing: AppSpacing.s8,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        AdminAction(
          label: 'Previous page',
          icon: Icons.chevron_left,
          onPressed: page > 1 ? () => onPage(page - 1) : null,
        ),
        Text('Page $page of $pages'),
        AdminAction(
          label: 'Next page',
          icon: Icons.chevron_right,
          onPressed: page < pages ? () => onPage(page + 1) : null,
        ),
      ],
    ),
  );
}

/// One request: its details beside the current ones, its documents and the
/// decision.
class BranchRequestReviewScreen extends StatelessWidget {
  const BranchRequestReviewScreen({
    super.key,
    required this.requestId,
    required this.basePath,
  });

  final String requestId;
  final String basePath;

  @override
  Widget build(BuildContext context) => _BranchReviewerGate(
    builder: (_) => _Review(requestId: requestId, basePath: basePath),
  );
}

class _Review extends ConsumerStatefulWidget {
  const _Review({required this.requestId, required this.basePath});

  final String requestId;
  final String basePath;

  @override
  ConsumerState<_Review> createState() => _ReviewState();
}

class _ReviewState extends ConsumerState<_Review> {
  /// The decision whose answer was lost, until the list settles it.
  OperationRecord? _unknown;
  bool _busy = false;
  String? _notice;
  bool _failed = false;

  OperationRecordStore get _store => ref.read(operationRecordStoreProvider);

  /// A reviewer may have no workspace, so the records belong to the account.
  CacheContext get _context =>
      applicantRecordContext(ref.read(currentUserProvider)?.id ?? '');

  @override
  void initState() {
    super.initState();
    // Every fresh read settles a decision whose answer was lost (P08).
    ref.listenManual(branchReviewRequestProvider(widget.requestId), (_, next) {
      if (next case AsyncData(:final value) when !next.isLoading) {
        _reconcile(value);
      }
    }, fireImmediately: true);
  }

  void _reload() =>
      ref.invalidate(branchReviewRequestProvider(widget.requestId));

  static Map<String, Object?> _bodyOf(OperationRecord record) =>
      Map.from(OperationRecordStore.payloadOf(record)['body']! as Map);

  static String _doneMessage(Map<String, Object?> body, bool isNew) =>
      body['decision'] != 'approve'
      ? 'Corrections requested. The client will be emailed.'
      : isNew
      ? 'Branch approved and added. The client will be emailed to set up its '
            'invoice numbers.'
      : 'Change approved and applied. The client will be emailed.';

  Future<void> _reconcile(BranchRequest? request) async {
    if (_busy) return;
    final context = _context;
    final store = _store;
    final List<OperationRecord> open;
    try {
      open = await store.unresolved(
        context,
        WriteOperation.branchRequestDecide,
      );
    } on Object {
      return;
    }
    final record = open
        .where(
          (record) =>
              OperationRecordStore.payloadOf(record)['id'] == widget.requestId,
        )
        .firstOrNull;
    if (record == null || !mounted || _busy) return;
    final body = _bodyOf(record);
    final trace = traceOfDecision(request, body);
    final settled = switch (trace) {
      DecisionTrace.recorded => OperationState.confirmed,
      DecisionTrace.superseded => OperationState.refused,
      DecisionTrace.notRecorded =>
        DateTime.now().difference(record.lastAttemptAt ?? record.createdAt) <
                branchRequestSettleAfter
            ? null
            : OperationState.refused,
    };
    if (settled != null) {
      await store
          .settle(context, record.operationUuid, settled)
          .catchError((_) {});
    }
    if (!mounted || _busy) return;
    setState(() {
      _unknown = settled == null ? record : null;
      if (settled == null) return;
      _failed = settled != OperationState.confirmed;
      _notice = switch (trace) {
        DecisionTrace.recorded => _doneMessage(body, request!.isNew),
        DecisionTrace.superseded =>
          'Your last decision was not recorded: the request changed first. It '
              'is shown as it is now.',
        DecisionTrace.notRecorded =>
          'Your last decision was not recorded. Decide again.',
      };
    });
    if (trace == DecisionTrace.recorded) ref.invalidate(branchReviewProvider);
  }

  /// Saves the decision on the phone first, then sends it with its UUID.
  Future<void> _decide(
    BranchRequest request,
    Map<String, Object?> decision,
  ) async {
    if (_busy || _unknown != null) return;
    setState(() {
      _busy = true;
      _notice = null;
    });
    final OperationRecord record;
    try {
      record = await _store.begin(
        _context,
        operation: WriteOperation.branchRequestDecide,
        payload: {
          'id': request.id,
          'body': {'version': request.version, ...decision},
        },
      );
    } on Object {
      // Not saved, so not sent (P09).
      if (mounted) _end(branchDecisionRefusal(null), failed: true);
      return;
    }
    if (mounted) await _send(record, request.isNew);
  }

  void _end(String? notice, {required bool failed, OperationRecord? unknown}) =>
      setState(() {
        _busy = false;
        _notice = notice;
        _failed = failed;
        _unknown = unknown;
      });

  Future<void> _send(
    OperationRecord record,
    bool isNew, {
    bool again = false,
  }) async {
    final context = _context;
    final store = _store;
    final repository = ref.read(branchRequestsRepositoryProvider);
    final body = _bodyOf(record);
    final uuid = record.operationUuid;
    setState(() => _busy = true);
    var settled = OperationState.confirmed;
    String notice = _doneMessage(body, isNew);
    try {
      await store.markAttempt(context, uuid).catchError((_) {});
      await sendWrite(
        WriteOperation.branchRequestDecide,
        (options) => repository.decide(widget.requestId, body, options),
        key: uuid,
      );
    } on Object catch (error) {
      final failure = applicantWriteFailureOf(error);
      settled =
          failure == ApplicantWriteFailure.unknown ||
              // Sent again, a 409 may mean the first one arrived after all.
              (again && failure == ApplicantWriteFailure.conflict)
          ? OperationState.unknown
          : OperationState.refused;
      notice = failure == ApplicantWriteFailure.notSent
          ? 'Not sent: access is being checked again. Try again in a moment.'
          : branchDecisionRefusal(
              error is DioException ? error.response?.statusCode : null,
            );
    }
    await store.settle(context, uuid, settled).catchError((_) {});
    if (!mounted) return;
    final unknown = settled == OperationState.unknown;
    _end(
      unknown ? null : notice,
      failed: settled != OperationState.confirmed,
      unknown: unknown ? record : null,
    );
    // Read again in every case: after a lost answer this settles it.
    ref.invalidate(branchReviewProvider);
    _reload();
  }

  Future<void> _approve(BranchRequest request) async {
    final confirmed = await confirmAdminAction(
      context,
      title: 'Approve ${_title(request)}?',
      message: request.isNew
          ? 'This adds the branch to ${request.companyName}. It can issue '
                'invoices once the client sets its number ranges.'
          : 'This replaces the branch’s current details for '
                '${request.companyName}. Invoices already issued don’t change.',
      action: request.isNew ? 'Approve branch' : 'Approve change',
    );
    if (confirmed && mounted) await _decide(request, {'decision': 'approve'});
  }

  Future<void> _corrections(BranchRequest request) async {
    final decision = await Navigator.of(context).push<Map<String, Object?>>(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => _CorrectionsForm(request: request),
      ),
    );
    if (decision != null && mounted) await _decide(request, decision);
  }

  @override
  Widget build(BuildContext context) {
    final review = ref.watch(branchReviewRequestProvider(widget.requestId));
    final paused = adminPausedReason(ref);
    final notice = _notice;
    final unknown = _unknown;
    final request = review.value;
    final top = [
      if (notice != null) AdminNotice(notice, failed: _failed),
      if (unknown != null)
        _Unconfirmed(
          checking: _busy || review.isLoading,
          checked: !review.hasError,
          onCheck: _reload,
          onResend: paused == null && request != null
              ? () => _send(unknown, request.isNew, again: true)
              : null,
        ),
    ];
    if (request == null) {
      return ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.all(AppSpacing.s16),
        ),
        children: [
          ...top,
          if (review.hasError && !review.isLoading)
            StateView(viewStateForError(review.error), onRetry: _reload)
          else if (review.isLoading)
            const StateView(ViewState.loading)
          else
            const StateView(
              ViewState.empty,
              title: 'Request not found',
              message:
                  'It is no longer in the list. The client may have cancelled '
                  'it.',
            ),
        ],
      );
    }
    final locked =
        _busy || unknown != null || paused != null || review.isLoading;
    return SectionedFormLayout(
      banner: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [...top, _Heading(request)],
      ),
      sections: [
        if (request.status == BranchRequestStatus.submitted &&
            request.updated != null)
          _Resubmitted(request.updated!),
        if (request.corrections.isNotEmpty || request.reviewNote != null)
          _Told(request),
        _Details(request),
        _Documents(
          request: request,
          path:
              '${widget.basePath}/branches/${Uri.encodeComponent(request.id)}',
        ),
      ],
      footer: request.status == BranchRequestStatus.submitted
          ? StickyFormFooter(
              status: paused,
              busy: _busy,
              primaryLabel: request.isNew ? 'Approve branch' : 'Approve change',
              onPrimary: locked ? null : () => _approve(request),
              secondaryLabel: 'Request corrections',
              onSecondary: locked ? null : () => _corrections(request),
            )
          : null,
    );
  }
}

/// A decision whose answer was lost: neutral, never red.
class _Unconfirmed extends StatelessWidget {
  const _Unconfirmed({
    required this.checking,
    required this.checked,
    required this.onCheck,
    required this.onResend,
  });

  final bool checking;

  /// The last read succeeded: the request shows no such decision.
  final bool checked;
  final VoidCallback onCheck;
  final VoidCallback? onResend;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpacing.s16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        OfflineNote(
          checking
              ? 'Checking the request…'
              : checked
              ? 'The request is still waiting. Try again sends the same '
                    'decision.'
              : 'The request could not be checked. Check again when you’re '
                    'online.',
          title: 'We couldn’t confirm your decision',
          icon: Icons.help_outline,
          live: true,
        ),
        const SizedBox(height: AppSpacing.s8),
        Wrap(
          spacing: AppSpacing.s8,
          runSpacing: AppSpacing.s8,
          children: [
            AdminAction(
              label: 'Check again',
              icon: Icons.refresh,
              onPressed: checking ? null : onCheck,
            ),
            if (checked && !checking)
              FilledButton(onPressed: onResend, child: const Text('Try again')),
          ],
        ),
      ],
    ),
  );
}

class _Heading extends StatelessWidget {
  const _Heading(this.request);

  final BranchRequest request;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final at = request.submittedAt;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Semantics(
          header: true,
          child: Text(
            _title(request),
            style: AppTypography.sectionTitle(theme),
          ),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          '${request.isNew ? 'New branch' : 'Change to an approved branch'} '
          'of ${request.companyName}',
        ),
        const SizedBox(height: AppSpacing.s8),
        StatusPill(branchReviewStatus(request), tone: _tone(request)),
        const SizedBox(height: AppSpacing.s8),
        Text(
          'Sent by ${request.requestedByName} (${request.requestedByEmail})'
          '${at == null ? '' : ', ${formatManilaInstant(at)} (Manila)'}',
          style: AppTypography.helper(theme),
        ),
      ],
    );
  }
}

class _Resubmitted extends StatelessWidget {
  const _Resubmitted(this.updated);

  final List<String> updated;

  @override
  Widget build(BuildContext context) => OfflineNote(
    updated.isEmpty
        ? 'No details or files were changed.'
        : 'Updated: ${updated.map(branchItemLabel).join(', ')}.',
    title: 'The client sent this again after your corrections',
  );
}

/// The last corrections, with those the client left as they were.
class _Told extends StatelessWidget {
  const _Told(this.request);

  final BranchRequest request;

  @override
  Widget build(BuildContext context) {
    final updated = request.updated;
    final note = request.reviewNote;
    return GroupedListCard(
      title: 'What you told the client',
      children: [
        for (final (:item, :remark) in request.corrections)
          Padding(
            padding: _rowPadding,
            child: Text(
              [
                branchItemLabel(item),
                if (remark != null && remark.isNotEmpty) ': $remark',
                if (updated != null && !updated.contains(item))
                  ' (not changed)',
              ].join(),
            ),
          ),
        if (note != null) Padding(padding: _rowPadding, child: Text(note)),
      ],
    );
  }
}

class _Details extends StatelessWidget {
  const _Details(this.request);

  final BranchRequest request;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final current = request.current;
    return GroupedListCard(
      title: 'Registered details',
      children: [
        for (final MapEntry(key: detail, :value) in request.details.entries)
          Padding(
            padding: _rowPadding,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                FactRow(detail.label, value, joined: true),
                if (current != null && (current[detail] ?? '') != value) ...[
                  const SizedBox(height: AppSpacing.s4),
                  Text(
                    'Now: ${(current[detail] ?? '').isEmpty ? 'blank' : current[detail]}',
                    style: AppTypography.helper(theme),
                  ),
                ],
              ],
            ),
          ),
      ],
    );
  }
}

class _Documents extends StatelessWidget {
  const _Documents({required this.request, required this.path});

  final BranchRequest request;
  final String path;

  @override
  Widget build(BuildContext context) => GroupedListCard(
    title: 'Documents',
    children: [
      for (final kind in BranchDocumentKind.values)
        if (request.documentOf(kind) case final document?)
          ListTile(
            leading: const AppAvatar(icon: Icons.description_outlined),
            title: Text(kind.label),
            subtitle: Text(document.name),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.go(
              '$path/documents/${Uri.encodeComponent(document.id)}',
            ),
          )
        else
          ListTile(
            title: Text(kind.label),
            subtitle: const Text('Not provided (optional)'),
          ),
    ],
  );
}

/// What the client has to correct: each item with an optional remark, and a
/// note. Returns the decision, or null when left.
class _CorrectionsForm extends StatefulWidget {
  const _CorrectionsForm({required this.request});

  final BranchRequest request;

  @override
  State<_CorrectionsForm> createState() => _CorrectionsFormState();
}

class _CorrectionsFormState extends State<_CorrectionsForm> {
  final _remarks = <String, TextEditingController>{};
  final _note = TextEditingController();

  @override
  void dispose() {
    for (final remark in _remarks.values) {
      remark.dispose();
    }
    _note.dispose();
    super.dispose();
  }

  bool get _ready => _remarks.isNotEmpty || _note.text.trim().isNotEmpty;

  void _toggle(String item, bool? on) => setState(() {
    if (on == true) {
      _remarks[item] = TextEditingController();
    } else {
      final removed = _remarks.remove(item);
      // After the frame that takes its field away.
      WidgetsBinding.instance.addPostFrameCallback((_) => removed?.dispose());
    }
  });

  void _send() {
    final note = _note.text.trim();
    final corrections = <BranchCorrection>[
      for (final MapEntry(key: item, value: field) in _remarks.entries)
        (
          item: item,
          remark: field.text.trim().isEmpty ? null : field.text.trim(),
        ),
    ];
    Navigator.pop(context, <String, Object?>{
      'decision': 'request_changes',
      if (note.isNotEmpty) 'note': note,
      if (corrections.isNotEmpty) 'corrections': correctionsJson(corrections),
    });
  }

  Widget _item(String item, String? value) {
    final remark = _remarks[item];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          title: Text(branchItemLabel(item)),
          subtitle: value == null ? null : Text(value),
          value: remark != null,
          onChanged: (on) => _toggle(item, on),
        ),
        if (remark != null)
          TextField(
            key: ValueKey('remark-$item'),
            controller: remark,
            minLines: 1,
            maxLines: 4,
            inputFormatters: [LengthLimitingTextInputFormatter(300)],
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(
              labelText: 'Remark on ${branchItemLabel(item)}',
              helperText: 'Optional',
            ),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final request = widget.request;
    return Scaffold(
      appBar: AppBar(title: const Text('Request corrections')),
      body: SafeArea(
        child: SectionedFormLayout(
          banner: Text(
            'Choose what the client needs to correct. They will be emailed.',
            style: AppTypography.helper(Theme.of(context)),
          ),
          sections: [
            FormSection(
              title: 'Registered details',
              children: [
                for (final detail in BranchDetail.values)
                  // An approved branch keeps its code.
                  if (request.isNew || detail != BranchDetail.code)
                    _item(detail.name, request.details[detail]),
              ],
            ),
            FormSection(
              title: 'Documents',
              children: [
                for (final kind in BranchDocumentKind.values)
                  _item(
                    kind.wire,
                    request.documentOf(kind)?.name ?? 'Not provided (optional)',
                  ),
              ],
            ),
            FormSection(
              title: 'Note to the client',
              children: [
                TextField(
                  key: const ValueKey('corrections-note'),
                  controller: _note,
                  minLines: 3,
                  maxLines: 8,
                  maxLength: 1000,
                  textCapitalization: TextCapitalization.sentences,
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(
                    labelText: 'Note',
                    helperText: 'Optional when you chose something above',
                    helperMaxLines: 2,
                  ),
                ),
              ],
            ),
          ],
          footer: StickyFormFooter(
            primaryLabel: 'Send to the client',
            onPrimary: _ready ? _send : null,
          ),
        ),
      ),
    );
  }
}

/// One document of a request, for the reviewer.
class BranchReviewDocumentScreen extends StatelessWidget {
  const BranchReviewDocumentScreen({
    super.key,
    required this.requestId,
    required this.documentId,
  });

  final String requestId;
  final String documentId;

  @override
  Widget build(BuildContext context) => _BranchReviewerGate(
    builder: (_) => Consumer(
      builder: (context, ref, _) {
        final request = ref.watch(branchReviewRequestProvider(requestId));
        if (request.hasError && !request.hasValue) {
          return StateView(
            viewStateForError(request.error),
            onRetry: () =>
                ref.invalidate(branchReviewRequestProvider(requestId)),
          );
        }
        if (!request.hasValue) return const StateView(ViewState.loading);
        return BranchDocumentView(
          requestId: requestId,
          document: request.value?.documents
              .where((document) => document.id == documentId)
              .firstOrNull,
          reviewer: true,
        );
      },
    ),
  );
}
