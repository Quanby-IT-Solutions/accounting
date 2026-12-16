import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/platform_admin.dart';
import 'package:mobile/features/admin/data/system_admin.dart';
import 'package:mobile/features/admin/presentation/system_admin_routes.dart';
import 'package:mobile/features/admin/presentation/system_admin_widgets.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/admin/presentation/system_invoices_screen.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// How often the figures are read again while shown, as on the web.
const systemOverviewInterval = Duration(seconds: 30);

/// The way in, on the dedicated reviewer's first screen. Nothing is shown to
/// a reviewer the server does not let read the system pages.
class SystemAdminEntry extends ConsumerWidget {
  const SystemAdminEntry({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      canViewSystemData(ref.watch(currentUserProvider))
      ? Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.s16),
          child: GroupedListCard(
            children: [
              EntityRowTile(
                icon: Icons.dashboard_outlined,
                title: 'System overview',
                showChevron: true,
                semanticsLabel: 'System overview',
                onTap: () => context.go(systemAdminPath),
              ),
            ],
          ),
        )
      : const SizedBox.shrink();
}

/// RON-368: the web's system administration overview.
class SystemOverviewScreen extends StatelessWidget {
  const SystemOverviewScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      SystemAdminGate(builder: (_) => const _Overview());
}

class _Overview extends ConsumerStatefulWidget {
  const _Overview();

  @override
  ConsumerState<_Overview> createState() => _OverviewState();
}

class _OverviewState extends ConsumerState<_Overview> {
  late final Timer _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(systemOverviewInterval, (_) {
      if (ref.read(appForegroundProvider)) _reload();
    });
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  void _reload() {
    ref.invalidate(systemOverviewProvider);
    ref.invalidate(systemBranchRequestsProvider);
  }

  Future<void> _refresh() async {
    _reload();
    try {
      await ref.read(systemOverviewProvider.future);
    } catch (_) {
      // The screen shows the failure.
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final overview = ref.watch(systemOverviewProvider);
    final requests = ref.watch(systemBranchRequestsProvider);

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(
            AppSpacing.s16,
            AppSpacing.s16,
            AppSpacing.s16,
            AppSpacing.s32,
          ),
        ),
        children: [
          Text(
            'What’s happening across every company.',
            style: AppTypography.helper(theme),
          ),
          const SizedBox(height: AppSpacing.s16),
          ...overview.when(
            // The figures stay while they are read again; a failure replaces
            // them, so old figures are never shown as current.
            skipLoadingOnRefresh: !overview.hasError,
            loading: () => const [StateView(ViewState.loading)],
            error: (error, _) {
              final state = viewStateForError(error);
              return [
                StateView(
                  state,
                  title: state == ViewState.failed
                      ? 'We couldn’t load the overview.'
                      : null,
                  onRetry: _reload,
                ),
              ];
            },
            data: (data) =>
                _figures(data, requests.hasError ? null : requests.value),
          ),
          if (systemPages.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.s24),
            GroupedListCard(
              title: 'All records',
              children: [
                for (final page in systemPages)
                  EntityRowTile(
                    icon: page.icon,
                    title: page.title,
                    showChevron: true,
                    semanticsLabel: page.title,
                    onTap: () => context.go(systemPagePath(page.segment)),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  List<Widget> _figures(Json data, int? branchRequests) {
    final invoices = asJsonList(data['recentInvoices']);
    final activity = asJsonList(data['recentActivity']);
    return [
      GroupedListCard(
        children: [
          _Figure(
            label: 'Applications to review',
            icon: Icons.task_alt,
            value: data['pendingApplications'] as int?,
            path: systemReviewPath,
          ),
          _Figure(
            label: 'Branch requests to review',
            icon: Icons.store_outlined,
            value: branchRequests,
            path: '$systemReviewPath/branches',
          ),
          _Figure(
            label: 'Active companies',
            icon: Icons.business_outlined,
            value: data['companies'] as int?,
            path: systemPagePath('companies'),
          ),
          _Figure(
            label: 'Issued invoices',
            icon: Icons.receipt_long_outlined,
            value: data['issuedInvoices'] as int?,
            path: systemPagePath('invoices'),
          ),
          _Figure(
            label: 'Users',
            icon: Icons.group_outlined,
            value: data['users'] as int?,
            path: systemPagePath('users'),
          ),
        ],
      ),
      const SizedBox(height: AppSpacing.s24),
      GroupedListCard(
        title: 'Latest invoices',
        trailing: const _ViewAll('invoices', 'invoices'),
        children: [
          if (invoices.isEmpty) const _Nothing('No invoices yet.'),
          for (final invoice in invoices) _RecentInvoice(invoice),
        ],
      ),
      const SizedBox(height: AppSpacing.s24),
      GroupedListCard(
        title: 'Latest activity',
        trailing: const _ViewAll('activity', 'activity'),
        children: [
          if (activity.isEmpty) const _Nothing('No activity yet.'),
          for (final event in activity)
            EntityRowTile(
              title: systemActivity(event),
              subtitle: [
                event['userName'] ?? 'System',
                ?event['companyName'],
                systemInstant(event['createdAt']),
              ].join(' · '),
              subtitleLines: 2,
            ),
        ],
      ),
    ];
  }
}

class _RecentInvoice extends StatelessWidget {
  const _RecentInvoice(this.invoice);

  final Json invoice;

  @override
  Widget build(BuildContext context) {
    final status = '${invoice['status']}';
    return EntityRowTile(
      title: systemText(invoice, 'companyName'),
      subtitle:
          '${systemInvoiceNumber(invoice)} · '
          '${systemDate(invoice['issueDate'])}',
      subtitleLines: 2,
      amount: invoice['netAmount']! as String,
      status: systemLabel(status),
      statusTone: systemStatusTone(status),
    );
  }
}

class _Figure extends StatelessWidget {
  const _Figure({
    required this.label,
    required this.icon,
    required this.value,
    this.path,
  });

  final String label;
  final IconData icon;

  /// Null shows the web's dash.
  final int? value;
  final String? path;

  @override
  Widget build(BuildContext context) {
    final count = value;
    final target = path;
    final shown = count == null ? systemNoValue : formatCount(count);
    return EntityRowTile(
      icon: icon,
      title: label,
      figure: shown,
      showChevron: target != null,
      semanticsLabel: '$label, ${count == null ? 'not available' : shown}',
      onTap: target == null ? null : () => context.go(target),
    );
  }
}

class _ViewAll extends StatelessWidget {
  const _ViewAll(this.segment, this.what);

  final String segment;
  final String what;

  @override
  Widget build(BuildContext context) => TextButton(
    style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
    onPressed: () => context.go(systemPagePath(segment)),
    child: Text('View all', semanticsLabel: 'View all $what'),
  );
}

class _Nothing extends StatelessWidget {
  const _Nothing(this.message);

  final String message;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(AppSpacing.s24),
    child: Text(
      message,
      textAlign: TextAlign.center,
      style: AppTypography.helper(Theme.of(context)),
    ),
  );
}
