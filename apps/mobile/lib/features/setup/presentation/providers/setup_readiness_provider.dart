import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'setup_readiness_provider.g.dart';

/// No automatic retry: a failed check shows its state and Retry (P11).
Duration? _noRetry(int retryCount, Object error) => null;

/// Setup readiness for the current workspace (`GET /setup/state`). A switch
/// starts from loading, so a previous seller's readiness is never shown (P03).
@Riverpod(retry: _noRetry)
Future<SetupReadiness> setupReadiness(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedSetupState();
  return ref.read(setupRepositoryProvider).state();
}

/// Who [setupRequiredProvider] names: one user in one company.
String setupKey(Workspace workspace) =>
    '${workspace.userId}|${workspace.companyId}';

/// The [setupKey] of the company administrator the server last said has not
/// finished onboarding, or `null`. `SetupWizardGate` sets it from an answer
/// only: loading, failed and offline never hold anyone (P11). The router reads
/// it, as the web's layout keeps such an administrator in setup.
final setupRequiredProvider = NotifierProvider<SetupRequired, String?>(
  SetupRequired.new,
);

class SetupRequired extends Notifier<String?> {
  @override
  String? build() => null;

  void set(String? key) => state = key;
}

/// Who the web puts through onboarding: a company administrator who may
/// change setup. Setup never holds anyone else.
bool mayRunSetupWizard(Access access) =>
    access.facts.administrator &&
    access.can(Capability.setupCompanyManage) &&
    !access.readOnly;

/// What the issuing actions of [access] wait for (RON-414): as on the web,
/// only an administrator who still has to finish onboarding waits. Nobody
/// else is asked about setup, so nothing is read for them.
IssueReadiness watchIssueReadiness(WidgetRef ref, Access access) =>
    mayRunSetupWizard(access)
    ? issueReadinessOf(ref.watch(setupReadinessProvider))
    : IssueReadiness.notApplicable;

/// The readiness of a seller: onboarding was finished. What the server still
/// lists as missing (numbers, products, customers) never blocks an invoice;
/// the server checks each invoice itself (RON-414).
IssueReadiness issueReadinessOf(AsyncValue<SetupReadiness> value) =>
    switch (value) {
      AsyncData(:final value) =>
        value.onboardingFinished
            ? IssueReadiness.ready
            : IssueReadiness.incomplete,
      AsyncError() => IssueReadiness.failed,
      _ => IssueReadiness.checking,
    };
