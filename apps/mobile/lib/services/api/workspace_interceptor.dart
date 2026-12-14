import 'package:dio/dio.dart';
import 'package:mobile/features/workspace/data/workspace_rules.dart';

/// The workspace binding sent with protected requests (MOB-2, P02).
class WorkspaceHeaders {
  const WorkspaceHeaders({
    required this.userId,
    required this.companyId,
    required this.branch,
  });

  final String userId;
  final String companyId;

  /// A branch ID or `all`.
  final String branch;
}

const workspaceUserHeader = 'x-workspace-user-id';
const workspaceCompanyHeader = 'x-workspace-company-id';
const workspaceBranchHeader = 'x-workspace-branch-id';
const _workspaceHeaderNames = {
  workspaceUserHeader,
  workspaceCompanyHeader,
  workspaceBranchHeader,
};

/// Marks a request with the workspace generation it was sent under.
const _generationKey = 'workspaceGeneration';

/// Adds the resolved workspace's headers to every protected request, like the
/// web's `installWorkspaceSessionGuard` and `installBranchWorkspaceGuard`.
///
/// - Any `x-workspace-*` header a caller set is removed first: the app only
///   ever sends the resolved workspace, never a typed or stale value. The
///   headers bind a request to its workspace; they grant nothing (P02).
/// - Auth calls (`/auth/...`) carry no workspace headers.
/// - The workspace endpoints carry the user and company but no branch, as on
///   the web: the branch list must not be filtered by the branch it chooses.
/// - Every request shares one [CancelToken] per workspace. [reset] cancels
///   what is in flight, so no answer from the old workspace lands after a
///   switch (P03).
/// - A 403 that rejects the current workspace calls [onRejected] once per
///   workspace; answers to requests sent under an older one are ignored.
class WorkspaceInterceptor extends Interceptor {
  WorkspaceHeaders? _headers;
  CancelToken _cancelToken = CancelToken();
  int _generation = 0;

  /// Called when the server refuses the current workspace.
  void Function()? onRejected;

  WorkspaceHeaders? get headers => _headers;

  /// Binds requests to [headers] from now on.
  void bind(WorkspaceHeaders headers) {
    _headers = headers;
    _generation++;
  }

  /// Cancels every in-flight request and drops the binding.
  void reset() {
    _cancelToken.cancel('Workspace changed');
    _cancelToken = CancelToken();
    _headers = null;
    _generation++;
  }

  static bool _isAuth(String path) =>
      RegExp(r'/api/v\d+/auth(?:/|$)').hasMatch(path);

  static bool _isWorkspaceDirectory(String path) => RegExp(
    r'/api/v\d+/(?:branch-workspaces/?$|client-workspaces(?:/|$))',
  ).hasMatch(path);

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    options.headers.removeWhere(
      (name, _) => _workspaceHeaderNames.contains(name.toLowerCase()),
    );
    final path = options.uri.path;
    if (_isAuth(path)) return handler.next(options);

    options.cancelToken ??= _cancelToken;
    options.extra[_generationKey] = _generation;
    final headers = _headers;
    if (headers != null) {
      options.headers[workspaceUserHeader] = headers.userId;
      options.headers[workspaceCompanyHeader] = headers.companyId;
      if (!_isWorkspaceDirectory(path)) {
        options.headers[workspaceBranchHeader] = headers.branch;
      }
    }
    handler.next(options);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    final response = err.response;
    if (_headers != null &&
        err.requestOptions.extra[_generationKey] == _generation &&
        isWorkspaceRejection(
          response?.statusCode,
          response?.data,
          allBranches: _headers?.branch == 'all',
        )) {
      final callback = onRejected;
      reset();
      callback?.call();
    }
    handler.next(err);
  }
}
