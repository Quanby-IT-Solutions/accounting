import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/account_deletion/presentation/screens/delete_account_screen.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/features/page_tour/data/welcome_progress.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/screens/company_profile_screen.dart';
import 'package:mobile/features/setup/presentation/screens/invoice_setup_screen.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_step_scope.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/widgets/workspace_banner.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The first-run setup wizard (RON-333).
const setupWizardRoute = '/setup';

/// Where the web sends a finished or fully skipped wizard.
const _homeRoute = '/';
const _invoicesRoute = '/invoices';

const taxNotReadyMessage =
    'Tax Configuration is not ready. Create or activate the sales tax codes '
    'required by this company’s Business Tax Registration, or use Skip for '
    'now. Saved drafts do not complete this step.';

/// Company Profile → Tax Settings → Invoice Template, one at a time, as the
/// web's onboarding (`setup-module-page.tsx`, `setup-step-navigation.tsx`).
/// Each step is the app's own setup screen.
class SetupWizardScreen extends ConsumerStatefulWidget {
  const SetupWizardScreen({super.key});

  @override
  ConsumerState<SetupWizardScreen> createState() => _SetupWizardScreenState();
}

class _SetupWizardScreenState extends ConsumerState<SetupWizardScreen> {
  OnboardingStep _step = OnboardingStep.company;
  SetupStepController _form = SetupStepController();
  bool _busy = false;
  String? _error;

  /// One key per intent, kept until the server answers (P08, P09).
  final _keys = <String, String>{};

  @override
  void initState() {
    super.initState();
    connectionMonitor.addListener(_onConnection);
    // Setup may have been finished elsewhere since it was last read.
    Future.microtask(() {
      if (mounted) ref.invalidate(setupReadinessProvider);
    });
  }

  @override
  void dispose() {
    connectionMonitor.removeListener(_onConnection);
    super.dispose();
  }

  void _onConnection() {
    if (mounted) setState(() {});
  }

  int get _index => _step.index;
  bool get _last => _index == OnboardingStep.values.length - 1;

  void _show(OnboardingStep step) => setState(() {
    _step = step;
    _form = SetupStepController();
    _error = null;
  });

  /// Unsaved input is only thrown away after asking.
  Future<bool> _leaveForm() async {
    if (ref.read(unsavedChangesProvider).isEmpty) return true;
    if (!await confirmDiscardChanges(context) || !mounted) return false;
    ref.read(unsavedChangesProvider.notifier).discardAll();
    return true;
  }

  Future<bool> _send(
    String intent,
    Future<void> Function(String key) send,
  ) async {
    final key = _keys.putIfAbsent(intent, newIdempotencyKey);
    try {
      await send(key);
      _keys.remove(intent);
      return true;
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
      return false;
    } catch (_) {
      _keys.remove(intent);
      _error = 'The change was not saved. Try again.';
      return false;
    } finally {
      // Whatever happened, show what the server now says (P08).
      ref.invalidate(setupReadinessProvider);
    }
  }

  Future<bool> _skipStep(OnboardingStep step) => _send(
    'skip:${step.key}',
    (key) => ref.read(setupRepositoryProvider).skipStep(step, key: key),
  );

  Future<bool> _finish() => _send('finish', (key) async {
    await ref.read(setupRepositoryProvider).finishOnboarding(key: key);
    // The server said so: the router lets go before the next screen opens.
    ref.read(setupRequiredProvider.notifier).set(null);
    // RON-370: the welcome waits in the workspace.
    queueWelcome(ref);
  });

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// A step tab: the web marks the step it leaves as skipped when it was not
  /// saved, then opens the other one.
  Future<void> _open(OnboardingStep step) async {
    if (step == _step || _busy || !await _leaveForm()) return;
    await _run(() async {
      final current = ref.read(setupReadinessProvider).value?.steps[_step];
      if (current == StepStatus.needed && !await _skipStep(_step)) return;
      if (mounted) _show(step);
    });
  }

  Future<void> _previous() async {
    if (_index == 0 || _busy || !await _leaveForm()) return;
    if (mounted) _show(OnboardingStep.values[_index - 1]);
  }

  Future<void> _skip() async {
    if (_busy || !await _leaveForm()) return;
    await _run(() async {
      if (!await _skipStep(_step)) return;
      if (_last) {
        if (!await _finish() || !mounted) return;
        context.go(_homeRoute);
      } else if (mounted) {
        _show(OnboardingStep.values[_index + 1]);
      }
    });
  }

  Future<void> _saveAndContinue() => _run(() async {
    final step = _step;
    final form = _form;
    final status = ref.read(setupReadinessProvider).value?.steps[step];
    if (step == OnboardingStep.tax) {
      // Tax codes are saved one by one; the server says when they are enough.
      final SetupReadiness fresh;
      try {
        ref.invalidate(setupReadinessProvider);
        fresh = await ref.read(setupReadinessProvider.future);
      } catch (_) {
        _error =
            'Unable to verify this company’s setup readiness. Try again '
            'before continuing.';
        return;
      }
      if (fresh.steps[step] != StepStatus.saved) {
        _error = taxNotReadyMessage;
        return;
      }
    } else {
      final save = form.save;
      final unsaved = form.dirty || status != StepStatus.saved;
      if (unsaved) {
        if (save == null || !form.canSave) {
          _error = 'This step can’t be saved now. Try again, or use Skip.';
          return;
        }
        if (!await save()) return;
      }
    }
    if (!mounted || _step != step) return;
    if (!_last) {
      _show(OnboardingStep.values[_index + 1]);
      return;
    }
    if (!await _finish() || !mounted) return;
    context.go(_invoicesRoute);
  });

  Widget _screen() => switch (_step) {
    OnboardingStep.company => const CompanyProfileScreen(),
    OnboardingStep.tax => const TaxSettingsScreen(),
    OnboardingStep.template => const InvoiceSetupScreen(),
  };

  @override
  Widget build(BuildContext context) {
    // Another company has its own setup: leave, and it is checked afresh.
    ref.listen(currentWorkspaceProvider.select((w) => w?.companyId), (
      previous,
      next,
    ) {
      if (previous != null && next != null && previous != next) {
        context.go(_homeRoute);
      }
    });
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    final theme = Theme.of(context);
    final media = MediaQuery.of(context);
    final allowed = access != null && mayRunSetupWizard(access);
    // Room for the form: the steps and buttons step aside for the keyboard.
    final typing = media.viewInsets.bottom > 0;
    final compact = media.textScaler.scale(1) > 1.3 || media.size.height < 700;
    final readiness = allowed ? ref.watch(setupReadinessProvider).value : null;
    // Held here only on the server's "unfinished"; otherwise it can be left.
    final held =
        workspace != null &&
        ref.watch(setupRequiredProvider) == setupKey(workspace) &&
        connectionMonitor.value != false;
    final links = [
      if (access != null)
        for (final destination in shellDestinations)
          if (setupAccountPaths.contains(destination.path) &&
              destination.visible(access))
            (destination.label, destination.path),
      ('Delete my account', deleteAccountRoute),
    ];

    return Scaffold(
      appBar: AppBar(
        leading: held || Navigator.of(context).canPop()
            ? null
            : IconButton(
                tooltip: 'Close setup',
                onPressed: _busy ? null : () => context.go(_homeRoute),
                icon: const Icon(Icons.close),
              ),
        title: const Text('Workspace setup'),
        actions: [
          if (workspace != null &&
              (workspace.canSwitchCompany || workspace.canSwitchBranch))
            IconButton(
              tooltip: 'Switch workspace',
              onPressed: _busy
                  ? null
                  : () => openWorkspaceSwitcher(context, ref),
              icon: const Icon(Icons.swap_horiz),
            ),
          IconButton(
            tooltip: 'Sign out',
            onPressed: _busy ? null : () => signOutWithDraftCheck(context, ref),
            icon: const Icon(Icons.logout),
          ),
          PopupMenuButton<String>(
            tooltip: 'More options',
            enabled: !_busy,
            onSelected: (path) => context.push(path),
            itemBuilder: (context) => [
              for (final (label, path) in links)
                PopupMenuItem(value: path, child: Text(label)),
            ],
          ),
        ],
      ),
      body: SafeArea(
        child: access == null || workspace == null
            ? const StateView(ViewState.loading)
            : !allowed
            ? const StateView(ViewState.denied)
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (!typing)
                    _StepHeader(
                      current: _step,
                      readiness: readiness,
                      compact: compact,
                      onSelected: _busy ? null : _open,
                    ),
                  Expanded(
                    key: const ValueKey('setup-step'),
                    child: SetupStepScope(
                      controller: _form,
                      child: KeyedSubtree(
                        key: ValueKey(_step),
                        child: _screen(),
                      ),
                    ),
                  ),
                  if (!typing)
                    ConstrainedBox(
                      constraints: BoxConstraints(
                        maxHeight: media.size.height * 0.4,
                      ),
                      child: SingleChildScrollView(
                        // As the steps' cards, so the edges line up.
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.s16,
                          vertical: AppSpacing.s12,
                        ),
                        child: _actions(theme),
                      ),
                    ),
                ],
              ),
      ),
    );
  }

  /// RON-400: Previous, Skip and the save button in one row, as on the web;
  /// without room the save button gets its own row above the other two.
  Widget _actions(ThemeData theme) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (_error case final error?) ...[
        Semantics(
          liveRegion: true,
          child: Text(
            error,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.error,
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
      ],
      LayoutBuilder(
        builder: (context, box) {
          final saveLabel = _last
              ? 'Save and Open Invoices'
              : 'Save and Continue';
          final skipLabel = _last ? 'Skip and open invoices' : 'Skip for now';
          final oneRow =
              _labelsWidth(context, ['Previous', skipLabel, saveLabel]) +
                  2 * (2 * _quietPadding + _savePadding) +
                  2 * AppSpacing.s4 <=
              box.maxWidth;
          final quiet = TextButton.styleFrom(
            minimumSize: const Size(48, 48),
            padding: const EdgeInsets.symmetric(horizontal: _quietPadding),
          );
          final previous = TextButton(
            style: quiet,
            onPressed: _busy || _index == 0 ? null : _previous,
            child: const Text('Previous'),
          );
          final skip = TextButton(
            style: quiet,
            onPressed: _busy ? null : _skip,
            child: Text(skipLabel),
          );
          final save = FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size(0, AppSizes.control),
              padding: const EdgeInsets.symmetric(
                horizontal: _savePadding,
                vertical: AppSpacing.s8,
              ),
            ),
            onPressed: _busy ? null : _saveAndContinue,
            child: Text(
              _busy ? 'Saving…' : saveLabel,
              textAlign: TextAlign.center,
            ),
          );
          if (oneRow) {
            return Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [previous, skip, save],
            );
          }
          return Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              save,
              const SizedBox(height: AppSpacing.s4),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                spacing: AppSpacing.s8,
                children: [previous, skip],
              ),
            ],
          );
        },
      ),
    ],
  );
}

/// The bar's side padding, small enough for one row on a usual phone.
const _quietPadding = AppSpacing.s4;
const _savePadding = AppSpacing.s12;

/// The room the buttons' labels take side by side.
double _labelsWidth(BuildContext context, List<String> labels) {
  final theme = Theme.of(context);
  final style =
      theme.filledButtonTheme.style?.textStyle?.resolve(const {}) ??
      theme.textTheme.labelLarge;
  final bold = MediaQuery.boldTextOf(context);
  var width = 0.0;
  for (final label in labels) {
    final painter = TextPainter(
      text: TextSpan(
        text: label,
        style: bold ? style?.copyWith(fontWeight: FontWeight.bold) : style,
      ),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    )..layout();
    // Rounded up, as the button's own layout may.
    width += painter.width.ceilToDouble() + 1;
    painter.dispose();
  }
  return width;
}

/// The steps' names on the web's cards (RON-399).
String _stepName(OnboardingStep step) => switch (step) {
  OnboardingStep.company => 'Company',
  OnboardingStep.tax => 'Tax',
  OnboardingStep.template => 'Template',
};

String _stepStatusLabel(StepStatus? status) => switch (status) {
  StepStatus.saved => 'Saved',
  StepStatus.skipped => 'Skipped — needs setup',
  StepStatus.needed => 'Needs setup',
  null => 'Checking',
};

/// "Step N of 3" and the three steps, each with its status in words.
class _StepHeader extends StatelessWidget {
  const _StepHeader({
    required this.current,
    required this.readiness,
    required this.compact,
    required this.onSelected,
  });

  final OnboardingStep current;
  final SetupReadiness? readiness;
  final bool compact;
  final ValueChanged<OnboardingStep>? onSelected;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final count =
        'Step ${current.index + 1} of ${OnboardingStep.values.length}';
    final padding = const EdgeInsets.symmetric(
      horizontal: AppSpacing.s16,
      vertical: AppSpacing.s4,
    );
    // Little room or large text: one line, with the steps in a menu.
    if (compact) {
      return Padding(
        padding: padding,
        child: Row(
          children: [
            Expanded(
              child: Text(
                '$count: ${_stepName(current)}. '
                '${_stepStatusLabel(readiness?.steps[current])}',
                style: AppTypography.helper(theme),
              ),
            ),
            PopupMenuButton<OnboardingStep>(
              tooltip: 'Setup steps',
              enabled: onSelected != null,
              onSelected: onSelected,
              itemBuilder: (context) => [
                for (final step in OnboardingStep.values)
                  PopupMenuItem(
                    value: step,
                    child: Text(
                      '${_stepName(step)}: '
                      '${_stepStatusLabel(readiness?.steps[step])}',
                    ),
                  ),
              ],
              icon: const Icon(Icons.list),
            ),
          ],
        ),
      );
    }
    return Padding(
      padding: padding,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(count, style: AppTypography.helper(theme)),
          const SizedBox(height: AppSpacing.s4),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final step in OnboardingStep.values) ...[
                  if (step.index > 0) const SizedBox(width: AppSpacing.s8),
                  Expanded(child: _tab(theme, step)),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _tab(ThemeData theme, OnboardingStep step) {
    final selected = step == current;
    final status = readiness?.steps[step];
    final colors = theme.colorScheme;
    final ink = selected ? colors.onPrimaryContainer : colors.onSurface;
    final radius = BorderRadius.circular(AppRadii.medium);
    return Semantics(
      button: true,
      selected: selected,
      label: '${_stepName(step)}: ${_stepStatusLabel(status)}',
      excludeSemantics: true,
      onTap: onSelected == null ? null : () => onSelected!(step),
      child: Material(
        color: selected ? colors.primaryContainer : Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: radius,
          side: BorderSide(color: colors.outlineVariant),
        ),
        child: InkWell(
          borderRadius: radius,
          onTap: onSelected == null ? null : () => onSelected!(step),
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.s8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(
                      status == StepStatus.saved
                          ? Icons.check_circle
                          : Icons.radio_button_unchecked,
                      size: 16,
                      color: ink,
                    ),
                    const SizedBox(width: AppSpacing.s4),
                    Expanded(
                      child: Text(
                        _stepName(step),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.labelMedium?.copyWith(
                          color: ink,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
                Text(
                  _stepStatusLabel(status),
                  style: theme.textTheme.labelSmall?.copyWith(color: ink),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
