import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/admin_write.dart';
import 'package:mobile/features/admin/data/platform_admin.dart';
import 'package:mobile/features/admin/presentation/admin_form.dart';
import 'package:mobile/features/admin/presentation/admin_share.dart';
import 'package:mobile/features/admin/presentation/admin_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The Operations Report screen's route (Setup → Operations Report).
const operationsReportPath = '/more/operations-report';

const _exerciseTypes = {
  'continuity': 'Business continuity',
  'backup': 'Backup',
  'failover': 'Failover',
  'recovery': 'Recovery',
  'incident-response': 'Incident response',
};
const _exerciseResults = {'pass': 'Pass', 'partial': 'Partial', 'fail': 'Fail'};
const _units = {
  'count': '',
  'seconds': ' s',
  'milliseconds': ' ms',
  'mebibytes': ' MiB',
  'percent': '%',
};

const _referencePattern = r'^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$';
const _channelPattern = r'^[\p{L}\p{N}][\p{L}\p{N} ._:\/&\(\)\-]*$';
const _receiptPattern = r'^[A-Za-z0-9][A-Za-z0-9 ._:\/\-]*$';

String _when(Object? instant) {
  final parsed = DateTime.tryParse('${instant ?? ''}');
  return parsed == null ? 'Unrecorded' : formatManilaInstant(parsed);
}

/// A measurement (never money): grouped, at most two decimals.
String formatMeasurement(num value) {
  var text = value.toStringAsFixed(2).replaceFirst(RegExp(r'\.?0+$'), '');
  final parts = text.split('.');
  final grouped = parts.first.replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+(?!\d))'),
    (_) => ',',
  );
  text = parts.length > 1 ? '$grouped.${parts[1]}' : grouped;
  return text;
}

/// RON-322: platform administrators only, as on the web.
class OperationsReportScreen extends StatelessWidget {
  const OperationsReportScreen({super.key});

  @override
  Widget build(BuildContext context) => AdminGate(
    allowed: (facts) => facts.isPlatformAdmin,
    builder: (_) => const _Report(),
  );
}

class _Report extends ConsumerStatefulWidget {
  const _Report();

  @override
  ConsumerState<_Report> createState() => _ReportState();
}

class _ReportState extends ConsumerState<_Report> {
  final _writes = AdminWrites();
  late final _today = BusinessDate.todayInManila();

  /// The web opens on the last 30 days.
  late String _from = BusinessDate.fromPicked(
    _today.toUtcMidnight().subtract(const Duration(days: 29)),
  ).toIso();
  late String _to = _today.toIso();
  late ReportPeriod _period = (from: _from, to: _to);
  String? _notice;
  bool _failed = false;
  bool _busy = false;

  String get _companyId => ref.read(currentWorkspaceProvider)!.companyId;

  void _say(String message, {bool failed = false}) => setState(() {
    _notice = message;
    _failed = failed;
  });

  void _apply() {
    final from = BusinessDate.tryParse(_from), to = BusinessDate.tryParse(_to);
    if (from == null || to == null || from.compareTo(to) > 0) {
      _say('Choose a start date on or before the end date.', failed: true);
      return;
    }
    setState(() {
      _notice = null;
      _period = (from: _from, to: _to);
    });
  }

  Future<String?> _write(
    WriteOperation operation,
    String path,
    Map<String, Object?> body, {
    bool withRequestId = false,
    void Function(Object? answer)? onAnswer,
  }) async {
    final repository = ref.read(platformAdminRepositoryProvider);
    final outcome = await _writes.send(operation, body, (options) async {
      final answer = await repository.post(path, {
        ...body,
        // The intent's key is also its request UUID (P09).
        if (withRequestId) 'requestId': options.extra![idempotencyKeyExtra],
      }, options);
      onAnswer?.call(answer);
    });
    return outcome == AdminWriteOutcome.done
        ? null
        : adminFailureMessage(outcome);
  }

  Future<void> _probe() async {
    setState(() {
      _busy = true;
      _notice = null;
    });
    String? observed;
    final problem = await _write(
      WriteOperation.operationsProbe,
      '/operations-report/probe',
      {'companyId': _companyId},
      withRequestId: true,
      onAnswer: (answer) => observed = _when(asJson(answer)['observedAt']),
    );
    if (!mounted) return;
    _busy = false;
    if (problem == null) {
      _say('Probe saved at $observed.');
      ref.invalidate(operationsReportProvider(_period));
    } else {
      _say(problem, failed: true);
    }
  }

  Future<void> _download(Json report) async {
    final shared = await shareAdminText(
      ref,
      name: 'operations-report-${report['from']}-to-${report['to']}.json',
      mimeType: 'application/json',
      text: '${const JsonEncoder.withIndent('  ').convert(report)}\n',
    );
    if (mounted && !shared) {
      _say('The report could not be shared.', failed: true);
    }
  }

  Future<void> _exercise() async {
    int? saved;
    final done = await showAdminForm(
      context,
      title: 'Record a continuity exercise',
      action: 'Save exercise record',
      intro:
          'Save the outcome of a completed exercise to the company audit '
          'history.',
      fields: [
        const AdminField(
          'exerciseType',
          'Exercise type',
          kind: AdminFieldKind.choice,
          options: _exerciseTypes,
        ),
        AdminField(
          'performedOn',
          'Completed on',
          kind: AdminFieldKind.date,
          lastDate: DateTime(_today.year, _today.month, _today.day),
        ),
        const AdminField(
          'result',
          'Result',
          kind: AdminFieldKind.choice,
          options: _exerciseResults,
        ),
        const AdminField(
          'planVersion',
          'Plan version code',
          maxLength: 64,
          pattern: _referencePattern,
        ),
        const AdminField(
          'evidenceReference',
          'Internal evidence reference',
          maxLength: 64,
          pattern: _referencePattern,
          help: 'Use the internal exercise report code.',
        ),
      ],
      submit: (values) => _write(
        WriteOperation.operationsExercise,
        '/operations-report/exercises',
        {'companyId': _companyId, ...values},
        withRequestId: true,
        onAnswer: (answer) => saved = asJson(answer)['id'] as int?,
      ),
    );
    if (mounted && done) _say('Exercise record $saved saved.');
  }

  Future<void> _prepare() async {
    final done = await showAdminForm(
      context,
      title: 'Prepare filing package',
      action: 'Prepare filing package',
      intro: 'For ${_period.from} to ${_period.to}.',
      fields: const [
        AdminField(
          'financialSustainabilityReference',
          'Financial sustainability evidence reference',
          maxLength: 64,
          pattern: _referencePattern,
          optional: true,
        ),
      ],
      submit: (values) => _write(
        WriteOperation.filingPrepare,
        '/operations-report/filings',
        {
          'companyId': _companyId,
          'from': _period.from,
          'to': _period.to,
          ...values,
        },
        withRequestId: true,
      ),
    );
    if (!mounted) return;
    if (done) _say('Filing package saved.');
    ref.invalidate(operationsFilingsProvider(_period));
  }

  /// The package as saved, shared only when its checksum matches.
  Future<void> _downloadFiling(Json filing) async {
    setState(() {
      _busy = true;
      _notice = null;
    });
    String? problem = 'The package could not be downloaded. Try again.';
    try {
      final file = asJson(
        await ref.read(platformAdminRepositoryProvider).read(
          '/operations-report/filings/${filing['id']}/package',
          {'companyId': _companyId},
        ),
      );
      final payload = file['payload'] as String;
      final name = file['filename'] as String;
      final digest = sha256.convert(utf8.encode(payload)).toString();
      if (digest != filing['sha256'] || file['sha256'] != filing['sha256']) {
        problem =
            'The package failed the checksum verification. Refresh the list '
            'and try again.';
      } else if (RegExp(r'^[A-Za-z0-9_.-]+\.json$').hasMatch(name) &&
          mounted &&
          await shareAdminText(
            ref,
            name: name,
            mimeType: 'application/json',
            text: payload,
          )) {
        problem = null;
      }
    } catch (_) {}
    if (!mounted) return;
    _busy = false;
    _say(problem ?? 'Verified package downloaded.', failed: problem != null);
  }

  Future<void> _publish(Json filing) async {
    final confirmed = await confirmAdminAction(
      context,
      title: 'Share with BIR Monitoring?',
      message:
          'Authorized officers for this workspace will be able to download '
          'this saved package and acknowledge receipt in the portal. Record '
          'official filing receipts separately.',
      action: 'Confirm sharing',
    );
    if (!confirmed || !mounted) return;
    setState(() => _busy = true);
    final problem = await _write(
      WriteOperation.filingPublish,
      '/operations-report/filings/${filing['id']}/publish',
      {'companyId': _companyId, 'sha256': filing['sha256']},
    );
    if (!mounted) return;
    _busy = false;
    _say(
      problem ?? 'Package shared with BIR Monitoring.',
      failed: problem != null,
    );
    ref.invalidate(operationsFilingsProvider(_period));
  }

  Future<void> _receipt(Json filing) async {
    final done = await showAdminForm(
      context,
      title: 'Record external receipt',
      action: 'Save receipt',
      fields: const [
        AdminField(
          'channel',
          'Submission channel',
          maxLength: 80,
          pattern: _channelPattern,
        ),
        AdminField(
          'receiptReference',
          'External receipt reference',
          maxLength: 128,
          pattern: _receiptPattern,
        ),
        AdminField(
          'evidenceReference',
          'Supporting evidence reference',
          maxLength: 64,
          pattern: _referencePattern,
        ),
        AdminField(
          'submittedAt',
          'Submitted at',
          kind: AdminFieldKind.dateTime,
          help: 'Between package preparation and now.',
        ),
      ],
      submit: (values) async {
        final submitted = DateTime.parse(values['submittedAt']!);
        final generated = DateTime.tryParse('${filing['generatedAt']}');
        if (generated == null ||
            submitted.isBefore(generated) ||
            submitted.isAfter(DateTime.now())) {
          return 'Choose a submission time between package preparation and '
              'now (add seconds if it was the same minute).';
        }
        return _write(
          WriteOperation.filingReceipt,
          '/operations-report/filings/${filing['id']}/receipt',
          {'companyId': _companyId, ...values},
        );
      },
    );
    if (!mounted) return;
    if (done) _say('External receipt recorded.');
    ref.invalidate(operationsFilingsProvider(_period));
  }

  @override
  Widget build(BuildContext context) {
    final workspace = ref.watch(currentWorkspaceProvider);
    if (workspace == null) return const StateView(ViewState.loading);
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final facts = ref.watch(accessProvider).value!.facts;
    // The web's rule: the company's own administrator, not in a client
    // workspace.
    final canFile = facts.isAdmin && !facts.isClientWorkspace;
    final report = ref.watch(operationsReportProvider(_period));
    final paused = adminPausedReason(ref);
    final locked = _busy || paused != null;
    final data = report.value;
    final notice = _notice;

    return RefreshIndicator(
      onRefresh: () {
        ref.invalidate(operationsFilingsProvider(_period));
        return ref.refresh(operationsReportProvider(_period).future);
      },
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Text(
            'Review recorded workspace activity and on-demand measurements in '
            'Philippine time.',
            style: helper,
          ),
          const SizedBox(height: AppSpacing.s16),
          CalendarDateField(
            label: 'From',
            initialValue: _from,
            clearable: false,
            onChanged: (value) => _from = value,
          ),
          const SizedBox(height: AppSpacing.s8),
          CalendarDateField(
            label: 'To',
            initialValue: _to,
            clearable: false,
            onChanged: (value) => _to = value,
          ),
          const SizedBox(height: AppSpacing.s12),
          Wrap(
            spacing: AppSpacing.s8,
            runSpacing: AppSpacing.s8,
            children: [
              AdminAction(
                label: 'Apply dates',
                icon: Icons.date_range,
                onPressed: _apply,
              ),
              AdminAction(
                label: 'Record database probe',
                icon: Icons.speed,
                onPressed: locked ? null : _probe,
              ),
              AdminAction(
                label: 'Download JSON',
                icon: Icons.download,
                onPressed: data == null ? null : () => _download(data),
              ),
              AdminAction(
                label: 'Record a continuity exercise',
                icon: Icons.event_available,
                onPressed: locked ? null : _exercise,
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s16),
          if (notice != null) AdminNotice(notice, failed: _failed),
          if (paused != null) AdminNotice(paused, failed: true),
          if (canFile) ...[
            ..._filings(theme, locked, data != null),
            const SizedBox(height: AppSpacing.s24),
          ],
          ...report.when(
            skipLoadingOnRefresh: false,
            loading: () => [const StateView(ViewState.loading)],
            error: (error, _) => [
              StateView(
                viewStateForError(error),
                onRetry: () =>
                    ref.invalidate(operationsReportProvider(_period)),
              ),
            ],
            data: (report) => [
              Text(
                '${report['from']} to ${report['to']}',
                style: AppTypography.sectionTitle(theme),
              ),
              Text(
                report['lastProbeAt'] == null
                    ? 'No probe samples recorded in this period.'
                    : 'Latest sample in this period: '
                          '${_when(report['lastProbeAt'])}.',
                style: helper,
              ),
              const SizedBox(height: AppSpacing.s8),
              GroupedListCard(
                children: [
                  for (final metric in asJsonList(report['metrics']))
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppSpacing.s16,
                        vertical: AppSpacing.s12,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${metric['label']}'),
                          Text(
                            metric['value'] is num
                                ? '${formatMeasurement(metric['value'] as num)}'
                                      '${_units[metric['unit']] ?? ''}'
                                : 'Unavailable',
                            style: AppTypography.rowTitle(theme),
                          ),
                          Text('${metric['evidence']}', style: helper),
                        ],
                      ),
                    ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }

  List<Widget> _filings(ThemeData theme, bool locked, bool canPrepare) {
    final helper = AppTypography.helper(theme);
    final filings = ref.watch(operationsFilingsProvider(_period));
    return [
      Text(
        'Operational report filings',
        style: AppTypography.sectionTitle(theme),
      ),
      Text(
        'Prepare a package for the selected period. Share it for officer '
        'review and record any external receipt from the BIR-designated '
        'filing channel against the same version.',
        style: helper,
      ),
      const SizedBox(height: AppSpacing.s8),
      Wrap(
        spacing: AppSpacing.s8,
        runSpacing: AppSpacing.s8,
        children: [
          AdminAction(
            label: 'Prepare filing package',
            icon: Icons.inventory_2_outlined,
            onPressed: locked || !canPrepare || !filings.hasValue
                ? null
                : _prepare,
          ),
          AdminAction(
            label: 'Refresh filing status',
            icon: Icons.refresh,
            onPressed: () => ref.invalidate(operationsFilingsProvider(_period)),
          ),
        ],
      ),
      const SizedBox(height: AppSpacing.s12),
      ...filings.when(
        skipLoadingOnRefresh: false,
        loading: () => [const StateView(ViewState.loading)],
        error: (error, _) => [
          StateView(
            viewStateForError(error),
            onRetry: () => ref.invalidate(operationsFilingsProvider(_period)),
          ),
        ],
        data: (list) => [
          if (list.isEmpty)
            Text(
              'No filing packages for ${_period.from} to ${_period.to}.',
              style: helper,
            )
          else
            GroupedListCard(
              children: [
                for (final filing in list) _filingRow(theme, filing, locked),
              ],
            ),
        ],
      ),
    ];
  }

  Widget _filingRow(ThemeData theme, Json filing, bool locked) {
    final helper = AppTypography.helper(theme);
    final delivery = filing['delivery'] == null
        ? null
        : asJson(filing['delivery']);
    final receipt = filing['receipt'] == null
        ? null
        : asJson(filing['receipt']);
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Package ${filing['id']}', style: AppTypography.rowTitle(theme)),
          Text('Prepared ${_when(filing['generatedAt'])}', style: helper),
          Text('SHA-256 ${filing['sha256']}', style: helper),
          if (delivery != null) ...[
            const SizedBox(height: AppSpacing.s8),
            const Text('Shared with BIR Monitoring'),
            Text('Shared ${_when(delivery['publishedAt'])}', style: helper),
            Text(
              delivery['firstAcknowledgedAt'] == null
                  ? 'Awaiting portal acknowledgment'
                  : 'Portal receipt acknowledged '
                        '${_when(delivery['firstAcknowledgedAt'])}',
              style: helper,
            ),
          ],
          if (receipt != null) ...[
            const SizedBox(height: AppSpacing.s8),
            const Text('Receipt recorded (external filing)'),
            Text(
              '${receipt['channel']} · ${receipt['receiptReference']}',
              style: helper,
            ),
            Text(
              'Submitted ${_when(receipt['submittedAt'])} · Evidence '
              '${receipt['evidenceReference']}',
              style: helper,
            ),
          ],
          const SizedBox(height: AppSpacing.s8),
          Wrap(
            spacing: AppSpacing.s8,
            runSpacing: AppSpacing.s8,
            children: [
              AdminAction(
                label: 'Download package JSON',
                icon: Icons.download,
                onPressed: locked ? null : () => _downloadFiling(filing),
              ),
              if (delivery == null)
                AdminAction(
                  label: 'Share with BIR Monitoring',
                  icon: Icons.send_outlined,
                  onPressed: locked ? null : () => _publish(filing),
                ),
              if (receipt == null)
                AdminAction(
                  label: 'Record external receipt',
                  icon: Icons.receipt_long_outlined,
                  onPressed: locked ? null : () => _receipt(filing),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
