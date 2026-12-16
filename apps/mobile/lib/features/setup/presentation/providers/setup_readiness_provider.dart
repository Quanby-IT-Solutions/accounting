import 'package:flutter_riverpod/flutter_riverpod.dart';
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

/// What the issuing actions wait for.
IssueReadiness issueReadinessOf(AsyncValue<SetupReadiness> value) =>
    switch (value) {
      AsyncData(:final value) =>
        value.ready ? IssueReadiness.ready : IssueReadiness.incomplete,
      AsyncError() => IssueReadiness.failed,
      _ => IssueReadiness.checking,
    };
