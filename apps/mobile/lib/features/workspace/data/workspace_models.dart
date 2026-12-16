/// Workspace answers from the backend's existing endpoints (MOB-2), parsed
/// strictly: an answer that does not have the expected shape is
/// [WorkspaceUnverified], never a guess. Mirrors the web's
/// `features/client-workspaces/api` and `features/branch-workspaces/api`.
library;

/// The server's answer could not be verified. Retry; never guess a workspace.
class WorkspaceUnverified implements Exception {
  const WorkspaceUnverified();
}

/// The server refused the workspace (403). The user picks again or asks an
/// administrator; nothing from the refused workspace is kept.
class WorkspaceUnavailable implements Exception {
  const WorkspaceUnavailable();
}

Map<String, dynamic> _map(Object? value) {
  if (value is Map<String, dynamic>) return value;
  throw const WorkspaceUnverified();
}

T _as<T>(Object? value) {
  if (value is T) return value;
  throw const WorkspaceUnverified();
}

bool _positiveInt(Object? value) => value is int && value > 0;

class ClientWorkspace {
  const ClientWorkspace({
    required this.id,
    required this.name,
    required this.tradeName,
    required this.isHome,
    required this.isArchived,
    required this.canEnter,
    this.invoiceCount,
    this.tin,
  });

  factory ClientWorkspace.fromJson(Object? json) {
    final map = _map(json);
    final count = map['invoiceCount'];
    // Absent on older servers; when present it must be a whole count.
    if (count != null && !(count is int && count >= 0)) {
      throw const WorkspaceUnverified();
    }
    final tin = map['tin'];
    return ClientWorkspace(
      // For display only, so a missing one never refuses the directory.
      tin: tin is String && tin.trim().isNotEmpty ? tin.trim() : null,
      invoiceCount: count as int?,
      id: _as<String>(map['id']),
      name: _as<String>(map['name']),
      tradeName: _as<String?>(map['tradeName']),
      isHome: _as<bool>(map['isHome']),
      isArchived: _as<bool>(map['isArchived']),
      canEnter: _as<bool>(map['canEnter']),
    );
  }

  final String id;
  final String name;
  final String? tradeName;
  final bool isHome;
  final bool isArchived;
  final bool canEnter;

  /// Invoices the server counts for this seller and this user (WSP-1).
  final int? invoiceCount;

  /// The seller's TIN as the server sends it; `null` while it has none.
  final String? tin;

  String get displayName =>
      (tradeName != null && tradeName!.trim().isNotEmpty) ? tradeName! : name;
}

enum SelectorMode { firmAdmin, accountant, hidden }

class ClientWorkspaceDirectory {
  const ClientWorkspaceDirectory({
    required this.canSelectClients,
    required this.homeCompanyId,
    required this.activeCompanyId,
    required this.selectorVisible,
    required this.selectorMode,
    required this.activeClientCount,
    required this.firmId,
    required this.firmEnabled,
    required this.workspaces,
  });

  factory ClientWorkspaceDirectory.fromJson(Object? json) {
    final map = _map(json);
    final policy = map['selectorPolicy'];
    var visible = false;
    var mode = SelectorMode.hidden;
    var activeClients = 0;
    // Like the web: a policy that fails validation hides the selector.
    if (policy is Map<String, dynamic> &&
        policy['visible'] is bool &&
        policy['activeClientCount'] is int &&
        (policy['activeClientCount'] as int) >= 0) {
      final parsed = switch (policy['mode']) {
        'firm_admin' => SelectorMode.firmAdmin,
        'accountant' => SelectorMode.accountant,
        'hidden' => SelectorMode.hidden,
        _ => null,
      };
      if (parsed != null) {
        visible = policy['visible'] as bool;
        mode = parsed;
        activeClients = policy['activeClientCount'] as int;
      }
    }
    final firm = map['firm'];
    return ClientWorkspaceDirectory(
      canSelectClients: map['canSelectClients'] == true,
      homeCompanyId: _as<String?>(map['homeCompanyId']),
      activeCompanyId: _as<String?>(map['activeCompanyId']),
      selectorVisible: visible,
      selectorMode: mode,
      activeClientCount: activeClients,
      firmId: firm is Map<String, dynamic> ? firm['id'] as String? : null,
      firmEnabled: firm is Map<String, dynamic> && firm['enabled'] == true,
      workspaces: _as<List<dynamic>>(
        map['workspaces'],
      ).map(ClientWorkspace.fromJson).toList(growable: false),
    );
  }

  final bool canSelectClients;
  final String? homeCompanyId;
  final String? activeCompanyId;
  final bool selectorVisible;
  final SelectorMode selectorMode;
  final int activeClientCount;
  final String? firmId;
  final bool firmEnabled;
  final List<ClientWorkspace> workspaces;

  /// The company the server session is in now.
  String? get currentCompanyId => activeCompanyId ?? homeCompanyId;

  ClientWorkspace? byId(String id) {
    for (final workspace in workspaces) {
      if (workspace.id == id) return workspace;
    }
    return null;
  }
}

class BranchWorkspace {
  const BranchWorkspace({
    required this.id,
    required this.name,
    required this.code,
    required this.isHeadOffice,
  });

  factory BranchWorkspace.fromJson(Object? json) {
    final map = _map(json);
    if (!_positiveInt(map['id'])) throw const WorkspaceUnverified();
    return BranchWorkspace(
      id: map['id'] as int,
      name: _as<String>(map['name']),
      code: _as<String>(map['code']),
      isHeadOffice: _as<bool>(map['isHeadOffice']),
    );
  }

  final int id;
  final String name;
  final String code;
  final bool isHeadOffice;

  String get label => '$code · $name';
}

class BranchWorkspaceDirectory {
  const BranchWorkspaceDirectory({
    required this.companyId,
    required this.isAdmin,
    required this.assignedBranchId,
    required this.branches,
  });

  factory BranchWorkspaceDirectory.fromJson(Object? json) {
    final map = _map(json);
    final assigned = map['assignedBranchId'];
    if (!(assigned == null || _positiveInt(assigned))) {
      throw const WorkspaceUnverified();
    }
    return BranchWorkspaceDirectory(
      companyId: _as<String>(map['companyId']),
      isAdmin: _as<bool>(map['isAdmin']),
      assignedBranchId: assigned as int?,
      branches: _as<List<dynamic>>(
        map['branches'],
      ).map(BranchWorkspace.fromJson).toList(growable: false),
    );
  }

  final String companyId;
  final bool isAdmin;
  final int? assignedBranchId;
  final List<BranchWorkspace> branches;

  BranchWorkspace? byId(int id) {
    for (final branch in branches) {
      if (branch.id == id) return branch;
    }
    return null;
  }
}

/// A resolved workspace. Its IDs come only from server answers; the user
/// only picks among the options the server listed (P02).
class Workspace {
  const Workspace({
    required this.userId,
    required this.companyId,
    required this.companyName,
    required this.branchId,
    required this.branchName,
    required this.canSwitchCompany,
    required this.canSwitchBranch,
    this.generation = 0,
  });

  final String userId;
  final String companyId;
  final String companyName;

  /// `null` is "All branches": a reporting context that cannot issue (P04).
  final int? branchId;
  final String branchName;
  final bool canSwitchCompany;
  final bool canSwitchBranch;

  /// The context generation this workspace was bound under (WSP-1, RF-2).
  /// Every switch starts a new one; screens key their data by it.
  final int generation;

  bool get canIssue => branchId != null;
  bool get canSwitch => canSwitchCompany || canSwitchBranch;

  /// The banner text for the branch: "All branches" says it is reporting
  /// only (P04).
  String get branchBannerLabel =>
      branchId == null ? 'All branches (reporting)' : branchName;

  /// The same workspace, bound under [generation].
  Workspace rebound(int generation) => Workspace(
    userId: userId,
    companyId: companyId,
    companyName: companyName,
    branchId: branchId,
    branchName: branchName,
    canSwitchCompany: canSwitchCompany,
    canSwitchBranch: canSwitchBranch,
    generation: generation,
  );

  /// The `x-workspace-branch-id` value: a branch ID or `all`.
  String get branchHeader => branchId?.toString() ?? 'all';
}
