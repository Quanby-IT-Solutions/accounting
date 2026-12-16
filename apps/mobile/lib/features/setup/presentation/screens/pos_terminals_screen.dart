import 'dart:convert';

import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/setup/data/pos_terminals.dart';
import 'package:mobile/features/setup/presentation/providers/pos_terminals_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/chunked_list.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/lists/scroll_to_top_button.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';

const _productionMessage =
    'An active production terminal needs this. Keep training mode enabled '
    'until registration is complete.';

const _invalidBanner = 'Not saved. Check the highlighted fields.';

/// The web form's rules (POS Terminals `validateDraft` and its required
/// fields), checked before sending. The server checks them again (SET-6); its
/// answer wins. [others] are the company's other terminals.
Map<String, String> validateTerminalDraft(
  Map<String, String> draft, {
  required int? branchId,
  Iterable<Terminal> others = const [],
}) {
  final errors = <String, String>{};
  String v(String key) => (draft[key] ?? '').trim();
  if (branchId == null) errors['branchId'] = 'Choose a branch.';
  for (final (key, label) in const [
    ('terminalCode', 'Terminal code'),
    ('machineIdentificationNo', 'MIN'),
    ('serialNo', 'Serial number'),
  ]) {
    if (v(key).isEmpty) {
      errors[key] = '$label is required.';
    } else if (others.any((t) => t.text(key).trim() == v(key))) {
      errors[key] = '$label is already used by another terminal.';
    }
  }
  if (draft['status'] == 'Active' && draft['trainingMode'] == 'Disabled') {
    for (final key in const [
      'permitToUseNo',
      'accreditationNo',
      'softwareVersion',
    ]) {
      if (v(key).isEmpty) errors[key] = _productionMessage;
    }
  }
  return errors;
}

/// POS Terminals (SET-6, M20): the company's registered terminals. This phone
/// is not one of them unless somebody registers it by hand.
class PosTerminalsScreen extends ConsumerStatefulWidget {
  const PosTerminalsScreen({super.key});

  @override
  ConsumerState<PosTerminalsScreen> createState() => _PosTerminalsScreenState();
}

class _PosTerminalsScreenState extends ConsumerState<PosTerminalsScreen> {
  final _search = TextEditingController();
  bool _showArchived = false;

  /// RON-318: one status, or `null` for the usual view.
  String? _status;
  final _scroll = ScrollController();
  final _chunks = ChunkedList<Terminal>();

  @override
  void dispose() {
    _scroll.dispose();
    _search.dispose();
    super.dispose();
  }

  Future<void> _open(TerminalRegistry registry, Terminal? terminal) async {
    // An earlier "saved" snackbar must not cover the form's pinned footer.
    ScaffoldMessenger.of(context).removeCurrentSnackBar();
    final saved = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) =>
            TerminalFormScreen(registry: registry, terminal: terminal),
      ),
    );
    if (saved != null && mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(saved)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.grant(GrantRoutes.posTerminals)) {
      return const StateView(ViewState.denied);
    }
    final availability = queueableAvailability(
      access,
      Capability.setupTerminalManage,
      ref.watch(resumeRevalidationProvider),
    );
    final registry = ref.watch(terminalRegistryProvider);
    return switch (registry) {
      AsyncData(:final value) => _list(value, availability, theme),
      AsyncError(:final error) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(terminalRegistryProvider),
      ),
      _ => const StateView(ViewState.loading),
    };
  }

  void _toTop() {
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  bool get _filtered =>
      _search.text.trim().isNotEmpty || _showArchived || _status != null;

  void _clearFilters() {
    setState(() {
      _search.clear();
      _showArchived = false;
      _status = null;
    });
    _toTop();
  }

  bool _onScroll(ScrollNotification notification) {
    if (notification.metrics.axis == Axis.vertical &&
        notification.metrics.extentAfter < 400 &&
        _chunks.hasMore) {
      setState(_chunks.showMore);
    }
    return false;
  }

  /// Client mode, like Customers: 25 rows at a time, search and the
  /// archived switch pinned above them.
  Widget _list(
    TerminalRegistry registry,
    ActionAvailability availability,
    ThemeData theme,
  ) {
    final query = _search.text.trim().toLowerCase();
    final matching = registry.terminals.where((t) {
      if (_status == null
          ? !_showArchived && t.archived
          : t.status != _status) {
        return false;
      }
      if (query.isEmpty) return true;
      return [
        t.terminalCode,
        t.branchName,
        t.machineIdentificationNo,
        t.serialNo,
      ].any((value) => value.toLowerCase().contains(query));
    }).toList();
    _chunks.update(matching, resetKey: (query, _showArchived, _status));
    int counted(String key, String value) =>
        registry.terminals.where((t) => t.text(key) == value).length;
    final shown = _chunks.visible;
    final offered =
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly;
    final enabled = availability == ActionAvailability.enabled;
    final canAdd = enabled && registry.activeBranches.isNotEmpty;
    final reason = !enabled || registry.activeBranches.isEmpty
        ? disabledReason(availability) ??
              (!enabled
                  ? 'Your account can view terminals but not change them.'
                  : 'Add an active branch before adding a terminal.')
        : null;
    // With nothing at all, the empty card carries the one Add button.
    final noData = registry.terminals.isEmpty;
    // UIUX-P5: the one primary action sits in the bar under the list.
    return ActionFooterLayout(
      actions: [
        if (offered && !(noData && canAdd))
          SetupAddBar(
            label: 'Add terminal',
            onPressed: canAdd ? () => _open(registry, null) : null,
            reason: reason,
          ),
      ],
      builder: (context, inline) {
        final header = <Widget>[
          // Large text or a short screen: the action leads the list.
          ...inline.reversed,
          if (reason != null && !offered) ...[
            SetupNote(reason),
            const SizedBox(height: AppSpacing.s12),
          ],
          // An empty list with no search is not a failed search (P9).
          if (noData)
            AppEmptyState(
              kind: EmptyKind.noData,
              icon: Icons.point_of_sale_outlined,
              message: canAdd
                  ? 'No terminals yet. Use Add terminal to register one.'
                  : 'No terminals yet.',
              actionLabel: offered && canAdd ? 'Add terminal' : null,
              onAction: offered && canAdd ? () => _open(registry, null) : null,
            )
          else if (shown.isEmpty)
            query.isNotEmpty || _status != null
                ? AppEmptyState(
                    kind: EmptyKind.noMatch,
                    message: 'No terminals match.',
                    onClearFilters: _clearFilters,
                  )
                : const AppEmptyState(
                    kind: EmptyKind.noData,
                    message:
                        'No active terminals. Turn on Show archived to see the '
                        'archived ones.',
                  ),
        ];
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ListFilterBar(
              search: ListSearchField(
                controller: _search,
                labelText: 'Search terminals',
                onChanged: (_) {
                  setState(() {});
                  _toTop();
                },
              ),
              below: [
                SetupFilterLine(
                  chips: [
                    SetupStatusFilter(
                      value: _status,
                      onChanged: (value) {
                        setState(() => _status = value);
                        _toTop();
                      },
                    ),
                    SetupFilterToggle(
                      label: 'Show archived',
                      value: _showArchived,
                      onChanged: (v) {
                        setState(() => _showArchived = v);
                        _toTop();
                      },
                    ),
                  ],
                  onClear: _filtered ? _clearFilters : null,
                ),
              ],
              countText: noData
                  ? null
                  : 'Showing ${_chunks.visibleCount} of '
                        '${countNoun(matching.length, 'terminal')}',
            ),
            Expanded(
              child: ScrollToTopButton.overlay(
                controller: _scroll,
                list: NotificationListener<ScrollNotification>(
                  onNotification: _onScroll,
                  child: RefreshIndicator(
                    color: BrandColors.accentInk(Theme.of(context).colorScheme),
                    onRefresh: () {
                      setState(_chunks.reset);
                      return ref.refresh(terminalRegistryProvider.future);
                    },
                    child: ListView.builder(
                      controller: _scroll,
                      keyboardDismissBehavior:
                          ScrollViewKeyboardDismissBehavior.onDrag,
                      padding: AppLayout.scrollPadding(
                        context,
                        const EdgeInsets.fromLTRB(
                          AppSpacing.s16,
                          AppSpacing.s8,
                          AppSpacing.s16,
                          AppSpacing.s16,
                        ),
                      ),
                      itemCount: header.length + shown.length + 1,
                      itemBuilder: (context, index) {
                        if (index < header.length) return header[index];
                        index -= header.length;
                        if (index < shown.length) {
                          return SetupGroupRow(
                            index: index,
                            count: shown.length,
                            child: _tile(registry, shown[index]),
                          );
                        }
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            ListFooter(
                              state: _chunks.hasMore
                                  ? ListFooterState.hasMore
                                  : shown.isEmpty
                                  ? ListFooterState.none
                                  : ListFooterState.end,
                              endText: 'All ${shown.length} shown',
                              onLoadMore: () => setState(_chunks.showMore),
                            ),
                            // RON-318: the web's summary figures, under the list.
                            if (!noData)
                              SetupCounts([
                                ('Saved', registry.terminals.length),
                                ('Active', counted('status', 'Active')),
                                (
                                  'Training mode',
                                  counted('trainingMode', 'Enabled'),
                                ),
                                ('Online', counted('onlineStatus', 'Online')),
                              ]),
                          ],
                        );
                      },
                    ),
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }

  /// A flat row: the terminal's code, where it is and its serial, and its
  /// status as a pill at the right.
  Widget _tile(TerminalRegistry registry, Terminal terminal) => EntityRowTile(
    icon: Icons.point_of_sale_outlined,
    title: terminal.terminalCode,
    subtitle: '${terminal.branchName} · ${terminal.serialNo}',
    thirdLine: [
      'MIN ${terminal.machineIdentificationNo}',
      if (terminal.text('trainingMode') == 'Enabled') 'Training',
      if (terminal.seriesExhausted) 'Series used up',
      if (terminal.seriesNearlyExhausted) 'Series nearly used up',
    ].join(' · '),
    status: terminal.status,
    statusTone: terminal.status == 'Active'
        ? StatusTone.info
        : StatusTone.neutral,
    onTap: () => _open(registry, terminal),
  );
}

const _textFields = <(String, String)>[
  ('terminalCode', 'Terminal code'),
  ('machineIdentificationNo', 'Machine Identification Number (MIN)'),
  ('serialNo', 'Serial number'),
  ('model', 'Model'),
  ('softwareVersion', 'Software version'),
  ('permitToUseNo', 'Permit to Use number'),
  ('accreditationNo', 'Accreditation number'),
  ('notes', 'Notes'),
];

/// View, add or edit one terminal, and archive it or restore it to Draft.
class TerminalFormScreen extends ConsumerStatefulWidget {
  const TerminalFormScreen({super.key, required this.registry, this.terminal});

  final TerminalRegistry registry;

  /// `null` adds a new terminal.
  final Terminal? terminal;

  @override
  ConsumerState<TerminalFormScreen> createState() => _TerminalFormScreenState();
}

class _TerminalFormScreenState extends ConsumerState<TerminalFormScreen> {
  late final Map<String, TextEditingController> _text;
  late int? _branchId;
  late String _status;
  late String _trainingMode;
  late String _onlineStatus;
  final _errors = <String, String>{};
  String? _banner;
  bool _busy = false;
  Object? _workspace;
  final _formScroll = ScrollController();

  /// The banner sits at the top of the form; Save is pinned at the bottom.
  void _showBanner() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (_formScroll.hasClients) _formScroll.jumpTo(0);
  });

  /// The intent's key and the body it was made for, kept until the server
  /// answers: the same body again is the same intent (P08, P09).
  String? _key;
  String? _sent;

  /// The last send of [_key] lost its answer, so it may have taken effect.
  bool _unconfirmed = false;

  Terminal? get _saved => widget.terminal;

  @override
  void initState() {
    super.initState();
    final t = _saved;
    _text = {
      for (final (key, _) in _textFields) key: _controller(t?.text(key) ?? ''),
    };
    // A new terminal starts as the web's does: a draft, in training, offline.
    _branchId =
        t?.branchId ??
        (widget.registry.activeBranches.length == 1
            ? widget.registry.activeBranches.single.id
            : null);
    _status = t != null && terminalStatuses.contains(t.status)
        ? t.status
        : 'Draft';
    _trainingMode = t?.text('trainingMode') == 'Disabled'
        ? 'Disabled'
        : 'Enabled';
    _onlineStatus = t?.text('onlineStatus') == 'Online' ? 'Online' : 'Offline';
    _workspace = ref.read(currentWorkspaceProvider);
  }

  /// Rebuilds on a text change, so the discard guard and the footer's status
  /// see typed edits (U2). Focus and cursor moves are ignored.
  TextEditingController _controller(String initial) {
    var last = initial;
    final controller = TextEditingController(text: initial);
    controller.addListener(() {
      if (controller.text == last) return;
      last = controller.text;
      setState(() {});
    });
    return controller;
  }

  @override
  void dispose() {
    _formScroll.dispose();
    for (final c in _text.values) {
      c.dispose();
    }
    super.dispose();
  }

  Map<String, String> get _values => {
    for (final entry in _text.entries) entry.key: entry.value.text.trim(),
    'trainingMode': _trainingMode,
    'onlineStatus': _onlineStatus,
    // An archived terminal stays archived until it is restored.
    'status': _saved?.archived == true ? 'Archived' : _status,
  };

  Future<void> _send(Map<String, Object?> body, {required String done}) async {
    if (_busy) return;
    final workspace = ref.read(currentWorkspaceProvider);
    setState(() {
      _busy = true;
      _banner = null;
      _errors.clear();
    });
    final encoded = jsonEncode(body);
    if (_key == null || _sent != encoded) {
      _key = newIdempotencyKey();
      _sent = encoded;
      _unconfirmed = false;
    }
    try {
      await ref
          .read(terminalRepositoryProvider)
          .save(body, create: _saved == null, key: _key!);
      if (!_stillHere(workspace)) return;
      _key = null;
      ref.invalidate(terminalRegistryProvider);
      if (mounted) Navigator.of(context).pop(done);
    } on DioException catch (error) {
      if (error.error is StaleContextResponse || !_stillHere(workspace)) return;
      if (error.error is QueuedOffline) {
        _key = null;
        if (mounted) Navigator.of(context).pop(queuedMessage);
        return;
      }
      final refusal = terminalRefusalOf(error);
      // The resend of a lost save was refused: the first one may be saved.
      final mayBeSaved =
          _unconfirmed &&
          error.response?.statusCode == 409 &&
          refusal?.field == null;
      setState(() {
        if (!responseLost(error)) _key = null;
        _unconfirmed = responseLost(error);
        final field = refusal?.field == 'branch' ? 'branchId' : refusal?.field;
        if (refusal != null &&
            field != null &&
            (_text.containsKey(field) || field == 'branchId')) {
          _errors[field] = refusal.message;
          _banner = 'Not saved. Check the highlighted field.';
        } else if (mayBeSaved) {
          _banner =
              'Your earlier save may have reached the server. Close this form '
              'and check the list before saving again.';
        } else if (refusal != null) {
          _banner = 'Not saved: ${refusal.message}';
        } else if (error.response?.statusCode == 403) {
          _banner =
              'Not saved. The server did not accept this change for your '
              'account in this workspace.';
        } else if (error.error is WritesPaused) {
          _banner = 'Not saved: $checkingAccessReason';
        } else {
          _banner = responseLost(error)
              ? 'The answer was lost. Your entries are kept. Check the list '
                    'before saving again.'
              : 'Not saved. Your entries are kept. Try again.';
        }
      });
      _showBanner();
      // The server may have saved it: show what it holds now (P08).
      if (responseLost(error)) ref.invalidate(terminalRegistryProvider);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  bool _stillHere(Object? workspace) =>
      mounted && ref.read(currentWorkspaceProvider) == workspace;

  /// SET-6: the production-terminal errors only apply to an Active terminal
  /// with training mode off. Once either is changed back they no longer do,
  /// so they go, and the form's own check banner with them. Errors the
  /// server sent stay.
  void _dropStaleProductionErrors() {
    if (_status == 'Active' && _trainingMode == 'Disabled') return;
    _errors.removeWhere((_, message) => message == _productionMessage);
    if (_errors.isEmpty && _banner == _invalidBanner) _banner = null;
  }

  Future<void> _save() async {
    final values = _values;
    final errors = validateTerminalDraft(
      values,
      branchId: _branchId,
      others: widget.registry.terminals.where((t) => t.id != _saved?.id),
    );
    if (errors.isNotEmpty) {
      setState(() {
        _errors
          ..clear()
          ..addAll(errors);
        _banner = _invalidBanner;
      });
      _showBanner();
      return;
    }
    final saved = _saved;
    await _send(
      saved == null
          ? {...values, 'branchId': _branchId}
          : saved.draft(values, branchId: _branchId),
      done: saved == null ? 'Terminal added' : 'Terminal saved',
    );
  }

  /// Archive, or restore to Draft: the saved record with only its status
  /// changed. Unsaved entries are not sent.
  Future<void> _setStatus(String status) async {
    if (status == 'Archived') {
      final ok = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Archive this terminal?'),
          content: const Text(
            'Issued invoices keep their saved terminal details. You can '
            'restore it later as a draft.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Archive'),
            ),
          ],
        ),
      );
      if (ok != true) return;
    }
    await _send(
      _saved!.draft({'status': status}),
      done: status == 'Archived'
          ? 'Terminal archived'
          : 'Terminal restored as a draft',
    );
  }

  /// What the form held when it opened, to tell real edits apart (U2).
  String? _guardBaseline;
  String get _guardSnapshot => [
    for (final entry in _text.entries) '${entry.key}=${entry.value.text}',
    // Choices count too: a dropdown-only edit is an edit (U2).
    '$_branchId', _status, _trainingMode, _onlineStatus,
  ].join('\u0001');
  bool get _guardDirty => (_guardBaseline ??= _guardSnapshot) != _guardSnapshot;

  @override
  Widget build(BuildContext context) {
    // A switch closes the form: nothing typed for another company is kept
    // or sent (P03).
    ref.listen(currentWorkspaceProvider, (_, next) {
      if (next != _workspace && mounted) Navigator.of(context).maybePop();
    });
    final access = ref.watch(accessProvider).value;
    final availability = access == null
        ? ActionAvailability.hidden
        : queueableAvailability(
            access,
            Capability.setupTerminalManage,
            ref.watch(resumeRevalidationProvider),
          );
    final canEdit = availability == ActionAvailability.enabled && !_busy;
    final saved = _saved;
    final archived = saved?.archived == true;
    return Scaffold(
      appBar: AppCompactHeader.sub(
        leading: UnsavedChangesGuard(
          dirty: _guardDirty,
          formName: 'terminal',
          child: const BackButton(),
        ),
        title: saved == null ? 'Add terminal' : 'Terminal',
      ),
      body: SectionedFormLayout(
        controller: _formScroll,
        banner: _banner == null ? null : FormErrorBanner(message: _banner!),
        footer:
            availability == ActionAvailability.hidden ||
                availability == ActionAvailability.readOnly
            ? null
            : StickyFormFooter(
                status: saved == null
                    ? null
                    : _guardDirty
                    ? 'Unsaved changes'
                    : 'All changes saved',
                primaryLabel: _busy
                    ? 'Saving…'
                    : saved == null
                    ? 'Add terminal'
                    : 'Save terminal',
                onPrimary: canEdit && (saved == null || _guardDirty)
                    ? _save
                    : null,
                secondaryLabel: saved == null
                    ? null
                    : archived
                    ? 'Restore as draft'
                    : 'Archive terminal',
                onSecondary: canEdit && saved != null
                    ? () => _setStatus(archived ? 'Draft' : 'Archived')
                    : null,
              ),
        sections: [
          if (availability != ActionAvailability.enabled)
            SetupNote(
              disabledReason(availability) ??
                  'Your account can view this terminal but not change it.',
            ),
          if (archived) const Text('This terminal is archived.'),
          FormSection(
            title: 'Terminal',
            children: [
              _field('terminalCode', canEdit),
              _field('model', canEdit),
              _field('softwareVersion', canEdit),
              _choice('Training mode', _trainingMode, trainingModes, canEdit, (
                v,
              ) {
                _trainingMode = v;
                _dropStaleProductionErrors();
              }),
              _choice(
                'Connection status',
                _onlineStatus,
                onlineStatuses,
                canEdit,
                (v) => _onlineStatus = v,
              ),
              if (!archived)
                _choice('Status', _status, terminalStatuses, canEdit, (v) {
                  _status = v;
                  _dropStaleProductionErrors();
                }),
              _field('notes', canEdit),
            ],
          ),
          FormSection(
            title: 'Serial & branch',
            children: [
              _branchField(saved, canEdit),
              _field('serialNo', canEdit),
              _field('machineIdentificationNo', canEdit),
              _field('permitToUseNo', canEdit),
              _field('accreditationNo', canEdit),
            ],
          ),
          if (saved != null) _AssignedSeries(saved),
        ],
      ),
    );
  }

  Widget _field(String key, bool canEdit) {
    final (_, label) = _textFields.firstWhere((f) => f.$1 == key);
    return TextFormField(
      controller: _text[key],
      enabled: canEdit,
      maxLines: key == 'notes' ? null : 1,
      decoration: InputDecoration(
        labelText: label,
        errorText: _errors[key],
        errorMaxLines: 4,
        border: const OutlineInputBorder(),
      ),
    );
  }

  /// Branches are chosen and sent by ID. The terminal's own branch stays
  /// listed when it is inactive or outside the selected branch workspace.
  Widget _branchField(Terminal? saved, bool enabled) {
    final active = widget.registry.activeBranches;
    final options = <(int, String)>[
      for (final RegistryBranch branch in active) (branch.id, branch.name),
      if (saved != null && !active.any((b) => b.id == saved.branchId))
        (saved.branchId, saved.branchName),
    ];
    return DropdownButtonFormField<int>(
      initialValue: _branchId,
      isExpanded: true,
      decoration: InputDecoration(
        labelText: 'Branch',
        errorText: _errors['branchId'],
        errorMaxLines: 4,
        border: const OutlineInputBorder(),
      ),
      items: [
        for (final (id, name) in options)
          DropdownMenuItem(value: id, child: Text(name)),
      ],
      onChanged: enabled ? (v) => setState(() => _branchId = v) : null,
    );
  }

  Widget _choice(
    String label,
    String value,
    List<String> options,
    bool enabled,
    void Function(String) set,
  ) => DropdownButtonFormField<String>(
    initialValue: value,
    isExpanded: true,
    decoration: InputDecoration(
      labelText: label,
      border: const OutlineInputBorder(),
    ),
    items: [
      for (final option in options)
        DropdownMenuItem(value: option, child: Text(option)),
    ],
    onChanged: enabled ? (v) => setState(() => set(v ?? value)) : null,
  );
}

/// The invoice series assigned to a terminal, read-only: it is maintained in
/// invoice numbering, and a terminal save never sends it.
class _AssignedSeries extends StatelessWidget {
  const _AssignedSeries(this.terminal);

  final Terminal terminal;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final series = terminal.invoiceSeries;
    final title = terminal.text('seriesDocumentTitle');
    return FormSection(
      title: 'Assigned invoice series',
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              series.isEmpty
                  ? 'No series is assigned.'
                  : [if (title.isNotEmpty) title, series].join(': '),
            ),
            if (terminal.seriesExhausted)
              const Text('This series is used up.')
            else if (terminal.seriesNearlyExhausted)
              const Text('This series is nearly used up.'),
            Text(
              'Read-only here. A terminal save does not change it.',
              style: theme.textTheme.bodySmall,
            ),
          ],
        ),
      ],
    );
  }
}
