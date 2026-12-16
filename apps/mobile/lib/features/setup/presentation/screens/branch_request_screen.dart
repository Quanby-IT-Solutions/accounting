import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_document_picker.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart'
    show ApplicantWriteFailure, applicantWriteFailureOf;
import 'package:mobile/features/invoices/data/ocr_capture.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/setup/data/branch_requests.dart';
import 'package:mobile/features/setup/presentation/providers/branch_registry_provider.dart';
import 'package:mobile/features/setup/presentation/providers/branch_requests_provider.dart';
import 'package:mobile/features/setup/presentation/widgets/branch_document_view.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

const _branchesPath = '/more/branch-numbering';

/// What the form needs, read once when it opens so nothing changes under
/// what the user is typing (as on the web).
typedef _Opened = ({
  BranchRegistry registry,
  List<BranchRequest> open,
  EarlierSend earlier,
  Map<String, Object?>? earlierRequest,
});

/// RON-366: asks for a new branch, a change to [branchId], or edits the open
/// request [requestId]: a returned one is corrected and sent again, a waiting
/// one is changed and keeps its place in the queue (RON-410). The web's
/// `/settings/branches/request`, with the same `id` and `branch`.
class BranchRequestScreen extends ConsumerStatefulWidget {
  const BranchRequestScreen({super.key, this.requestId, this.branchId});

  final String? requestId;
  final int? branchId;

  @override
  ConsumerState<BranchRequestScreen> createState() =>
      _BranchRequestScreenState();
}

class _BranchRequestScreenState extends ConsumerState<BranchRequestScreen> {
  Future<_Opened>? _opening;
  Workspace? _workspace;

  /// The request moved on while it was edited: said on what is loaded next.
  bool _movedOn = false;

  Future<_Opened> _open(Workspace workspace) async {
    final repository = ref.read(branchRequestsRepositoryProvider);
    final records = ref.read(operationRecordStoreProvider);
    final registry = await ref.read(branchRegistryRepositoryProvider).load();
    final open = await repository.open();
    final earlier = await settleEarlierBranchRequests(
      records: records,
      context: branchRequestContext(workspace),
      open: open,
      registry: registry,
      now: DateTime.now(),
      id: widget.requestId,
      branchId: widget.branchId,
    );
    return (
      registry: registry,
      open: open,
      earlier: earlier.state,
      earlierRequest: earlier.request,
    );
  }

  void _reload() => setState(() => _opening = null);

  /// RON-410: loads the latest request after the server refused an old
  /// version. The old details could undo what changed, so they are not kept.
  void _reloadMovedOn() {
    ref.invalidate(branchRequestsProvider);
    ref.invalidate(branchRegistryProvider);
    setState(() {
      _movedOn = true;
      _opening = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.setupBranchManage)) {
      return const StateView(
        ViewState.denied,
        message: 'Only a company administrator can request a branch.',
      );
    }
    // Another workspace starts from nothing (P03).
    if (_workspace != workspace) {
      _workspace = workspace;
      _opening = null;
      _movedOn = false;
    }
    final opening = _opening ??= _open(workspace);
    return FutureBuilder<_Opened>(
      key: ObjectKey(opening),
      future: opening,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const StateView(ViewState.loading);
        }
        final opened = snapshot.data;
        return opened == null
            ? StateView(viewStateForError(snapshot.error), onRetry: _reload)
            : _form(workspace, opened);
      },
    );
  }

  Widget _form(Workspace workspace, _Opened opened) {
    final id = widget.requestId;
    final branchId = widget.branchId;
    final registry = opened.registry;
    final request = opened.open.where((r) => r.id == id).firstOrNull;
    final branch = registry.branches
        .where((b) => b.id == branchId && !b.isHeadOffice)
        .firstOrNull;
    final name = (opened.earlierRequest?['details'] as Map?)?['name'];
    final blocked = !registry.ready
        ? 'The server database needs an update before branches can be '
              'requested.'
        : !registry.approvalRequired
        ? 'Branches don’t need approval here. Add or edit the branch in '
              'Branch & Numbering.'
        : !registry.canWrite
        ? 'Only a company administrator can request a branch.'
        : id != null && request == null
        ? branchRequestClosedMessage
        : opened.earlier == EarlierSend.received && id == null
        ? 'Your last request for $name was received. Its status is in Branch '
              '& Numbering.'
        : opened.earlier == EarlierSend.waiting && id != null
        ? 'Your last changes to $name got no answer and may still be on their '
              'way. Check again in a few minutes before saving more.'
        : opened.earlier == EarlierSend.waiting
        ? 'Your last request for $name got no answer and may still be on its '
              'way. Check again in a few minutes before sending another.'
        : branchId != null && branch == null
        ? 'That branch was not found in this company.'
        : branchId != null && opened.open.any((r) => r.branchId == branchId)
        ? 'A change request for this branch is already open.'
        : null;
    if (blocked != null) {
      return _Blocked(
        blocked,
        onCheck: opened.earlier == EarlierSend.waiting ? _reload : null,
      );
    }
    return _RequestForm(
      workspace: workspace,
      request: request,
      branch: branch,
      notReceived: opened.earlier == EarlierSend.notReceived
          ? opened.earlierRequest
          : null,
      notice: _movedOn
          ? branchRequestMovedOnMessage
          : opened.earlier == EarlierSend.received
          ? 'Your last changes were saved.'
          : null,
      onMovedOn: _reloadMovedOn,
    );
  }
}

void _leave(BuildContext context) {
  final router = GoRouter.of(context);
  router.canPop() ? router.pop() : router.go(_branchesPath);
}

class _Blocked extends StatelessWidget {
  const _Blocked(this.message, {this.onCheck});

  final String message;
  final VoidCallback? onCheck;

  @override
  Widget build(BuildContext context) => ListView(
    padding: AppLayout.scrollPadding(
      context,
      const EdgeInsets.all(AppSpacing.s16),
    ),
    children: [
      OfflineNote(message, live: true),
      const SizedBox(height: AppSpacing.s16),
      if (onCheck != null) ...[
        FilledButton(
          style: FilledButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.control),
          ),
          onPressed: onCheck,
          child: const Text('Check again'),
        ),
        const SizedBox(height: AppSpacing.s8),
      ],
      OutlinedButton(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(AppSizes.control),
        ),
        onPressed: () => _leave(context),
        child: const Text('Back to branches'),
      ),
    ],
  );
}

/// One request being sent: its record was saved first, and a Try again
/// sends exactly the same body, files and UUID.
class _Sending {
  const _Sending(this.record, this.request, this.files);

  final OperationRecord record;
  final Map<String, Object?> request;
  final Map<BranchDocumentKind, PreparedApplicantDocument> files;
}

class _RequestForm extends ConsumerStatefulWidget {
  const _RequestForm({
    required this.workspace,
    required this.request,
    required this.branch,
    required this.notReceived,
    required this.notice,
    required this.onMovedOn,
  });

  final Workspace workspace;

  /// The open request being edited or corrected.
  final BranchRequest? request;

  /// The approved branch a change is for.
  final RegistryBranch? branch;

  /// An earlier send the server never received: its details are offered
  /// again. The documents were never kept on the phone.
  final Map<String, Object?>? notReceived;

  /// What happened to the request before this form opened.
  final String? notice;

  /// The edited version is no longer the server's.
  final VoidCallback onMovedOn;

  @override
  ConsumerState<_RequestForm> createState() => _RequestFormState();
}

class _RequestFormState extends ConsumerState<_RequestForm> {
  late final Map<BranchDetail, TextEditingController> _fields;
  final _scroll = ScrollController();
  final _files = <BranchDocumentKind, PreparedApplicantDocument>{};
  final _removed = <BranchDocumentKind>{};
  Map<String, String> _errors = const {};
  String? _error;

  bool _edited = false;
  bool _suffixTyped = false;
  bool _busy = false;
  bool _checking = false;
  bool _done = false;

  /// The send whose answer was lost, until it is settled.
  _Sending? _unknown;

  /// The re-read found no such request: Try again may send it.
  bool _canResend = false;

  /// RON-410: the request still waits for review.
  bool get _editing => widget.request?.status == BranchRequestStatus.submitted;

  bool get _locked => _busy || _checking || _done || _unknown != null;
  bool get _keepsCode =>
      widget.branch != null || widget.request?.isNew == false;

  @override
  void initState() {
    super.initState();
    final branch = widget.branch;
    final earlier = widget.notReceived?['details'];
    final start = <BranchDetail, String>{
      if (branch != null) ...{
        BranchDetail.code: branch.code,
        BranchDetail.tinBranchSuffix:
            (branch.tinBranchSuffix.isEmpty
                    ? branch.code
                    : branch.tinBranchSuffix)
                .padLeft(5, '0'),
        BranchDetail.name: branch.name,
        BranchDetail.address: branch.address,
      },
      ...?widget.request?.details,
      if (earlier is Map)
        for (final detail in BranchDetail.values)
          if (earlier[detail.name] is String)
            detail: earlier[detail.name] as String,
    };
    _suffixTyped = start[BranchDetail.tinBranchSuffix] != null;
    _fields = {
      for (final detail in BranchDetail.values)
        detail: TextEditingController(text: start[detail] ?? ''),
    };
  }

  @override
  void dispose() {
    for (final field in _fields.values) {
      field.dispose();
    }
    _scroll.dispose();
    super.dispose();
  }

  BranchRequestDocument? _saved(BranchDocumentKind kind) =>
      _removed.contains(kind) ? null : widget.request?.documentOf(kind);

  void _typed(BranchDetail detail) => setState(() {
    _edited = true;
    final code = _fields[BranchDetail.code]!.text;
    if (detail == BranchDetail.tinBranchSuffix) {
      _suffixTyped = true;
    } else if (detail == BranchDetail.code && !_suffixTyped) {
      // As on the web: the suffix starts as the branch code.
      _fields[BranchDetail.tinBranchSuffix]!.text =
          RegExp(r'^\d{3}$').hasMatch(code) ? '00$code' : '';
    }
    _errors = {..._errors}..remove(detail.name);
  });

  void _toTop() {
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  // ---- Documents ---------------------------------------------------------

  Future<void> _choose(BranchDocumentKind kind) async {
    if (_locked) return;
    final source = await showModalBottomSheet<int>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (context) => _SourceSheet(kind.label),
    );
    if (source == null || !mounted) return;
    final picker = ref.read(applicantDocumentPickerProvider);
    String problem;
    try {
      final picked = await switch (source) {
        0 => picker.takePhoto(),
        1 => picker.choosePhoto(),
        _ => picker.chooseFile(),
      };
      if (picked == null || !mounted) return;
      final document = prepareApplicantDocument(picked);
      setState(() {
        _edited = true;
        _files[kind] = document;
        _errors = {..._errors}..remove(kind.wire);
      });
      return;
    } on ApplicantDocumentProblem catch (error) {
      problem = error.message;
    } on OcrCaptureProblem catch (error) {
      problem = error.message;
    }
    if (mounted) setState(() => _errors = {..._errors, kind.wire: problem});
  }

  void _view(BranchRequest request, BranchRequestDocument document) =>
      Navigator.of(context).push<void>(
        MaterialPageRoute(
          builder: (_) => Scaffold(
            appBar: AppBar(title: const Text('Branch document')),
            body: SafeArea(
              child: BranchDocumentView(
                requestId: request.id,
                document: document,
                reviewer: false,
              ),
            ),
          ),
        ),
      );

  // ---- Sending -----------------------------------------------------------

  Future<void> _submit() async {
    if (_locked) return;
    FocusScope.of(context).unfocus();
    final details = {
      for (final MapEntry(:key, :value) in _fields.entries)
        key: value.text.trim(),
    };
    final problems = {
      ...branchDetailProblems(details),
      for (final kind in BranchDocumentKind.values)
        if (kind.required && _files[kind] == null && _saved(kind) == null)
          kind.wire: missingBranchCertificateMessage,
    };
    if (problems.isNotEmpty) {
      setState(() {
        _errors = problems;
        _error =
            '${_editing ? 'Not saved' : 'Not sent'}. Check: '
            '${problems.keys.map(branchItemLabel).join(', ')}.';
      });
      _toTop();
      return;
    }
    setState(() {
      _busy = true;
      _errors = const {};
      _error = null;
    });
    final files = {..._files};
    final request = <String, Object?>{
      'id': ?widget.request?.id,
      'version': ?widget.request?.version,
      'branchId': ?widget.branch?.id,
      'details': {
        for (final MapEntry(:key, :value) in details.entries) key.name: value,
      },
      'keep': [
        for (final kind in BranchDocumentKind.values)
          if (files[kind] == null && _saved(kind) != null) kind.wire,
      ],
    };
    final OperationRecord record;
    try {
      record = await ref
          .read(operationRecordStoreProvider)
          .begin(
            branchRequestContext(widget.workspace),
            operation: WriteOperation.branchRequestSubmit,
            // Facts about the files only; their bytes stay in memory.
            payload: {
              'request': request,
              'files': [
                for (final MapEntry(:key, :value) in files.entries)
                  {
                    'kind': key.wire,
                    'name': value.name,
                    'size': value.bytes.length,
                    'mimeType': value.type.mime,
                    'sha256': sha256.convert(value.bytes).toString(),
                  },
              ],
            },
          );
    } on Object {
      // Not saved, so not sent (P09).
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = branchRequestRefusal(null);
      });
      _toTop();
      return;
    }
    if (mounted) await _send(_Sending(record, request, files));
  }

  Future<void> _settle(_Sending sending, OperationState state) => ref
      .read(operationRecordStoreProvider)
      .settle(
        branchRequestContext(widget.workspace),
        sending.record.operationUuid,
        state,
      )
      .catchError((_) {});

  Future<void> _send(_Sending sending, {bool again = false}) async {
    final uuid = sending.record.operationUuid;
    final repository = ref.read(branchRequestsRepositoryProvider);
    setState(() => _busy = true);
    try {
      await ref
          .read(operationRecordStoreProvider)
          .markAttempt(branchRequestContext(widget.workspace), uuid)
          .catchError((_) {});
      await sendWrite(
        WriteOperation.branchRequestSubmit,
        (options) => repository.submit(sending.request, sending.files, options),
        key: uuid,
      );
    } on Object catch (error) {
      // Left while sending: the record stays open and the next form that is
      // opened for this branch settles it.
      if (!mounted) return;
      final failure = applicantWriteFailureOf(error);
      // Sent again, a 409 may mean the first send arrived after all.
      if (failure == ApplicantWriteFailure.unknown ||
          (again && failure == ApplicantWriteFailure.conflict)) {
        await _settle(sending, OperationState.unknown);
        if (!mounted) return;
        setState(() {
          _busy = false;
          _unknown = sending;
          _canResend = false;
        });
        _toTop();
        return _check();
      }
      await _settle(sending, OperationState.refused);
      if (!mounted) return;
      final response = error is DioException ? error : null;
      final status = response?.response?.statusCode;
      final field = response == null ? null : branchRequestFieldOf(response);
      if (failure == ApplicantWriteFailure.conflict &&
          field == null &&
          widget.request != null) {
        return widget.onMovedOn();
      }
      setState(() {
        _busy = false;
        _unknown = null;
        _errors = {if (field != null) field: branchFieldRefusal(field, status)};
        _error = failure == ApplicantWriteFailure.notSent
            ? 'Not sent: access is being checked again. Try again in a moment.'
            : field != null
            ? '${_editing ? 'Not saved' : 'Not sent'}. Check: '
                  '${branchItemLabel(field)}.'
            : branchRequestRefusal(status);
      });
      _toTop();
      return;
    }
    if (mounted) await _finish(sending);
  }

  /// After a lost answer: re-reads the open requests before any retry (P08).
  Future<void> _check() async {
    final sending = _unknown;
    if (sending == null || _busy || _checking) return;
    setState(() => _checking = true);
    var found = false;
    var movedOn = false;
    var read = false;
    try {
      final open = await ref.read(branchRequestsRepositoryProvider).open();
      read = true;
      found = open.any((saved) => isSentBranchRequest(saved, sending.request));
      final id = sending.request['id'];
      // The server refuses any version but its own, so it can't arrive now.
      movedOn =
          !found &&
          id != null &&
          !open.any(
            (saved) =>
                saved.id == id && saved.version == sending.request['version'],
          );
    } on Object {
      // Still unknown: the user checks again.
    }
    if (!mounted || _unknown != sending) return;
    if (movedOn) {
      await _settle(sending, OperationState.refused);
      if (mounted) widget.onMovedOn();
      return;
    }
    setState(() {
      _checking = false;
      _canResend = read && !found;
    });
    if (found) await _finish(sending);
  }

  Future<void> _resend() async {
    final sending = _unknown;
    if (sending == null || !_canResend || _busy || _checking) return;
    setState(() => _canResend = false);
    await _send(sending, again: true);
  }

  Future<void> _finish(_Sending sending) async {
    await _settle(sending, OperationState.confirmed);
    if (!mounted) return;
    ref.invalidate(branchRequestsProvider);
    ref.invalidate(branchRegistryProvider);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          _editing
              ? 'Branch request changes saved'
              : 'Branch request sent for approval',
        ),
      ),
    );
    setState(() {
      _busy = false;
      _unknown = null;
      _done = true;
    });
    // Once the guard has let go of the form.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _leave(context);
    });
  }

  // ---- Layout ------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final availability = access == null
        ? ActionAvailability.checking
        : actionAvailability(
            access,
            Capability.setupBranchManage,
            revalidation: ref.watch(resumeRevalidationProvider),
          );
    final allowed = availability == ActionAvailability.enabled;
    final request = widget.request;
    // Waiting for review: earlier corrections were already answered.
    final note = _editing ? null : request?.reviewNote;
    final notice = widget.notice;
    final error = _error;
    return UnsavedChangesGuard(
      dirty: _edited && !_done,
      formName: 'branch request',
      child: SectionedFormLayout(
        controller: _scroll,
        banner: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              header: true,
              child: Text(
                // The web's titles.
                _editing
                    ? 'Edit your branch request'
                    : request != null
                    ? 'Correct your branch request'
                    : widget.branch != null
                    ? 'Request a branch change'
                    : 'Request a new branch',
                style: AppTypography.sectionTitle(Theme.of(context)),
              ),
            ),
            const SizedBox(height: AppSpacing.s4),
            Text(
              _keepsCode
                  ? 'We check the change against the branch’s BIR '
                        'registration. The current details stay in use until '
                        'it’s approved.'
                  : 'We check the branch against its BIR registration. You '
                        'can issue invoices from it after it’s approved.',
              style: AppTypography.helper(Theme.of(context)),
            ),
            if (notice != null) ...[
              const SizedBox(height: AppSpacing.s12),
              OfflineNote(notice, live: true),
            ],
            if (widget.notReceived != null) ...[
              const SizedBox(height: AppSpacing.s12),
              OfflineNote(
                _editing
                    ? 'Your last changes didn’t reach us. The details are '
                          'below. Choose any new documents again, then save.'
                    : 'Your last request didn’t reach us. Its details are '
                          'below. Choose the documents again, then send it.',
              ),
            ],
            if (note != null) ...[
              const SizedBox(height: AppSpacing.s12),
              OfflineNote(
                note,
                title: 'Note from our team',
                tone: OfflineTone.caution,
              ),
            ],
            if (error != null) ...[
              const SizedBox(height: AppSpacing.s12),
              FormErrorBanner(message: error),
            ],
            if (_unknown != null) ...[
              const SizedBox(height: AppSpacing.s12),
              _Unconfirmed(
                editing: _editing,
                checking: _checking || _busy,
                canResend: _canResend && allowed,
                onCheck: _check,
                onResend: _resend,
              ),
            ],
          ],
        ),
        sections: [
          FormSection(
            title: 'Registered details',
            children: [
              for (final detail in BranchDetail.values) _field(detail),
            ],
          ),
          FormSection(
            title: 'Documents',
            description: 'PDF, JPG or PNG, up to 5 MB each.',
            children: [
              for (final kind in BranchDocumentKind.values) _document(kind),
            ],
          ),
        ],
        footer: StickyFormFooter(
          primaryLabel: _editing
              ? 'Save changes'
              : request == null
              ? 'Send for approval'
              : 'Send again',
          onPrimary: _locked || !allowed ? null : _submit,
          busy: _busy,
          status: allowed ? null : disabledReason(availability),
        ),
      ),
    );
  }

  List<Widget> _correction(String item) {
    final asked = _editing ? null : widget.request?.correctionOf(item);
    if (asked == null) return const [];
    final remark = asked.remark ?? '';
    return [
      const SizedBox(height: AppSpacing.s8),
      SetupNote(
        remark.isEmpty ? 'Needs correction.' : 'Needs correction. $remark',
        icon: Icons.edit_note,
      ),
    ];
  }

  Widget _field(BranchDetail detail) {
    final fixed = detail == BranchDetail.code && _keepsCode;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        TextField(
          key: ValueKey('branch-${detail.name}'),
          controller: _fields[detail],
          enabled: !_locked,
          readOnly: fixed,
          minLines: 1,
          maxLines: detail == BranchDetail.address ? 4 : 1,
          keyboardType: detail.numeric
              ? TextInputType.number
              : TextInputType.text,
          textCapitalization: detail.numeric
              ? TextCapitalization.none
              : TextCapitalization.words,
          inputFormatters: [
            if (detail.numeric) FilteringTextInputFormatter.digitsOnly,
            LengthLimitingTextInputFormatter(detail.maxLength),
          ],
          onChanged: (_) => _typed(detail),
          decoration: InputDecoration(
            labelText: detail.label,
            helperText: fixed
                ? 'An approved branch keeps its code.'
                : detail.help,
            helperMaxLines: 3,
            errorText: _errors[detail.name],
            errorMaxLines: 4,
          ),
        ),
        ..._correction(detail.name),
      ],
    );
  }

  Widget _document(BranchDocumentKind kind) {
    final theme = Theme.of(context);
    final file = _files[kind];
    final saved = _saved(kind);
    final request = widget.request;
    final error = _errors[kind.wire];
    final name = file?.name ?? saved?.name;
    return Column(
      key: ValueKey('branch-${kind.wire}'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          '${kind.label} (${kind.required ? 'required' : 'optional'})',
          style: AppTypography.rowTitle(theme),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(kind.help, style: AppTypography.helper(theme)),
        ..._correction(kind.wire),
        if (error != null) ...[
          const SizedBox(height: AppSpacing.s8),
          Semantics(
            liveRegion: true,
            child: Text(
              error,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.error,
              ),
            ),
          ),
        ],
        if (name != null)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const AppAvatar(icon: Icons.description_outlined),
            title: Text(name),
            // A saved document opens; one just chosen is only named.
            subtitle: file == null ? const Text('Already sent') : null,
            onTap: file == null && saved != null && request != null
                ? () => _view(request, saved)
                : null,
            trailing: IconButton(
              tooltip: 'Remove $name',
              icon: const Icon(Icons.delete_outline),
              onPressed: _locked
                  ? null
                  : () => setState(() {
                      _edited = true;
                      if (_files.remove(kind) == null) _removed.add(kind);
                    }),
            ),
          )
        else
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const AppAvatar(icon: Icons.add),
            title: const Text('Add a file'),
            enabled: !_locked,
            onTap: () => _choose(kind),
          ),
      ],
    );
  }
}

/// Where a document comes from: the camera, the photos or the files.
class _SourceSheet extends StatelessWidget {
  const _SourceSheet(this.title);

  final String title;

  @override
  Widget build(BuildContext context) => SafeArea(
    child: SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s16,
              0,
              AppSpacing.s16,
              AppSpacing.s8,
            ),
            child: Text(
              title,
              style: AppTypography.rowTitle(Theme.of(context)),
            ),
          ),
          for (final (index, icon, label) in const [
            (0, Icons.photo_camera_outlined, 'Take photo'),
            (1, Icons.photo_library_outlined, 'Choose photo'),
            // Needs no permission.
            (2, Icons.upload_file_outlined, 'Choose file (PDF, JPG or PNG)'),
          ])
            ListTile(
              leading: Icon(icon),
              title: Text(label),
              onTap: () => Navigator.pop(context, index),
            ),
        ],
      ),
    ),
  );
}

/// A send whose answer was lost: neutral, never red.
class _Unconfirmed extends StatelessWidget {
  const _Unconfirmed({
    required this.editing,
    required this.checking,
    required this.canResend,
    required this.onCheck,
    required this.onResend,
  });

  final bool editing;
  final bool checking;
  final bool canResend;
  final VoidCallback onCheck;
  final VoidCallback onResend;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      OfflineNote(
        checking
            ? 'Checking your branch requests…'
            : canResend
            ? editing
                  ? 'The request doesn’t show them yet. Try again sends the '
                        'same changes.'
                  : 'Your branch requests don’t show it yet. Try again sends '
                        'the same request.'
            : 'We couldn’t check your branch requests. Check again when '
                  'you’re online.',
        title: editing
            ? 'We couldn’t confirm that your changes were saved'
            : 'We couldn’t confirm that your request was sent',
        icon: Icons.help_outline,
        live: true,
      ),
      const SizedBox(height: AppSpacing.s8),
      Wrap(
        spacing: AppSpacing.s8,
        runSpacing: AppSpacing.s8,
        children: [
          OutlinedButton(
            onPressed: checking ? null : onCheck,
            child: const Text('Check again'),
          ),
          if (canResend && !checking)
            FilledButton(onPressed: onResend, child: const Text('Try again')),
        ],
      ),
    ],
  );
}
