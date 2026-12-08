import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'workspace_repository.g.dart';

/// Loading the workspace failed on the network or the server. Retryable: it
/// is neither a sign-out nor a denial (P01).
class WorkspaceLoadFailed implements Exception {
  const WorkspaceLoadFailed();
}

/// Calls the backend's existing workspace endpoints, the ones the web app
/// uses (`/client-workspaces`, `/client-workspaces/switch`,
/// `/branch-workspaces`). No new endpoint (MOB-2).
class WorkspaceRepository {
  WorkspaceRepository(this._dio);

  final Dio _dio;

  Future<T> _call<T>(Future<T> Function() request) async {
    try {
      return await request();
    } on DioException catch (error) {
      if (error.type == DioExceptionType.cancel) rethrow;
      if (error.response?.statusCode == 403) {
        throw const WorkspaceUnavailable();
      }
      throw const WorkspaceLoadFailed();
    }
  }

  /// The companies this user may work in, and the one the session is in.
  Future<ClientWorkspaceDirectory> loadCompanies() => _call(() async {
    final response = await _dio.get<Object?>(
      ApiConstants.clientWorkspaces,
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return ClientWorkspaceDirectory.fromJson(response.data);
  });

  /// Moves the server session to [companyId]. The server checks the user may
  /// enter it; the app only confirms the server switched to that company.
  Future<void> switchCompany(String companyId) => _call(() async {
    final response = await _dio.post<Object?>(
      ApiConstants.switchClientWorkspace,
      data: {'companyId': companyId},
    );
    final data = response.data;
    if (data is! Map || data['companyId'] != companyId) {
      throw const WorkspaceUnverified();
    }
  });

  /// The branches of the session's company this user may open.
  Future<BranchWorkspaceDirectory> loadBranches() => _call(() async {
    final response = await _dio.get<Object?>(
      ApiConstants.branchWorkspaces,
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    if (response.headers.value('X-QAcctg-Offline-Data') == '1') {
      throw const WorkspaceUnverified();
    }
    return BranchWorkspaceDirectory.fromJson(response.data);
  });
}

@riverpod
WorkspaceRepository workspaceRepository(Ref ref) =>
    WorkspaceRepository(ref.watch(dioProvider));
