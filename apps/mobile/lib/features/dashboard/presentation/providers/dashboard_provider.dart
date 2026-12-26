import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/data/workspace_repository.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'dashboard_provider.g.dart';

/// No automatic retry: a refused or failed report shows its state and Retry
/// (P01, P11), and never keeps old numbers on screen.
Duration? _noRetry(int retryCount, Object error) => null;

/// The dashboard filters for the current workspace. A new workspace (a switch,
/// or a resume that rebinds it) starts again from the last 12 months
/// in Manila (RON-412).
@riverpod
class DashboardFilters extends _$DashboardFilters {
  @override
  ReportFilters build() {
    ref.watch(currentWorkspaceProvider);
    return ReportFilters.lastTwelveMonths(ref.read(dashboardClockProvider)());
  }

  /// Applies a period. An invalid one (end before start, or more than 366
  /// days) is refused here with its reason and never reaches the server.
  String? setPeriod(BusinessDate from, BusinessDate to) {
    final next = state.copyWith(from: from, to: to);
    final error = next.periodError;
    if (error == null) state = next;
    return error;
  }

  void setBranch(int? branchId) =>
      state = state.copyWith(branchId: () => branchId);
  void setStatus(ReportStatus? status) =>
      state = state.copyWith(status: () => status);
  void setDelivery(ReportDelivery? delivery) =>
      state = state.copyWith(delivery: () => delivery);
  void setSearch(String search) =>
      state = state.copyWith(search: search.trim());

  /// ESP own billing only (DSH-4). The server refuses it (403) where the
  /// workspace may not ask for it.
  void setOwnBillingOnly(bool value) =>
      state = state.copyWith(ownBillingOnly: value);
}

/// The clock "today" is taken from (tests move it).
@riverpod
DateTime Function() dashboardClock(Ref ref) => DateTime.now;

/// The server's report for the current workspace and filters. Only asked for
/// when the user holds `dashboard.report.view`; the server still decides.
@Riverpod(retry: _noRetry)
Future<DashboardReport?> dashboardReport(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null || access == null) return null;
  if (!access.can(Capability.dashboardReportView)) return null;
  final filters = ref.watch(dashboardFiltersProvider);
  if (filters.periodError != null) return null;
  return ref.watch(dashboardRepositoryProvider).overview(filters);
}

/// What "Drafts to post" and "Recent invoices" list (RON-458): as on the web,
/// the last 12 months of the workspace, whatever the report is filtered to.
/// With the filters at their start it is the report itself, asked once.
final dashboardGlanceProvider = FutureProvider.autoDispose<DashboardReport?>((
  ref,
) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final glance = ReportFilters.lastTwelveMonths(
    ref.read(dashboardClockProvider)(),
  );
  // Only whether the filters are at their start: its figures do not depend on
  // the filters, so a later filter or search change asks nothing again.
  final atStart = ref.watch(
    dashboardFiltersProvider.select((filters) => filters == glance),
  );
  if (atStart) return ref.watch(dashboardReportProvider.future);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null || access == null) return null;
  if (!access.can(Capability.dashboardReportView)) return null;
  return ref.watch(dashboardRepositoryProvider).overview(glance);
}, retry: _noRetry);

/// The branches "All branches" can be narrowed to (administrators only);
/// `null` in a branch workspace, where the branch is the workspace's.
@Riverpod(retry: _noRetry)
Future<List<BranchWorkspace>?> dashboardBranches(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null || workspace.branchId != null) return null;
  final directory = await ref.watch(workspaceRepositoryProvider).loadBranches();
  if (directory.companyId != workspace.companyId) return null;
  return directory.branches;
}

/// A deep link to the dashboard without `dashboard.report.view` (DSH-1 AC5):
/// the server is still asked, so it decides and audits a refusal; whatever it
/// answers, the app shows only the denied state and keeps no numbers.
@Riverpod(retry: _noRetry)
Future<void> dashboardDeniedProbe(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return;
  try {
    await ref
        .read(dashboardRepositoryProvider)
        .overview(
          ReportFilters.lastTwelveMonths(ref.read(dashboardClockProvider)()),
        );
  } catch (_) {
    // Refused (403, audited by the server) or failed: denied either way.
  }
}
