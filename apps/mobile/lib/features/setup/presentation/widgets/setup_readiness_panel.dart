import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// Setup readiness on Invoices (WSP-3, F1 step 5, F2). Nothing when the
/// server says the seller may issue. Otherwise:
///   - an administrator who may change setup sees each onboarding step with
///     its status and a link to its screen, can skip a step (confirmed) or
///     finish onboarding, and sees what the server still requires;
///   - everyone else (staff, a read-only workspace) sees a blocked state that
///     names what an administrator must finish, with no setup links.
/// Loading and failure never claim a denial (P11).
class SetupReadinessPanel extends ConsumerStatefulWidget {
  const SetupReadinessPanel({super.key});

  @override
  ConsumerState<SetupReadinessPanel> createState() =>
      _SetupReadinessPanelState();
}

class _SetupReadinessPanelState extends ConsumerState<SetupReadinessPanel> {
  bool _busy = false;
  String? _error;

  /// One key per intent, kept until the server answers: a retry after a
  /// lost answer is the same intent (P08, P09).
  final _keys = <String, String>{};

  Future<void> _write(
    String intent,
    Future<void> Function(String key) send,
  ) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final key = _keys.putIfAbsent(intent, newIdempotencyKey);
    try {
      await send(key);
      _keys.remove(intent);
    } on DioException catch (error) {
      if (!responseLost(error)) _keys.remove(intent);
      _error = error.response?.statusCode == 403
          ? 'The server did not accept this change for your account.'
          : responseLost(error)
          ? 'The answer was lost. Check your connection, then try again; '
                'the same change is sent.'
          : 'The change was not saved. Try again.';
    } catch (_) {
      _keys.remove(intent);
      _error = 'The change was not saved. Try again.';
    } finally {
      // Whatever happened, show what the server now says (P08).
      ref.invalidate(setupReadinessProvider);
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _skip(OnboardingStep step) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Skip ${step.label} for now?'),
        content: const Text(
          'Skipping does not finish setup. Creating and posting invoices stay '
          'off until the server says setup is complete.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Skip for now'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    await _write(
      'skip:${step.key}',
      (key) => ref.read(setupRepositoryProvider).skipStep(step, key: key),
    );
  }

  Future<void> _finish() => _write(
    'finish',
    (key) => ref.read(setupRepositoryProvider).finishOnboarding(key: key),
  );

  @override
  Widget build(BuildContext context) {
    final readiness = ref.watch(setupReadinessProvider);
    final access = ref.watch(accessProvider).value;
    final theme = Theme.of(context);
    return switch (readiness) {
      AsyncData(:final value) when value.ready => const SizedBox.shrink(),
      AsyncData(:final value) when access != null => _notReady(
        context,
        value,
        manage:
            access.facts.administrator &&
            access.can(Capability.setupCompanyManage),
        readOnly: access.readOnly,
      ),
      AsyncError() => _card(
        theme,
        title: 'Invoice setup could not be checked',
        children: [
          const Text(setupUnavailableReason),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => ref.invalidate(setupReadinessProvider),
              icon: const Icon(Icons.refresh),
              label: const Text('Retry'),
            ),
          ),
        ],
      ),
      _ => Semantics(
        liveRegion: true,
        child: _card(
          theme,
          title: 'Checking invoice setup',
          children: const [
            LinearProgressIndicator(),
            SizedBox(height: 8),
            Text(setupCheckingReason),
          ],
        ),
      ),
    };
  }

  Widget _notReady(
    BuildContext context,
    SetupReadiness readiness, {
    required bool manage,
    required bool readOnly,
  }) {
    final theme = Theme.of(context);
    final names = readiness.missing.map((r) => r.label).toList();
    return _card(
      theme,
      title: manage ? 'Finish invoice setup' : 'Invoicing is not set up yet',
      children: [
        Text(
          manage
              ? 'Creating and posting invoices start once the server says '
                    'setup is complete.'
              : names.isEmpty
              ? 'An administrator must finish invoice setup before invoices '
                    'can be created.'
              : 'An administrator must finish: ${names.join(', ')}.',
        ),
        if (readOnly) ...[
          const SizedBox(height: 8),
          Text(readOnlyReason, style: theme.textTheme.bodySmall),
        ],
        const SizedBox(height: 12),
        // Each step's status is also said in words below.
        ExcludeSemantics(
          child: LinearProgressIndicator(
            value:
                OnboardingStep.values
                    .where((s) => readiness.steps[s] == StepStatus.saved)
                    .length /
                OnboardingStep.values.length,
            borderRadius: AppRadii.smallRadius,
          ),
        ),
        const SizedBox(height: 8),
        for (final step in OnboardingStep.values)
          _StepRow(
            step: step,
            status: readiness.steps[step]!,
            manage: manage,
            busy: _busy,
            onSkip: () => _skip(step),
          ),
        if (manage && readiness.missing.isNotEmpty) ...[
          const SizedBox(height: 12),
          Text(
            'Still required before issuing',
            style: theme.textTheme.titleSmall,
          ),
          for (final requirement in readiness.missing)
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton(
                onPressed: () => context.go(requirement.route),
                child: Text(requirement.label),
              ),
            ),
        ],
        if (manage && readiness.canFinishOnboarding) ...[
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _busy ? null : _finish,
            child: const Text('Finish onboarding'),
          ),
        ],
        if (_error case final error?) ...[
          const SizedBox(height: 8),
          Semantics(
            liveRegion: true,
            child: Text(
              error,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.error,
              ),
            ),
          ),
        ],
      ],
    );
  }

  Widget _card(
    ThemeData theme, {
    required String title,
    required List<Widget> children,
  }) => Card(
    margin: const EdgeInsets.only(top: 16),
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Text(
              title,
              style: theme.textTheme.titleMedium?.copyWith(
                fontSize: 16,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
          const SizedBox(height: 8),
          ...children,
        ],
      ),
    ),
  );
}

class _StepRow extends StatelessWidget {
  const _StepRow({
    required this.step,
    required this.status,
    required this.manage,
    required this.busy,
    required this.onSkip,
  });

  final OnboardingStep step;
  final StepStatus status;
  final bool manage;
  final bool busy;
  final VoidCallback onSkip;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Wrap(
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 8,
        runSpacing: 4,
        children: [
          Semantics(
            container: true,
            label: '${step.label}: ${status.label}',
            excludeSemantics: true,
            child: Text.rich(
              TextSpan(
                children: [
                  TextSpan(text: '${step.label}: '),
                  TextSpan(
                    text: status.label,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                ],
              ),
              style: theme.textTheme.bodyMedium,
            ),
          ),
          if (manage && status != StepStatus.saved)
            TextButton(
              onPressed: () => context.go(step.route),
              child: Text('Open ${step.label}'),
            ),
          if (manage && status == StepStatus.needed)
            OutlinedButton(
              onPressed: busy ? null : onSkip,
              child: const Text('Skip'),
            ),
        ],
      ),
    );
  }
}
