import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/shared/widgets/theme_mode_toggle.dart';

/// Signed-in placeholder (MOB-1). Workspace selection arrives with MOB-2 and
/// invoicing screens with the mobile hand-off backlog.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final auth = ref.watch(authStateProvider);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Quanby E-Invoicing'),
        actions: const [ThemeModeIconButton()],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Text('Signed in', style: theme.textTheme.headlineSmall),
            const SizedBox(height: 8),
            if (user != null) ...[
              Text(user.name, style: theme.textTheme.titleMedium),
              Text(user.email, style: theme.textTheme.bodyMedium),
            ],
            const SizedBox(height: 24),
            Text(
              'Invoicing on mobile is coming in a later release. Use the web '
              'app for invoices, customers and reports.',
              style: theme.textTheme.bodyMedium,
            ),
            const SizedBox(height: 32),
            OutlinedButton.icon(
              onPressed: auth.isLoading
                  ? null
                  : () => ref.read(authStateProvider.notifier).signOut(),
              icon: const Icon(Icons.logout),
              label: const Text('Sign out'),
            ),
          ],
        ),
      ),
    );
  }
}
