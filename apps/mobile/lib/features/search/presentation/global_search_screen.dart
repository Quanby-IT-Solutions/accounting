/// Search (RON-332): the web's Ctrl/Cmd+K on a phone. Pages the account may
/// open, then the workspace's matching records; a tap opens the screen, as on
/// the web (a record opens its list).
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/search/data/global_search.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

class GlobalSearchScreen extends ConsumerStatefulWidget {
  const GlobalSearchScreen({super.key});

  @override
  ConsumerState<GlobalSearchScreen> createState() => _GlobalSearchScreenState();
}

class _GlobalSearchScreenState extends ConsumerState<GlobalSearchScreen> {
  final _query = TextEditingController();
  final _focus = FocusNode();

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

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    Widget body;
    if (access == null || workspace == null) {
      body = const StateView(ViewState.loading);
    } else {
      final records = ref.watch(searchRecordsProvider);
      // Records of a workspace being left are never shown (P03).
      final loaded = records.isReloading ? null : records.value;
      final results = searchEntries([
        ...pageEntries(access),
        ...?loaded?.entries,
      ], _query.text);
      final pages = results.where((r) => !r.isRecord).toList();
      final data = results.where((r) => r.isRecord).toList();
      body = Column(
        children: [
          ListFilterBar(
            search: ListSearchField(
              controller: _query,
              focusNode: _focus,
              labelText: 'Search',
              hintText: 'Pages, customers, products, branches',
              onChanged: (_) => setState(() {}),
            ),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.s16,
                AppSpacing.s8,
                AppSpacing.s16,
                AppSpacing.s32,
              ),
              children: [
                if (loaded == null && records.isLoading)
                  Padding(
                    padding: const EdgeInsets.only(bottom: AppSpacing.s8),
                    child: Text(
                      'Loading data...',
                      style: AppTypography.helper(theme),
                    ),
                  ),
                if (loaded?.incomplete ?? records.hasError) ...[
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
                if (results.isEmpty && !records.isLoading)
                  Padding(
                    padding: const EdgeInsets.all(AppSpacing.s24),
                    child: Text(
                      'No page or data found.',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodyMedium,
                    ),
                  ),
                if (pages.isNotEmpty) ...[
                  const AppGroupLabel('Pages'),
                  _group(pages),
                  const SizedBox(height: AppSpacing.s16),
                ],
                if (data.isNotEmpty) ...[
                  const AppGroupLabel('Records'),
                  _group(data),
                ],
              ],
            ),
          ),
        ],
      );
    }
    return Scaffold(
      appBar: const AppCompactHeader.sub(title: 'Search'),
      body: SafeArea(top: false, child: body),
    );
  }

  Widget _group(List<SearchEntry> entries) => GroupedListCard(
    dividerIndent: 68,
    children: [
      for (final entry in entries)
        EntityRowTile(
          icon: entry.isRecord
              ? LucideIcons.database
              : shellDestinations
                    .firstWhere((d) => d.id == entry.destinationId)
                    .icon,
          title: entry.title,
          subtitle: entry.description.isEmpty ? null : entry.description,
          subtitleLines: 2,
          showChevron: true,
          onTap: () => context.go(entry.path),
        ),
    ],
  );
}
