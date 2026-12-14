import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/navigation/legal_links.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_document_picker.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_application_parts.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/invoices/data/ocr_capture.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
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

  int _step = 0;
  bool _busy = false;
  bool _conflict = false;
  bool _consent = false;
  String? _notice;
  String? _error;
  Map<String, String> _fieldErrors = const {};

  /// A write whose answer was lost, until it is settled.
  _Write? _unknown;

  /// The re-read found the application as it was: Try again may resend.
  bool _canResend = false;
  bool _checking = false;

  @override
  void dispose() {
    for (final controller in _controllers.values) {
      controller.dispose();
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
      _step = next;
    });
    if (_scroll.hasClients) _scroll.jumpTo(0);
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
        setState(() {
          _busy = false;
          _error = applicantRefusalMessage(kind, null);
        });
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
    );
    return _send(write);
  }

  Future<bool> _send(_Write write) async {
    final records = ref.read(operationRecordStoreProvider);
    final context = applicantRecordContext(_current.userId);
    final uuid = write.record.operationUuid;
    setState(() => _busy = true);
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
        case ApplicantWriteFailure.refused:
          final status = error is DioException
              ? error.response?.statusCode
              : null;
          setState(() {
            _unknown = null;
            _error = applicantRefusalMessage(write.kind, status);
          });
        case ApplicantWriteFailure.notSent:
          setState(() {
            _unknown = null;
            _error =
                'The change was not sent while your session is checked '
                'again. Try again in a moment.';
          });
        case ApplicantWriteFailure.unknown:
          setState(() {
            _unknown = write;
            _canResend = false;
          });
          await _reconcile();
      }
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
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
          return;
        }
        if (await _saveDraft() && mounted) _changeStep(1);
      case 1:
        if (!_current.hasRequiredDocuments) {
          setState(() {
            _notice = null;
            _error = applicantMissingDocumentsMessage;
          });
          return;
        }
        _changeStep(2);
      default:
        if (!_consent) {
          setState(() {
            _notice = null;
            _error = 'Confirm the privacy notice before submitting.';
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
    );
    if (source == null || !mounted) return;
    final picker = ref.read(applicantDocumentPickerProvider);
    setState(() {
      _error = null;
      _notice = null;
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
      if (mounted) setState(() => _error = problem.message);
    } on OcrCaptureProblem catch (problem) {
      if (mounted) setState(() => _error = problem.message);
    }
  }

  // ---- Layout ------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final note = _current.reviewNote;
    final notice = _notice;
    final error = _error;
    return PopScope(
      // Back goes to the previous step, as the web's Back button does.
      canPop: _step == 0 && !_locked,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _step > 0 && !_locked) _changeStep(_step - 1);
      },
      child: SectionedFormLayout(
        controller: _scroll,
        banner: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            const AuthHeading(
              'Your onboarding application',
              subtitle:
                  'Save your details, upload your documents, and track your '
                  'application here.',
            ),
            const SizedBox(height: AppSpacing.s24),
            ApplicantStatusLine(status: _current.status),
            if (note != null) ...[
              const SizedBox(height: AppSpacing.s16),
              ApplicantReviewNote(note: note),
            ],
            const SizedBox(height: AppSpacing.s16),
            _Progress(step: _step),
            const SizedBox(height: AppSpacing.s16),
            Semantics(
              header: true,
              child: Text(
                applicantSteps[_step],
                style: AppTypography.sectionTitle(theme),
              ),
            ),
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
              FormErrorBanner(message: error),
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
          0 => _detailsStep(theme),
          1 => _documentsStep(theme),
          _ => _reviewStep(theme),
        },
        footer: StickyFormFooter(
          primaryLabel: _primaryLabels[_step],
          onPrimary: _locked ? null : _advance,
          busy: _busy,
          secondaryLabel: _step == 0 ? 'Save draft' : 'Back',
          onSecondary: _locked
              ? null
              : _step == 0
              ? _saveDraft
              : () => _changeStep(_step - 1),
        ),
      ),
    );
  }

  List<Widget> _detailsStep(ThemeData theme) => [
    FormSection(
      title: 'Your business',
      description:
          'Use the details on your BIR Certificate of Registration (Form '
          '2303).',
      children: [
        TextField(
          controller: _email,
          readOnly: true,
          enabled: false,
          decoration: const InputDecoration(labelText: 'Account email'),
        ),
        for (final field in applicantBusinessFields) _field(field),
      ],
    ),
    FormSection(
      title: 'Which of these apply to your business?',
      children: [
        for (final category in applicantCategories)
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            value: applicantCategoriesOf(_values).contains(category),
            onChanged: _locked
                ? null
                : (checked) {
                    final chosen = applicantCategoriesOf(_values);
                    _setValue(
                      'categories',
                      checked == true
                          ? [...chosen, category]
                          : chosen.where((item) => item != category).toList(),
                    );
                  },
            title: Text(category),
          ),
        _field(applicantNotesField),
      ],
    ),
  ];

  Widget _field(ApplicantField field) {
    final label = field.optional ? '${field.label} (optional)' : field.label;
    final options = field.options;
    if (options != null) {
      final value = applicantText(_values, field.id);
      return DropdownButtonFormField<String>(
        key: ValueKey('applicant-${field.id}'),
        initialValue: value.isEmpty ? null : value,
        isExpanded: true,
        decoration: InputDecoration(
          labelText: label,
          errorText: _fieldErrors[field.id],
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
    return TextField(
      key: ValueKey('applicant-${field.id}'),
      controller: _controllers[field.id],
      enabled: !_locked,
      minLines: field.multiline ? 3 : 1,
      maxLines: field.multiline ? 6 : 1,
      keyboardType: field.multiline
          ? TextInputType.multiline
          : field.phone
          ? TextInputType.phone
          : field.numeric
          ? TextInputType.number
          : TextInputType.text,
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

  List<Widget> _documentsStep(ThemeData theme) => [
    Text(
      'Upload PDF, JPG or PNG files up to 5 MB each. You can upload up to 3 '
      'per category and 20 in total.',
      style: theme.textTheme.bodyMedium,
    ),
    for (final kind in ApplicantDocumentKind.values)
      ApplicantDocumentGroup(
        kind: kind,
        documents: _current.documentsOf(kind),
        showRequirement: true,
        onAdd: _locked || !_current.canAdd(kind) ? null : () => _choose(kind),
        onRemove: _locked ? null : _remove,
      ),
  ];

  List<Widget> _reviewStep(ThemeData theme) => [
    Text(
      'Check your details and documents before sending them for review.',
      style: theme.textTheme.bodyMedium,
    ),
    ApplicantDetailsReview(application: _current),
    ApplicantDocumentsReview(application: _current),
    _ConsentTile(
      value: _consent,
      onChanged: _locked ? null : (value) => setState(() => _consent = value),
    ),
  ];
}

/// "1. Business details", "2. Documents", "3. Review and submit", with the
/// current one marked (the web's progress list).
class _Progress extends StatelessWidget {
  const _Progress({required this.step});

  final int step;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      label: 'Step ${step + 1} of ${applicantSteps.length}',
      excludeSemantics: true,
      child: Row(
        children: [
          for (var i = 0; i < applicantSteps.length; i++) ...[
            if (i > 0) const SizedBox(width: AppSpacing.s8),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    height: AppSpacing.s4,
                    decoration: BoxDecoration(
                      color: i <= step
                          ? theme.colorScheme.primary
                          : theme.colorScheme.outlineVariant,
                      borderRadius: AppRadii.smallRadius,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s4),
                  Text(
                    '${i + 1}. ${applicantSteps[i]}',
                    style: AppTypography.helper(
                      theme,
                    ).copyWith(fontWeight: i == step ? FontWeight.w600 : null),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// The web's consent checkbox, required before submitting. Its "privacy
/// policy" opens the web's page (ACC-10) through a separate 48 dp link under
/// the box, so tapping the words never also ticks it. Without an app link
/// host the words stay plain and no link is offered.
class _ConsentTile extends ConsumerWidget {
  const _ConsentTile({required this.value, required this.onChanged});

  final bool value;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final change = onChanged;
    final linked = ref.watch(appLinkHostsProvider).isNotEmpty;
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
        if (linked)
          TextButton.icon(
            style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () => openLegalPage(context, ref, privacyPolicyPath),
            icon: const Icon(LucideIcons.externalLink, size: 18),
            label: const Text('Read the privacy policy'),
          ),
      ],
    );
  }
}
