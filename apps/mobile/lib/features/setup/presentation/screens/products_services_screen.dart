import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/setup/data/statutory_review.dart';
import 'package:mobile/features/setup/presentation/providers/products_services_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/lists/chunked_list.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/scroll_to_top_button.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:mobile/features/setup/presentation/widgets/statutory_review_section.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/layout/form_pane.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';
import 'package:mobile/shared/widgets/lists/counted_segments.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

final _amount = RegExp(r'^\d{1,14}(\.\d{1,2})?$');

/// The web form's rules (Products and Services `validateDraft` and its
/// required fields), checked before sending. The server checks them again
/// (SET-8 AC1); its answer wins. [create] is true for a new item.
Map<String, String> validateItemDraft(
  Map<String, String> draft, {
  required bool create,
}) {
  final errors = <String, String>{};
  String v(String key) => (draft[key] ?? '').trim();
  final type = v('type');
  if (create && !newItemTypes.contains(type)) {
    errors['type'] = 'Choose Product or Service for a new item.';
  }
  if (v('name').isEmpty) errors['name'] = 'Item name is required.';
  if (v('description').isEmpty) {
    errors['description'] = 'Description is required.';
  }
  if (type == 'Product' && v('sku').isEmpty) {
    errors['sku'] = 'SKU is required for Products.';
  }
  for (final (key, label) in const [
    ('unitPrice', 'Unit price'),
    ('cost', 'Cost'),
  ]) {
    if (!_amount.hasMatch(v(key))) {
      errors[key] = '$label must be zero or a positive amount.';
    }
  }
  return errors;
}

/// Products and Services (SET-8, M22): Products, Services and legacy Fees as
/// tabs, with archived items behind a filter.
class ProductsServicesScreen extends ConsumerStatefulWidget {
  const ProductsServicesScreen({super.key});

  @override
  ConsumerState<ProductsServicesScreen> createState() =>
      _ProductsServicesScreenState();
}

class _ProductsServicesScreenState
    extends ConsumerState<ProductsServicesScreen> {
  final _search = TextEditingController();

  /// An item type, or [_all].
  String _tab = 'Product';
  bool _showArchived = false;

  /// RON-318: one status, or `null` for the usual view.
  String? _status;
  final _scroll = ScrollController();
  final _chunks = ChunkedList<CatalogItem>();

  @override
  void dispose() {
    _scroll.dispose();
    _search.dispose();
    super.dispose();
  }

  Future<void> _open(Catalog catalog, CatalogItem? item) async {
    // An earlier "saved" snackbar must not cover the form's pinned footer.
    ScaffoldMessenger.of(context).removeCurrentSnackBar();
    final type = item == null && catalog.newTypes.contains(_tab) ? _tab : null;
    // RON-379: beside the list on a wide window, full screen otherwise.
    final saved = await openFormPane<String>(
      context,
      ref,
      location: _location(item),
      builder: (_) => ItemFormScreen(
        key: ValueKey(item?.id),
        item: item,
        newTypes: catalog.newTypes,
        initialType: type,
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
    if (!access.grant(GrantRoutes.productsServices)) {
      return const StateView(ViewState.denied);
    }
    final availability = queueableAvailability(
      access,
      Capability.setupCatalogManage,
      ref.watch(resumeRevalidationProvider),
    );
    final catalog = ref.watch(catalogProvider);
    return switch (catalog) {
      AsyncData(:final value) => _list(value, availability, theme),
      AsyncError(:final error) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(catalogProvider),
      ),
      _ => const StateView(ViewState.loading),
    };
  }

  bool get _filtered =>
      _search.text.trim().isNotEmpty || _showArchived || _status != null;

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

  static const _all = 'All';

  /// The groups of the All view, in its order.
  static const _groups = [
    ('Service', 'Services'),
    ('Product', 'Products'),
    ('Fee', 'Fees'),
  ];

  static String _location(CatalogItem? item) =>
      '/more/products-services/${item?.id ?? 'new'}';

  static const _nouns = {
    'Product': 'product',
    'Service': 'service',
    'Fee': 'fee',
  };

  /// The list (client mode, list UX spec): chunks of 25 per tab, reset on
  /// a tab, search or switch change; tabs, search and the archived switch
  /// stay pinned above it.
  Widget _list(
    Catalog catalog,
    ActionAvailability availability,
    ThemeData theme,
  ) {
    final query = _search.text.trim().toLowerCase();
    final listed = catalog.items
        .where(
          (i) =>
              _status == null ? _showArchived || i.active : i.status == _status,
        )
        .toList();
    int countOf(String type) => listed.where((i) => i.type == type).length;
    final inTab = _tab == _all
        ? [
            for (final (type, _) in _groups)
              ...listed.where((i) => i.type == type),
          ]
        : listed.where((i) => i.type == _tab).toList();
    final matching = inTab.where((i) {
      if (query.isEmpty) return true;
      return i.name.toLowerCase().contains(query) ||
          i.sku.toLowerCase().contains(query);
    }).toList();
    _chunks.update(matching, resetKey: (_tab, query, _showArchived, _status));
    final shown = _chunks.visible;
    // The rows, in one hairline group, or one labelled group per type.
    final rows = <Widget>[
      for (final (type, label) in _tab == _all ? _groups : [(_tab, '')])
        if (shown.where((i) => i.type == type).toList() case final group
            when group.isNotEmpty) ...[
          if (label.isNotEmpty) AppGroupLabel(label),
          for (final (index, item) in group.indexed)
            SetupGroupRow(
              index: index,
              count: group.length,
              child: _tile(catalog, item),
            ),
        ],
    ];
    final noun = _nouns[_tab] ?? 'item';
    final offered =
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly;
    final enabled = availability == ActionAvailability.enabled;
    final canAdd = enabled && catalog.newTypes.isNotEmpty;
    final reason = enabled
        ? null
        : disabledReason(availability) ??
              'Your account can view the catalog but not change it.';
    // With nothing at all, the empty card carries the one Add button.
    final noData = catalog.items.isEmpty;
    final count = query.isEmpty
        ? 'Showing ${_chunks.visibleCount} of ${countNoun(inTab.length, noun)}'
        : 'Showing ${_chunks.visibleCount} of '
              '${countNoun(matching.length, 'matching $noun')}';
    // UIUX-P5: the one primary action sits in the bar under the list.
    return ActionFooterLayout(
      actions: [
        if (offered && !(noData && canAdd))
          SetupAddBar(
            label: 'Add item',
            onPressed: canAdd ? () => _open(catalog, null) : null,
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
              icon: Icons.inventory_2_outlined,
              message: 'There are no items in this workspace yet.',
              actionLabel: offered && canAdd ? 'Add item' : null,
              onAction: offered && canAdd ? () => _open(catalog, null) : null,
            )
          else if (shown.isEmpty)
            AppEmptyState(
              kind: EmptyKind.noMatch,
              message: 'No items match.',
              onClearFilters: _filtered ? _clearFilters : null,
            ),
        ];
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ListFilterBar(
              top: [
                CountedSegments<String>(
                  segments: [
                    (_all, 'All', listed.length),
                    ('Service', 'Services', countOf('Service')),
                    ('Product', 'Products', countOf('Product')),
                    if (catalog.items.any((i) => i.type == 'Fee'))
                      ('Fee', 'Fees', countOf('Fee')),
                  ],
                  selected: _tab,
                  onChanged: (tab) {
                    setState(() => _tab = tab);
                    _toTop();
                  },
                ),
              ],
              search: ListSearchField(
                controller: _search,
                labelText: 'Search items',
                hintText: 'Name or code',
                onChanged: (_) => _onSearchChanged(),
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
                      label: 'Show archived and inactive',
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
                      return ref.refresh(catalogProvider.future);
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
                      itemCount: header.length + rows.length + 1,
                      itemBuilder: (context, index) {
                        if (index < header.length) return header[index];
                        index -= header.length;
                        if (index < rows.length) return rows[index];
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
                                ('Total', catalog.items.length),
                                (
                                  'Active',
                                  catalog.items.where((i) => i.active).length,
                                ),
                                (
                                  'For Review',
                                  catalog.items
                                      .where((i) => i.status == 'For Review')
                                      .length,
                                ),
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

  /// A flat row: an icon for the kind of item, its name, code and unit, its
  /// price at the right, its tax code when the server names one, and its
  /// state as a pill when it is not active.
  Widget _tile(Catalog catalog, CatalogItem item) => EntityRowTile(
    selected: isOpenBeside(context, _location(item)),
    showChevron: true,
    icon: switch (item.type) {
      'Service' => Icons.handyman_outlined,
      'Fee' => Icons.receipt_long_outlined,
      _ => Icons.inventory_2_outlined,
    },
    title: item.name,
    subtitle: [
      if (item.sku.isNotEmpty) item.sku,
      if (item.unit.isNotEmpty) item.unit,
    ].join(' · '),
    figure: 'Price ${item.unitPrice}',
    status: item.active ? null : item.status,
    footer: [
      if (item.taxLabel.isNotEmpty)
        Padding(
          padding: EdgeInsets.only(
            left: MediaQuery.textScalerOf(context).scale(1) > 1.5
                ? 0
                : AppSizes.avatar + AppSpacing.s12,
            top: AppSpacing.s4,
          ),
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            child: StatusPill(item.taxLabel, tone: StatusTone.tag),
          ),
        ),
    ],
    onTap: () => _open(catalog, item),
  );
}

const _textFields = <(String, String, TextInputType)>[
  ('name', 'Name', TextInputType.text),
  ('description', 'Description', TextInputType.multiline),
  ('sku', 'SKU', TextInputType.text),
  ('unit', 'Billing unit (optional)', TextInputType.text),
  ('unitPrice', 'Unit price', TextInputType.numberWithOptions(decimal: true)),
  ('cost', 'Cost', TextInputType.numberWithOptions(decimal: true)),
  ('notes', 'Notes', TextInputType.multiline),
];

/// Add or edit one catalog item, and archive or restore it (SET-8).
class ItemFormScreen extends ConsumerStatefulWidget {
  const ItemFormScreen({
    super.key,
    this.item,
    this.newTypes = newItemTypes,
    this.initialType,
  });

  /// `null` adds a new item.
  final CatalogItem? item;

  /// Types a new item may have (the issuing scope's, never Fee).
  final List<String> newTypes;
  final String? initialType;

  @override
  ConsumerState<ItemFormScreen> createState() => _ItemFormScreenState();
}

class _ItemFormScreenState extends ConsumerState<ItemFormScreen> {
  late final Map<String, TextEditingController> _text;
  late String _type;
  late String _status;
  late String _discountable;

  /// SET-11: the web's "Food / restaurant meal" checkbox, as "Yes" or "No".
  late String _isFood;

  /// RON-317: the statutory classification review, as on the web.
  late final StatutoryReview _savedReview;
  late String _review;
  late Set<String> _codes;
  late final TextEditingController _evidence;
  late final TextEditingController _lpg;
  late final TextEditingController _kerosene;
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

  CatalogItem? get _saved => widget.item;

  @override
  void initState() {
    super.initState();
    final i = _saved;
    _text = {
      for (final (key, _, _) in _textFields)
        key: TextEditingController(
          text: i == null
              ? (key == 'unitPrice' || key == 'cost' ? '0.00' : '')
              : i.text(key),
        )..addListener(_changed),
    };
    _type = i != null
        ? i.type
        : widget.initialType ??
              (widget.newTypes.isEmpty ? 'Product' : widget.newTypes.first);
    _status = i == null || !itemStatuses.contains(i.status)
        ? 'Draft'
        : i.status;
    _discountable = i?.text('discountable') == 'Yes' ? 'Yes' : 'No';
    _isFood = i?.text('isFood') == 'Yes' ? 'Yes' : 'No';
    _savedReview = StatutoryReview.of(
      i?.record['statutoryDiscountClassification'],
    );
    _review = _savedReview.review;
    _codes = {..._savedReview.codes};
    _evidence = TextEditingController(text: _savedReview.evidence)
      ..addListener(_changed);
    _lpg = TextEditingController(text: _savedReview.lpgUnitKg)
      ..addListener(_changed);
    _kerosene = TextEditingController(text: _savedReview.keroseneUnitLitres)
      ..addListener(_changed);
    _workspace = ref.read(currentWorkspaceProvider);
  }

  void _changed() => setState(() => _key = null);

  @override
  void dispose() {
    for (final c in [..._text.values, _evidence, _lpg, _kerosene]) {
      c.dispose();
    }
    _formScroll.dispose();
    super.dispose();
  }

  Map<String, String> get _values => {
    for (final entry in _text.entries) entry.key: entry.value.text.trim(),
    'type': _type,
    'discountable': _discountable,
    'isFood': _isFood,
    if (_saved == null || _saved!.status != 'Archived') 'status': _status,
  };

  StatutoryReview get _reviewValue => StatutoryReview(
    review: _review,
    codes: _codes,
    evidence: _evidence.text,
    lpgUnitKg: _lpg.text,
    keroseneUnitLitres: _kerosene.text,
  );

  /// The classification a save carries: none when the review is unchanged, so
  /// the saved one (and who reviewed it) is kept.
  Map<String, Object?> get _classificationEdit =>
      _reviewValue.sameAs(_savedReview)
      ? const {}
      : {'statutoryDiscountClassification': _reviewValue.body};

  Future<void> _send(
    Map<String, String> edits, {
    required String done,
    Map<String, Object?> classification = const {},
  }) async {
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
      final draft = <String, Object?>{
        if (create) 'isFood': _isFood,
        ...create ? edits : _saved!.draft(edits),
        ...classification,
      };
      await ref
          .read(catalogRepositoryProvider)
          .save(draft, create: create, key: key);
      if (!_stillHere(workspace)) return;
      _key = null;
      ref.invalidate(catalogProvider);
      if (mounted) Navigator.of(context).pop(done);
    } on DioException catch (error) {
      if (error.error is StaleContextResponse || !_stillHere(workspace)) return;
      if (error.error is QueuedOffline) {
        _key = null;
        if (mounted) Navigator.of(context).pop(queuedMessage);
        return;
      }
      final refusal = catalogRefusalOf(error);
      setState(() {
        if (!responseLost(error)) _key = null;
        if (refusal != null &&
            refusal.field != null &&
            (_text.containsKey(refusal.field) || refusal.field == 'type')) {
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
    final classification = _classificationEdit;
    final errors = {
      ...validateItemDraft(values, create: _saved == null),
      // A review left as saved is not sent, so it is not checked again.
      if (classification.isNotEmpty) ..._reviewValue.validate(),
    };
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
      done: _saved == null ? 'Item added' : 'Item saved',
      classification: classification,
    );
  }

  Future<void> _setStatus(String status) async {
    if (status == 'Archived') {
      final ok = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Archive this item?'),
          content: const Text(
            'It stops being offered for new invoice lines. Issued invoices '
            'keep their saved prices. You can restore it later.',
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
    }, done: status == 'Archived' ? 'Item archived' : 'Item restored');
  }

  /// What the form held when it opened, to tell real edits apart (U2).
  String? _guardBaseline;
  String get _guardSnapshot => [
    for (final entry in _text.entries) '${entry.key}=${entry.value.text}',
    // Choices count too: a dropdown-only edit is an edit (U2).
    _type, _status, _discountable, _isFood,
    _review, (_codes.toList()..sort()).join(','),
    _evidence.text, _lpg.text, _kerosene.text,
  ].join('\u0001');
  bool get _guardDirty => (_guardBaseline ??= _guardSnapshot) != _guardSnapshot;

  @override
  Widget build(BuildContext context) {
    // A switch closes the form: nothing typed for another company is kept
    // or sent (P03).
    ref.listen(currentWorkspaceProvider, (_, next) {
      if (next != _workspace && mounted) Navigator.of(context).maybePop();
    });
    final theme = Theme.of(context);
    final access = ref.watch(accessProvider).value;
    final availability = access == null
        ? ActionAvailability.hidden
        : queueableAvailability(
            access,
            Capability.setupCatalogManage,
            ref.watch(resumeRevalidationProvider),
          );
    final canEdit = availability == ActionAvailability.enabled && !_busy;
    final saved = _saved;
    final archived = saved?.status == 'Archived';
    final typeOptions = saved == null
        ? widget.newTypes
        : {saved.type, ...widget.newTypes}.toList();
    return Scaffold(
      appBar: AppCompactHeader.sub(
        leading: UnsavedChangesGuard(
          dirty: _guardDirty,
          formName: 'item',
          child: isFormBesideList(context)
              ? const CloseButton()
              : const BackButton(),
        ),
        title: saved == null ? 'Add item' : 'Item',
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
                    ? 'Add item'
                    : 'Save item',
                status: saved == null
                    ? null
                    : _guardDirty
                    ? 'Unsaved changes'
                    : 'All changes saved',
                onPrimary: canEdit && (saved == null || _guardDirty)
                    ? _save
                    : null,
                secondaryLabel: saved == null
                    ? null
                    : archived
                    ? 'Restore item'
                    : 'Archive item',
                onSecondary: canEdit
                    ? () => _setStatus(archived ? 'Active' : 'Archived')
                    : null,
              ),
        sections: [
          if (availability != ActionAvailability.enabled)
            SetupNote(
              disabledReason(availability) ??
                  'Your account can view this item but not change it.',
            ),
          FormSection(
            title: 'Basics',
            children: [
              if (typeOptions.isNotEmpty)
                _choice(
                  'Item type',
                  'type',
                  _type,
                  typeOptions,
                  canEdit,
                  (v) => _type = v,
                ),
              _field('name', canEdit),
              _field('description', canEdit),
              if (_type == 'Product') _field('sku', canEdit),
              if (_type == 'Product' &&
                  saved != null &&
                  saved.barcode.isNotEmpty)
                Text(
                  'Barcode ${saved.barcode} (derived from the SKU)',
                  style: theme.textTheme.bodySmall,
                ),
              _field('unit', canEdit),
            ],
          ),
          FormSection(
            title: 'Pricing & tax',
            children: [
              _field('unitPrice', canEdit),
              _field('cost', canEdit),
              _choice(
                'Discountable',
                'discountable',
                _discountable,
                const ['Yes', 'No'],
                canEdit,
                (v) => _discountable = v,
              ),
              // SET-11: the web's food flag, for every item type. A
              // shared-bill statutory discount needs a food item on the
              // invoice; the server decides it from this saved flag.
              SwitchListTile(
                key: const ValueKey('item-is-food'),
                contentPadding: EdgeInsets.zero,
                title: const Text('Food / restaurant meal'),
                subtitle: const Text(
                  'Turn this on for meals and other food. A shared-bill '
                  'statutory discount is available only when the invoice '
                  'includes one of these items.',
                ),
                value: _isFood == 'Yes',
                onChanged: canEdit
                    ? (v) => setState(() {
                        _isFood = v ? 'Yes' : 'No';
                        _key = null;
                      })
                    : null,
              ),
            ],
          ),
          StatutoryReviewSection(
            value: _reviewValue,
            evidence: _evidence,
            lpgUnitKg: _lpg,
            keroseneUnitLitres: _kerosene,
            errors: _errors,
            enabled: canEdit,
            saved: saved == null
                ? null
                : 'Saved classification: ${saved.statutoryLabel}.'
                      '${_reviewedAt(saved)}',
            onReview: (v) => setState(() {
              _review = v;
              _key = null;
            }),
            onCategory: (code, selected) => setState(() {
              _codes = selected
                  ? {..._codes, code}
                  : {
                      for (final c in _codes)
                        if (c != code) c,
                    };
              _key = null;
            }),
          ),
          FormSection(
            title: 'Status',
            children: [
              if (!archived)
                _choice(
                  'Status',
                  'status',
                  _status,
                  itemStatuses,
                  canEdit,
                  (v) => _status = v,
                ),
              _field('notes', canEdit),
            ],
          ),
        ],
      ),
    );
  }

  /// When the saved classification was reviewed, in Manila time.
  String _reviewedAt(CatalogItem item) {
    final value = item.record['statutoryDiscountClassification'];
    final at = value is Map
        ? DateTime.tryParse('${value['reviewedAt']}')
        : null;
    return at == null ? '' : ' Reviewed ${formatManilaInstant(at)}.';
  }

  Widget _field(String key, bool canEdit) {
    final (_, label, keyboard) = _textFields.firstWhere((f) => f.$1 == key);
    return TextFormField(
      controller: _text[key],
      enabled: canEdit,
      keyboardType: keyboard,
      maxLines: key == 'notes' || key == 'description' ? null : 1,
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
    initialValue: options.contains(value) ? value : null,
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
