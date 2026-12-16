import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/features/workspace/data/branch_preference_store.dart';
import 'package:mobile/features/workspace/data/platform_account.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/data/workspace_repository.dart';
import 'package:mobile/features/workspace/data/workspace_rules.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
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

/// A platform administrator whose account has no company: there is no
/// workspace to open, only the screens the web opens without one (client
/// workspaces, release log, incident and operations notices, and onboarding
/// review). No workspace header is sent.
class NoCompany extends WorkspaceStep {
  const NoCompany({
    required this.canReviewOnboarding,
    this.clientWithoutBranch = false,
  });

  final bool canReviewOnboarding;

  /// The session is in a client that has no branch to open yet.
  final bool clientWithoutBranch;

  /// The server facts the admin screens' gates read.
  AccessFacts get facts => AccessFacts(
    allowedRoutes: const {},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: false,
    concreteBranch: false,
    isPlatformAdmin: true,
    canReviewOnboarding: canReviewOnboarding,
  );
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

/// A switch from [from] is in progress (WSP-1). Screens see no workspace,
/// so nothing from [from] is shown (P03), but the router keeps the user where
/// they are: the shell shows its loading state instead of leaving for the
/// selection screen and coming straight back.
class SwitchingWorkspace extends WorkspaceStep {
  const SwitchingWorkspace(this.from);

  final Workspace from;
}

/// What a switch from a ready workspace came to (WSP-1).
enum SwitchOutcome {
  /// The new workspace is ready.
  switched,

  /// The new company is open; the user picks its branch.
  chooseBranch,

  /// The server refused the switch (403): the app stays where it was.
  denied,

  /// The seller has no branch this user can open yet (its setup is not
  /// finished): the server session is moved back and the app stays where
  /// it was.
  noBranch,

  /// The switch could not be confirmed; the workspace is resolved again from
  /// the server's answer, never guessed.
  failed,
}

/// What the switcher offers: the sellers with invoice counts (firm users)
/// and the current company's branches (administrators).
class SwitchOptions {
  const SwitchOptions({required this.companies, required this.branches});

  final List<ClientWorkspace> companies;
  final BranchWorkspaceDirectory? branches;

  /// "All branches" is offered to administrators only, as reporting (P04).
  bool get offersAllBranches =>
      branches != null && branches!.isAdmin && branches!.branches.length > 1;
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

/// Sentinel for a remembered "All branches" choice.
const _allBranches = -1;

@Riverpod(keepAlive: true, retry: _noRetry)
class WorkspaceController extends _$WorkspaceController {
  ClientWorkspaceDirectory? _companies;
  bool _rejected = false;

  /// Bumped on every rebuild; an answer for an older run is dropped.
  int _run = 0;

  WorkspaceInterceptor get _interceptor =>
      ref.read(workspaceInterceptorProvider);

  WorkspaceRepository get _repository => ref.read(workspaceRepositoryProvider);

  ContextGenerationInterceptor get _context =>
      ref.read(contextGenerationInterceptorProvider);

  BranchPreferenceStore get _preferences =>
      ref.read(branchPreferenceStoreProvider);

  /// Starts a new context (RF-2): the generation moves on, so any answer for
  /// the old one is discarded, and everything in flight is cancelled.
  void _leaveContext() {
    _context.advance();
    _interceptor.reset();
  }

  @override
  Future<WorkspaceStep> build() async {
    final user = ref.watch(currentUserProvider);
    // A required password change comes first (ACC-2): the server refuses
    // workspace calls until it is done, so nothing is loaded.
    // An applicant (ACC-9) has no company until approval, and an onboarding
    // reviewer may only review: the server refuses their workspace calls, so
    // none is made and no workspace header is ever sent.
    final userId =
        user == null ||
            user.mustChangePassword ||
            needsApplicantOnboarding(user) ||
            isOnboardingReviewerOnly(user)
        ? null
        : user.id;
    final run = ++_run;
    _companies = null;
    _leaveContext();
    _interceptor.onRejected = _onRejected;
    // A context being left is purged before anything new renders (WSP-2).
    final purging = _purging;
    _purging = null;
    if (purging != null) await purging;
    if (userId == null) {
      _rejected = false;
      return const NoWorkspace();
    }
    final WorkspaceStep step;
    try {
      step = await _resolve(userId);
    } on WorkspaceLoadFailed {
      // No answer: the workspace the server last confirmed for this user.
      // Its headers are still checked by the server on every request.
      final kept = ref.read(offlineSessionStoreProvider);
      final saved = (await kept.read(userId: userId))?.workspace;
      if (saved == null || run != _run) rethrow;
      kept.usingKept = true;
      final workspace = saved.rebound(_context.generation);
      _interceptor.bind(
        WorkspaceHeaders(
          userId: workspace.userId,
          companyId: workspace.companyId,
          branch: workspace.branchHeader,
        ),
      );
      return WorkspaceReady(workspace);
    }
    if (run != _run) throw const WorkspaceLoadFailed();
    return step;
  }

  String? get _userId => ref.read(currentUserProvider)?.id;

  /// RON-368: the sign-in answer does not say that an account is a dedicated
  /// onboarding reviewer; only the session check does. The server refuses
  /// their companies (403), so a refusal reads the session again. When it
  /// names a reviewer, the changed user rebuilds this controller to
  /// [NoWorkspace] and the router opens their screens. Anyone else sees the
  /// refusal as before.
  Future<ClientWorkspaceDirectory> _loadCompanies() async {
    try {
      return await _repository.loadCompanies();
    } on WorkspaceUnavailable {
      try {
        await ref.read(authStateProvider.notifier).refreshSession();
      } catch (_) {
        // No answer: the refusal stands.
      }
      rethrow;
    }
  }

  Future<WorkspaceStep> _resolve(String userId) async {
    final directory = await _loadCompanies();
    _companies = directory;
    final companies = selectableCompanies(directory);
    if (companies.isNotEmpty) {
      return ChooseCompany(
        companies: companies,
        currentCompanyId: directory.currentCompanyId,
        rejected: _rejected,
      );
    }
    // Only an account with no company of its own is asked about here, so
    // everyone else resolves exactly as before.
    final platform = directory.homeCompanyId == null
        ? await ref.read(platformAccountRepositoryProvider).load()
        : null;
    if (platform != null && directory.currentCompanyId == null) {
      _rejected = false;
      return NoCompany(canReviewOnboarding: platform.canReviewOnboarding);
    }
    try {
      return await _branchStep(
        userId,
        expectedCompanyId: directory.currentCompanyId,
        canSwitchCompany: false,
        // Only an account with a company of its own (never a platform one).
        setupWhenNoBranch: platform == null,
      );
    } on WorkspaceUnavailable {
      if (platform == null) rethrow;
      _rejected = false;
      return NoCompany(
        canReviewOnboarding: platform.canReviewOnboarding,
        clientWithoutBranch: true,
      );
    }
  }

  /// "Open workspace" for an account with no company of its own: the server
  /// session moves to [companyId] and the workspace is resolved again. The
  /// server decides whether it may (403 is [WorkspaceUnavailable]).
  Future<void> openClientWorkspace(String companyId) async {
    await _repository.switchCompany(companyId);
    switchWorkspace();
  }

  Future<WorkspaceStep> _branchStep(
    String userId, {
    required String? expectedCompanyId,
    required bool canSwitchCompany,
    bool setupWhenNoBranch = false,
  }) async {
    final directory = await _repository.loadBranches();
    if (expectedCompanyId != null && directory.companyId != expectedCompanyId) {
      throw const WorkspaceUnverified();
    }
    final companyName =
        _companies?.byId(directory.companyId)?.displayName ?? 'Your company';
    // A new company owner (an approved applicant) has no branch yet. As on
    // the web, they open the company to set it up and create the first
    // branch; with no branch there is nothing to issue (P04).
    if (setupWhenNoBranch && directory.isAdmin && directory.branches.isEmpty) {
      return _ready(
        userId,
        directory,
        companyName,
        _allBranches,
        canSwitchCompany: canSwitchCompany,
        setupOnly: true,
      );
    }
    final automatic =
        automaticBranch(directory) ??
        (_rejected ? null : _preferredBranch(userId, directory));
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

  /// The administrator's remembered branch for this company, if the server
  /// still offers it (WSP-1). "All branches" is returned as [_allBranches].
  int? _preferredBranch(String userId, BranchWorkspaceDirectory directory) {
    if (!directory.isAdmin) return null;
    return switch (_preferences.read(userId, directory.companyId)) {
      PreferredBranch(:final branchId) =>
        directory.byId(branchId) == null ? null : branchId,
      PreferredAllBranches() when directory.branches.length > 1 => _allBranches,
      _ => null,
    };
  }

  WorkspaceReady _ready(
    String userId,
    BranchWorkspaceDirectory directory,
    String companyName,
    int? branchId, {
    required bool canSwitchCompany,
    bool setupOnly = false,
  }) {
    if (branchId == _allBranches) branchId = null;
    final branch = branchId == null ? null : directory.byId(branchId);
    final workspace = Workspace(
      userId: userId,
      companyId: directory.companyId,
      companyName: companyName,
      branchId: branch?.id,
      branchName: branch?.label ?? 'All branches',
      canSwitchCompany: canSwitchCompany,
      // In setup the owner switches to the first branch once it exists.
      canSwitchBranch:
          setupOnly || (directory.isAdmin && directory.branches.length > 1),
      generation: _context.generation,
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
    // Choosing a branch starts a new context, like any switch (RF-2):
    // the generation moves on and anything in flight is cancelled.
    _leaveContext();
    state = AsyncData(
      _ready(
        userId,
        current.directory,
        current.companyName,
        branchId,
        canSwitchCompany: current.canSwitchCompany,
      ),
    );
    _remember(userId, current.directory.companyId, branchId);
  }

  void _remember(String userId, String companyId, int? branchId) {
    // A hint only (P02); losing it just means choosing again.
    _preferences.write(userId, companyId, branchId).ignore();
  }

  /// What the switcher can offer from the current workspace, read fresh from
  /// the server: sellers with invoice counts and this company's branches.
  Future<SwitchOptions> loadSwitchOptions() async {
    final current = readyWorkspace(state);
    if (current == null) {
      return const SwitchOptions(companies: [], branches: null);
    }
    var companies = const <ClientWorkspace>[];
    if (current.canSwitchCompany) {
      final directory = await _repository.loadCompanies();
      _companies = directory;
      companies = selectableCompanies(directory);
    }
    BranchWorkspaceDirectory? branches;
    if (current.canSwitchBranch) {
      branches = await _repository.loadBranches();
      if (branches.companyId != current.companyId) {
        throw const WorkspaceUnverified();
      }
    }
    return SwitchOptions(companies: companies, branches: branches);
  }

  /// Switches from the ready workspace to [companyId] and, when given, one
  /// of its branches ([branchId], or `allBranches` for reporting).
  ///
  /// RF-2: the context generation moves on and everything in flight is
  /// cancelled before the server is asked, so nothing from the old context
  /// lands in the new one. If the server refuses (403) the app stays in the
  /// workspace it had, under the new generation. The caller asks about
  /// unsaved forms first (`confirmWorkspaceSwitch`).
  Future<SwitchOutcome> switchTo(
    String companyId, {
    int? branchId,
    bool allBranches = false,
  }) async {
    final previous = readyWorkspace(state);
    final userId = _userId;
    if (previous == null || userId == null) return SwitchOutcome.failed;
    final sameCompany = companyId == previous.companyId;
    if (!sameCompany && !previous.canSwitchCompany) {
      // The app never offers this; the server would refuse it anyway.
      return SwitchOutcome.denied;
    }
    final run = ++_run;
    _leaveContext();
    state = AsyncData(SwitchingWorkspace(previous));
    try {
      if (!sameCompany) await _repository.switchCompany(companyId);
    } on WorkspaceUnavailable {
      if (run != _run) return SwitchOutcome.failed;
      _rebind(previous);
      return SwitchOutcome.denied;
    } catch (error, stack) {
      if (run == _run) state = AsyncError(error, stack);
      return SwitchOutcome.failed;
    }
    // The switch happened: the context left behind is purged before the new
    // one renders (WSP-2, RF-2).
    await _purge(previous);
    if (run != _run) return SwitchOutcome.failed;
    try {
      final WorkspaceStep step;
      if (branchId != null || allBranches) {
        final directory = await _repository.loadBranches();
        final valid =
            directory.companyId == companyId &&
            (allBranches
                ? directory.isAdmin && directory.branches.length > 1
                : directory.isAdmin && directory.byId(branchId!) != null);
        if (!valid) throw const WorkspaceUnverified();
        step = _ready(
          userId,
          directory,
          _companies?.byId(companyId)?.displayName ?? previous.companyName,
          allBranches ? null : branchId,
          canSwitchCompany: previous.canSwitchCompany,
        );
        _remember(userId, companyId, allBranches ? null : branchId);
      } else {
        try {
          step = await _branchStep(
            userId,
            expectedCompanyId: companyId,
            canSwitchCompany: previous.canSwitchCompany,
          );
        } on WorkspaceUnavailable {
          // Nothing to open there: go back rather than strand the user.
          if (run != _run || sameCompany) rethrow;
          await _repository.switchCompany(previous.companyId);
          if (run != _run) return SwitchOutcome.failed;
          _rebind(previous);
          return SwitchOutcome.noBranch;
        }
      }
      if (run != _run) return SwitchOutcome.failed;
      state = AsyncData(step);
      return step is WorkspaceReady
          ? SwitchOutcome.switched
          : SwitchOutcome.chooseBranch;
    } catch (error, stack) {
      if (run == _run) state = AsyncError(error, stack);
      return SwitchOutcome.failed;
    }
  }

  /// Back in [previous] after a refused switch, bound under the current
  /// generation so earlier answers stay discarded.
  void _rebind(Workspace previous) {
    final workspace = previous.rebound(_context.generation);
    _interceptor.bind(
      WorkspaceHeaders(
        userId: workspace.userId,
        companyId: workspace.companyId,
        branch: workspace.branchHeader,
      ),
    );
    state = AsyncData(WorkspaceReady(workspace));
  }

  /// Leaves the current workspace: in-flight requests are cancelled, its
  /// data is dropped, and the user chooses again (P03).
  void switchWorkspace() {
    final leaving = readyWorkspace(state);
    _leaveContext();
    if (leaving != null) _purging = _purge(leaving);
    ref.invalidateSelf();
  }

  /// Tries again after a failed load.
  void retry() => ref.invalidateSelf();

  /// Checks the ready workspace against the server after the app was away
  /// (WSP-4, RF-2).
  ///
  /// Still offered: it is bound again under a new context generation, so
  /// every open view reloads from the server and nothing loaded before the
  /// app went away is kept (P03). Gone (another company in the session, the
  /// branch removed or no longer assigned, or a 403): treated like lost
  /// access, so it is purged and the user chooses again. No answer throws and
  /// changes nothing; the caller keeps the app read-only.
  Future<void> revalidate() async {
    final current = readyWorkspace(state);
    final userId = _userId;
    if (current == null || userId == null) return;
    final run = ++_run;
    final BranchWorkspaceDirectory directory;
    try {
      directory = await _repository.loadBranches();
    } on WorkspaceUnavailable {
      // Refused (403). The interceptor may already have reported it.
      if (run == _run && readyWorkspace(state) == current) _onRejected();
      return;
    } on WorkspaceUnverified {
      if (run == _run && readyWorkspace(state) == current) _onRejected();
      return;
    }
    if (run != _run || readyWorkspace(state) != current) return;
    final branchId = current.branchId;
    final stillOffered =
        directory.companyId == current.companyId &&
        (branchId == null
            ? directory.isAdmin && directory.branches.length > 1
            : directory.byId(branchId) != null);
    if (!stillOffered) {
      _onRejected();
      return;
    }
    _leaveContext();
    state = AsyncData(
      _ready(
        userId,
        directory,
        current.companyName,
        branchId ?? _allBranches,
        canSwitchCompany: current.canSwitchCompany,
      ),
    );
  }

  void _onRejected() {
    // Server access to this context was lost: its cache goes too (WSP-2).
    final lost = readyWorkspace(state);
    if (lost != null) _purging = _purge(lost);
    _rejected = true;
    ref.invalidateSelf();
  }

  /// A purge that must finish before the next workspace step is built.
  Future<void>? _purging;

  /// Removes [workspace]'s cached rows and PDFs. A failure is retried at the
  /// next start (`WorkspacePurge.completePending`), never shown as data.
  Future<void> _purge(Workspace workspace) async {
    try {
      await ref
          .read(workspacePurgeProvider)
          .purgeContext(CacheContext.of(workspace));
    } catch (_) {
      // Left pending for the next start.
    }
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

/// Whether the router may keep a signed-in user on protected pages: a
/// workspace is ready, or a switch from one is in progress (WSP-1).
bool workspaceRoutable(AsyncValue<WorkspaceStep> state) {
  if (state.isLoading || state.hasError) return false;
  final step = state.value;
  return step is WorkspaceReady || step is SwitchingWorkspace;
}

/// The [NoCompany] step, or `null` while the account has a workspace path.
final noCompanyProvider = Provider.autoDispose<NoCompany?>((ref) {
  final state = ref.watch(workspaceControllerProvider);
  if (state.isLoading || state.hasError) return null;
  final step = state.value;
  return step is NoCompany ? step : null;
});

/// The resolved workspace, or `null` while none is.
@riverpod
Workspace? currentWorkspace(Ref ref) =>
    readyWorkspace(ref.watch(workspaceControllerProvider));
