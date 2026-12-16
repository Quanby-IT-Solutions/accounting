import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/setup/data/branch_requests.dart';
import 'package:mobile/features/setup/presentation/providers/branch_requests_provider.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The request form, under Branch & Numbering.
const branchRequestPath = '/more/branch-numbering/request';

/// The web's status words on the branches table.
String branchRequestOwnStatus(BranchRequest request) =>
    request.status == BranchRequestStatus.changesRequested
    ? 'Corrections needed'
    : request.isNew
    ? 'For review'
    : 'Change for review';

/// RON-366: the company's open branch requests with their status, above its
/// branches: correct and send again, or cancel.
class BranchRequestsSection extends ConsumerWidget {
  const BranchRequestsSection({super.key, required this.enabled});

  /// Whether requests may be changed now; the screen says why not.
  final bool enabled;

  Future<void> _cancel(
    BuildContext context,
    WidgetRef ref,
    BranchRequest request, {
    required bool ask,
  }) async {
    final messenger = ScaffoldMessenger.of(context);
    if (ask) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          scrollable: true,
          title: const Text('Cancel this branch request?'),
          content: Text(
            'We’ll stop reviewing ${request.name}. To send it later, you’ll '
            'make a new request.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Keep request'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Cancel request'),
            ),
          ],
        ),
      );
      if (confirmed != true || !context.mounted) return;
    }
    final done = await ref
        .read(branchRequestCancelProvider.notifier)
        .cancel(request);
    if (done) {
      messenger.showSnackBar(
        const SnackBar(content: Text('Branch request cancelled')),
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final requests = ref.watch(branchRequestsProvider);
    final cancel = ref.watch(branchRequestCancelProvider);
    // Every fresh list settles the cancellations whose answer was lost.
    ref.listen(branchRequestsProvider, (_, next) {
      if (next case AsyncData(:final value) when !next.isLoading) {
        ref.read(branchRequestCancelProvider.notifier).reconcile(value);
      }
    });

    final problem = cancel.problem;
    final children = <Widget>[
      if (problem != null)
        OfflineNote(
          problem,
          icon: Icons.error_outline,
          tone: OfflineTone.danger,
          live: true,
        ),
      ...switch (requests) {
        AsyncValue(:final value?) => [
          for (final request in value)
            _RequestCard(
              key: ValueKey('branch-request-${request.id}'),
              request: request,
              busy: cancel.busy == request.id,
              unknown: cancel.unknown.contains(request.id),
              checking: requests.isLoading,
              checked: !requests.hasError,
              onCheck: () => ref.invalidate(branchRequestsProvider),
              onCorrect:
                  enabled &&
                      cancel.busy == null &&
                      !cancel.unknown.contains(request.id) &&
                      request.status == BranchRequestStatus.changesRequested
                  ? () => context.push('$branchRequestPath?id=${request.id}')
                  : null,
              onCancel: enabled && cancel.busy == null
                  ? ({required ask}) => _cancel(context, ref, request, ask: ask)
                  : null,
            ),
        ],
        AsyncError(:final error) => [
          AppErrorState(
            viewStateForError(error),
            title: 'Branch requests could not be loaded',
            onRetry: () => ref.invalidate(branchRequestsProvider),
            retryWhenDenied: true,
          ),
        ],
        _ => const [
          Center(
            child: CircularProgressIndicator(
              semanticsLabel: 'Loading branch requests',
            ),
          ),
        ],
      },
    ];
    if (children.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppGroupLabel('Branch requests'),
        for (final child in children) ...[
          child,
          const SizedBox(height: AppSpacing.s16),
        ],
      ],
    );
  }
}

class _RequestCard extends StatelessWidget {
  const _RequestCard({
    super.key,
    required this.request,
    required this.busy,
    required this.unknown,
    required this.checking,
    required this.checked,
    required this.onCheck,
    required this.onCorrect,
    required this.onCancel,
  });

  final BranchRequest request;
  final bool busy;

  /// A cancellation was sent and its answer never came.
  final bool unknown;
  final bool checking;

  /// The last read of the open requests succeeded, so they are current.
  final bool checked;
  final VoidCallback onCheck;
  final VoidCallback? onCorrect;
  final void Function({required bool ask})? onCancel;

  static const _pad = EdgeInsets.symmetric(
    horizontal: AppSpacing.s16,
    vertical: AppSpacing.s12,
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final returned = request.status == BranchRequestStatus.changesRequested;
    final note = request.reviewNote;
    final cancel = onCancel;
    return GroupedListCard(
      children: [
        EntityRowTile(
          icon: Icons.pending_actions_outlined,
          title: request.name,
          subtitle: request.isNew ? 'New branch' : 'Change to a branch',
          status: branchRequestOwnStatus(request),
          statusTone: returned ? StatusTone.accent : StatusTone.outlined,
        ),
        Padding(
          padding: _pad,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              FactRow('Branch code', request.code, joined: true),
              const SizedBox(height: AppSpacing.s4),
              FactRow(
                'TIN branch suffix',
                request.details[BranchDetail.tinBranchSuffix]!,
                joined: true,
              ),
              const SizedBox(height: AppSpacing.s4),
              Text(
                request.details[BranchDetail.address]!,
                style: AppTypography.helper(theme),
              ),
              if (request.isNew) ...[
                const SizedBox(height: AppSpacing.s8),
                Text(
                  'Its invoice series can be set after approval.',
                  style: AppTypography.helper(theme),
                ),
              ],
            ],
          ),
        ),
        if (returned && (request.corrections.isNotEmpty || note != null))
          Padding(
            padding: _pad,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('What to correct', style: AppTypography.rowTitle(theme)),
                for (final (:item, :remark) in request.corrections) ...[
                  const SizedBox(height: AppSpacing.s4),
                  Text(
                    remark == null || remark.isEmpty
                        ? branchItemLabel(item)
                        : '${branchItemLabel(item)}: $remark',
                  ),
                ],
                if (note != null) ...[
                  const SizedBox(height: AppSpacing.s8),
                  Text('Note from our team: $note'),
                ],
              ],
            ),
          ),
        if (unknown)
          Padding(
            padding: _pad,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                OfflineNote(
                  checking
                      ? 'Checking the request…'
                      : checked
                      ? 'The request is still open. Try again sends the same '
                            'cancellation.'
                      : 'The requests could not be checked. Check again when '
                            'you’re online.',
                  title: 'We couldn’t confirm the cancellation',
                  icon: Icons.help_outline,
                  live: true,
                ),
                const SizedBox(height: AppSpacing.s8),
                Wrap(
                  spacing: AppSpacing.s8,
                  children: [
                    TextButton(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: checking || busy ? null : onCheck,
                      child: const Text('Check again'),
                    ),
                    TextButton(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: checking || !checked || cancel == null
                          ? null
                          : () => cancel(ask: false),
                      child: const Text('Try again'),
                    ),
                  ],
                ),
              ],
            ),
          )
        else
          Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s8,
              vertical: AppSpacing.s4,
            ),
            child: Wrap(
              spacing: AppSpacing.s8,
              children: [
                if (returned)
                  TextButton.icon(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: onCorrect,
                    icon: const Icon(Icons.edit_outlined, size: 18),
                    label: const Text('Correct and send again'),
                  ),
                TextButton.icon(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: cancel == null ? null : () => cancel(ask: true),
                  icon: const Icon(Icons.close, size: 18),
                  label: Text(busy ? 'Cancelling…' : 'Cancel request'),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
