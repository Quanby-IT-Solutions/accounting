import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/admin/presentation/platform_support_actions.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/support/data/service_notices.dart';
import 'package:mobile/features/support/presentation/support_screen.dart';
import 'package:mobile/features/support/presentation/support_writes.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The Service Notices screen's route (More → Service Notices).
const serviceNoticesPath = '/more/service-notices';

/// One page of notices for the current workspace: the latest (`null`) or
/// the one before a notice ID. Fresh, never cached (P03); no automatic
/// retry.
final serviceNoticePageProvider = FutureProvider.autoDispose
    .family<ServiceNoticePage, String?>((ref, beforeId) {
      ref.watch(currentWorkspaceProvider);
      return ref
          .watch(serviceNoticesRepositoryProvider)
          .list(beforeId: beforeId);
    }, retry: (_, _) => null);

/// Whether [page] shows [record]'s notice acknowledged.
bool noticeAcknowledgementApplied(
  OperationRecord record,
  ServiceNoticePage page,
) {
  final id = OperationRecordStore.payloadOf(record)['id'];
  return page.entries.any((n) => n.id == id && n.acknowledgedAt != null);
}

/// Service notices (SUP-2, web parity): the company's active notices, paged,
/// each acknowledged once. Where the server allows it, a platform
/// administrator also publishes and withdraws them (RON-322).
class ServiceNoticesScreen extends ConsumerStatefulWidget {
  const ServiceNoticesScreen({super.key});

  @override
  ConsumerState<ServiceNoticesScreen> createState() =>
      _ServiceNoticesScreenState();
}

class _ServiceNoticesScreenState extends ConsumerState<ServiceNoticesScreen> {
  String? _beforeId;

  Future<void> _acknowledge(String id) async {
    final outcome = await ref.read(serviceNoticeWritesProvider.notifier).send(
      WriteOperation.serviceNoticeAcknowledge,
      {'id': id},
    );
    if (!mounted || outcome == null) return;
    ref.invalidate(serviceNoticePageProvider(_beforeId));
  }

  Future<void> _retry() async {
    await ref.read(serviceNoticeWritesProvider.notifier).retry();
    if (mounted) ref.invalidate(serviceNoticePageProvider(_beforeId));
  }

  @override
  Widget build(BuildContext context) {
    final workspace = ref.watch(currentWorkspaceProvider);
    if (workspace == null) return const StateView(ViewState.loading);
    final theme = Theme.of(context);
    final page = ref.watch(serviceNoticePageProvider(_beforeId));
    final writes = ref.watch(serviceNoticeWritesProvider);
    final revalidation = ref.watch(resumeRevalidationProvider);
    ref.listen(serviceNoticePageProvider(_beforeId), (_, next) {
      final data = next.value;
      if (data == null) return;
      ref
          .read(serviceNoticeWritesProvider.notifier)
          .reconcile((record) => noticeAcknowledgementApplied(record, data));
    });
    final paused = switch (revalidation.phase) {
      RevalidationPhase.idle => null,
      RevalidationPhase.checking => checkingAccessReason,
      RevalidationPhase.unconfirmed => unconfirmedAccessReason,
    };
    final locked = writes.busy || writes.unknown != null || paused != null;
    final message = supportWriteMessage(
      writes.done ?? writes.unknown,
      writes.outcome,
    );

    return RefreshIndicator(
      color: BrandColors.accentInk(theme.colorScheme),
      onRefresh: () => ref.refresh(serviceNoticePageProvider(_beforeId).future),
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton.icon(
              style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: () => context.go(supportPath),
              icon: const Icon(Icons.support_agent_outlined),
              label: const Text('Contact support'),
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          if (message != null) ...[
            supportWriteBanner(
              message: message,
              outcome: writes.outcome!,
              onRetry: writes.unknown == null || writes.busy ? null : _retry,
            ),
            const SizedBox(height: AppSpacing.s16),
          ],
          if (paused != null) ...[
            OfflineNote(paused, icon: Icons.hourglass_empty),
            const SizedBox(height: AppSpacing.s16),
          ],
          ...page.when(
            skipLoadingOnRefresh: false,
            loading: () => [const StateView(ViewState.loading)],
            error: (error, _) => [
              StateView(
                viewStateForError(error),
                onRetry: () =>
                    ref.invalidate(serviceNoticePageProvider(_beforeId)),
              ),
            ],
            data: (data) => [
              if (data.canPublish) ...[
                PublishNoticeButton(
                  enabled: !locked,
                  onChanged: () => ref.invalidate(serviceNoticePageProvider),
                ),
                const SizedBox(height: AppSpacing.s16),
              ],
              AppGroupLabel(
                data.canPublish ? 'Notice history' : 'Active notices',
              ),
              if (data.entries.isEmpty)
                const AppEmptyState(
                  kind: EmptyKind.noData,
                  message: 'No service notices.',
                )
              else
                GroupedListCard(
                  children: [
                    for (final notice in data.entries)
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          _NoticeRow(
                            notice: notice,
                            enabled: !locked,
                            onAcknowledge: () => _acknowledge(notice.id),
                          ),
                          if (data.canPublish && notice.active)
                            WithdrawNoticeButton(
                              noticeId: notice.id,
                              enabled: !locked,
                              onChanged: () =>
                                  ref.invalidate(serviceNoticePageProvider),
                            ),
                        ],
                      ),
                  ],
                ),
              supportPager(
                newer: _beforeId == null
                    ? null
                    : () => setState(() => _beforeId = null),
                newerLabel: 'Latest notices',
                older: data.nextCursor == null
                    ? null
                    : () => setState(() => _beforeId = data.nextCursor),
                olderLabel: 'Older notices',
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _NoticeRow extends StatelessWidget {
  const _NoticeRow({
    required this.notice,
    required this.enabled,
    required this.onAcknowledge,
  });

  final ServiceNotice notice;
  final bool enabled;
  final VoidCallback onAcknowledge;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final acknowledged = notice.acknowledgedAt;
    final receipts = notice.receiptCount;
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(notice.title, style: AppTypography.rowTitle(theme)),
          const SizedBox(height: AppSpacing.s8),
          Wrap(
            spacing: AppSpacing.s8,
            runSpacing: AppSpacing.s4,
            children: [
              StatusPill(notice.kindLabel, tone: StatusTone.tag),
              if (!notice.active)
                const StatusPill('Withdrawn', tone: StatusTone.neutral),
            ],
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(
            '${formatManilaInstant(notice.createdAt)} (Manila)',
            style: AppTypography.helper(theme),
          ),
          const SizedBox(height: AppSpacing.s8),
          Text(notice.body, style: theme.textTheme.bodyMedium),
          if (acknowledged != null) ...[
            const SizedBox(height: AppSpacing.s8),
            Text(
              'Acknowledged ${formatManilaInstant(acknowledged)} (Manila)',
              style: AppTypography.helper(theme),
            ),
          ],
          if (receipts != null) ...[
            const SizedBox(height: AppSpacing.s4),
            Text(
              'Acknowledgments $receipts',
              style: AppTypography.helper(theme),
            ),
          ],
          if (notice.canAcknowledge) ...[
            const SizedBox(height: AppSpacing.s12),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, AppSizes.controlSmall),
                ),
                onPressed: enabled ? onAcknowledge : null,
                icon: const Icon(Icons.done),
                label: const Text('Acknowledge'),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
