import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_lists.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_tools.dart';
import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';

/// The web dashboard's header (RON-458): the greeting, "View invoices" and
/// "Create invoice", each only for someone who may open it.
class DashboardHeader extends ConsumerWidget {
  const DashboardHeader({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final name = ref.watch(authStateProvider).value?.user.name.trim() ?? '';
    final create = dashboardCreateAvailability(ref, access);
    final reason = disabledReason(create);
    final first = name.split(RegExp(r'\s+')).first;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: AppSpacing.s12,
          children: [
            if (name.isNotEmpty) ExcludeSemantics(child: AppAvatar(name: name)),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text('Invoice dashboard', style: AppTypography.helper(theme)),
                  Semantics(
                    header: true,
                    child: Text(
                      name.isEmpty ? 'Welcome back!' : 'Welcome back, $first!',
                      style: AppTypography.screenTitle(theme),
                    ),
                  ),
                  Text(
                    'Manage your invoices, payments and balances in one place.',
                    style: AppTypography.helper(theme),
                  ),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.s12),
        Wrap(
          spacing: AppSpacing.s8,
          runSpacing: AppSpacing.s8,
          children: [
            if (access.can(Capability.invoiceRegisterView))
              OutlinedButton(
                onPressed: () => openInvoiceList(context, ref),
                child: const Text('View invoices'),
              ),
            if (create != ActionAvailability.hidden)
              FilledButton.tonalIcon(
                onPressed: reason == null
                    ? () => context.push(newInvoiceRoute)
                    : null,
                icon: const Icon(Icons.add),
                label: const Text('Create invoice'),
              ),
          ],
        ),
        if (reason != null && create != ActionAvailability.hidden)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s4),
            child: Text(reason, style: AppTypography.helper(theme)),
          ),
      ],
    );
  }
}
