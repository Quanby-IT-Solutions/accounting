import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/presentation/providers/customers_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/lists/chunked_list.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/scroll_to_top_button.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:mobile/shared/widgets/cards/count_card_row.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/layout/form_pane.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';
import 'package:mobile/shared/widgets/lists/choice_filter_chips.dart';

/// The web form's rules (Customers page `validateDraft`), checked before
/// sending. The server checks them again (SET-7 AC1); its answer wins.
Map<String, String> validateCustomerDraft(Map<String, String> draft) {
  final errors = <String, String>{};
  String v(String key) => (draft[key] ?? '').trim();
  if (v('customerNo').isEmpty) {
    errors['customerNo'] = 'Customer number is required.';
  }
  if (v('name').isEmpty) errors['name'] = 'Customer name is required.';
  if (v('type') != 'Walk-in') {
    for (final (key, label) in const [
      ('tin', 'TIN'),
      ('email', 'Email'),
      ('phone', 'Phone'),
      ('address', 'Address'),
    ]) {
      if (v(key).isEmpty) errors[key] = '$label is required.';
    }
  }
  final limit = v('creditLimit');
  if (limit.isNotEmpty && !RegExp(r'^\d{1,14}(\.\d{1,2})?$').hasMatch(limit)) {
    errors['creditLimit'] = 'Credit limit must be zero or a positive amount.';
  }
  return errors;
}

/// Customers (SET-7, M21): the list, with archived records behind a filter.
class CustomersScreen extends ConsumerStatefulWidget {
  const CustomersScreen({super.key});

  @override
  ConsumerState<CustomersScreen> createState() => _CustomersScreenState();
}

class _CustomersScreenState extends ConsumerState<CustomersScreen> {
  final _search = TextEditingController();
  bool _showArchived = false;

  /// RON-318: one status, or `null` for the usual view.
  String? _status;

  /// RON-379: one customer type, or `null` for every type.
  String? _type;

  /// The count cards are put away while the list is scrolled, as a tab's
  /// title is, or narrowed, so the rows get the room.
  bool _scrolled = false;
  final _scroll = ScrollController();
  final _chunks = ChunkedList<Customer>();

  @override
  void dispose() {
    _scroll.dispose();
    _search.dispose();
    super.dispose();
  }

  Future<void> _open(Customer? customer) async {
    // An earlier "saved" snackbar must not cover the form's pinned footer.
    ScaffoldMessenger.of(context).removeCurrentSnackBar();
    // RON-379: beside the list on a wide window, full screen otherwise.
    final saved = await openFormPane<String>(
      context,
      ref,
      location: _location(customer),
      builder: (_) =>
          CustomerFormScreen(key: ValueKey(customer?.id), customer: customer),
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
    if (!access.grant(GrantRoutes.customers)) {
      return const StateView(ViewState.denied);
    }
    final availability = queueableAvailability(
      access,
      Capability.setupCustomerManage,
      ref.watch(resumeRevalidationProvider),
    );
    final customers = ref.watch(customersProvider);
    return switch (customers) {
      // RON-405: the old walk-in record stays saved, but nobody manages it.
      AsyncData(:final value) => _list(
        [
          for (final customer in value)
            if (!isWalkIn(customer)) customer,
        ],
        availability,
        theme,
      ),
      AsyncError(:final error) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(customersProvider),
      ),
      _ => const StateView(ViewState.loading),
    };
  }

  static String _location(Customer? customer) =>
      '/more/customers/${customer?.id ?? 'new'}';

  bool get _filtered =>
      _search.text.trim().isNotEmpty ||
      _showArchived ||
      _status != null ||
      _type != null;

  /// Whether the chips, the switch and the status filter list [customer].
  bool _listed(Customer customer) =>
      (_type == null || customer.type == _type) &&
      (_status == null
          ? _showArchived || customer.active
          : customer.status == _status);

  void _toTop() {
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  /// A new search shows its results from the top.
  void _onSearchChanged() {
    setState(() {});
    _toTop();
  }

  void _clearFilters() {
    setState(() {
      _search.clear();
      _showArchived = false;
      _status = null;
      _type = null;
    });
    _toTop();
  }

  bool _onScroll(ScrollNotification notification) {
    final metrics = notification.metrics;
    if (metrics.axis != Axis.vertical) return false;
    if (metrics.extentAfter < 400 && _chunks.hasMore) {
      setState(_chunks.showMore);
    }
    final scrolled = CountCardRow.collapses(metrics, collapsed: _scrolled);
    if (scrolled != _scrolled) setState(() => _scrolled = scrolled);
    return false;
  }

  /// The list (client mode, list UX spec): the full array stays in memory,
  /// 25 rows show at a time, and search and the archived switch stay
  /// pinned above it.
  Widget _list(
    List<Customer> all,
    ActionAvailability availability,
    ThemeData theme,
  ) {
    final query = _search.text.trim().toLowerCase();
    final matching = all.where((c) {
      if (!_listed(c)) return false;
      if (query.isEmpty) return true;
      return c.name.toLowerCase().contains(query) ||
          c.customerNo.toLowerCase().contains(query) ||
          c.text('tin').toLowerCase().contains(query);
    }).toList()..sort(_byName);
    final listed = all.where(_listed).length;
    _chunks.update(matching, resetKey: (query, _showArchived, _status, _type));
    final shown = _chunks.visible;
    final offered =
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly;
    final enabled = availability == ActionAvailability.enabled;
    final reason = enabled
        ? null
        : disabledReason(availability) ??
              'Your account can view customers but not change them.';
    // With nothing at all, the empty card carries the one Add button.
    final noData = all.isEmpty;
    final count = query.isEmpty
        ? 'Showing ${_chunks.visibleCount} of '
              '${countNoun(listed, 'customer')}'
        : 'Showing ${_chunks.visibleCount} of '
              '${countNoun(matching.length, 'matching customer')}';
    // UIUX-P5: the one primary action sits in the bar under the list.
    return ActionFooterLayout(
      actions: [
        if (offered && !(noData && enabled))
          SetupAddBar(
            label: 'Add customer',
            onPressed: enabled ? () => _open(null) : null,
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
          if (noData)
            AppEmptyState(
              kind: EmptyKind.noData,
              icon: Icons.people_outline,
              message: 'There are no customers in this workspace yet.',
              actionLabel: offered && enabled ? 'Add customer' : null,
              onAction: offered && enabled ? () => _open(null) : null,
            )
          else if (shown.isEmpty)
            AppEmptyState(
              kind: EmptyKind.noMatch,
              message: 'No customers match.',
              onClearFilters: _filtered ? _clearFilters : null,
            )
          else if (!_filtered)
            AppGroupLabel('${countNoun(matching.length, 'customer')} · A–Z'),
        ];
        // RON-318: the web's summary figures, over the whole loaded list.
        // They stay above the list when the window is tall enough. On a short
        // phone they scroll with the rows; at large text they follow them.
        final largeText = MediaQuery.textScalerOf(context).scale(1) > 1.3;
        final pinCards = !largeText && MediaQuery.sizeOf(context).height >= 700;
        final cards = noData
            ? null
            : CountCardRow([
                CountCard('Total', '${all.length}'),
                CountCard(
                  'Active',
                  '${all.where((c) => c.active).length}',
                  hue: StatusHue.positive,
                ),
                CountCard(
                  'Cash only',
                  '${all.where((c) => c.active && c.arStatus == 'Cash Only').length}',
                  hue: StatusHue.info,
                ),
                CountCard(
                  'Blocked',
                  '${all.where((c) => c.arStatus == 'Blocked').length}',
                  hue: StatusHue.danger,
                ),
              ], collapsed: pinCards && (_scrolled || _filtered));
        if (cards != null && !pinCards && !largeText && !_filtered) {
          header.insertAll(inline.length, [
            cards,
            const SizedBox(height: AppSpacing.s8),
          ]);
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ListFilterBar(
              top: [if (cards != null && pinCards) cards],
              search: ListSearchField(
                controller: _search,
                labelText: 'Search customers',
                hintText: 'Name, number or TIN',
                onChanged: (_) => _onSearchChanged(),
              ),
              below: [
                ChoiceFilterChips<String?>(
                  value: _type,
                  options: const [
                    (null, 'All'),
                    ('Company', 'Companies'),
                    ('Individual', 'Individuals'),
                  ],
                  onChanged: (value) {
                    setState(() => _type = value);
                    _toTop();
                  },
                ),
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
                      label: 'Show archived and inactive',
                      value: _showArchived,
                      onChanged: (value) {
                        setState(() => _showArchived = value);
                        _toTop();
                      },
                    ),
                  ],
                  onClear: _filtered ? _clearFilters : null,
                ),
              ],
              countText: count,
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
                      return ref.refresh(customersProvider.future);
                    },
                    child: ListView.builder(
                      // A new list, from its top, when the label above the rows
                      // comes or goes.
                      key: ValueKey(_filtered),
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
                            child: _tile(shown[index]),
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
                            if (largeText) ?cards,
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

  static int _byName(Customer a, Customer b) {
    final name = a.name.toLowerCase().compareTo(b.name.toLowerCase());
    return name != 0 ? name : a.customerNo.compareTo(b.customerNo);
  }

  /// How a customer may buy, as a tone: the word still says it.
  static StatusTone _standingTone(String arStatus) => switch (arStatus) {
    'Good Standing' => StatusTone.strong,
    'Watchlist' => StatusTone.outlined,
    'Blocked' => StatusTone.danger,
    _ => StatusTone.neutral,
  };

  /// A flat row (UIUX-P5, RON-379): initials, the name, one muted line of
  /// its number and TIN, its type and credit limit, then its AR standing as
  /// a pill. The limit wraps rather than being cut short (UX-016).
  Widget _tile(Customer customer) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final tin = customer.text('tin');
    final type = customer.type.trim();
    final standing = customer.arStatus.trim();
    final limit = customer.creditLimit.isEmpty
        ? 'No credit limit'
        : 'Limit ${formatMoney(customer.creditLimit)}';
    final pills = [
      if (standing.isNotEmpty)
        StatusPill(standing, tone: _standingTone(standing)),
      if (customer.protected && !customer.active)
        const StatusPill('Protected', tone: StatusTone.tag),
    ];
    return EntityRowTile(
      selected: isOpenBeside(context, _location(customer)),
      showChevron: true,
      initials: AppAvatar.initialsOf(customer.name),
      title: customer.name,
      subtitle: tin.isEmpty
          ? customer.customerNo
          : '${customer.customerNo} · $tin',
      status: !customer.active
          ? customer.status
          : customer.protected
          ? 'Protected'
          : null,
      statusTone: customer.active ? StatusTone.tag : null,
      footer: [
        Padding(
          padding: EdgeInsets.only(
            left: MediaQuery.textScalerOf(context).scale(1) > 1.5
                ? 0
                : AppSizes.avatar + AppSpacing.s12,
            top: 2,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                type.isEmpty ? limit : '$type · $limit',
                style: helper.copyWith(
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              if (pills.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.s4),
                Wrap(
                  spacing: AppSpacing.s8,
                  runSpacing: AppSpacing.s4,
                  children: pills,
                ),
              ],
            ],
          ),
        ),
      ],
      onTap: () => _open(customer),
    );
  }
}

const _textFields = <(String, String, TextInputType)>[
  ('customerNo', 'Customer number', TextInputType.text),
  ('name', 'Customer name', TextInputType.text),
  ('tin', 'TIN', TextInputType.text),
  ('email', 'Email', TextInputType.emailAddress),
  ('phone', 'Phone', TextInputType.phone),
  ('address', 'Address', TextInputType.streetAddress),
  (
    'creditLimit',
    'Credit limit',
    TextInputType.numberWithOptions(decimal: true),
  ),
  ('notes', 'Notes', TextInputType.multiline),
];

/// Add or edit one customer, and archive or restore it (SET-7).
class CustomerFormScreen extends ConsumerStatefulWidget {
  const CustomerFormScreen({super.key, this.customer});

  /// `null` adds a new customer.
  final Customer? customer;

  @override
  ConsumerState<CustomerFormScreen> createState() => _CustomerFormScreenState();
}

class _CustomerFormScreenState extends ConsumerState<CustomerFormScreen> {
  late final Map<String, TextEditingController> _text;
  late String _type;
  late String _arStatus;
  final _errors = <String, String>{};
  String? _banner;
  bool _busy = false;
  Object? _workspace;

  /// The intent's key, kept until the server answers (P08, P09).
  String? _key;

  final _formScroll = ScrollController();

  /// The banner sits at the top of the form; Save is pinned at the bottom.
  void _showBanner() {
    if (_formScroll.hasClients) _formScroll.jumpTo(0);
  }

  Customer? get _saved => widget.customer;
  bool get _protected => _saved?.protected ?? false;

  @override
  void initState() {
    super.initState();
    final c = _saved;
    _text = {
      for (final (key, _, _) in _textFields)
        key: TextEditingController(
          text: c == null ? (key == 'creditLimit' ? '0.00' : '') : c.text(key),
        )..addListener(_changed),
    };
    _type = c != null && customerTypes.contains(c.type) ? c.type : 'Company';
    _arStatus = c != null && customerArStatuses.contains(c.arStatus)
        ? c.arStatus
        : 'Good Standing';
    _workspace = ref.read(currentWorkspaceProvider);
  }

  void _changed() => setState(() => _key = null);

  @override
  void dispose() {
    for (final c in _text.values) {
      c.dispose();
    }
    _formScroll.dispose();
    super.dispose();
  }

  Map<String, String> get _values => {
    for (final entry in _text.entries) entry.key: entry.value.text.trim(),
    'type': _type,
    'arStatus': _arStatus,
  };

  Future<void> _send(Map<String, String> edits, {required String done}) async {
    if (_busy) return;
    final workspace = ref.read(currentWorkspaceProvider);
    final create = _saved == null;
    setState(() {
      _busy = true;
      _banner = null;
      _errors.clear();
    });
    final key = _key ??= newIdempotencyKey();
    try {
      final draft = create
          ? <String, Object?>{'status': 'Active', ...edits}
          : _saved!.draft(edits);
      await ref
          .read(customersRepositoryProvider)
          .save(draft, create: create, key: key);
      if (!_stillHere(workspace)) return;
      _key = null;
      ref.invalidate(customersProvider);
      if (mounted) Navigator.of(context).pop(done);
    } on DioException catch (error) {
      if (error.error is StaleContextResponse || !_stillHere(workspace)) return;
      if (error.error is QueuedOffline) {
        _key = null;
        if (mounted) Navigator.of(context).pop(queuedMessage);
        return;
      }
      final refusal = customerRefusalOf(error);
      setState(() {
        if (!responseLost(error)) _key = null;
        if (refusal != null &&
            refusal.field != null &&
            _text.containsKey(refusal.field)) {
          _errors[refusal.field!] = refusal.message;
          _banner = 'Not saved. Check the highlighted field.';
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
              ? 'The answer was lost. Your entries are kept; save again to '
                    'send the same change.'
              : 'Not saved. Your entries are kept. Try again.';
        }
      });
      _showBanner();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  bool _stillHere(Object? workspace) =>
      mounted && ref.read(currentWorkspaceProvider) == workspace;

  Future<void> _save() async {
    final values = _values;
    final errors = validateCustomerDraft(values);
    if (errors.isNotEmpty) {
      setState(() {
        _errors
          ..clear()
          ..addAll(errors);
        _banner = 'Not saved. Check the highlighted fields.';
      });
      _showBanner();
      return;
    }
    await _send(
      values,
      done: _saved == null ? 'Customer added' : 'Customer saved',
    );
  }

  Future<void> _setStatus(String status) async {
    if (status == 'Archived') {
      final ok = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Archive this customer?'),
          content: const Text(
            'It stops being offered for new invoices. Issued invoices keep '
            'their saved buyer details. You can restore it later.',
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
    _key = null;
    await _send({
      'status': status,
    }, done: status == 'Archived' ? 'Customer archived' : 'Customer restored');
  }

  /// What the form held when it opened, to tell real edits apart (U2).
  String? _guardBaseline;
  String get _guardSnapshot => [
    for (final entry in _text.entries) '${entry.key}=${entry.value.text}',
    // Choices count too: a dropdown-only edit is an edit (U2).
    _type, _arStatus,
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
            Capability.setupCustomerManage,
            ref.watch(resumeRevalidationProvider),
          );
    final canEdit = availability == ActionAvailability.enabled && !_busy;
    final saved = _saved;
    final locked = {
      if (_protected) ...['customerNo', 'name'],
    };
    return Scaffold(
      appBar: AppCompactHeader.sub(
        leading: UnsavedChangesGuard(
          dirty: _guardDirty,
          formName: 'customer',
          child: isFormBesideList(context)
              ? const CloseButton()
              : const BackButton(),
        ),
        title: saved == null ? 'Add customer' : 'Customer',
      ),
      body: SectionedFormLayout(
        controller: _formScroll,
        banner: _banner == null ? null : FormErrorBanner(message: _banner!),
        footer:
            availability == ActionAvailability.hidden ||
                availability == ActionAvailability.readOnly
            ? null
            : StickyFormFooter(
                primaryLabel: _busy
                    ? 'Saving…'
                    : saved == null
                    ? 'Add customer'
                    : 'Save customer',
                status: saved == null
                    ? null
                    : _guardDirty
                    ? 'Unsaved changes'
                    : 'All changes saved',
                onPrimary: canEdit && (saved == null || _guardDirty)
                    ? _save
                    : null,
                secondaryLabel: saved == null || _protected
                    ? null
                    : saved.active
                    ? 'Archive customer'
                    : 'Restore customer',
                onSecondary: canEdit && saved != null
                    ? () => _setStatus(saved.active ? 'Archived' : 'Active')
                    : null,
              ),
        sections: [
          if (_protected)
            const SetupNote(
              'Protected walk-in record: its number, type, name and status '
              "can't be changed, and it can't be archived.",
              icon: Icons.lock_outline,
            ),
          if (availability != ActionAvailability.enabled)
            SetupNote(
              disabledReason(availability) ??
                  'Your account can view this customer but not change it.',
            ),
          FormSection(
            title: 'Identity',
            children: [
              _field('customerNo', canEdit, locked),
              _choice(
                'Customer type',
                'type',
                _type,
                customerTypes,
                canEdit && !_protected,
                (v) => _type = v,
              ),
              _field('name', canEdit, locked),
            ],
          ),
          FormSection(title: 'Tax', children: [_field('tin', canEdit, locked)]),
          FormSection(
            title: 'Contact & address',
            children: [
              for (final key in const ['email', 'phone', 'address'])
                _field(key, canEdit, locked),
            ],
          ),
          FormSection(
            title: 'Credit and notes',
            children: [
              _field('creditLimit', canEdit, locked),
              _choice(
                'AR status',
                'arStatus',
                _arStatus,
                customerArStatuses,
                // The walk-in stays Cash Only.
                canEdit && !_protected,
                (v) => _arStatus = v,
              ),
              _field('notes', canEdit, locked),
            ],
          ),
        ],
      ),
    );
  }

  Widget _field(String key, bool canEdit, Set<String> locked) {
    final (_, label, keyboard) = _textFields.firstWhere((f) => f.$1 == key);
    return TextFormField(
      controller: _text[key],
      enabled: canEdit && !locked.contains(key),
      keyboardType: keyboard,
      maxLines: key == 'notes' || key == 'address' ? null : 1,
      decoration: InputDecoration(
        labelText: label,
        errorText: _errors[key],
        errorMaxLines: 3,
        border: const OutlineInputBorder(),
      ),
    );
  }

  Widget _choice(
    String label,
    String key,
    String value,
    List<String> options,
    bool enabled,
    void Function(String) set,
  ) => DropdownButtonFormField<String>(
    initialValue: value,
    isExpanded: true,
    decoration: InputDecoration(
      labelText: label,
      errorText: _errors[key],
      border: const OutlineInputBorder(),
    ),
    items: [
      for (final option in options)
        DropdownMenuItem(value: option, child: Text(option)),
    ],
    onChanged: enabled
        ? (v) => setState(() {
            set(v ?? value);
            _key = null;
          })
        : null,
  );
}
