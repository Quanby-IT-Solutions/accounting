import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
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

/// What the issuing actions wait for.
IssueReadiness issueReadinessOf(AsyncValue<SetupReadiness> value) =>
    switch (value) {
      AsyncData(:final value) =>
        value.ready ? IssueReadiness.ready : IssueReadiness.incomplete,
      AsyncError() => IssueReadiness.failed,
      _ => IssueReadiness.checking,
    };
