/// The capability key map (FND-4; this file is owned by FND-4).
///
/// Keys and their rules are exactly the "Permission-key convention" table in
/// docs/DOMAIN-MODEL.md. A key is granted when every server fact in its row
/// is true. Feature tickets may add only keys listed there; a new key needs
/// that table changed first. Keys only drive the UI: the server rechecks every
/// action (`FreshActorGuard`, `assertActionPageAccess`).
library;

/// Page-grant routes (`packages/contracts/src/app-routes.ts`).
abstract final class GrantRoutes {
  static const dashboard = '/dashboard';
  static const account = '/account';
  static const clientWorkspaces = '/accounting/client-workspaces';
  static const salesInvoice = '/accounting/sales-invoice';
  static const salesInvoiceOfficialReceipt =
      '/accounting/sales-invoice-official-receipt';
  static const creditMemo = '/accounting/credit-memo';
  static const companyProfile = '/accounting/company-profile';
  static const invoiceSetup = '/accounting/invoice-setup';
  static const taxConfiguration = '/accounting/tax-configuration';
  static const posTerminals = '/accounting/pos-terminals';
  static const customers = '/accounting/customers';
  static const productsServices = '/accounting/products-services';
  static const userManagement = '/accounting/user-management';
  static const manualInvoices = '/accounting/manual-invoices';
  static const offlineOfficialNumbers = '/accounting/offline-official-numbers';
  static const offlineReconciliation = '/accounting/offline-reconciliation';
  static const downtimeReport =
      '/accounting/reports/invoices-issued-during-downtime';

  /// The web's Audit Trail page (RON-364).
  static const auditTrail = '/accounting/audit-trail';
}

/// Every capability key in the DOMAIN-MODEL table.
abstract final class Capability {
  static const dashboardReportView = 'dashboard.report.view';
  static const accountProfileManage = 'account.profile.manage';
  static const workspaceCompanySwitch = 'workspace.company.switch';
  static const workspaceBranchSelect = 'workspace.branch.select';
  static const invoiceRegisterView = 'invoice.register.view';
  static const invoiceDraftWrite = 'invoice.draft.write';
  static const invoicePostWrite = 'invoice.post.write';
  static const invoiceDocumentRetry = 'invoice.document.retry';
  static const invoiceDeliverySend = 'invoice.delivery.send';

  /// INV-15: download an issued invoice's audit history
  /// (`POST /invoice-audit/{id}`).
  static const invoiceAuditDownload = 'invoice.audit.download';
  static const creditMemoView = 'credit.memo.view';
  static const creditMemoRequest = 'credit.memo.request';
  static const creditMemoApprove = 'credit.memo.approve';
  static const creditMemoPost = 'credit.memo.post';
  static const creditRefundManage = 'credit.refund.manage';
  static const setupCompanyManage = 'setup.company.manage';
  static const setupInvoiceManage = 'setup.invoice.manage';
  static const setupTaxManage = 'setup.tax.manage';
  static const setupBranchManage = 'setup.branch.manage';
  static const setupTerminalManage = 'setup.terminal.manage';
  static const setupCustomerManage = 'setup.customer.manage';
  static const setupCatalogManage = 'setup.catalog.manage';
  static const setupUserManage = 'setup.user.manage';
  static const downtimeManualView = 'downtime.manual.view';
  static const downtimeNumbersView = 'downtime.numbers.view';
  static const downtimeReconciliationView = 'downtime.reconciliation.view';
  static const downtimeArchiveView = 'downtime.archive.view';
  static const downtimeReportView = 'downtime.report.view';
  static const downtimePaperRecord = 'downtime.paper.record';

  /// COL-1: record a collection on an issued invoice (`payments.create`),
  /// on the scope approved in `docs/collections-scope.md`.
  static const collectionPaymentRecord = 'collection.payment.record';

  /// SET-17: download the company's taxpayer data export
  /// (`POST /taxpayer-export`), from "All branches" only.
  static const setupTaxpayerExport = 'setup.taxpayer.export';

  /// RON-360: the administrator-only offline and numbering audit trail
  /// (`GET /offline-audit-trail`).
  static const auditTrailView = 'audit.trail.view';

  /// RON-364: the general accounting audit trail
  /// (`GET /accounting-audit-entries`), and its CSV, print and PDF outputs.
  static const accountingAuditView = 'accounting.audit.view';
  static const accountingAuditExport = 'accounting.audit.export';

  static const all = {
    dashboardReportView,
    accountProfileManage,
    workspaceCompanySwitch,
    workspaceBranchSelect,
    invoiceRegisterView,
    invoiceDraftWrite,
    invoicePostWrite,
    invoiceDocumentRetry,
    invoiceDeliverySend,
    invoiceAuditDownload,
    creditMemoView,
    creditMemoRequest,
    creditMemoApprove,
    creditMemoPost,
    creditRefundManage,
    setupCompanyManage,
    setupInvoiceManage,
    setupTaxManage,
    setupBranchManage,
    setupTerminalManage,
    setupCustomerManage,
    setupCatalogManage,
    setupUserManage,
    downtimeManualView,
    downtimeNumbersView,
    downtimeReconciliationView,
    downtimeArchiveView,
    downtimeReportView,
    downtimePaperRecord,
    collectionPaymentRecord,
    setupTaxpayerExport,
    auditTrailView,
    accountingAuditView,
    accountingAuditExport,
  };
}

/// The server facts the keys are computed from: `allowedRoutes` from
/// `GET /workspace-data/route-access`, the rest from the session.
class AccessFacts {
  const AccessFacts({
    required this.allowedRoutes,
    required this.isReadOnlyWorkspace,
    required this.isFirmAdmin,
    required this.isAdmin,
    required this.workspaceRole,
    required this.isClientWorkspace,
    required this.hasWorkspace,
    required this.concreteBranch,
    this.isPlatformAdmin = false,
    this.canReviewOnboarding = false,
  });

  final Set<String> allowedRoutes;
  final bool isReadOnlyWorkspace;
  final bool isFirmAdmin;

  /// Home `isAdmin` (the session's value in the home company).
  final bool isAdmin;

  /// `administrator`, `accountant`, `viewer` in a client workspace, else null.
  final String? workspaceRole;
  final bool isClientWorkspace;

  /// An authenticated, resolved workspace exists.
  final bool hasWorkspace;

  /// The resolved branch is a branch, not "All branches" (P04).
  final bool concreteBranch;

  /// RON-320 to RON-322: the server's session flags for the admin screens
  /// (`isPlatformAdmin`, `canReviewOnboarding`). Never derived from a role.
  final bool isPlatformAdmin;
  final bool canReviewOnboarding;

  /// These facts with some changed (to ask "what if").
  AccessFacts copyWith({bool? isReadOnlyWorkspace, bool? concreteBranch}) =>
      AccessFacts(
        allowedRoutes: allowedRoutes,
        isReadOnlyWorkspace: isReadOnlyWorkspace ?? this.isReadOnlyWorkspace,
        isFirmAdmin: isFirmAdmin,
        isAdmin: isAdmin,
        workspaceRole: workspaceRole,
        isClientWorkspace: isClientWorkspace,
        hasWorkspace: hasWorkspace,
        concreteBranch: concreteBranch ?? this.concreteBranch,
        isPlatformAdmin: isPlatformAdmin,
        canReviewOnboarding: canReviewOnboarding,
      );

  bool grant(String route) => allowedRoutes.contains(route);

  /// Whether the web would open [route] for these grants
  /// (`isRouteAllowedByUser`): the account-level chooser always opens.
  bool reachable(String route) =>
      route == GrantRoutes.clientWorkspaces || grant(route);

  /// "write": a page grant and not a read-only workspace.
  bool write(String route) => grant(route) && !isReadOnlyWorkspace;

  /// Administrator authority: `workspaceRole = administrator`, or home
  /// `isAdmin` in the home company.
  bool get administrator =>
      workspaceRole == 'administrator' || (!isClientWorkspace && isAdmin);
}

/// The granted keys for [facts], row by row from the DOMAIN-MODEL table.
Set<String> computeCapabilities(AccessFacts facts) {
  final f = facts;
  final draft = f.write(GrantRoutes.salesInvoice) && f.concreteBranch;
  final rows = <String, bool>{
    Capability.dashboardReportView: f.grant(GrantRoutes.dashboard),
    Capability.accountProfileManage: f.grant(GrantRoutes.account),
    // The client-workspaces chooser is always reachable on the web
    // (isRouteAllowedByUser), and route-access never lists it.
    Capability.workspaceCompanySwitch:
        f.isFirmAdmin && f.reachable(GrantRoutes.clientWorkspaces),
    Capability.workspaceBranchSelect: f.hasWorkspace,
    Capability.invoiceRegisterView: f.grant(GrantRoutes.salesInvoice),
    Capability.invoiceDraftWrite: draft,
    Capability.invoicePostWrite: draft,
    Capability.invoiceDocumentRetry: f.write(GrantRoutes.salesInvoice),
    Capability.invoiceDeliverySend: f.write(GrantRoutes.salesInvoice),
    // INV-15, the server's rule for `POST /invoice-audit/{id}`: the invoice
    // grant, accounting write authority (a POST) and a company
    // administrator who is not a viewer.
    Capability.invoiceAuditDownload:
        f.write(GrantRoutes.salesInvoice) && f.administrator,
    // The server's rule (CRD-1): the credit histories and memo PDF are
    // checked against `/accounting/sales-invoice`, which `isRouteAllowedByUser`
    // opens for either invoice grant; the web opens its Credit Memo page the
    // same way. The `/accounting/credit-memo` grant alone opens nothing.
    Capability.creditMemoView:
        f.grant(GrantRoutes.salesInvoice) ||
        f.grant(GrantRoutes.salesInvoiceOfficialReceipt),
    // The server's rule (CRD-2): `requestCreditMemo` needs write authority
    // and `/accounting/sales-invoice`, opened by either invoice grant.
    Capability.creditMemoRequest:
        f.write(GrantRoutes.salesInvoice) ||
        f.write(GrantRoutes.salesInvoiceOfficialReceipt),
    // The server's rule (CRD-3): approve and reject need write authority
    // and `/accounting/sales-invoice`, opened by either invoice grant.
    Capability.creditMemoApprove:
        f.write(GrantRoutes.salesInvoice) ||
        f.write(GrantRoutes.salesInvoiceOfficialReceipt),
    // The server's rule (CRD-4): posting needs write authority and
    // `/accounting/sales-invoice`, opened by either invoice grant.
    Capability.creditMemoPost:
        f.write(GrantRoutes.salesInvoice) ||
        f.write(GrantRoutes.salesInvoiceOfficialReceipt),
    // The server's rule (CRD-5): refunds need write authority and
    // `/accounting/sales-invoice`, opened by either invoice grant.
    Capability.creditRefundManage:
        f.write(GrantRoutes.salesInvoice) ||
        f.write(GrantRoutes.salesInvoiceOfficialReceipt),
    Capability.setupCompanyManage: f.write(GrantRoutes.companyProfile),
    Capability.setupInvoiceManage: f.write(GrantRoutes.invoiceSetup),
    Capability.setupTaxManage: f.write(GrantRoutes.taxConfiguration),
    // The row names no page; branch saves are guarded by the company-profile
    // grant on the server (POST /workspace-data/branches), so that is it.
    Capability.setupBranchManage:
        f.administrator && f.write(GrantRoutes.companyProfile),
    Capability.setupTerminalManage: f.write(GrantRoutes.posTerminals),
    Capability.setupCustomerManage: f.write(GrantRoutes.customers),
    Capability.setupCatalogManage: f.write(GrantRoutes.productsServices),
    Capability.setupUserManage:
        f.write(GrantRoutes.userManagement) && f.administrator,
    // OFF-5: the server's rule for GET /einvoice/manual-invoices.
    Capability.downtimeManualView:
        f.grant(GrantRoutes.manualInvoices) ||
        f.grant(GrantRoutes.salesInvoice),
    // OFF-6: the server's rules for GET /einvoice/offline-blocks (the invoice
    // grant) and GET /einvoice/offline-reconciliation (either grant).
    Capability.downtimeNumbersView: f.grant(GrantRoutes.salesInvoice),
    Capability.downtimeReconciliationView:
        f.grant(GrantRoutes.salesInvoice) ||
        f.grant(GrantRoutes.offlineReconciliation),
    // RON-365: the server's rule for GET /einvoice/local-archive-checks:
    // either invoice grant; the reconciliation grant alone is refused.
    Capability.downtimeArchiveView:
        f.grant(GrantRoutes.salesInvoice) ||
        f.grant(GrantRoutes.salesInvoiceOfficialReceipt),
    // OFF-7: the server's rule for the downtime report and its export
    // (`REPORT_PAGES`): the report, invoice or manual-invoices grant.
    Capability.downtimeReportView:
        f.grant(GrantRoutes.downtimeReport) ||
        f.grant(GrantRoutes.salesInvoice) ||
        f.grant(GrantRoutes.manualInvoices),
    // OFF-8: the server's rule for recording a paper original: write
    // authority and any `REPORT_PAGES` grant (report, invoice or
    // manual-invoices). No branch needed: the register has no branch.
    Capability.downtimePaperRecord:
        f.write(GrantRoutes.downtimeReport) ||
        f.write(GrantRoutes.salesInvoice) ||
        f.write(GrantRoutes.manualInvoices),
    // COL-1, the server's rule for `POST /payments`: write authority on
    // `/accounting/sales-invoice` (opened by either invoice grant, as for
    // credits) in a concrete branch; "All branches" cannot collect (P04).
    Capability.collectionPaymentRecord:
        f.concreteBranch &&
        (f.write(GrantRoutes.salesInvoice) ||
            f.write(GrantRoutes.salesInvoiceOfficialReceipt)),
    // SET-17, the server's rule for `POST /taxpayer-export`: the invoice
    // grant (`@RequireAnyPage`), accounting write authority (a POST), and a
    // company administrator who is not a viewer. The "All branches"
    // workspace is checked by the screen, which offers the switch, and by
    // the server (403). The web's Taxpayer Data Export grant alone opens
    // nothing on the server (grant mismatch, standing decision).
    // RON-360, the server's rule for `GET /offline-audit-trail`: a company
    // administrator holding `/accounting/offline-reconciliation` (an
    // administrator always does). Read-only, so a read-only workspace is
    // fine. The server rechecks and audits a refusal.
    Capability.auditTrailView:
        f.administrator && f.grant(GrantRoutes.offlineReconciliation),
    Capability.setupTaxpayerExport:
        f.write(GrantRoutes.salesInvoice) && f.administrator,
    // RON-364, the server's rule (`@RequireAnyPage("/accounting/audit-trail")`,
    // the web's own grant). The outputs are POSTs, so they need write
    // authority too.
    Capability.accountingAuditView: f.grant(GrantRoutes.auditTrail),
    Capability.accountingAuditExport: f.write(GrantRoutes.auditTrail),
  };
  return {
    for (final row in rows.entries)
      if (row.value) row.key,
  };
}

/// The capabilities and facts of the current workspace.
class Access {
  const Access(this.facts, this.keys);

  final AccessFacts facts;
  final Set<String> keys;

  bool can(String key) => keys.contains(key);
  bool grant(String route) => facts.grant(route);
  bool get readOnly => facts.isReadOnlyWorkspace;
}
