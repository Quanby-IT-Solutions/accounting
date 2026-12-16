import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/admin_write.dart';
import 'package:mobile/features/admin/data/platform_admin.dart';
import 'package:mobile/features/admin/presentation/admin_form.dart';
import 'package:mobile/features/admin/presentation/admin_widgets.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The Release Log screen's route (Setup → Release Log).
const releaseLogPath = '/more/release-log';

/// `materialChangeImpactLabels`.
const _impacts = {
  'architecture': 'System architecture',
  'functionality': 'Core functionality',
  'data_model': 'Data model',
  'interface': 'Interfaces',
  'hosting': 'Hosting or cloud environment',
  'encryption': 'Encryption',
  'authentication': 'Authentication',
  'data_location': 'Data location',
  'security': 'Security',
  'integrity': 'Integrity',
  'interoperability': 'Interoperability',
  'reliability': 'Reliability',
  'bir_access': 'BIR access',
};

bool _material(Map<String, String> values) =>
    values['classification'] == 'material';

const _fields = [
  AdminField('version', 'Version', maxLength: 80),
  AdminField('buildCommit', 'Build or commit reference', maxLength: 128),
  AdminField(
    'classification',
    'Change classification',
    kind: AdminFieldKind.choice,
    options: {'minor': 'Minor', 'material': 'Material'},
    help:
        'Choose Material for changes to architecture, core functions, '
        'interfaces, hosting, data, security, reliability or BIR access.',
  ),
  AdminField('approver', 'Approver', maxLength: 160),
  AdminField('deployedAt', 'Deployed on', kind: AdminFieldKind.dateTime),
  AdminField(
    'impacts',
    'Affected areas',
    kind: AdminFieldKind.checks,
    options: _impacts,
    visible: _material,
  ),
  AdminField(
    'approvalReference',
    'Approval reference',
    maxLength: 500,
    visible: _material,
  ),
  AdminField(
    'approvedAt',
    'Approved on',
    kind: AdminFieldKind.dateTime,
    visible: _material,
  ),
  AdminField(
    'verificationReference',
    'Verification evidence reference',
    maxLength: 500,
    visible: _material,
  ),
  AdminField(
    'notes',
    'Change summary',
    kind: AdminFieldKind.multiline,
    maxLength: 2000,
  ),
];

/// The body the server takes: a material change carries its review.
Map<String, Object?> releaseBody(Map<String, String> values) => {
  for (final key in [
    'version',
    'buildCommit',
    'approver',
    'deployedAt',
    'notes',
    'classification',
  ])
    key: values[key],
  if (_material(values))
    'materialReview': {
      'impacts': values['impacts']!.split(','),
      'approvalReference': values['approvalReference'],
      'approvedAt': values['approvedAt'],
      'verificationReference': values['verificationReference'],
    },
};

String _when(Object? instant) {
  final parsed = DateTime.tryParse('${instant ?? ''}');
  return parsed == null ? 'Unrecorded' : formatManilaInstant(parsed);
}

/// RON-322: platform administrators only, as on the web.
class ReleaseLogScreen extends StatelessWidget {
  const ReleaseLogScreen({super.key});

  @override
  Widget build(BuildContext context) => AdminGate(
    allowed: (facts) => facts.isPlatformAdmin,
    builder: (_) => const _ReleaseLog(),
  );
}

class _ReleaseLog extends ConsumerStatefulWidget {
  const _ReleaseLog();

  @override
  ConsumerState<_ReleaseLog> createState() => _ReleaseLogState();
}

class _ReleaseLogState extends ConsumerState<_ReleaseLog> {
  final _writes = AdminWrites();
  String? _beforeId;
  String? _notice;

  Future<void> _record() async {
    Object? id;
    final saved = await showAdminForm(
      context,
      title: 'Record a deployment',
      action: 'Record deployment',
      fields: _fields,
      submit: (values) async {
        if (_material(values) &&
            DateTime.parse(
              values['approvedAt']!,
            ).isAfter(DateTime.parse(values['deployedAt']!))) {
          return 'Enter an approval date and time on or before deployment.';
        }
        final body = releaseBody(values);
        final repository = ref.read(platformAdminRepositoryProvider);
        final outcome = await _writes.send(
          WriteOperation.releaseCreate,
          body,
          (options) async => id = asJson(
            await repository.post('/release-log', body, options),
          )['id'],
        );
        return outcome == AdminWriteOutcome.done
            ? null
            : adminFailureMessage(outcome);
      },
    );
    if (!mounted) return;
    setState(() {
      _notice = saved ? 'Release record #$id saved.' : null;
      if (saved) _beforeId = null;
    });
    ref.invalidate(releaseLogProvider);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final list = ref.watch(releaseLogProvider(_beforeId));
    final paused = adminPausedReason(ref);
    final notice = _notice;

    return RefreshIndicator(
      onRefresh: () => ref.refresh(releaseLogProvider(_beforeId).future),
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Text(
            'Record the build, approval and scope of a completed deployment.',
            style: helper,
          ),
          const SizedBox(height: AppSpacing.s12),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: AdminAction(
              label: 'Record deployment',
              icon: Icons.add,
              onPressed: paused != null || !list.hasValue ? null : _record,
            ),
          ),
          const SizedBox(height: AppSpacing.s16),
          if (notice != null) AdminNotice(notice),
          if (paused != null) AdminNotice(paused, failed: true),
          Text('Deployment history', style: AppTypography.sectionTitle(theme)),
          const SizedBox(height: AppSpacing.s8),
          ...list.when(
            skipLoadingOnRefresh: false,
            loading: () => [const StateView(ViewState.loading)],
            error: (error, _) => [
              StateView(
                viewStateForError(error),
                onRetry: () => ref.invalidate(releaseLogProvider(_beforeId)),
              ),
            ],
            data: (page) => [
              if (page.entries.isEmpty)
                Text('No deployments recorded.', style: helper),
              for (final entry in page.entries) ...[
                _entry(theme, entry),
                const SizedBox(height: AppSpacing.s12),
              ],
              Wrap(
                spacing: AppSpacing.s8,
                runSpacing: AppSpacing.s8,
                children: [
                  if (_beforeId != null)
                    AdminAction(
                      label: 'Latest entries',
                      icon: Icons.chevron_left,
                      onPressed: () => setState(() => _beforeId = null),
                    ),
                  if (page.nextCursor != null)
                    AdminAction(
                      label: 'Older entries',
                      icon: Icons.chevron_right,
                      onPressed: () =>
                          setState(() => _beforeId = page.nextCursor),
                    ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _entry(ThemeData theme, Json entry) {
    final helper = AppTypography.helper(theme);
    final review = entry['materialReview'] == null
        ? null
        : asJson(entry['materialReview']);
    final notes = entry['notes'] as String?;
    final createdBy = entry['createdBy'] as String?;
    return GroupedListCard(
      children: [
        Padding(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Version ${entry['version']}',
                style: AppTypography.rowTitle(theme),
              ),
              Text(
                entry['classification'] == 'material' ? 'Material' : 'Minor',
                style: helper,
              ),
              const SizedBox(height: AppSpacing.s8),
              FactRow(
                'Build reference',
                entry['buildCommit'] as String? ?? 'Unrecorded',
              ),
              FactRow('Approver', '${entry['approver']}'),
              FactRow('Deployed (Philippine time)', _when(entry['deployedAt'])),
              FactRow('Recorded (Philippine time)', _when(entry['createdAt'])),
              if (createdBy != null) FactRow('Recorder account ID', createdBy),
              if (review != null) ...[
                FactRow(
                  'Affected areas',
                  (review['impacts'] as List)
                      .map((impact) => _impacts[impact] ?? '$impact')
                      .join(', '),
                ),
                FactRow(
                  'Approved (Philippine time)',
                  _when(review['approvedAt']),
                ),
                FactRow('Approval reference', '${review['approvalReference']}'),
                FactRow(
                  'Verification evidence reference',
                  '${review['verificationReference']}',
                ),
              ] else if (entry['classification'] == 'material')
                Text('Structured review details unavailable.', style: helper),
              if (notes != null && notes.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.s8),
                Text(notes),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
