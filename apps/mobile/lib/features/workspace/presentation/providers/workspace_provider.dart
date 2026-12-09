import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/data/workspace_repository.dart';
import 'package:mobile/features/workspace/data/workspace_rules.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'workspace_provider.g.dart';

/// Where workspace resolution stands (MOB-2, flow F1 steps 3 to 6).
sealed class WorkspaceStep {
  const WorkspaceStep();
}

/// Nobody is signed in.
class NoWorkspace extends WorkspaceStep {
  const NoWorkspace();
}

/// A firm user picks the seller company.
class ChooseCompany extends WorkspaceStep {
  const ChooseCompany({
    required this.companies,
    required this.currentCompanyId,
    this.rejected = false,
  });

  final List<ClientWorkspace> companies;
  final String? currentCompanyId;

  /// The server refused the previous workspace.
  final bool rejected;
}

/// The user confirms a branch of [companyName].
class ChooseBranch extends WorkspaceStep {
  const ChooseBranch({
    required this.companyName,
    required this.directory,
    required this.preselected,
    required this.canSwitchCompany,
    this.rejected = false,
  });

  final String companyName;
  final BranchWorkspaceDirectory directory;

  /// The sole branch or the single head office; `null` when ambiguous (P04).
  final int? preselected;
  final bool canSwitchCompany;
  final bool rejected;

  /// "All branches" is offered to administrators only, as reporting (P04).
  bool get offersAllBranches =>
      directory.isAdmin && directory.branches.length > 1;
}

/// Protected work may start.
class WorkspaceReady extends WorkspaceStep {
  const WorkspaceReady(this.workspace);

  final Workspace workspace;
}

/// Resolves the signed-in user's company and branch and binds every request
/// to it.
///
/// Screens that load workspace data watch this provider, so a switch, a
/// rejection or a sign-out rebuilds them from nothing: nothing from the
/// previous workspace is shown (P03).
/// No automatic retry: a refused workspace must not be asked for again on a
/// timer, and a failed load shows its own Retry button (P01).
Duration? _noRetry(int retryCount, Object error) => null;

@Riverpod(keepAlive: true, retry: _noRetry)
class WorkspaceController extends _$WorkspaceController {
  ClientWorkspaceDirectory? _companies;
  bool _rejected = false;

  /// Bumped on every rebuild; an answer for an older run is dropped.
  int _run = 0;

  WorkspaceInterceptor get _interceptor =>
      ref.read(workspaceInterceptorProvider);

  WorkspaceRepository get _repository => ref.read(workspaceRepositoryProvider);

  @override
  Future<WorkspaceStep> build() async {
    final user = ref.watch(currentUserProvider);
    // A required password change comes first (ACC-2): the server refuses
    // workspace calls until it is done, so nothing is loaded.
    final userId = user == null || user.mustChangePassword ? null : user.id;
    final run = ++_run;
    _companies = null;
    _interceptor
      ..reset()
      ..onRejected = _onRejected;
    if (userId == null) {
      _rejected = false;
      return const NoWorkspace();
    }
    final step = await _resolve(userId);
    if (run != _run) throw const WorkspaceLoadFailed();
    return step;
  }

  String? get _userId => ref.read(currentUserProvider)?.id;

  Future<WorkspaceStep> _resolve(String userId) async {
    final directory = await _repository.loadCompanies();
    _companies = directory;
    final companies = selectableCompanies(directory);
    if (companies.isNotEmpty) {
      return ChooseCompany(
        companies: companies,
        currentCompanyId: directory.currentCompanyId,
        rejected: _rejected,
      );
    }
    return _branchStep(
      userId,
      expectedCompanyId: directory.currentCompanyId,
      canSwitchCompany: false,
    );
  }

  Future<WorkspaceStep> _branchStep(
    String userId, {
    required String? expectedCompanyId,
    required bool canSwitchCompany,
  }) async {
    final directory = await _repository.loadBranches();
    if (expectedCompanyId != null && directory.companyId != expectedCompanyId) {
      throw const WorkspaceUnverified();
    }
    final companyName =
        _companies?.byId(directory.companyId)?.displayName ?? 'Your company';
    final automatic = automaticBranch(directory);
    // After a rejection the user is sent back to selection, even when there
    // is only one choice, so the change is visible.
    if (automatic != null && !_rejected) {
      return _ready(
        userId,
        directory,
        companyName,
        automatic,
        canSwitchCompany: canSwitchCompany,
      );
    }
    return ChooseBranch(
      companyName: companyName,
      directory: directory,
      preselected:
          automatic ??
          (directory.isAdmin ? defaultAdminBranch(directory.branches) : null),
      canSwitchCompany: canSwitchCompany,
      rejected: _rejected,
    );
  }

  WorkspaceReady _ready(
    String userId,
    BranchWorkspaceDirectory directory,
    String companyName,
    int? branchId, {
    required bool canSwitchCompany,
  }) {
    final branch = branchId == null ? null : directory.byId(branchId);
    final workspace = Workspace(
      userId: userId,
      companyId: directory.companyId,
      companyName: companyName,
      branchId: branch?.id,
      branchName: branch?.label ?? 'All branches',
      canSwitchCompany: canSwitchCompany,
      canSwitchBranch: directory.isAdmin && directory.branches.length > 1,
    );
    _rejected = false;
    _interceptor.bind(
      WorkspaceHeaders(
        userId: workspace.userId,
        companyId: workspace.companyId,
        branch: workspace.branchHeader,
      ),
    );
    return WorkspaceReady(workspace);
  }

  /// Runs [step] unless a newer run started meanwhile.
  Future<void> _advance(Future<WorkspaceStep> Function() step) async {
    final run = _run;
    state = const AsyncLoading();
    final next = await AsyncValue.guard(step);
    if (run == _run) state = next;
  }

  /// Opens [companyId], one of the companies the server offered.
  Future<void> chooseCompany(String companyId) async {
    final current = state.value;
    final userId = _userId;
    if (current is! ChooseCompany || userId == null) return;
    if (!current.companies.any((company) => company.id == companyId)) return;
    await _advance(() async {
      if (companyId != current.currentCompanyId) {
        await _repository.switchCompany(companyId);
      }
      return _branchStep(
        userId,
        expectedCompanyId: companyId,
        canSwitchCompany: true,
      );
    });
  }

  /// Opens [branchId], one of the listed branches, or `null` for "All
  /// branches" when offered.
  void chooseBranch(int? branchId) {
    final current = state.value;
    final userId = _userId;
    if (current is! ChooseBranch || userId == null) return;
    if (branchId == null
        ? !current.offersAllBranches
        : current.directory.byId(branchId) == null) {
      return;
    }
    state = AsyncData(
      _ready(
        userId,
        current.directory,
        current.companyName,
        branchId,
        canSwitchCompany: current.canSwitchCompany,
      ),
    );
  }

  /// Leaves the current workspace: in-flight requests are cancelled, its
  /// data is dropped, and the user chooses again (P03).
  void switchWorkspace() {
    _interceptor.reset();
    ref.invalidateSelf();
  }

  /// Tries again after a failed load.
  void retry() => ref.invalidateSelf();

  void _onRejected() {
    _rejected = true;
    ref.invalidateSelf();
  }
}

/// The ready workspace in [state], or `null`. A reload keeps the previous
/// value while it loads; that value belongs to the workspace being left, so
/// loading and failed states count as no workspace (P03).
Workspace? readyWorkspace(AsyncValue<WorkspaceStep> state) {
  if (state.isLoading || state.hasError) return null;
  final step = state.value;
  return step is WorkspaceReady ? step.workspace : null;
}

/// The resolved workspace, or `null` while none is.
@riverpod
Workspace? currentWorkspace(Ref ref) =>
    readyWorkspace(ref.watch(workspaceControllerProvider));
