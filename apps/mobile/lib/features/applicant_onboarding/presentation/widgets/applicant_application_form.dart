import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/legal/legal_links.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_document_picker.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_application_parts.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_corrections.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/invoices/data/ocr_capture.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/shared/widgets/display/step_progress_bar.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

/// The web's three steps.
const applicantSteps = ['Business details', 'Documents', 'Review and submit'];

/// The primary action of each step (the web's labels).
const _primaryLabels = [
  'Next: documents',
  'Next: review and submit',
  'Submit application',
];

/// One write in flight or with a lost answer. Its `operation_record` was
/// saved before it was sent; a Try again sends the same UUID and payload.
class _Write {
  _Write({
    required this.kind,
    required this.operation,
    required this.record,
    required this.payload,
    required this.version,
    required this.send,
    required this.settledBy,
    required this.done,
    this.document,
  });

  final ApplicantWriteKind kind;
  final WriteOperation operation;
  final OperationRecord record;
  final Map<String, Object?> payload;
  final int version;
  final Future<ApplicantApplication> Function(Options options) send;

  /// Whether a re-read application shows this write took effect.
  final bool Function(ApplicantApplication server) settledBy;
  final String done;

  /// The category an upload is for.
  final ApplicantDocumentKind? document;
}

/// A draft or a returned application (ACC-9): details, documents, then
/// review and submit, as on the web's `/onboarding`. Every write is
/// guarded by the application's `version`; a 409 locks the form until the
/// saved application is reloaded ([onReload]).
class ApplicantApplicationForm extends ConsumerStatefulWidget {
  const ApplicantApplicationForm({
    super.key,
    required this.application,
    required this.onUpdate,
    required this.onReload,
  });

  final ApplicantApplication application;
  final ValueChanged<ApplicantApplication> onUpdate;
  final VoidCallback onReload;

  @override
  ConsumerState<ApplicantApplicationForm> createState() =>
      _ApplicantApplicationFormState();
}

class _ApplicantApplicationFormState
    extends ConsumerState<ApplicantApplicationForm> {
  late ApplicantApplication _current = widget.application;

  /// The web starts from `{contactName: name, ...details}`.
  late final Map<String, Object?> _values = {
    'contactName': widget.application.name,
    ...widget.application.details,
  };
  late final Map<String, TextEditingController> _controllers = {
    for (final field in [...applicantBusinessFields, applicantNotesField])
      if (field.options == null)
        field.id: TextEditingController(text: applicantText(_values, field.id)),
  };
  late final _email = TextEditingController(text: widget.application.email);
  final _scroll = ScrollController();

  /// Each field keeps its focus when the window's width puts it beside
  /// another one (REL-2).
  late final Map<String, GlobalKey> _fieldKeys = {
    for (final field in [...applicantBusinessFields, applicantNotesField])
      field.id: GlobalKey(),
  };
  late final Map<String, FocusNode> _focus = {
    for (final id in _fieldKeys.keys) id: FocusNode(),
  };
  final _consentKey = GlobalKey();

  /// What a correction can be about besides a field.
  final _categoriesKey = GlobalKey();
  final Map<ApplicantDocumentKind, GlobalKey> _documentKeys = {
    for (final kind in ApplicantDocumentKind.values) kind: GlobalKey(),
  };

  int _step = 0;
  bool _busy = false;
  bool _conflict = false;
  bool _consent = false;
  String? _notice;
  String? _error;
  Map<String, String> _fieldErrors = const {};
  String? _consentError;

  /// The category being uploaded, and why each failed one failed.
  ApplicantDocumentKind? _uploading;
  Map<ApplicantDocumentKind, String> _documentErrors = const {};

  /// Review's Edit opened this step: the primary action goes back there.
  bool _editing = false;

  /// A write whose answer was lost, until it is settled.
  _Write? _unknown;

  /// The re-read found the application as it was: Try again may resend.
  bool _canResend = false;
  bool _checking = false;

  List<ApplicantCorrection> get _corrections =>
      applicantCorrectionsInOrder(_current);

  ApplicantCorrection? _correctionOf(String item) => _current.corrections
      .where((correction) => correction.item == item)
      .firstOrNull;

  @override
  void initState() {
    super.initState();
    if (_current.status == ApplicantStatus.changesRequested &&
        (_current.corrections.isNotEmpty || _current.reviewNote != null)) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _showCorrections());
    }
  }

  /// The web's message over a returned application, then the first thing to
  /// correct (RON-395).
  Future<void> _showCorrections() async {
    if (!mounted) return;
    final corrections = _corrections;
    final started = await showApplicantCorrections(
      context,
      corrections: corrections,
      note: _current.reviewNote,
    );
    if (!started || !mounted) return;
    final first = corrections.firstOrNull;
    if (first == null) return _showTop();
    if (isApplicantDetailCorrection(first)) {
      await _reveal(
        _fieldKeys[first.item] ?? _categoriesKey,
        focus: _focus[first.item],
      );
      return;
    }
    _changeStep(1);
    await WidgetsBinding.instance.endOfFrame;
    final kind = ApplicantDocumentKind.parse(first.item);
    // A kind the form no longer asks for has no row without a file.
    if (mounted && _current.shownDocumentKinds.contains(kind)) {
      await _reveal(_documentKeys[kind]!);
    }
  }

  @override
  void dispose() {
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    for (final node in _focus.values) {
      node.dispose();
    }
    _email.dispose();
    _scroll.dispose();
    super.dispose();
  }

  bool get _locked => _busy || _checking || _conflict || _unknown != null;

  ApplicantOnboardingRepository get _repository =>
      ref.read(applicantOnboardingRepositoryProvider);

  void _setValue(String id, Object? value) => setState(() {
    _values[id] = value;
    if (_fieldErrors.containsKey(id)) {
      _fieldErrors = {..._fieldErrors}..remove(id);
    }
  });

  void _changeStep(int next) {
    setState(() {
      _error = null;
      // The step's heading is the one thing announced (RON-374).
      _notice = null;
      _consentError = null;
      _step = next;
      if (next == 2) _editing = false;
    });
  }

  /// The top of the step, where a message about the whole application is.
  void _showTop([int tries = 5]) {
    if (_scroll.hasClients) _scroll.jumpTo(0);
    // A lazy list that changed above the screen can correct its offset while
    // it is laid out, and so stop short of the top.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && tries > 0 && _scroll.hasClients && _scroll.offset > 0) {
        _showTop(tries - 1);
      }
    });
  }

  void _edit(int step) {
    _changeStep(step);
    setState(() => _editing = true);
  }

  bool get _unsaved =>
      !_sameDetails(_current.details, applicantSaveDetails(_values));

  void _back() {
    if (_locked) return;
    if (!_editing) {
      if (_step > 0) _changeStep(_step - 1);
      return;
    }
    // Review shows, and Submit sends, the saved details only.
    if (_step == 0 && _unsaved) {
      setState(
        () => _notice =
            'Your changes are not saved yet. Choose “${_primaryLabels[1]}” to '
            'save them.',
      );
      _showTop();
      return;
    }
    _changeStep(2);
  }

  Future<void> _revealField(String id) =>
      _reveal(_fieldKeys[id]!, focus: _focus[id]);

  /// Scrolls to the part under [key] and focuses it. The list builds only
  /// what is near the screen, so it walks down from the top until the part
  /// exists.
  Future<void> _reveal(GlobalKey key, {FocusNode? focus}) async {
    BuildContext? target() => key.currentContext;
    if (target() == null && _scroll.hasClients) {
      _scroll.jumpTo(0);
      await WidgetsBinding.instance.endOfFrame;
      while (mounted && target() == null && _scroll.position.extentAfter > 0) {
        final at = _scroll.position;
        _scroll.jumpTo(
          (at.pixels + at.viewportDimension).clamp(0, at.maxScrollExtent),
        );
        await WidgetsBinding.instance.endOfFrame;
      }
    }
    final field = target();
    if (!mounted || field == null || !field.mounted) return;
    await revealFirstError(field, focus: focus);
  }

  /// A refused write, in the app's words: on its own row for an upload, else
  /// at the top.
  void _refused(ApplicantDocumentKind? document, String message) {
    setState(() {
      if (document == null) {
        _error = message;
      } else {
        _documentErrors = {..._documentErrors, document: message};
      }
    });
    if (document == null) _showTop();
  }

  // ---- Writes ----------------------------------------------------------

  /// Saves the operation record, then sends [send] once with its UUID as the
  /// key. True when the server answered with the updated application.
  Future<bool> _write({
    required ApplicantWriteKind kind,
    required WriteOperation operation,
    required Map<String, Object?> payload,
    required Future<ApplicantApplication> Function(Options options) send,
    required bool Function(ApplicantApplication server) settledBy,
    required String done,
    ApplicantDocumentKind? document,
  }) async {
    if (_locked) return false;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    final records = ref.read(operationRecordStoreProvider);
    final OperationRecord record;
    try {
      record = await records.begin(
        applicantRecordContext(_current.userId),
        operation: operation,
        payload: payload,
      );
    } on Object {
      // Not saved, so not sent (P09).
      if (mounted) {
        setState(() => _busy = false);
        _refused(document, applicantRefusalMessage(kind, null));
      }
      return false;
    }
    final write = _Write(
      kind: kind,
      operation: operation,
      record: record,
      payload: payload,
      version: _current.version,
      send: send,
      settledBy: settledBy,
      done: done,
      document: document,
    );
    return _send(write);
  }

  Future<bool> _send(_Write write) async {
    final records = ref.read(operationRecordStoreProvider);
    final context = applicantRecordContext(_current.userId);
    final uuid = write.record.operationUuid;
    setState(() {
      _busy = true;
      _uploading = write.document;
      _documentErrors = {..._documentErrors}..remove(write.document);
    });
    try {
      await records.markAttempt(context, uuid).catchError((_) {});
      final updated = await sendWrite(write.operation, write.send, key: uuid);
      await records
          .settle(context, uuid, OperationState.confirmed)
          .catchError((_) {});
      if (!mounted) return true;
      _settled(updated, write.done);
      return true;
    } on Object catch (error) {
      final failure = applicantWriteFailureOf(error);
      await records
          .settle(
            context,
            uuid,
            failure == ApplicantWriteFailure.unknown
                ? OperationState.unknown
                : OperationState.refused,
          )
          .catchError((_) {});
      if (!mounted) return false;
      switch (failure) {
        case ApplicantWriteFailure.conflict:
          setState(() {
            _unknown = null;
            _conflict = true;
            _error = applicantConflictMessage;
          });
          _showTop();
        case ApplicantWriteFailure.refused:
          final status = error is DioException
              ? error.response?.statusCode
              : null;
          _unknown = null;
          _refused(write.document, applicantRefusalMessage(write.kind, status));
        case ApplicantWriteFailure.notSent:
          setState(() {
            _unknown = null;
            // Not saved yet, not an error: never red.
            _notice =
                'The change was not sent while your session is checked '
                'again. Try again in a moment.';
          });
          _showTop();
        case ApplicantWriteFailure.unknown:
          setState(() {
            _unknown = write;
            _canResend = false;
          });
          _showTop();
          await _reconcile();
      }
      return false;
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _uploading = null;
        });
      }
    }
  }

  void _settled(ApplicantApplication updated, String message) {
    setState(() {
      _current = updated;
      _unknown = null;
      _canResend = false;
      _notice = message;
      _error = null;
    });
    widget.onUpdate(updated);
  }

  /// After a lost answer: re-reads the application before any retry (P08).
  /// The change is settled when the application shows it; a different
  /// version means something else changed it (reload, as on a 409); the
  /// same version means it did not happen, and Try again may resend it.
  Future<void> _reconcile() async {
    final write = _unknown;
    if (write == null) return;
    setState(() => _checking = true);
    try {
      final server = await _repository.current();
      if (!mounted || _unknown != write) return;
      if (server == null) {
        setState(() => _canResend = false);
        return;
      }
      final records = ref.read(operationRecordStoreProvider);
      final context = applicantRecordContext(_current.userId);
      if (write.settledBy(server)) {
        await records
            .settle(
              context,
              write.record.operationUuid,
              OperationState.confirmed,
            )
            .catchError((_) {});
        if (mounted) _settled(server, write.done);
      } else if (server.version != write.version) {
        setState(() {
          _unknown = null;
          _conflict = true;
          _error = applicantConflictMessage;
        });
      } else {
        setState(() => _canResend = true);
      }
    } on Object {
      if (mounted) setState(() => _canResend = false);
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  Future<void> _resend() async {
    final write = _unknown;
    if (write == null || !_canResend || _busy || _checking) return;
    setState(() {
      _unknown = null;
      _canResend = false;
    });
    await _send(write);
  }

  // ---- The three writes and the steps ----------------------------------

  Future<bool> _saveDraft() {
    final details = applicantSaveDetails(_values);
    final version = _current.version;
    return _write(
      kind: ApplicantWriteKind.save,
      operation: WriteOperation.applicantSave,
      payload: {'version': version, 'details': details},
      send: (options) =>
          _repository.save({'version': version, 'details': details}, options),
      settledBy: (server) =>
          server.version > version && _sameDetails(server.details, details),
      done: 'Draft saved.',
    );
  }

  static bool _sameDetails(Map<String, Object?> a, Map<String, Object?> b) {
    String text(Object? value) =>
        value is List ? value.join('\u0000') : (value ?? '').toString();
    final keys = {...a.keys, ...b.keys};
    return keys.every((key) => text(a[key]) == text(b[key]));
  }

  Future<void> _upload(
    ApplicantDocumentKind kind,
    PreparedApplicantDocument document,
  ) async {
    final version = _current.version;
    await _write(
      kind: ApplicantWriteKind.upload,
      operation: WriteOperation.applicantUploadDocument,
      // The bytes stay in memory for a retry; the record keeps facts only.
      payload: {
        'version': version,
        'kind': kind.wire,
        'name': document.name,
        'size': document.bytes.length,
        'mimeType': document.type.mime,
      },
      send: (options) => _repository.upload(document, kind, version, options),
      settledBy: (server) =>
          server.version > version &&
          server.documents.length > _current.documents.length &&
          server.documents.any(
            (saved) =>
                saved.kind == kind &&
                saved.size == document.bytes.length &&
                !_current.documents.any((old) => old.id == saved.id),
          ),
      done: 'Document uploaded.',
      document: kind,
    );
  }

  Future<void> _remove(ApplicantDocument document) async {
    final version = _current.version;
    await _write(
      kind: ApplicantWriteKind.remove,
      operation: WriteOperation.applicantRemoveDocument,
      payload: {'version': version, 'documentId': document.id},
      send: (options) =>
          _repository.removeDocument(document.id, version, options),
      settledBy: (server) =>
          server.version > version &&
          !server.documents.any((saved) => saved.id == document.id),
      done: 'Document removed.',
    );
  }

  Future<void> _submit() async {
    final version = _current.version;
    await _write(
      kind: ApplicantWriteKind.submit,
      operation: WriteOperation.applicantSubmit,
      payload: {'version': version, 'consent': true},
      send: (options) =>
          _repository.submit({'version': version, 'consent': true}, options),
      settledBy: (server) =>
          server.status == ApplicantStatus.submitted ||
          server.status == ApplicantStatus.approved,
      done: 'Application submitted.',
    );
  }

  Future<void> _advance() async {
    if (_locked) return;
    switch (_step) {
      case 0:
        final problems = applicantDetailProblems(_values);
        if (problems.isNotEmpty) {
          setState(() {
            _fieldErrors = problems;
            _notice = null;
            _error = 'Check the highlighted details before continuing.';
          });
          await _revealField(problems.keys.first);
          return;
        }
        final next = _editing && _current.hasRequiredDocuments ? 2 : 1;
        if (await _saveDraft() && mounted) _changeStep(next);
      case 1:
        if (!_current.hasRequiredDocuments) {
          setState(() {
            _notice = null;
            _error = applicantMissingDocumentsMessage;
          });
          _showTop();
          return;
        }
        _changeStep(2);
      default:
        if (!_consent) {
          setState(() {
            _notice = null;
            _consentError = 'Confirm the privacy notice before submitting.';
          });
          WidgetsBinding.instance.addPostFrameCallback((_) {
            final consent = _consentKey.currentContext;
            if (consent != null) revealFirstError(consent);
          });
          return;
        }
        await _submit();
    }
  }

  Future<void> _choose(ApplicantDocumentKind kind) async {
    if (_locked || !_current.canAdd(kind)) return;
    final source = await showModalBottomSheet<int>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        // Scrolls on a short screen or at large text.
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
                  kind.title,
                  style: AppTypography.rowTitle(Theme.of(context)),
                ),
              ),
              ListTile(
                leading: const Icon(Icons.photo_camera_outlined),
                title: const Text('Take photo'),
                onTap: () => Navigator.pop(context, 0),
              ),
              ListTile(
                leading: const Icon(Icons.photo_library_outlined),
                title: const Text('Choose photo'),
                onTap: () => Navigator.pop(context, 1),
              ),
              // Needs no permission: the way in when the camera or photos
              // are refused.
              ListTile(
                leading: const Icon(Icons.upload_file_outlined),
                title: const Text('Choose file (PDF, JPG or PNG)'),
                onTap: () => Navigator.pop(context, 2),
              ),
            ],
          ),
        ),
      ),
    );
    if (source == null || !mounted) return;
    final picker = ref.read(applicantDocumentPickerProvider);
    setState(() {
      _error = null;
      _notice = null;
      _documentErrors = {..._documentErrors}..remove(kind);
    });
    try {
      final picked = await switch (source) {
        0 => picker.takePhoto(),
        1 => picker.choosePhoto(),
        _ => picker.chooseFile(),
      };
      if (picked == null || !mounted) return;
      await _upload(kind, prepareApplicantDocument(picked));
    } on ApplicantDocumentProblem catch (problem) {
      if (mounted) _refused(kind, problem.message);
    } on OcrCaptureProblem catch (problem) {
      if (mounted) _refused(kind, problem.message);
    }
  }

  // ---- Layout ------------------------------------------------------------

  /// What the pinned bar says about the saved details.
  String get _savedState {
    if (_current.details.isEmpty) return 'Not saved yet.';
    if (_unsaved) return 'Changes not saved yet.';
    final at = _current.updatedAt;
    return at == null ? 'Saved.' : 'Last saved ${formatManilaInstant(at)}';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final note = _current.reviewNote;
    final corrections = _corrections;
    final notice = _notice;
    final error = _error;
    final invalid = _fieldErrors.keys.firstOrNull;
    return PopScope(
      // Back goes to the previous step, as the web's Back button does.
      canPop: _step == 0 && !_editing && !_locked,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _back();
      },
      child: SectionedFormLayout(
        // Each step is its own list, so it opens at its top.
        key: ValueKey(_step),
        controller: _scroll,
        banner: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'Your onboarding application',
              style: AppTypography.groupLabel(theme),
            ),
            const SizedBox(height: AppSpacing.s12),
            // RON-374 (mockup 02): where the applicant is, then the step.
            StepProgressBar(step: _step + 1, total: applicantSteps.length),
            const SizedBox(height: AppSpacing.s8),
            // The one announcement of a step change.
            Semantics(
              container: true,
              liveRegion: true,
              child: AuthHeading('${_step + 1}. ${applicantSteps[_step]}'),
            ),
            const SizedBox(height: AppSpacing.s8),
            Text(
              _stepHints[_step],
              style: theme.textTheme.bodyLarge?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: AppSpacing.s16),
            ApplicantStatusLine(status: _current.status),
            if (note != null || corrections.isNotEmpty) ...[
              const SizedBox(height: AppSpacing.s16),
              ApplicantReviewNote(note: note, corrections: corrections),
            ],
            if (notice != null) ...[
              const SizedBox(height: AppSpacing.s12),
              Semantics(
                liveRegion: true,
                container: true,
                child: Text(notice, style: theme.textTheme.bodyMedium),
              ),
            ],
            if (error != null) ...[
              const SizedBox(height: AppSpacing.s12),
              FormErrorBanner(
                message: error,
                onShow: _step == 0 && invalid != null
                    ? () => _revealField(invalid)
                    : null,
              ),
            ],
            if (_conflict) ...[
              const SizedBox(height: AppSpacing.s8),
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(
                  style: authLinkStyle,
                  onPressed: widget.onReload,
                  child: const Text('Reload saved application'),
                ),
              ),
            ],
            if (_unknown != null) ...[
              const SizedBox(height: AppSpacing.s12),
              ApplicantUnconfirmedNotice(
                checking: _checking,
                canResend: _canResend && !_busy,
                onCheck: _checking || _busy ? null : _reconcile,
                onResend: _resend,
              ),
            ],
          ],
        ),
        sections: switch (_step) {
          0 => _detailsStep(),
          1 => _documentsStep(),
          _ => _reviewStep(),
        },
        footer: StickyFormFooter(
          status: _savedState,
          primaryLabel: _primaryLabels[_editing ? 1 : _step],
          onPrimary: _locked ? null : _advance,
          busy: _busy,
          quietSecondary: true,
          secondaryLabel: _step == 0 ? 'Save draft' : 'Back',
          onSecondary: _locked
              ? null
              : _step == 0
              ? _saveDraft
              : _back,
        ),
      ),
    );
  }

  List<Widget> _detailsStep() => [
    for (final group in applicantDetailGroups)
      _fieldCard(group.title, [
        if (group.title == applicantContactGroup)
          TextField(
            controller: _email,
            readOnly: true,
            enabled: false,
            decoration: const InputDecoration(labelText: 'Account email'),
          ),
        ..._fields(group.fields),
      ]),
    ApplicantGroup(
      key: _categoriesKey,
      title: applicantCategoriesLabel,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_correctionOf(applicantCategoriesItem) case final correction?)
            Padding(
              padding: const EdgeInsets.all(AppSpacing.s12),
              child: ApplicantCorrectionMark(correction),
            ),
          for (final (index, category) in applicantCategories.indexed) ...[
            if (index > 0) const Divider(indent: AppSpacing.s16),
            _CheckRow(
              label: category,
              checked: applicantCategoriesOf(_values).contains(category),
              onChanged: _locked
                  ? null
                  : (checked) {
                      final chosen = applicantCategoriesOf(_values);
                      _setValue(
                        'categories',
                        checked
                            ? [...chosen, category]
                            : chosen.where((item) => item != category).toList(),
                      );
                    },
            ),
          ],
        ],
      ),
    ),
    _fieldCard('Anything else', [_field(applicantNotesField)]),
  ];

  Widget _fieldCard(String title, List<Widget> fields) => ApplicantGroup(
    title: title,
    child: Padding(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (index, field) in fields.indexed) ...[
            if (index > 0) const SizedBox(height: AppSpacing.s16),
            field,
          ],
        ],
      ),
    ),
  );

  /// The fields of a group; a short one sits beside the one it belongs to
  /// when the window has room. Read and focused in the same order.
  List<Widget> _fields(List<String> ids) {
    final wide =
        AppWidthClass.of(context) != AppWidthClass.compact &&
        MediaQuery.textScalerOf(context).scale(1) <= 1.3;
    final rows = <Widget>[];
    for (var i = 0; i < ids.length; i++) {
      final field = _field(applicantFieldById(ids[i]));
      final beside = wide ? _besides[ids[i]] : null;
      if (beside == null) {
        rows.add(field);
        continue;
      }
      i++;
      rows.add(
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: field),
            const SizedBox(width: AppSpacing.s16),
            Expanded(child: _field(applicantFieldById(beside))),
          ],
        ),
      );
    }
    return rows;
  }

  Widget _field(ApplicantField field) {
    final correction = _correctionOf(field.id);
    return Column(
      key: _fieldKeys[field.id],
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        _input(field),
        if (correction != null) ...[
          const SizedBox(height: AppSpacing.s8),
          ApplicantCorrectionMark(correction),
        ],
      ],
    );
  }

  Widget _input(ApplicantField field) {
    final label = field.optional ? '${field.label} (optional)' : field.label;
    final options = field.options;
    if (options != null) {
      final value = applicantText(_values, field.id);
      return DropdownButtonFormField<String>(
        key: ValueKey('applicant-${field.id}'),
        focusNode: _focus[field.id],
        initialValue: value.isEmpty ? null : value,
        isExpanded: true,
        decoration: InputDecoration(
          labelText: label,
          errorText: _fieldErrors[field.id],
          errorMaxLines: 3,
        ),
        hint: const Text('Choose one'),
        items: [
          // An older application may hold a value the list no longer has.
          if (value.isNotEmpty && !options.contains(value))
            DropdownMenuItem(value: value, child: Text(value)),
          for (final option in options)
            DropdownMenuItem(value: option, child: Text(option)),
        ],
        onChanged: _locked ? null : (value) => _setValue(field.id, value ?? ''),
      );
    }
    // The notes are free text: Enter starts a line. Everywhere else the
    // keyboard's action goes to the next field, the address included.
    final freeText = field.id == applicantNotesField.id;
    return TextField(
      key: ValueKey('applicant-${field.id}'),
      controller: _controllers[field.id],
      focusNode: _focus[field.id],
      enabled: !_locked,
      minLines: field.multiline ? 3 : 1,
      maxLines: field.multiline ? 6 : 1,
      keyboardType: freeText
          ? TextInputType.multiline
          : field.multiline
          ? TextInputType.streetAddress
          : field.phone
          ? TextInputType.phone
          : field.numeric
          ? TextInputType.number
          : TextInputType.text,
      textInputAction: freeText
          ? TextInputAction.newline
          : TextInputAction.next,
      textCapitalization: field.numeric || field.phone
          ? TextCapitalization.none
          : TextCapitalization.words,
      inputFormatters: [LengthLimitingTextInputFormatter(field.maxLength)],
      onChanged: (value) => _setValue(field.id, value),
      decoration: InputDecoration(
        labelText: label,
        hintText: field.hint,
        helperText: field.help,
        helperMaxLines: 3,
        errorText: _fieldErrors[field.id],
        errorMaxLines: 3,
      ),
    );
  }

  List<Widget> _documentsStep() => [
    for (final required in [true, false])
      ApplicantGroup(
        title: required ? 'Required documents' : 'Optional documents',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final (index, kind)
                in _current.shownDocumentKinds
                    .where((kind) => kind.required == required)
                    .indexed) ...[
              if (index > 0) const Divider(indent: AppSpacing.s16),
              ApplicantDocumentRow(
                key: _documentKeys[kind],
                kind: kind,
                correction: _correctionOf(kind.wire),
                state: _documentState(kind),
                documents: _current.documentsOf(kind),
                error: _documentErrors[kind],
                onAdd: _locked || !_current.canAdd(kind)
                    ? null
                    : () => _choose(kind),
                onRemove: _locked ? null : _remove,
              ),
            ],
          ],
        ),
      ),
  ];

  ApplicantDocumentState _documentState(ApplicantDocumentKind kind) {
    if (_unknown?.document == kind) return ApplicantDocumentState.unconfirmed;
    if (_uploading == kind) return ApplicantDocumentState.uploading;
    if (_documentErrors.containsKey(kind)) return ApplicantDocumentState.failed;
    return _current.documentsOf(kind).isEmpty
        ? ApplicantDocumentState.missing
        : ApplicantDocumentState.uploaded;
  }

  List<Widget> _reviewStep() => [
    ApplicantReview(
      application: _current,
      editable: true,
      onEditDetails: _locked ? null : () => _edit(0),
      onEditDocuments: _locked ? null : () => _edit(1),
      twoColumns: AppWidthClass.of(context) == AppWidthClass.expanded,
    ),
    _ConsentTile(
      key: _consentKey,
      value: _consent,
      error: _consentError,
      onChanged: _locked
          ? null
          : (value) => setState(() {
              _consent = value;
              _consentError = null;
            }),
    ),
  ];
}

/// One sentence under each step's title.
const _stepHints = [
  'Use the details on your BIR Certificate of Registration (Form 2303).',
  'Upload PDF, JPG or PNG files up to 5 MB each. You can upload up to 3 per '
      'category and 20 in total.',
  'Check your details and documents before sending them for review.',
];

/// The field that sits beside this one when there is room; it follows it in
/// its group.
const _besides = {'tin': 'branchCode', 'contactName': 'position'};

/// One choice of a grouped list: the words, and a checkmark when chosen.
class _CheckRow extends StatelessWidget {
  const _CheckRow({
    required this.label,
    required this.checked,
    required this.onChanged,
  });

  final String label;
  final bool checked;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final change = onChanged;
    return MergeSemantics(
      child: Semantics(
        checked: checked,
        child: ListTile(
          title: Text(label),
          enabled: change != null,
          onTap: change == null ? null : () => change(!checked),
          trailing: Icon(
            checked ? Icons.check_circle : Icons.circle_outlined,
            color: checked ? colors.primary : colors.onSurfaceVariant,
          ),
        ),
      ),
    );
  }
}

/// The web's consent checkbox, required before submitting. Its "privacy
/// policy" opens the web's page (ACC-10) through a separate 48 dp link under
/// the box, so tapping the words never also ticks it. Without an app link
/// host the words stay plain and no link is offered.
class _ConsentTile extends ConsumerWidget {
  const _ConsentTile({
    super.key,
    required this.value,
    required this.onChanged,
    this.error,
  });

  final bool value;
  final ValueChanged<bool>? onChanged;
  final String? error;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final change = onChanged;
    final problem = error;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          value: value,
          onChanged: change == null
              ? null
              : (checked) => change(checked == true),
          title: const Text(
            '$applicantConsentBefore$applicantConsentLink'
            '$applicantConsentAfter',
          ),
        ),
        if (problem != null) AuthError(problem),
        TextButton.icon(
          style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed: () => openLegalPage(context, ref, LegalPage.privacyPolicy),
          icon: const Icon(LucideIcons.externalLink, size: 18),
          label: const Text('Read the privacy policy'),
        ),
      ],
    );
  }
}
