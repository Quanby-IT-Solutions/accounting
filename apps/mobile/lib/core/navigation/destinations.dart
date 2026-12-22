import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';

/// Where a destination sits in the shell (guide §1, `docs/navigation.md`).
/// [offline] ones open from the Invoices menu (RON-417), or from Setup for a
/// user without that tab. [unlisted] ones are on no menu; search and other
/// screens open them.
enum DestinationGroup { tab, setup, offline, support, account, unlisted }

/// One action on a placeholder screen, gated by a capability key. Feature
/// tickets replace the placeholders; the gating rule stays (FND-4 AC3).
class GatedActionSpec {
  const GatedActionSpec(
    this.label,
    this.capability,
    this.icon, {
    this.ticket,
    this.route,
    this.overflow = false,
  });

  final String label;
  final String capability;
  final IconData icon;

  /// The ticket that brings the action, when not the destination's own.
  final String? ticket;

  /// The screen an enabled action opens, once its ticket has built one.
  /// Without it the action only says when it arrives.
  final String? route;

  /// Listed in the tab title's "⋯" menu instead of as a button (UX-021).
  final bool overflow;
}

/// A navigation destination: its route, who may see it, and the ticket that
/// fills it in.
class Destination {
  const Destination({
    required this.id,
    required this.label,
    required this.icon,
    required this.path,
    required this.group,
    required this.visible,
    required this.ticket,
    this.actions = const [],
  });

  final String id;
  final String label;
  final IconData icon;
  final String path;
  final DestinationGroup group;

  /// From server facts only: a `*.view` key where DOMAIN-MODEL has one,
  /// otherwise the page grant (viewing a setup screen needs only its grant).
  final bool Function(Access access) visible;

  /// The ticket that builds the real screen.
  final String ticket;
  final List<GatedActionSpec> actions;
}

bool _invoiceGrant(Access a) =>
    a.grant(GrantRoutes.salesInvoice) ||
    a.grant('/accounting/sales-invoice-official-receipt');

/// The approved navigation (RON-416): the tabs Dashboard, Invoices, Credit
/// Memos and Audit Trail, then what the Setup tab lists.
const shellDestinations = <Destination>[
  Destination(
    id: 'dashboard',
    label: 'Dashboard',
    icon: LucideIcons.layoutDashboard,
    path: '/dashboard',
    group: DestinationGroup.tab,
    visible: _dashboard,
    ticket: 'DSH-1',
  ),
  Destination(
    id: 'invoices',
    label: 'Invoices',
    icon: LucideIcons.receiptText,
    path: '/invoices',
    group: DestinationGroup.tab,
    visible: _invoices,
    ticket: 'INV-1',
    actions: [
      // INV-4 opens the buyer and lines editor; INV-5 completes it.
      GatedActionSpec(
        'New invoice',
        Capability.invoiceDraftWrite,
        Icons.add,
        ticket: 'INV-5',
        route: '/invoices/new',
      ),
      // INV-6 built posting into the editor (Create & Post), so this opens
      // it rather than saying the screen is still to come (INV-14).
      GatedActionSpec(
        'Post invoice',
        Capability.invoicePostWrite,
        Icons.send,
        ticket: 'INV-6',
        route: '/invoices/new',
        overflow: true,
      ),
    ],
  ),
  Destination(
    id: 'credit-memos',
    label: 'Credit Memos',
    icon: LucideIcons.fileMinus2,
    path: '/credit-memos',
    group: DestinationGroup.tab,
    visible: _creditMemos,
    ticket: 'CRD-1',
    actions: [
      GatedActionSpec(
        'New credit memo',
        Capability.creditMemoRequest,
        Icons.add,
      ),
    ],
  ),
  // RON-416: the web's Audit Trail (RON-364) is a tab. It keeps its path, so
  // old links work. The Offline Audit Trail is another page, below.
  Destination(
    id: 'accounting-audit',
    label: 'Audit Trail',
    icon: LucideIcons.bookOpenCheck,
    path: '/more/accounting-audit',
    group: DestinationGroup.tab,
    visible: _accountingAudit,
    ticket: 'RON-364',
  ),
  // Setup (RON-416): the web's eight items, in its order, then the entries
  // only platform and firm administrators see.
  Destination(
    id: 'company-profile',
    label: 'Company Profile',
    icon: LucideIcons.building2,
    path: '/more/company-profile',
    group: DestinationGroup.setup,
    visible: _companyProfile,
    ticket: 'SET-1',
    actions: [
      GatedActionSpec(
        'Edit company',
        Capability.setupCompanyManage,
        Icons.edit,
      ),
    ],
  ),
  Destination(
    id: 'invoice-setup',
    label: 'Invoice Setup',
    icon: LucideIcons.settings2,
    path: '/more/invoice-setup',
    group: DestinationGroup.setup,
    visible: _invoiceSetup,
    ticket: 'SET-3',
    actions: [
      GatedActionSpec(
        'Edit invoice setup',
        Capability.setupInvoiceManage,
        Icons.edit,
      ),
    ],
  ),
  Destination(
    id: 'tax-settings',
    label: 'Tax Settings',
    icon: LucideIcons.percent,
    path: '/more/tax-settings',
    group: DestinationGroup.setup,
    visible: _taxSettings,
    ticket: 'SET-4',
    actions: [
      GatedActionSpec('Add tax code', Capability.setupTaxManage, Icons.add),
    ],
  ),
  Destination(
    id: 'branch-numbering',
    label: 'Branch & Numbering',
    icon: LucideIcons.network,
    path: '/more/branch-numbering',
    group: DestinationGroup.setup,
    visible: _branchNumbering,
    ticket: 'SET-5',
    actions: [
      GatedActionSpec('Add branch', Capability.setupBranchManage, Icons.add),
    ],
  ),
  Destination(
    id: 'customers',
    label: 'Customers',
    icon: LucideIcons.users,
    path: '/more/customers',
    group: DestinationGroup.setup,
    visible: _customers,
    ticket: 'SET-7',
    actions: [
      GatedActionSpec(
        'Add customer',
        Capability.setupCustomerManage,
        Icons.person_add,
      ),
    ],
  ),
  Destination(
    id: 'products-services',
    label: 'Products and Services',
    icon: LucideIcons.package,
    path: '/more/products-services',
    group: DestinationGroup.setup,
    visible: _productsServices,
    ticket: 'SET-8',
    actions: [
      GatedActionSpec('Add item', Capability.setupCatalogManage, Icons.add),
    ],
  ),
  Destination(
    id: 'user-management',
    label: 'User Management',
    icon: LucideIcons.userCog,
    path: '/more/user-management',
    group: DestinationGroup.setup,
    visible: _userManagement,
    ticket: 'SET-9',
    actions: [
      GatedActionSpec('Add user', Capability.setupUserManage, Icons.person_add),
    ],
  ),
  // SET-17: the company's taxpayer data export, from All branches.
  Destination(
    id: 'taxpayer-export',
    label: 'Taxpayer Data Export',
    icon: LucideIcons.fileDown,
    path: '/more/taxpayer-export',
    group: DestinationGroup.setup,
    visible: _taxpayerExport,
    ticket: 'SET-17',
  ),
  // RON-320: firm and platform administrators only, as on the web.
  Destination(
    id: 'client-workspaces',
    label: 'Client Workspaces',
    icon: LucideIcons.briefcaseBusiness,
    path: '/more/client-workspaces',
    group: DestinationGroup.setup,
    visible: _clientWorkspaces,
    ticket: 'RON-320',
  ),
  // RON-321: onboarding reviewers only, as on the web.
  Destination(
    id: 'onboarding-applications',
    label: 'Onboarding Applications',
    icon: LucideIcons.userCheck,
    path: '/more/onboarding-applications',
    group: DestinationGroup.setup,
    visible: _onboardingApplications,
    ticket: 'RON-321',
  ),
  // RON-322: platform administrators only, as on the web.
  Destination(
    id: 'operations-report',
    label: 'Operations Report',
    icon: LucideIcons.activity,
    path: '/more/operations-report',
    group: DestinationGroup.setup,
    visible: _platformAdmin,
    ticket: 'RON-322',
  ),
  Destination(
    id: 'incident-reports',
    label: 'Incident Reports',
    icon: LucideIcons.triangleAlert,
    path: '/more/incident-reports',
    group: DestinationGroup.setup,
    visible: _platformAdmin,
    ticket: 'RON-322',
  ),
  Destination(
    id: 'release-log',
    label: 'Release Log',
    icon: LucideIcons.rocket,
    path: '/more/release-log',
    group: DestinationGroup.setup,
    visible: _platformAdmin,
    ticket: 'RON-322',
  ),
  // Offline and downtime, in the Invoices tab (RON-417). They keep their
  // /more paths, so old links work; the queue's own opens that tab.
  Destination(
    id: 'offline-queue',
    label: 'Offline Queue',
    icon: LucideIcons.cloudOff,
    path: '/more/offline-queue',
    group: DestinationGroup.offline,
    visible: _offlineQueue,
    ticket: 'OFF-3',
    actions: [
      // OFF-1: prepare this phone for offline capture.
      GatedActionSpec(
        'Prepare for offline',
        Capability.invoiceDraftWrite,
        Icons.offline_pin_outlined,
        ticket: 'OFF-1',
        route: '/more/offline-queue/prepare',
      ),
      // OFF-2: capture a draft offline (gated by the screen on the lease).
      GatedActionSpec(
        'New offline draft',
        Capability.invoiceDraftWrite,
        Icons.edit_note,
        ticket: 'OFF-2',
        route: '/more/offline-queue/new',
      ),
    ],
  ),
  Destination(
    id: 'downtime-records',
    label: 'Downtime Records',
    icon: LucideIcons.history,
    path: '/more/downtime-records',
    group: DestinationGroup.offline,
    visible: _downtimeRecords,
    ticket: 'OFF-5',
  ),
  Destination(
    id: 'offline-number-pool',
    label: 'Offline Number Pool',
    icon: LucideIcons.hash,
    path: '/more/offline-number-pool',
    group: DestinationGroup.offline,
    visible: _offlineNumberPool,
    ticket: 'RON-456',
  ),
  Destination(
    id: 'reconciliation',
    label: 'Reconciliation',
    icon: LucideIcons.clipboardCheck,
    path: '/more/reconciliation',
    group: DestinationGroup.offline,
    visible: _reconciliation,
    ticket: 'OFF-6',
  ),
  Destination(
    id: 'audit-trail',
    // RON-364: named apart from the Audit Trail tab.
    label: 'Offline Audit Trail',
    icon: LucideIcons.scrollText,
    path: '/more/audit-trail',
    group: DestinationGroup.offline,
    visible: _auditTrail,
    ticket: 'RON-360',
  ),
  Destination(
    id: 'downtime-report',
    label: 'Downtime Report',
    icon: LucideIcons.fileText,
    path: '/more/downtime-report',
    group: DestinationGroup.offline,
    visible: _downtimeReport,
    ticket: 'OFF-7',
    actions: [
      GatedActionSpec(
        'Record paper invoice',
        Capability.downtimePaperRecord,
        Icons.note_add,
      ),
    ],
  ),
  // Support (SUP-1), below Setup's items: always reachable on the web
  // (`isRouteAllowedByUser`); the server says what an account may do.
  Destination(
    id: 'support',
    label: 'Support',
    icon: LucideIcons.lifeBuoy,
    path: '/more/support',
    group: DestinationGroup.support,
    visible: _companyWorkspace,
    ticket: 'SUP-1',
  ),
  // Not on the menu (RON-416): Support opens Service Notices (SUP-2), and
  // Search finds both.
  Destination(
    id: 'service-notices',
    label: 'Service Notices',
    icon: LucideIcons.megaphone,
    path: '/more/service-notices',
    group: DestinationGroup.unlisted,
    visible: _companyWorkspace,
    ticket: 'SUP-2',
  ),
  Destination(
    id: 'terminals',
    label: 'Terminals',
    icon: LucideIcons.monitorSmartphone,
    path: '/more/terminals',
    group: DestinationGroup.unlisted,
    visible: _terminals,
    ticket: 'SET-6',
    actions: [
      GatedActionSpec(
        'Add terminal',
        Capability.setupTerminalManage,
        Icons.add,
      ),
    ],
  ),
  // Account, below Setup's items.
  Destination(
    id: 'account',
    label: 'Account',
    icon: LucideIcons.user,
    path: '/more/account',
    group: DestinationGroup.account,
    visible: _account,
    ticket: 'ACC-6',
    actions: [
      GatedActionSpec(
        'Delete my account',
        Capability.accountProfileManage,
        Icons.person_remove_outlined,
        ticket: 'ACC-5',
        route: '/more/account/delete',
      ),
      GatedActionSpec(
        'Security',
        Capability.accountProfileManage,
        Icons.security,
        ticket: 'ACC-7',
        route: '/more/account/security',
      ),
    ],
  ),
];

bool _dashboard(Access a) => a.can(Capability.dashboardReportView);
bool _invoices(Access a) => a.can(Capability.invoiceRegisterView);
bool _creditMemos(Access a) => a.can(Capability.creditMemoView);
bool _companyProfile(Access a) => a.grant(GrantRoutes.companyProfile);
// The web's rule for Invoice Setup (packages/contracts isRouteAllowedByUser).
bool _invoiceSetup(Access a) =>
    _invoiceGrant(a) ||
    [
      GrantRoutes.invoiceSetup,
      '/accounting/receipt-template',
      GrantRoutes.companyProfile,
      '/accounting/branch-setup',
      GrantRoutes.taxConfiguration,
    ].any(a.grant);
bool _taxSettings(Access a) => a.grant(GrantRoutes.taxConfiguration);
// The web's rule for Branch & Numbering (/settings/branches).
bool _branchNumbering(Access a) =>
    _invoiceGrant(a) || a.grant(GrantRoutes.companyProfile);
bool _terminals(Access a) => a.grant(GrantRoutes.posTerminals);
bool _customers(Access a) => a.grant(GrantRoutes.customers);
bool _productsServices(Access a) => a.grant(GrantRoutes.productsServices);
bool _userManagement(Access a) => a.grant(GrantRoutes.userManagement);
// Offline capture needs draft authority (OFF-1); a reporting context can't.
// OFF-3: reachable in any workspace, so offline drafts stay visible for
// review after the invoice grant is removed; its actions stay key-gated.
bool _offlineQueue(Access a) =>
    a.can(Capability.invoiceDraftWrite) || a.facts.hasWorkspace;
bool _downtimeRecords(Access a) => a.can(Capability.downtimeManualView);
// OFF-6: the screen shows the number history, the mappings, or both;
// RON-365 adds the local invoice checks.
bool _offlineNumberPool(Access a) =>
    a.can(Capability.invoiceDraftWrite) ||
    a.can(Capability.downtimeNumbersView);
bool _reconciliation(Access a) =>
    a.can(Capability.downtimeReconciliationView) ||
    a.can(Capability.downtimeNumbersView) ||
    a.can(Capability.downtimeArchiveView);
// RON-360: administrators only; the server still decides and audits.
bool _auditTrail(Access a) => a.can(Capability.auditTrailView);
bool _downtimeReport(Access a) => a.can(Capability.downtimeReportView);
bool _account(Access a) => a.can(Capability.accountProfileManage);
bool _accountingAudit(Access a) => a.can(Capability.accountingAuditView);
bool _taxpayerExport(Access a) => a.can(Capability.setupTaxpayerExport);
bool _clientWorkspaces(Access a) =>
    a.facts.isPlatformAdmin || a.facts.isFirmAdmin;
bool _onboardingApplications(Access a) => a.facts.canReviewOnboarding;
bool _platformAdmin(Access a) => a.facts.isPlatformAdmin;
// The web opens Support and Service Notices in any company workspace.
bool _companyWorkspace(Access a) => a.facts.hasWorkspace;

/// The destination a location belongs to, if any.
Destination? destinationFor(String location) {
  final path = Uri.tryParse(location)?.path ?? location;
  for (final destination in shellDestinations) {
    if (path == destination.path || path.startsWith('${destination.path}/')) {
      return destination;
    }
  }
  return null;
}

/// The first tab [access] may see; Setup when none.
String firstVisibleTab(Access access) => shellDestinations
    .where((d) => d.group == DestinationGroup.tab && d.visible(access))
    .map((d) => d.path)
    .followedBy(const ['/more'])
    .first;

/// How an action shows: [enabled] when its key is granted; disabled with a
/// reason when only the context blocks it ([readOnly]: a read-only
/// workspace, G08; [allBranches]: the "All branches" reporting context, P04;
/// [checking] and [offline]: access is being, or could not be, confirmed
/// after the app came back, WSP-4); [hidden] when the grant is missing.
enum ActionAvailability {
  enabled,
  readOnly,
  allBranches,
  checking,
  offline,
  setupChecking,
  setupUnavailable,
  setupIncomplete,
  historyLoading,
  historyFailed,
  hidden,
}

/// Whether the histories a screen's writes depend on are settled (CRD-1,
/// P11): the credit memo and refund histories of the invoice on screen.
/// [notApplicable] where a screen has none.
enum HistoryReadiness { notApplicable, loading, failed, ready }

/// The writes that wait for the credit memo and refund histories (CRD-1,
/// RF-7): while either history loads or has failed, they stay disabled.
const creditWriteCapabilities = {
  Capability.creditMemoRequest,
  Capability.creditMemoApprove,
  Capability.creditMemoPost,
  Capability.creditRefundManage,
};

/// Whether the server says the seller may issue (WSP-3, `GET /setup/state`).
/// Only the issuing actions (create and post) depend on it.
enum IssueReadiness { notApplicable, checking, failed, incomplete, ready }

/// The actions that issue, and so wait for setup readiness (WSP-3).
const issuingCapabilities = {
  Capability.invoiceDraftWrite,
  Capability.invoicePostWrite,
};

/// [revalidation] is the resume check (WSP-4): until it confirms access, a
/// granted action is shown disabled with the reason, never enabled.
///
/// [readiness] is setup readiness (WSP-3): an issuing action stays disabled
/// while it loads, if it could not be loaded, and until the server says the
/// seller is ready. None of these is a denial (P11).
///
/// [history] is the credit histories on screen (CRD-1): a credit write stays
/// disabled while either history loads or after it failed, with the reason.
ActionAvailability actionAvailability(
  Access access,
  String capability, {
  RevalidationState revalidation = RevalidationState.idle,
  IssueReadiness readiness = IssueReadiness.notApplicable,
  HistoryReadiness history = HistoryReadiness.notApplicable,
}) {
  final granted = _grantAvailability(access, capability);
  if (granted != ActionAvailability.enabled) return granted;
  if (creditWriteCapabilities.contains(capability)) {
    switch (history) {
      case HistoryReadiness.loading:
        return ActionAvailability.historyLoading;
      case HistoryReadiness.failed:
        return ActionAvailability.historyFailed;
      case HistoryReadiness.notApplicable:
      case HistoryReadiness.ready:
        break;
    }
  }
  final resumed = switch (revalidation.phase) {
    RevalidationPhase.idle => ActionAvailability.enabled,
    RevalidationPhase.checking => ActionAvailability.checking,
    RevalidationPhase.unconfirmed => ActionAvailability.offline,
  };
  if (resumed != ActionAvailability.enabled ||
      !issuingCapabilities.contains(capability)) {
    return resumed;
  }
  return switch (readiness) {
    IssueReadiness.notApplicable ||
    IssueReadiness.ready => ActionAvailability.enabled,
    IssueReadiness.checking => ActionAvailability.setupChecking,
    IssueReadiness.failed => ActionAvailability.setupUnavailable,
    IssueReadiness.incomplete => ActionAvailability.setupIncomplete,
  };
}

ActionAvailability _grantAvailability(Access access, String capability) {
  if (access.can(capability)) return ActionAvailability.enabled;
  final facts = access.facts;
  bool grantedIf({required bool readOnly, required bool concrete}) =>
      computeCapabilities(
        facts.copyWith(isReadOnlyWorkspace: readOnly, concreteBranch: concrete),
      ).contains(capability);
  if (!grantedIf(readOnly: false, concrete: true)) {
    return ActionAvailability.hidden;
  }
  // Read-only is the stronger reason: picking a branch would not help.
  if (facts.isReadOnlyWorkspace) return ActionAvailability.readOnly;
  return ActionAvailability.allBranches;
}

/// The reason shown on a disabled action.
String? disabledReason(ActionAvailability availability) =>
    switch (availability) {
      ActionAvailability.readOnly => readOnlyReason,
      ActionAvailability.allBranches => allBranchesReason,
      ActionAvailability.checking => checkingAccessReason,
      ActionAvailability.offline => unconfirmedAccessReason,
      ActionAvailability.setupChecking => setupCheckingReason,
      ActionAvailability.setupUnavailable => setupUnavailableReason,
      ActionAvailability.setupIncomplete => setupIncompleteReason,
      ActionAvailability.historyLoading => historyLoadingReason,
      ActionAvailability.historyFailed => historyFailedReason,
      _ => null,
    };

/// The credit histories are loading (CRD-1). Not a denial (P11).
const historyLoadingReason =
    'Loading the credit memo and refund histories. Changes start once both '
    'are up to date.';

/// A credit history could not be loaded (CRD-1). Not a denial (P11).
const historyFailedReason =
    'The credit memo or refund history could not be loaded. Changes stay off '
    'until both load.';

/// Setup readiness is loading (WSP-3). Not a denial (P11).
const setupCheckingReason =
    'Checking invoice setup. Creating and posting start once it is confirmed.';

/// Setup readiness could not be loaded (WSP-3). Not a denial (P11).
const setupUnavailableReason =
    'Invoice setup could not be checked. Creating and posting stay off until '
    'it loads.';

/// The server says the seller is not ready to issue (WSP-3).
const setupIncompleteReason =
    'Invoice setup is not finished. Creating and posting start once it is.';

/// The reason shown on actions while access is checked after a resume
/// (WSP-4).
const checkingAccessReason =
    'Checking your session and workspace. Changes are paused until it '
    'finishes.';

/// The reason shown on actions when that check could not finish (WSP-4).
const unconfirmedAccessReason =
    'Your access could not be checked. Changes are paused until it can be.';

/// The reason shown on an action disabled by a read-only workspace (G08).
const readOnlyReason =
    'This workspace is read-only. Changes, uploads and retries are turned off.';

/// The reason shown on create and post actions in "All branches" (P04).
const allBranchesReason =
    'All branches is for reporting. Choose a branch to create or post.';
