import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/admin_write.dart';
import 'package:mobile/features/admin/data/platform_admin.dart';
import 'package:mobile/features/admin/presentation/admin_form.dart';
import 'package:mobile/features/admin/presentation/admin_share.dart';
import 'package:mobile/features/admin/presentation/admin_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The Incident Reports screen's route (Setup → Incident Reports).
const incidentReportsPath = '/more/incident-reports';

const _categories = {
  'security': 'Security or privacy',
  'integrity': 'Record integrity',
  'availability': 'Service availability',
  'transmission': 'Transmission',
  'other': 'Other',
};
const _severities = {
  'low': 'Low',
  'moderate': 'Moderate',
  'high': 'High',
  'critical': 'Critical',
};
const _signalLabels = {
  'document-archive': ('Archive processing failure', 'Document created'),
  'buyer-delivery': ('Buyer email delivery failure', 'Delivery failed'),
  'legacy-eis-rejection': (
    'Legacy EIS certification rejection',
    'Attempt completed',
  ),
  'legacy-eis-retry': (
    'Legacy EIS certification retry required',
    'Attempt completed',
  ),
  'legacy-eis-review': (
    'Legacy EIS certification attempt needs review',
    'Attempt completed',
  ),
  'legacy-eis-integrity': (
    'Legacy EIS certification integrity check failed',
    'Attempt completed',
  ),
  'legacy-eis-configuration': (
    'Legacy EIS certification configuration issue',
    'Attempt completed',
  ),
  'reported-critical-incident': (
    'Reported critical incident',
    'Assessment recorded',
  ),
};

String _when(Object? instant, [String missing = 'Unrecorded']) {
  final parsed = DateTime.tryParse('${instant ?? ''}');
  return parsed == null ? missing : formatManilaInstant(parsed);
}

String _category(Json entry) =>
    _categories[entry['category']] ?? 'Unclassified';

List<(String, String)> _facts(Json entry) => [
  ('Discovered', _when(entry['discoveredAt'])),
  (
    '24-hour reporting deadline',
    _when(entry['reportingDeadline'], 'Discovery time required'),
  ),
  ('Contained', _when(entry['containedAt'])),
  ('Resolved', _when(entry['resolvedAt'], 'Open')),
];

List<(String, String?)> _assessment(Json entry) => [
  ('Severity', _severities[entry['assessmentSeverity']] ?? 'Unassessed'),
  ('Investigation findings', entry['investigationFindings'] as String?),
  ('Evidence reference', entry['investigationReference'] as String?),
  ('Containment action', entry['containmentAction'] as String?),
];

/// The web's downloaded text draft, line for line.
String incidentDraft(Json entry, String companyId) => [
  'Incident report draft #${entry['id']}',
  'Workspace $companyId',
  'Category · ${_category(entry)}',
  for (final (label, value) in _facts(entry))
    '$label · $value (Philippine time)',
  '',
  'Nature of the incident',
  '${entry['nature']}',
  '',
  'Affected systems',
  '${entry['affectedSystems']}',
  '',
  for (final (label, value) in _assessment(entry))
    '$label · ${value ?? 'Unrecorded'}',
  '',
  'Corrective action',
  entry['correctiveAction'] as String? ?? 'Pending',
  '',
  'Recurrence prevention',
  entry['prevention'] as String? ?? 'Pending',
].join('\n');

/// RON-322: platform administrators only, as on the web.
class IncidentReportsScreen extends StatelessWidget {
  const IncidentReportsScreen({super.key});

  @override
  Widget build(BuildContext context) => AdminGate(
    allowed: (facts) => facts.isPlatformAdmin,
    builder: (_) => const _Incidents(),
  );
}

class _Incidents extends ConsumerStatefulWidget {
  const _Incidents();

  @override
  ConsumerState<_Incidents> createState() => _IncidentsState();
}

class _IncidentsState extends ConsumerState<_Incidents> {
  final _writes = AdminWrites();
  String? _beforeId;
  String? _notice;
  bool _failed = false;

  String get _companyId => ref.read(currentWorkspaceProvider)!.companyId;

  void _reload() {
    ref.invalidate(incidentListProvider);
    ref.invalidate(incidentSignalsProvider);
  }

  /// One form, one write; the history is read again however it ended.
  Future<void> _record({
    required String title,
    required String action,
    required List<AdminField> fields,
    required WriteOperation operation,
    required String path,
    required Map<String, Object?> Function(Map<String, String> values) body,
    required String Function(Object? id) done,
    bool withRequestId = false,
  }) async {
    Object? id;
    final saved = await showAdminForm(
      context,
      title: title,
      action: action,
      fields: fields,
      submit: (values) async {
        final data = {'companyId': _companyId, ...body(values)};
        final repository = ref.read(platformAdminRepositoryProvider);
        final outcome = await _writes.send(operation, {'path': path, ...data}, (
          options,
        ) async {
          final answer = await repository.post(path, {
            ...data,
            if (withRequestId) 'requestId': options.extra![idempotencyKeyExtra],
          }, options);
          id = asJson(answer)['id'];
        });
        return outcome == AdminWriteOutcome.done
            ? null
            : adminFailureMessage(outcome);
      },
    );
    if (!mounted) return;
    setState(() {
      _notice = saved ? done(id) : null;
      _failed = false;
      if (saved && withRequestId) _beforeId = null;
    });
    _reload();
  }

  Future<void> _create() => _record(
    title: 'Record an incident',
    action: 'Record incident',
    operation: WriteOperation.incidentCreate,
    path: '/incident-reports',
    withRequestId: true,
    fields: const [
      AdminField(
        'category',
        'Category',
        kind: AdminFieldKind.choice,
        options: _categories,
        help:
            'Use Security or privacy for cybersecurity events, '
            'vulnerabilities, unauthorized disclosures, and breaches.',
      ),
      AdminField(
        'discoveredAt',
        'Discovered at',
        kind: AdminFieldKind.dateTime,
      ),
      AdminField(
        'nature',
        'Nature of the incident',
        kind: AdminFieldKind.multiline,
        maxLength: 2000,
      ),
      AdminField(
        'affectedSystems',
        'Affected systems',
        kind: AdminFieldKind.multiline,
        maxLength: 1000,
      ),
    ],
    body: (values) => values,
    done: (id) => 'Incident #$id recorded.',
  );

  Future<void> _assess(Json entry) => _record(
    title: 'Assessment of incident #${entry['id']}',
    action: 'Save assessment',
    operation: WriteOperation.incidentProgress,
    path: '/incident-reports/${entry['id']}/progress',
    fields: [
      AdminField(
        'severity',
        'Severity',
        kind: AdminFieldKind.choice,
        options: _severities,
        initial: entry['assessmentSeverity'] as String? ?? '',
      ),
      AdminField(
        'investigationFindings',
        'Investigation findings',
        kind: AdminFieldKind.multiline,
        maxLength: 3000,
        initial: entry['investigationFindings'] as String? ?? '',
      ),
      AdminField(
        'investigationReference',
        'Internal evidence reference',
        maxLength: 100,
        pattern: r'^[A-Za-z0-9][A-Za-z0-9._\-]{0,99}$',
        optional: true,
        initial: entry['investigationReference'] as String? ?? '',
      ),
    ],
    body: (values) => {
      'entry': {'stage': 'assessment', ...values},
    },
    done: (_) => 'Assessment recorded for incident #${entry['id']}.',
  );

  Future<void> _contain(Json entry) => _record(
    title: 'Containment of incident #${entry['id']}',
    action: 'Save containment',
    operation: WriteOperation.incidentProgress,
    path: '/incident-reports/${entry['id']}/progress',
    fields: const [
      AdminField('containedAt', 'Contained at', kind: AdminFieldKind.dateTime),
      AdminField(
        'containmentAction',
        'Containment action',
        kind: AdminFieldKind.multiline,
        maxLength: 3000,
      ),
    ],
    body: (values) => {
      'entry': {'stage': 'containment', ...values},
    },
    done: (_) => 'Containment recorded for incident #${entry['id']}.',
  );

  Future<void> _resolve(Json entry) {
    final contained = entry['containedAt'] as String?;
    return _record(
      title: 'Resolution of incident #${entry['id']}',
      action: 'Save resolution',
      operation: WriteOperation.incidentResolve,
      path: '/incident-reports/${entry['id']}/resolve',
      fields: [
        if (contained == null)
          const AdminField(
            'containedAt',
            'Contained at',
            kind: AdminFieldKind.dateTime,
          ),
        const AdminField(
          'resolvedAt',
          'Resolved at',
          kind: AdminFieldKind.dateTime,
        ),
        const AdminField(
          'correctiveAction',
          'Corrective action',
          kind: AdminFieldKind.multiline,
          maxLength: 3000,
        ),
        const AdminField(
          'prevention',
          'Recurrence prevention',
          kind: AdminFieldKind.multiline,
          maxLength: 3000,
        ),
      ],
      body: (values) => {'containedAt': ?contained, ...values},
      done: (_) => 'Resolution recorded for incident #${entry['id']}.',
    );
  }

  Future<void> _download(Json entry) async {
    final shared = await shareAdminText(
      ref,
      name: 'incident-report-${entry['id']}.txt',
      mimeType: 'text/plain',
      text: incidentDraft(entry, _companyId),
    );
    if (mounted && !shared) {
      setState(() {
        _notice = 'The draft could not be shared.';
        _failed = true;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final workspace = ref.watch(currentWorkspaceProvider);
    if (workspace == null) return const StateView(ViewState.loading);
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final signals = ref.watch(incidentSignalsProvider);
    final list = ref.watch(incidentListProvider(_beforeId));
    final paused = adminPausedReason(ref);
    final notice = _notice;

    return RefreshIndicator(
      onRefresh: () {
        ref.invalidate(incidentSignalsProvider);
        return ref.refresh(incidentListProvider(_beforeId).future);
      },
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Text(
            'Record incidents in the current workspace and download written '
            'report drafts for review. Enter all times in Philippine time.',
            style: helper,
          ),
          const SizedBox(height: AppSpacing.s12),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: AdminAction(
              label: 'Record incident',
              icon: Icons.add,
              onPressed: paused != null || !list.hasValue ? null : _create,
            ),
          ),
          const SizedBox(height: AppSpacing.s16),
          if (notice != null) AdminNotice(notice, failed: _failed),
          if (paused != null) AdminNotice(paused, failed: true),
          Text(
            'Incident signals for review',
            style: AppTypography.sectionTitle(theme),
          ),
          ...signals.when(
            skipLoadingOnRefresh: false,
            loading: () => [const StateView(ViewState.loading)],
            error: (error, _) => [
              StateView(
                viewStateForError(error),
                onRetry: () => ref.invalidate(incidentSignalsProvider),
              ),
            ],
            data: (rows) => [
              if (rows.isEmpty)
                Text(
                  'No incident signals found in this workspace.',
                  style: helper,
                )
              else ...[
                Text(
                  'Use the source reference when documenting the '
                  'investigation.',
                  style: helper,
                ),
                for (final row in rows)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      _signalLabels[row['source']]?.$1 ?? '${row['source']}',
                    ),
                    subtitle: Text(
                      '${row['reference']} · '
                      '${_signalLabels[row['source']]?.$2 ?? ''} '
                      '${_when(row['sourceAt'])}',
                    ),
                  ),
              ],
            ],
          ),
          const SizedBox(height: AppSpacing.s24),
          Text('Incident history', style: AppTypography.sectionTitle(theme)),
          const SizedBox(height: AppSpacing.s8),
          ...list.when(
            skipLoadingOnRefresh: false,
            loading: () => [const StateView(ViewState.loading)],
            error: (error, _) => [
              StateView(
                viewStateForError(error),
                onRetry: () => ref.invalidate(incidentListProvider(_beforeId)),
              ),
            ],
            data: (page) => [
              if (page.entries.isEmpty)
                Text('No incidents recorded.', style: helper),
              for (final entry in page.entries) ...[
                _entry(theme, entry, paused == null),
                const SizedBox(height: AppSpacing.s12),
              ],
              Wrap(
                spacing: AppSpacing.s8,
                runSpacing: AppSpacing.s8,
                children: [
                  if (_beforeId != null)
                    AdminAction(
                      label: 'Latest incidents',
                      icon: Icons.chevron_left,
                      onPressed: () => setState(() => _beforeId = null),
                    ),
                  if (page.nextCursor != null)
                    AdminAction(
                      label: 'Older incidents',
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

  Widget _entry(ThemeData theme, Json entry, bool enabled) {
    final resolved = entry['resolvedAt'] != null;
    return GroupedListCard(
      children: [
        Padding(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Incident #${entry['id']} · ${_category(entry)}',
                style: AppTypography.rowTitle(theme),
              ),
              const SizedBox(height: AppSpacing.s8),
              Text('${entry['nature']}'),
              Text('Affected systems · ${entry['affectedSystems']}'),
              const SizedBox(height: AppSpacing.s8),
              for (final (label, value) in _facts(entry)) FactRow(label, value),
              for (final (label, value) in _assessment(entry))
                if (value != null) FactRow(label, value),
              if (resolved) ...[
                FactRow(
                  'Corrective action',
                  entry['correctiveAction'] as String? ?? 'Unrecorded',
                ),
                FactRow(
                  'Recurrence prevention',
                  entry['prevention'] as String? ?? 'Unrecorded',
                ),
              ],
              const SizedBox(height: AppSpacing.s12),
              Wrap(
                spacing: AppSpacing.s8,
                runSpacing: AppSpacing.s8,
                children: [
                  AdminAction(
                    label: 'Download report draft',
                    icon: Icons.download,
                    onPressed: () => _download(entry),
                  ),
                  if (!resolved) ...[
                    AdminAction(
                      label: entry['assessmentSeverity'] == null
                          ? 'Record assessment'
                          : 'Update assessment',
                      icon: Icons.rule,
                      onPressed: enabled ? () => _assess(entry) : null,
                    ),
                    if (entry['containedAt'] == null)
                      AdminAction(
                        label: 'Record containment',
                        icon: Icons.shield_outlined,
                        onPressed: enabled ? () => _contain(entry) : null,
                      ),
                    AdminAction(
                      label: 'Record resolution',
                      icon: Icons.task_alt,
                      onPressed: enabled ? () => _resolve(entry) : null,
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}
