import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/setup/presentation/providers/staff_users_provider.dart';
import 'package:mobile/features/setup/presentation/screens/staff_access_form_screen.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Opens [StaffAccessScreen] from User Management; nothing without that page.
class StaffAccessEntry extends ConsumerWidget {
  const StaffAccessEntry({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null || !access.grant(GrantRoutes.userManagement)) {
      return const SizedBox.shrink();
    }
    return OutlinedButton.icon(
      onPressed: () => Navigator.of(context).push<void>(
        MaterialPageRoute(builder: (_) => const StaffAccessScreen()),
      ),
      icon: const Icon(Icons.rule),
      label: const Text('Pages and branch access'),
    );
  }
}

/// The company's users, to choose whose pages and branch to change (SET-10).
class StaffAccessScreen extends ConsumerWidget {
  const StaffAccessScreen({super.key});

  Future<void> _open(BuildContext context, String userId) async {
    final done = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => StaffAccessFormScreen(userId: userId)),
    );
    if (done != null && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(done)));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    return Scaffold(
      appBar: AppBar(title: const Text('Pages and branch access')),
      body: access == null
          ? const StateView(ViewState.loading)
          : !access.grant(GrantRoutes.userManagement)
          ? const StateView(ViewState.denied)
          : switch (ref.watch(staffUsersProvider)) {
              AsyncData(:final value) => RefreshIndicator(
                onRefresh: () => ref.refresh(staffUsersProvider.future),
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    if (value.isEmpty)
                      const Text('No users yet.', textAlign: TextAlign.center),
                    for (final user in value)
                      Card(
                        child: ListTile(
                          onTap: () => _open(context, user.id),
                          title: Text(user.name),
                          subtitle: Text(
                            [
                              user.email,
                              [
                                user.role.label,
                                if (user.isSuspended) 'Inactive',
                              ].join(' · '),
                            ].join('\n'),
                          ),
                          isThreeLine: true,
                          trailing: const Icon(Icons.chevron_right),
                        ),
                      ),
                  ],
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
}
