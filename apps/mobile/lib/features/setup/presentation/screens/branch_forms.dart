import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/setup/presentation/providers/branch_registry_provider.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

/// The checks made before sending a branch. The server checks everything
/// again, including a code that is taken or already in use; its answer wins.
Map<String, String> validateBranchDraft(
  Map<String, String> draft, {
  required bool suffixRequired,
}) {
  final errors = <String, String>{};
  String v(String key) => (draft[key] ?? '').trim();
  if (!RegExp(r'^\d{3}$').hasMatch(v('code'))) {
    errors['code'] =
        'Use a three-digit series code. $headOfficeSeriesCode is the head '
        'office.';
  }
  if (v('name').isEmpty) {
    errors['name'] = 'Branch name is required.';
  } else if (v('name').length > 160) {
    errors['name'] = 'Use at most 160 characters.';
  }
  if (v('address').isEmpty) {
    errors['address'] = 'Address is required.';
  } else if (v('address').length > 300) {
    errors['address'] = 'Use at most 300 characters.';
  }
  final suffix = v('tinBranchSuffix');
  if (suffix.isEmpty
      ? suffixRequired
      : !RegExp(r'^\d{3,5}$').hasMatch(suffix)) {
    errors['tinBranchSuffix'] = 'Enter the 3 to 5 digit TIN branch suffix.';
  }
  return errors;
}

/// The checks made before sending a series. A rewind, a collision and the
/// issued numbers are the server's to refuse.
Map<String, String> validateSeriesDraft(Map<String, String> draft) {
  final errors = <String, String>{};
  String v(String key) => (draft[key] ?? '').trim();
  int? whole(String key, int max) {
    final value = RegExp(r'^\d+$').hasMatch(v(key))
        ? int.tryParse(v(key))
        : null;
    if (value == null || value < 1 || value > max) {
      errors[key] = 'Enter a whole number from 1 to $max.';
      return null;
    }
    return value;
  }

  final start = whole('startNo', maxSeriesNumber);
  // One past the end marks a used-up range.
  final next = whole('nextNo', maxSeriesNumber + 1);
  final end = whole('endNo', maxSeriesNumber);
  if (start != null && end != null && end < start) {
    errors['endNo'] = 'Range end cannot be lower than range start.';
  } else if (start != null &&
      next != null &&
      end != null &&
      (next < start || next > end + 1)) {
    errors['nextNo'] = 'The next number must be inside the range.';
  }
  if (v('prefix').length > 12) errors['prefix'] = 'Use at most 12 characters.';
  for (final key in ['atpNo', 'ptuNo']) {
    if (v(key).length > 60) errors[key] = 'Use at most 60 characters.';
  }
  return errors;
}

/// Sending, refusals and context switches, shared by both forms.
mixin _RegistryForm<T extends ConsumerStatefulWidget> on ConsumerState<T> {
  final errors = <String, String>{};
  final text = <String, TextEditingController>{};
  String? banner;
  bool busy = false;
  Object? _workspace;

  /// The intent's key, kept until the server answers (P08, P09).
  String? _key;

  final formScroll = ScrollController();

  /// The text fields as the form opened, to tell real edits apart (U2).
  late final Map<String, String> _initial;

  /// A choice outside the text fields differs from the saved one.
  bool get choiceDirty => false;

  bool get dirty =>
      choiceDirty || text.entries.any((e) => e.value.text != _initial[e.key]);

  /// The banner sits at the top of the form; Save is pinned at the bottom.
  void showBanner() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (formScroll.hasClients) formScroll.jumpTo(0);
  });

  void start(Map<String, String> initial) {
    for (final entry in initial.entries) {
      var last = entry.value;
      final controller = TextEditingController(text: last);
      // A focus or cursor change is not a new intent.
      controller.addListener(() {
        if (controller.text == last) return;
        last = controller.text;
        changed();
      });
      text[entry.key] = controller;
    }
    _initial = Map.of(initial);
    _workspace = ref.read(currentWorkspaceProvider);
  }

  void changed() => setState(() => _key = null);

  @override
  void dispose() {
    formScroll.dispose();
    for (final controller in text.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Map<String, String> get values => {
    for (final entry in text.entries) entry.key: entry.value.text.trim(),
  };

  bool _stillHere(Object? workspace) =>
      mounted && ref.read(currentWorkspaceProvider) == workspace;

  /// Shows [found] on the fields. Returns whether there is nothing to show.
  bool check(Map<String, String> found) {
    setState(() {
      errors
        ..clear()
        ..addAll(found);
      banner = found.isEmpty
          ? null
          : 'Not saved. Check the highlighted fields.';
    });
    if (found.isNotEmpty) showBanner();
    return found.isEmpty;
  }

  /// Sends one save. Whatever the answer, a refused or lost save keeps every
  /// entry (AC2).
  Future<void> send(
    Future<void> Function(BranchRegistryRepository repo, String key) write, {
    required String done,
  }) async {
    if (busy) return;
    final workspace = ref.read(currentWorkspaceProvider);
    setState(() {
      busy = true;
      banner = null;
    });
    final key = _key ??= newIdempotencyKey();
    try {
      await write(ref.read(branchRegistryRepositoryProvider), key);
      if (!_stillHere(workspace)) return;
      _key = null;
      ref
        ..invalidate(branchRegistryProvider)
        // A series can complete a setup step (WSP-3).
        ..invalidate(setupReadinessProvider);
      if (mounted) Navigator.of(context).pop(done);
    } on DioException catch (error) {
      if (error.error is StaleContextResponse || !_stillHere(workspace)) return;
      if (error.error is QueuedOffline) {
        _key = null;
        if (mounted) Navigator.of(context).pop(queuedMessage);
        return;
      }
      final refusal = branchRefusalOf(error);
      // Shows the server's current numbers beside the kept entries.
      if (refusal != null) ref.invalidate(branchRegistryProvider);
      setState(() {
        if (!responseLost(error)) _key = null;
        if (refusal != null) {
          banner = 'Not saved: $refusal';
        } else if (error.response?.statusCode == 403) {
          banner =
              'Not saved. The server did not accept this change for your '
              'account in this workspace.';
        } else if (error.error is WritesPaused) {
          banner = 'Not saved: $checkingAccessReason';
        } else {
          banner = responseLost(error)
              ? 'The answer was lost. Your entries are kept; check the list '
                    'before saving again.'
              : 'Not saved. Your entries are kept. Try again.';
        }
      });
      showBanner();
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget field(
    String key,
    String label, {
    required bool enabled,
    TextInputType? keyboard,
    String? helper,
  }) => TextFormField(
    controller: text[key],
    enabled: enabled,
    keyboardType: keyboard,
    decoration: InputDecoration(
      labelText: label,
      errorText: errors[key],
      errorMaxLines: 3,
      helperText: helper,
      helperMaxLines: 3,
      border: const OutlineInputBorder(),
    ),
  );

  /// The form page: it closes on a workspace switch, so nothing typed for
  /// another company is kept or sent (P03).
  Widget page(
    String title,
    List<Widget> Function(bool canEdit) sections,
    VoidCallback onSave, {
    required String formName,
    required bool editing,
  }) {
    ref.listen(currentWorkspaceProvider, (_, next) {
      if (next != _workspace && mounted) Navigator.of(context).maybePop();
    });
    final access = ref.watch(accessProvider).value;
    final availability = access == null
        ? ActionAvailability.hidden
        : queueableAvailability(
            access,
            Capability.setupBranchManage,
            ref.watch(resumeRevalidationProvider),
          );
    final canEdit = availability == ActionAvailability.enabled && !busy;
    return Scaffold(
      appBar: AppCompactHeader.sub(
        leading: UnsavedChangesGuard(
          dirty: dirty,
          formName: formName,
          child: const BackButton(),
        ),
        title: title,
      ),
      body: SectionedFormLayout(
        controller: formScroll,
        banner: banner == null ? null : FormErrorBanner(message: banner!),
        footer: StickyFormFooter(
          status: !editing
              ? null
              : dirty
              ? 'Unsaved changes'
              : 'All changes saved',
          primaryLabel: busy ? 'Saving…' : 'Save $formName',
          onPrimary: canEdit && (!editing || dirty) ? onSave : null,
        ),
        sections: [
          if (availability != ActionAvailability.enabled)
            SetupNote(
              disabledReason(availability) ??
                  'Your account can view branches but not change them.',
            ),
          ...sections(canEdit),
        ],
      ),
    );
  }
}

/// Add or edit one branch (SET-5). It never sends a series or a counter.
class BranchFormScreen extends ConsumerStatefulWidget {
  const BranchFormScreen({super.key, this.branch});

  /// `null` adds a branch.
  final RegistryBranch? branch;

  @override
  ConsumerState<BranchFormScreen> createState() => _BranchFormScreenState();
}

class _BranchFormScreenState extends ConsumerState<BranchFormScreen>
    with _RegistryForm {
  @override
  void initState() {
    super.initState();
    final b = widget.branch;
    start({
      'code': b?.code ?? '',
      'name': b?.name ?? '',
      'address': b?.address ?? '',
      'tinBranchSuffix': b?.tinBranchSuffix ?? '',
    });
  }

  Future<void> _save() async {
    final saved = widget.branch;
    final draft = values;
    // An edit without a suffix would reset the registered one.
    final found = validateBranchDraft(
      draft,
      suffixRequired: saved != null && saved.tinBranchSuffix.isNotEmpty,
    );
    if (!check(found)) return;
    await send(
      (repo, key) => repo.saveBranch({
        if (saved != null) 'id': saved.id,
        'code': draft['code'],
        'name': draft['name'],
        'address': draft['address'],
        if (draft['tinBranchSuffix']!.isNotEmpty)
          'tinBranchSuffix': draft['tinBranchSuffix'],
      }, key: key),
      done: saved == null ? 'Branch added' : 'Branch saved',
    );
  }

  @override
  Widget build(BuildContext context) {
    final saved = widget.branch;
    return page(
      saved == null ? 'Add branch' : 'Edit branch',
      (canEdit) => [
        FormSection(
          title: 'Branch',
          description: saved == null
              ? null
              : [
                  saved.isHeadOffice ? 'Head office' : 'Branch',
                  if (saved.isActive != null)
                    saved.isActive! ? 'Active' : 'Inactive',
                ].join(' · '),
          children: [
            if (saved != null)
              const Text('Saving does not change issued numbers.'),
            field(
              'code',
              'Series code',
              enabled: canEdit,
              keyboard: TextInputType.number,
              helper:
                  'Three digits; $headOfficeSeriesCode is the head office. '
                  'It cannot change once the branch has a series.',
            ),
            field('name', 'Branch name', enabled: canEdit),
            field('address', 'Address', enabled: canEdit),
          ],
        ),
        FormSection(
          title: 'BIR registration',
          children: [
            field(
              'tinBranchSuffix',
              'Branch code (TIN suffix)',
              enabled: canEdit,
              keyboard: TextInputType.number,
              helper: 'As registered with the BIR; not the series code.',
            ),
          ],
        ),
      ],
      _save,
      formName: 'branch',
      editing: saved != null,
    );
  }
}

/// Add or edit one branch's series for one document type (SET-5).
class SeriesFormScreen extends ConsumerStatefulWidget {
  const SeriesFormScreen({super.key, required this.branch, this.series});

  final RegistryBranch branch;

  /// `null` adds a series.
  final RegistrySeries? series;

  @override
  ConsumerState<SeriesFormScreen> createState() => _SeriesFormScreenState();
}

class _SeriesFormScreenState extends ConsumerState<SeriesFormScreen>
    with _RegistryForm {
  late String? _type = widget.series?.documentType;

  @override
  bool get choiceDirty => _type != widget.series?.documentType;

  @override
  void initState() {
    super.initState();
    final s = widget.series;
    start({
      'prefix': s?.prefix ?? '',
      'startNo': '${s?.startNo ?? 1}',
      'nextNo': '${s?.nextNo ?? 1}',
      'endNo': '${s?.endNo ?? ''}',
      'atpNo': s?.atpNo ?? '',
      'ptuNo': s?.ptuNo ?? '',
    });
  }

  Future<void> _save() async {
    final draft = values;
    final type = _type;
    final found = validateSeriesDraft(draft);
    if (type == null) found['documentType'] = 'Choose a document type.';
    if (!check(found)) return;
    await send(
      (repo, key) => repo.saveSeries({
        'branchCode': widget.branch.code,
        'documentType': type,
        if (!serverSetsPrefix(type!)) 'prefix': draft['prefix'],
        'startNo': int.parse(draft['startNo']!),
        'nextNo': int.parse(draft['nextNo']!),
        'endNo': int.parse(draft['endNo']!),
        'atpNo': draft['atpNo'],
        'ptuNo': draft['ptuNo'],
      }, key: key),
      done: widget.series == null ? 'Series added' : 'Series saved',
    );
  }

  @override
  Widget build(BuildContext context) {
    final rows =
        ref
            .watch(branchRegistryProvider)
            .value
            ?.seriesFor(widget.branch.code) ??
        const <RegistrySeries>[];
    final current = rows.where((row) => row.documentType == _type).firstOrNull;
    final editing = widget.series != null;
    return page(
      editing ? 'Edit series' : 'Add series',
      (canEdit) => [
        FormSection(
          title: 'Series',
          description:
              '${widget.branch.name} · series code ${widget.branch.code}',
          children: [
            if (editing)
              Text(widget.series!.label)
            else
              DropdownButtonFormField<String>(
                initialValue: _type,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: 'Document type',
                  errorText: errors['documentType'],
                  border: const OutlineInputBorder(),
                ),
                items: [
                  // A type that has a series is edited from the list instead.
                  for (final entry in seriesDocumentTypes.entries)
                    if (!rows.any((row) => row.documentType == entry.key))
                      DropdownMenuItem(
                        value: entry.key,
                        child: Text(entry.value),
                      ),
                ],
                onChanged: canEdit
                    ? (value) {
                        _type = value;
                        changed();
                      }
                    : null,
              ),
            if (editing && current != null)
              Text(
                'On the server now: next ${current.nextNo}, last issued '
                '${current.lastIssued ?? 'none'}.',
              ),
            if (_type != null && serverSetsPrefix(_type!))
              Text(
                'The server sets the prefix for this document type'
                '${widget.series == null ? '' : ' (${widget.series!.prefix})'}.',
              )
            else
              field('prefix', 'Prefix (optional)', enabled: canEdit),
          ],
        ),
        FormSection(
          title: 'Numbers',
          children: [
            for (final (key, label) in const [
              ('startNo', 'Range start'),
              ('nextNo', 'Next number'),
              ('endNo', 'Range end'),
            ])
              field(
                key,
                label,
                enabled: canEdit,
                keyboard: TextInputType.number,
              ),
          ],
        ),
        FormSection(
          title: 'BIR authority',
          children: [
            field('atpNo', 'ATP number (optional)', enabled: canEdit),
            field('ptuNo', 'PTU number (optional)', enabled: canEdit),
          ],
        ),
      ],
      _save,
      formName: 'series',
      editing: editing,
    );
  }
}
