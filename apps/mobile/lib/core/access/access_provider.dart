import 'dart:async';

import 'package:dio/dio.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'access_provider.g.dart';

/// Reads the server facts behind the capability keys (FND-4).
class AccessRepository {
  AccessRepository(this._dio);

  final Dio _dio;

  /// `GET /workspace-data/route-access` and the session, for [workspace].
  /// Both are read for the current selection: the session's workspace facts
  /// change with the selected company. Failures are thrown as they are, for
  /// the P11 state widgets to classify.
  Future<Access> load(Workspace workspace) async {
    final responses = await Future.wait([
      _dio.get<dynamic>(ApiConstants.routeAccess),
      _dio.get<dynamic>(
        ApiConstants.getSession,
        queryParameters: const {'disableRefresh': 'true'},
      ),
    ]);
    final routes = responses[0].data;
    final session = responses[1].data;
    final allowed = routes is Map && routes['allowedRoutes'] is List
        ? (routes['allowedRoutes'] as List).whereType<String>().toSet()
        : <String>{};
    final userJson = session is Map && session['user'] is Map
        ? Map<String, dynamic>.from(session['user'] as Map)
        : null;
    final user = userJson == null ? null : UserModel.fromJson(userJson);
    final facts = AccessFacts(
      allowedRoutes: allowed,
      isReadOnlyWorkspace: user?.isReadOnlyWorkspace ?? true,
      isFirmAdmin: user?.isFirmAdmin ?? false,
      isAdmin: user?.isAdmin ?? false,
      workspaceRole: user?.workspaceRole,
      isClientWorkspace: user?.isClientWorkspace ?? false,
      hasWorkspace: true,
      concreteBranch: workspace.canIssue,
      isPlatformAdmin: userJson?['isPlatformAdmin'] == true,
      canReviewOnboarding: userJson?['canReviewOnboarding'] == true,
    );
    return Access(facts, computeCapabilities(facts));
  }
}

Duration? _noRetry(int retryCount, Object error) => null;

@riverpod
AccessRepository accessRepository(Ref ref) =>
    AccessRepository(ref.watch(dioProvider));

/// The current workspace's access, or `null` while no workspace is resolved.
/// Refetched for every new workspace. `ref.invalidate(accessProvider)` re-reads
/// it in place, keeping the previous value visible while it loads (the
/// "refreshing" state); the resume check (WSP-4) and a tab change do so.
/// No automatic retry: a failure shows its state and Retry (P01), and the
/// resume check must not wait out a retry loop before saying it is offline.
@Riverpod(retry: _noRetry)
Future<Access?> access(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return null;
  final repository = ref.watch(accessRepositoryProvider);
  final kept = ref.read(offlineSessionStoreProvider);
  final Access loaded;
  try {
    loaded = await repository.load(workspace);
  } on DioException catch (error) {
    if (!noServerAnswer(error)) rethrow;
    // No answer: the grants the server last confirmed for this workspace.
    final saved = await kept.read(userId: workspace.userId);
    final facts = saved?.facts;
    final of = saved?.workspace;
    if (facts == null ||
        of == null ||
        of.companyId != workspace.companyId ||
        of.branchHeader != workspace.branchHeader) {
      rethrow;
    }
    kept.usingKept = true;
    return Access(facts, computeCapabilities(facts));
  }
  if (!ref.mounted) return loaded;
  kept.usingKept = false;
  final session = ref.read(authStateProvider).value;
  if (session != null && session.user.id == workspace.userId) {
    unawaited(
      kept.save(session: session, workspace: workspace, facts: loaded.facts),
    );
  }
  return loaded;
}
