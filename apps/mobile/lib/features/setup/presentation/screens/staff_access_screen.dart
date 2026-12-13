import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/setup/data/staff_users.dart';
import 'package:mobile/features/setup/presentation/providers/staff_users_provider.dart';
import 'package:mobile/features/setup/presentation/screens/staff_access_form_screen.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Opens [StaffAccessScreen] from User Management; nothing without that page.
class StaffAccessEntry extends ConsumerWidget {
  const StaffAccessEntry({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null || !access.grant(GrantRoutes.userManagement)) {
      return const SizedBox.shrink();
    }
    return GroupedListCard(
      children: [
        EntityRowTile(
          title: 'Pages and branch access',
          icon: Icons.rule,
          showChevron: true,
          onTap: () => Navigator.of(context).push<void>(
            MaterialPageRoute(builder: (_) => const StaffAccessScreen()),
          ),
        ),
      ],
    );
  }
}

/// The company's users, to choose whose pages and branch to change (SET-10).
class StaffAccessScreen extends ConsumerStatefulWidget {
  const StaffAccessScreen({super.key});

  /// The search field shows only above this many users.
  static const searchAbove = 15;

  @override
  ConsumerState<StaffAccessScreen> createState() => _StaffAccessScreenState();
}

class _StaffAccessScreenState extends ConsumerState<StaffAccessScreen> {
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _open(String userId) async {
    final done = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => StaffAccessFormScreen(userId: userId)),
    );
    if (done != null && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(done)));
    }
  }

  static String _initials(String name) {
    final words = name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty);
    return words.take(2).map((w) => w.characters.first.toUpperCase()).join();
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    return Scaffold(
      appBar: const AppCompactHeader.sub(title: 'Pages and branch access'),
      body: access == null
          ? const StateView(ViewState.loading)
          : !access.grant(GrantRoutes.userManagement)
          ? const StateView(ViewState.denied)
          : switch (ref.watch(staffUsersProvider)) {
              AsyncData(:final value) => RefreshIndicator(
                color: BrandColors.accentInk(Theme.of(context).colorScheme),
                onRefresh: () => ref.refresh(staffUsersProvider.future),
                child: ListView(
                  padding: AppLayout.scrollPadding(
                    context,
                    const EdgeInsets.all(16),
                  ),
                  children: _rows(value),
                ),
              ),
              AsyncError(:final error) => StateView(
                viewStateForError(error),
                onRetry: () => ref.invalidate(staffUsersProvider),
              ),
              _ => const StateView(ViewState.loading),
            },
    );
  }

  List<Widget> _rows(List<StaffUser> users) {
    if (users.isEmpty) {
      return const [
        AppEmptyState(kind: EmptyKind.noData, message: 'No users yet.'),
      ];
    }
    final searchable = users.length > StaffAccessScreen.searchAbove;
    final query = searchable ? _search.text.trim().toLowerCase() : '';
    final shown = users
        .where(
          (u) =>
              query.isEmpty ||
              u.name.toLowerCase().contains(query) ||
              u.email.toLowerCase().contains(query),
        )
        .toList();
    return [
      if (searchable) ...[
        ListSearchField(
          controller: _search,
          labelText: 'Search users',
          onChanged: (_) => setState(() {}),
        ),
        const SizedBox(height: 12),
      ],
      if (shown.isEmpty)
        AppEmptyState(
          kind: EmptyKind.noMatch,
          message: 'No users match.',
          onClearFilters: () => setState(_search.clear),
        )
      else
        GroupedListCard(
          dividerIndent: 72,
          children: [
            for (final user in shown)
              EntityRowTile(
                onTap: () => _open(user.id),
                initials: _initials(user.name),
                title: user.name,
                subtitle: user.email,
                subtitleLines: 2,
                thirdLine: [
                  user.role.label,
                  if (user.isSuspended) 'Inactive',
                ].join(' · '),
                showChevron: true,
              ),
          ],
        ),
    ];
  }
}
