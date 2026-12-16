/// Search (RON-332, RON-380): the web's Ctrl/Cmd+K on a phone. The
/// workspace's matching records by kind, then the pages the account may open;
/// a tap opens the screen, as on the web (a record opens its list). Invoices
/// are searched by the server, in the register.
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/search/data/global_search.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// What the chips narrow the search to.
enum _Scope {
  all('All'),
  invoices('Invoices'),
  customers('Customers'),
  products('Products');

  const _Scope(this.label);
  final String label;

  /// The one kind of record it shows; `null` for [all] and [invoices].
  SearchSource? get source => switch (this) {
    customers => SearchSource.customers,
    products => SearchSource.products,
    _ => null,
  };

  bool allowed(Access access) => switch (this) {
    all => true,
    invoices => access.can(Capability.invoiceRegisterView),
    customers => access.grant(GrantRoutes.customers),
    products => access.grant(GrantRoutes.productsServices),
  };
}

class GlobalSearchScreen extends ConsumerStatefulWidget {
  const GlobalSearchScreen({super.key});

  @override
  ConsumerState<GlobalSearchScreen> createState() => _GlobalSearchScreenState();
}

class _GlobalSearchScreenState extends ConsumerState<GlobalSearchScreen> {
  final _query = TextEditingController();
  final _focus = FocusNode();
  _Scope _scope = _Scope.all;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _focus.requestFocus();
    });
  }

  @override
  void dispose() {
    _query.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _open(SearchEntry entry) {
    unawaited(rememberSearch(ref, _query.text));
    context.go(entry.path);
  }

  /// The register, searched: the same search its own box sends.
  void _openInvoices(String query) {
    unawaited(rememberSearch(ref, query));
    // Held until this screen goes, so the register finds it set.
    ref.listenManual(invoiceRegisterFiltersProvider, (_, _) {});
    ref
        .read(invoiceRegisterFiltersProvider.notifier)
        .set(ref.read(invoiceRegisterFiltersProvider).copyWith(search: query));
    context.go('/invoices');
  }

  void _searchAgain(String query) {
    _query.value = TextEditingValue(
      text: query,
      selection: TextSelection.collapsed(offset: query.length),
    );
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    final theme = Theme.of(context);
    final Widget body;
    if (access == null || workspace == null) {
      body = const StateView(ViewState.loading);
    } else {
      final scopes = _Scope.values.where((s) => s.allowed(access)).toList();
      final scope = scopes.contains(_scope) ? _scope : _Scope.all;
      body = Column(
        children: [
          ListFilterBar(
            search: Row(
              children: [
                if (ModalRoute.canPopOf(context) ?? false)
                  const Padding(
                    padding: EdgeInsetsDirectional.only(end: AppSpacing.s4),
                    child: BackButton(),
                  ),
                Expanded(
                  child: ListSearchField(
                    controller: _query,
                    focusNode: _focus,
                    labelText: 'Search',
                    hintText: 'Pages, customers, products, branches',
                    onChanged: (_) => setState(() {}),
                    onSubmitted: (query) async {
                      await rememberSearch(ref, query);
                      if (mounted) ref.invalidate(recentSearchesProvider);
                    },
                  ),
                ),
              ],
            ),
            filters: [
              for (final option in scopes)
                _ScopeChip(
                  label: option.label,
                  selected: option == scope,
                  onTap: () => setState(() => _scope = option),
                ),
            ],
          ),
          Expanded(child: _results(theme, access, scope)),
        ],
      );
    }
    return AnnotatedRegion<SystemUiOverlayStyle>(
      // No app bar here to set it: the search field is the header.
      value: theme.brightness == Brightness.dark
          ? SystemUiOverlayStyle.light
          : SystemUiOverlayStyle.dark,
      child: Scaffold(body: SafeArea(child: body)),
    );
  }

  Widget _results(ThemeData theme, Access access, _Scope scope) {
    final records = ref.watch(searchRecordsProvider);
    // Records of a workspace being left are never shown (P03).
    final loaded = records.isReloading ? null : records.value;
    final query = _query.text.trim();
    final results = searchEntries([
      if (scope == _Scope.all) ...pageEntries(access),
      for (final entry in loaded?.entries ?? const <SearchEntry>[])
        if (scope == _Scope.all ||
            (scope.source != null && entry.source == scope.source))
          entry,
    ], query);
    final invoices =
        query.isNotEmpty &&
        (scope == _Scope.all || scope == _Scope.invoices) &&
        _Scope.invoices.allowed(access);
    final readsRecords = scope != _Scope.invoices;
    final recent = ref.watch(recentSearchesProvider);
    final recentTexts = recent.isReloading
        ? const <String>[]
        : recent.value ?? const <String>[];

    final groups = <Widget>[
      for (final source in SearchSource.values) ...[
        ?_group(source.label, [
          for (final entry in results)
            if (entry.source == source) _record(entry, source),
        ]),
        if (source == SearchSource.customers && invoices)
          ?_group('Invoices', [
            EntityRowTile(
              icon: LucideIcons.receiptText,
              title: 'Find “$query”',
              subtitle: 'Search the invoice register',
              subtitleLines: 2,
              status: 'Invoice',
              statusTone: StatusTone.tag,
              onTap: () => _openInvoices(query),
            ),
          ]),
      ],
      ?_group('Pages', [
        for (final entry in results)
          if (!entry.isRecord) _page(entry),
      ]),
    ];
    final recents = recentTexts.isEmpty
        ? null
        : Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const AppGroupLabel('Recent searches'),
              Wrap(
                spacing: AppSpacing.s8,
                children: [
                  for (final text in recentTexts)
                    ActionChip(
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      avatar: const Icon(LucideIcons.history, size: 16),
                      label: Text(text, overflow: TextOverflow.ellipsis),
                      shape: const StadiumBorder(),
                      side: AppSurfaces.hairline(theme.colorScheme),
                      backgroundColor: AppSurfaces.cardFill(theme.colorScheme),
                      onPressed: () => _searchAgain(text),
                    ),
                ],
              ),
              const SizedBox(height: AppSpacing.s16),
            ],
          );
    return ListView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.s16,
        AppSpacing.s8,
        AppSpacing.s16,
        AppSpacing.s32,
      ),
      children: [
        if (readsRecords && loaded == null && records.isLoading)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.s8),
            child: Text('Loading data...', style: AppTypography.helper(theme)),
          ),
        if (readsRecords && (loaded?.incomplete ?? records.hasError)) ...[
          Text(
            'Some records couldn’t be loaded.',
            style: theme.textTheme.bodyMedium,
          ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () => ref.invalidate(searchRecordsProvider),
              child: const Text('Try again'),
            ),
          ),
        ],
        // Before anything is typed the pages are a long list, so what was
        // searched before comes first.
        if (query.isEmpty) ?recents,
        if (query.isEmpty && scope != _Scope.all)
          _note(theme, 'Type to search ${scope.label.toLowerCase()}.')
        else if (readsRecords && results.isEmpty && !records.isLoading)
          _note(theme, 'No page or data found.'),
        ...groups,
        if (query.isNotEmpty) ?recents,
      ],
    );
  }

  Widget _note(ThemeData theme, String text) => Padding(
    padding: const EdgeInsets.all(AppSpacing.s24),
    child: Text(
      text,
      textAlign: TextAlign.center,
      style: theme.textTheme.bodyMedium,
    ),
  );

  Widget? _group(String label, List<Widget> rows) => rows.isEmpty
      ? null
      : Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.s16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AppGroupLabel(label),
              GroupedListCard(dividerIndent: 68, children: rows),
            ],
          ),
        );

  Widget _record(SearchEntry entry, SearchSource source) => EntityRowTile(
    initials: source == SearchSource.customers && entry.name.isNotEmpty
        ? AppAvatar.initialsOf(entry.name)
        : null,
    icon: switch (source) {
      SearchSource.customers => LucideIcons.users,
      SearchSource.products => LucideIcons.package,
      SearchSource.branches => LucideIcons.network,
    },
    title: entry.title,
    subtitle: entry.description.isEmpty ? null : entry.description,
    subtitleLines: 2,
    status: source.noun,
    statusTone: StatusTone.tag,
    onTap: () => _open(entry),
  );

  Widget _page(SearchEntry entry) => EntityRowTile(
    icon: shellDestinations.firstWhere((d) => d.id == entry.destinationId).icon,
    title: entry.title,
    subtitle: entry.description.isEmpty ? null : entry.description,
    subtitleLines: 2,
    status: 'Page',
    statusTone: StatusTone.tag,
    onTap: () => _open(entry),
  );
}

/// One of a row of choices: the chosen one is filled and has a check, so it
/// is never colour only.
class _ScopeChip extends StatelessWidget {
  const _ScopeChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return ChoiceChip(
      materialTapTargetSize: MaterialTapTargetSize.padded,
      selected: selected,
      checkmarkColor: colors.onPrimary,
      backgroundColor: AppSurfaces.cardFill(colors),
      selectedColor: colors.primary,
      shape: const StadiumBorder(),
      side: selected ? BorderSide.none : AppSurfaces.hairline(colors),
      labelStyle: theme.textTheme.labelLarge?.copyWith(
        fontWeight: FontWeight.w600,
        color: selected ? colors.onPrimary : colors.onSurface,
      ),
      label: Text(label),
      onSelected: (_) => onTap(),
    );
  }
}
