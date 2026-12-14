import 'package:mobile/features/workspace/data/workspace_models.dart';

/// Pure workspace rules (MOB-2), ported from the web's
/// `client-workspace-selector.ts` and `branch-workspace-session.ts`. Each has
/// a test in `test/workspace_rules_test.dart`.

/// The companies a user may pick, or an empty list when the user gets no
/// company switch (staff, or anyone the server does not offer the selector).
///
/// Eligibility comes from the server: the selector must be visible, the firm
/// verified as the home company, and enough enterable clients listed. Home is
/// never counted as a client; a firm administrator may still pick home.
List<ClientWorkspace> selectableCompanies(ClientWorkspaceDirectory directory) {
  final seen = <String>{};
  final clients = directory.workspaces.where((workspace) {
    if (workspace.isHome ||
        workspace.id == directory.homeCompanyId ||
        workspace.isArchived ||
        !workspace.canEnter) {
      return false;
    }
    return seen.add(workspace.id);
  }).toList();
  final minimum = switch (directory.selectorMode) {
    SelectorMode.firmAdmin => 1,
    SelectorMode.accountant => 2,
    SelectorMode.hidden => null,
  };
  final verifiedFirm =
      directory.firmEnabled &&
      directory.firmId != null &&
      directory.firmId == directory.homeCompanyId;
  final visible =
      minimum != null &&
      verifiedFirm &&
      directory.selectorVisible &&
      directory.canSelectClients &&
      clients.length >= minimum &&
      directory.activeClientCount >= minimum;
  if (!visible) return const [];

  final home = directory.selectorMode == SelectorMode.firmAdmin
      ? directory.workspaces.where(
          (workspace) =>
              workspace.isHome &&
              workspace.id == directory.homeCompanyId &&
              workspace.canEnter &&
              !workspace.isArchived,
        )
      : const <ClientWorkspace>[];
  return [...home.take(1), ...clients];
}

/// The branch to open without asking, or `null` when the user must choose.
///
/// Staff get their assigned branch, and only if the server lists it. An
/// administrator gets the sole active branch; with several, the screen
/// preselects [defaultAdminBranch] and the administrator confirms (P04).
int? automaticBranch(BranchWorkspaceDirectory directory) {
  if (!directory.isAdmin) {
    final assigned = directory.assignedBranchId;
    if (assigned == null || directory.byId(assigned) == null) {
      throw const WorkspaceUnavailable();
    }
    return assigned;
  }
  if (directory.branches.isEmpty) throw const WorkspaceUnavailable();
  return directory.branches.length == 1 ? directory.branches.single.id : null;
}

/// The preselected branch for an administrator: the sole active branch, or
/// the single head office. `null` when neither is unambiguous, so the
/// administrator picks; the app never defaults to "All branches", which
/// cannot issue (P04).
int? defaultAdminBranch(List<BranchWorkspace> branches) {
  if (branches.length == 1) return branches.single.id;
  final heads = branches.where((branch) => branch.isHeadOffice).toList();
  return heads.length == 1 ? heads.single.id : null;
}

/// The fixed messages the backend returns with a 403 when the request's
/// workspace itself is no longer valid (`fresh-actor.guard.ts`,
/// `company-branch-scope.ts`). Any other 403, such as a missing page grant, a
/// read-only account or "Select an issuing branch" on All branches (P04), is
/// not a workspace rejection and keeps the workspace.
const _workspaceRejections = [
  'workspace changed. reload before continuing.',
  'this workspace is no longer available',
  'return to your own company workspace',
  'select a valid branch workspace',
  'the selected branch workspace is unavailable',
  'this account is limited to its assigned branch',
  'select a valid branch in this company',
  'the selected branch is not active in this company workspace',
];

/// The refusals that name the branch a request asked for.
const _requestedBranchRefusals = [
  'select a valid branch in this company',
  'the selected branch is not active in this company workspace',
];

/// Whether a 403 response body says the workspace itself was refused.
///
/// The message is read at the top level (oRPC) or under `error` (the Nest
/// envelope `{success, error: {code, message}}` of `FreshActorGuard`). REL-4
/// found the guard's refusals, such as a revoked branch assignment, missed
/// here, so the app never re-resolved its workspace.
///
/// With [allBranches] the request named no workspace branch, so a refusal of
/// "the selected branch" is about the branch in its body (an offline draft
/// synced from All branches), not about the workspace.
bool isWorkspaceRejection(
  int? status,
  Object? body, {
  bool allBranches = false,
}) {
  if (status != 403 || body is! Map) return false;
  final nested = body['error'];
  final message = body['message'] ?? (nested is Map ? nested['message'] : null);
  if (message is! String) return false;
  final lower = message.toLowerCase();
  if (allBranches && _requestedBranchRefusals.any(lower.contains)) {
    return false;
  }
  return _workspaceRejections.any(lower.contains);
}
