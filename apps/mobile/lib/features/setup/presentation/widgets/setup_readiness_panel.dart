import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/page_tour/data/welcome_progress.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/screens/setup_wizard_screen.dart';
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
      _error = error.error is QueuedOffline
          ? queuedMessage
          : error.response?.statusCode == 403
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

  Future<void> _finish() => _write('finish', (key) async {
    await ref.read(setupRepositoryProvider).finishOnboarding(key: key);
    // RON-370: as from the wizard.
    if (mounted) queueWelcome(ref);
  });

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
    final done = OnboardingStep.values
        .where((s) => readiness.steps[s] == StepStatus.saved)
        .length;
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
        const SizedBox(height: AppSpacing.s12),
        // UIUX-P5: a checklist. The bar is a picture of the count; the
        // count and each step's status are also said in words.
        ExcludeSemantics(
          child: ClipRRect(
            borderRadius: BorderRadius.circular(AppRadii.circle),
            child: LinearProgressIndicator(
              value: done / OnboardingStep.values.length,
              minHeight: 6,
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          '$done of ${OnboardingStep.values.length} steps saved',
          style: AppTypography.helper(theme),
        ),
        const SizedBox(height: AppSpacing.s4),
        for (final (index, step) in OnboardingStep.values.indexed) ...[
          if (index > 0)
            Divider(height: 1, color: theme.colorScheme.outlineVariant),
          _StepRow(
            step: step,
            status: readiness.steps[step]!,
            manage: manage,
            busy: _busy,
            onSkip: () => _skip(step),
          ),
        ],
        if (manage && readiness.missing.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.s12),
          Semantics(
            header: true,
            child: Text(
              'Still required before issuing',
              style: AppTypography.groupLabel(theme),
            ),
          ),
          for (final requirement in readiness.missing)
            _ChecklistRow(
              icon: Icons.error_outline,
              hue: StatusHue.caution,
              centered: true,
              child: Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(
                  onPressed: () => context.go(requirement.route),
                  child: Text(requirement.label),
                ),
              ),
            ),
        ],
        if (manage && !readiness.onboardingFinished) ...[
          const SizedBox(height: AppSpacing.s12),
          OutlinedButton(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(AppSizes.controlSmall),
            ),
            onPressed: _busy ? null : () => context.push(setupWizardRoute),
            child: const Text('Set up step by step'),
          ),
        ],
        if (manage && readiness.canFinishOnboarding) ...[
          const SizedBox(height: AppSpacing.s12),
          FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(AppSizes.controlSmall),
            ),
            onPressed: _busy ? null : _finish,
            child: const Text('Finish onboarding'),
          ),
        ],
        if (_error case final error?) ...[
          const SizedBox(height: AppSpacing.s8),
          Semantics(
            liveRegion: true,
            child: _ChecklistRow(
              icon: Icons.error_outline,
              hue: StatusHue.danger,
              child: Text(
                error,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.error,
                ),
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
    margin: const EdgeInsets.only(top: AppSpacing.s16),
    child: Padding(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Text(
              title,
              style: AppTypography.sectionTitle(theme).copyWith(fontSize: 17),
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
    // An icon and the word for each state, never the colour alone.
    final (icon, hue) = switch (status) {
      StepStatus.saved => (Icons.check_circle, StatusHue.positive),
      StepStatus.skipped => (Icons.remove_circle_outline, StatusHue.neutral),
      StepStatus.needed => (Icons.error_outline, StatusHue.caution),
    };
    return _ChecklistRow(
      icon: icon,
      hue: hue,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            container: true,
            label: '${step.label}: ${status.label}',
            excludeSemantics: true,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(step.label, style: AppTypography.rowTitle(theme)),
                Text(status.label, style: AppTypography.helper(theme)),
              ],
            ),
          ),
          // The fix sits on the row it fixes.
          if (manage && status != StepStatus.saved)
            Wrap(
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: AppSpacing.s8,
              children: [
                TextButton(
                  onPressed: () => context.go(step.route),
                  child: Text('Open ${step.label}'),
                ),
                if (status == StepStatus.needed)
                  OutlinedButton(
                    onPressed: busy ? null : onSkip,
                    child: const Text('Skip'),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}

/// A checklist line: a state icon in its hue's ink, then the content.
class _ChecklistRow extends StatelessWidget {
  const _ChecklistRow({
    required this.icon,
    required this.hue,
    required this.child,
    this.centered = false,
  });

  final IconData icon;
  final StatusHue hue;
  final Widget child;

  /// The icon sits beside the middle of a one-control row.
  final bool centered;

  @override
  Widget build(BuildContext context) {
    final (_, ink) = BrandColors.status(Theme.of(context).colorScheme, hue);
    return Padding(
      padding: EdgeInsets.symmetric(vertical: centered ? 0 : AppSpacing.s8),
      child: Row(
        crossAxisAlignment: centered
            ? CrossAxisAlignment.center
            : CrossAxisAlignment.start,
        children: [
          Padding(
            padding: EdgeInsets.only(top: centered ? 0 : 2),
            child: ExcludeSemantics(child: Icon(icon, size: 20, color: ink)),
          ),
          const SizedBox(width: AppSpacing.s12),
          Expanded(child: child),
        ],
      ),
    );
  }
}
