export const DASHBOARD_ROUTE = "/dashboard" as const
export const USER_MANAGEMENT_ROUTE = "/accounting/user-management" as const

const LEGACY_CORE_APP_ROUTES = [
	{ path: DASHBOARD_ROUTE, label: "Dashboard", category: "Workspace" },
	{ path: "/account", label: "My Account", category: "Workspace" },
	{ path: "/accounting", label: "Accounting", category: "Workspace" },
	{ path: "/accounting/company-profile", label: "Company Profile", category: "Setup" },
	{ path: "/accounting/client-workspaces", label: "Client Workspaces", category: "Setup" },
	{ path: "/accounting/chart-of-accounts", label: "Chart of Accounts", category: "Setup" },
	{ path: "/accounting/tax-configuration", label: "Tax Configuration", category: "Setup" },
	{ path: "/accounting/products-services", label: "Products and Services", category: "Setup" },
	{ path: "/accounting/inventory-listing", label: "Inventory Listing", category: "Reports" },
	{ path: "/accounting/customers", label: "Customers", category: "Setup" },
	{ path: "/accounting/pos-terminals", label: "POS Terminals", category: "Setup" },
	{ path: "/shared/suppliers-directory", label: "Suppliers", category: "Setup" },
	{ path: USER_MANAGEMENT_ROUTE, label: "User Management", category: "Setup" },
	{ path: "/accounting/users-roles", label: "Users and Roles", category: "Setup" },
	{ path: "/accounting/receipt-template", label: "Invoice Template", category: "Sales" },
	{ path: "/accounting/sales-invoice", label: "Invoice", category: "Sales" },
	{ path: "/accounting/credit-memo", label: "Credit Memo", category: "Sales" },
	{
		path: "/accounting/accounts-payable",
		label: "Purchase Invoice",
		category: "SOURCE DOCUMENTS",
	},
	{
		path: "/accounting/purchase-orders",
		label: "Purchase Orders",
		category: "SOURCE DOCUMENTS",
	},
	{ path: "/accounting/payments", label: "Payments", category: "Sales" },
	{ path: "/accounting/receipts", label: "Receipts", category: "Sales" },
	{ path: "/accounting/discounts", label: "Discounts", category: "Sales" },
	{ path: "/accounting/void-transactions", label: "Void Transactions", category: "Sales" },
	{ path: "/accounting/refund-transactions", label: "Refund Transactions", category: "Sales" },
	{ path: "/accounting/sales-return", label: "Sales Return", category: "Sales" },
	{ path: "/accounting/x-reading", label: "X Reading", category: "Sales" },
	{ path: "/accounting/z-reading", label: "Z Reading", category: "Sales" },
	{ path: "/accounting/treasury", label: "Bank Statements", category: "SOURCE DOCUMENTS" },
	{ path: "/accounting/time-sheets", label: "Time Sheets", category: "SOURCE DOCUMENTS" },
	{ path: "/accounting/source-documents", label: "Source Documents", category: "SOURCE DOCUMENTS" },
	{
		path: "/accounting/sales-book-journal",
		label: "Sales Book Journal",
		category: "Books of Accounts",
	},
	{
		path: "/accounting/statutory-sales-books",
		label: "Statutory Sales Books",
		category: "Books of Accounts",
	},
	{
		path: "/accounting/manual-invoices",
		label: "Manual Invoices During Downtime",
		category: "Books of Accounts",
	},
	{
		path: "/accounting/offline-official-numbers",
		label: "Offline Official Numbers",
		category: "Books of Accounts",
	},
	{
		path: "/accounting/offline-reconciliation",
		label: "Offline Invoice Reconciliation",
		category: "Books of Accounts",
	},
	{
		path: "/accounting/reports/invoices-issued-during-downtime",
		label: "Invoices Issued During Downtime (Offline)",
		category: "Reports",
	},
	{
		path: "/accounting/cash-receipts-journal",
		label: "Cash Receipts Journal",
		category: "Books of Accounts",
	},
	{
		path: "/accounting/purchases-book-journal",
		label: "Purchases Book Journal",
		category: "Books of Accounts",
	},
	{
		path: "/accounting/cash-disbursements-journal",
		label: "Cash Disbursements Journal",
		category: "Books of Accounts",
	},
	{ path: "/accounting/general-journal", label: "General Journal", category: "Books of Accounts" },
	{ path: "/accounting/general-ledger", label: "General Ledger", category: "Books of Accounts" },
	{
		path: "/accounting/opening-trial-balance",
		label: "Opening Trial Balance",
		category: "Books of Accounts",
	},
	{ path: "/accounting/trial-balance", label: "Trial Balance", category: "Books of Accounts" },
	{ path: "/accounting/financial-statements", label: "Financial Statements", category: "Reports" },
	{
		path: "/accounting/adjustment-summary",
		label: "Summary of Adjustments",
		category: "Reports",
	},
	{
		path: "/accounting/adjustment-series",
		label: "Adjustment Series",
		category: "Setup",
	},
	{ path: "/accounting/bir-forms", label: "BIR Forms", category: "Reports" },
	{
		path: "/accounting/bir-due-date-schedules",
		label: "BIR Due Date Schedules",
		category: "Reports",
	},
	{
		path: "/accounting/bir-forms/2307-sales",
		label: "2307 Withholding Tax - Sales",
		category: "Reports",
	},
	{
		path: "/accounting/bir-forms/2307-purchases",
		label: "2307 Withholding Tax - Purchases",
		category: "Reports",
	},
	{ path: "/accounting/schedules", label: "Schedules", category: "Reports" },
	{ path: "/accounting/payroll", label: "Payroll", category: "Reports" },
	{ path: "/accounting/bi-analytics", label: "BI Analytics", category: "Reports" },
	{ path: "/accounting/task-manager", label: "Task Manager", category: "Audit and Compliance" },
	{ path: "/accounting/audit-trail", label: "Audit Trail", category: "Audit and Compliance" },
	{
		path: "/accounting/backup-disaster-recovery",
		label: "Backup and Disaster Recovery",
		category: "Audit and Compliance",
	},
	{
		path: "/accounting/release-log",
		label: "Release Log",
		category: "Audit and Compliance",
	},
	{
		path: "/accounting/own-billing",
		label: "Own Billing",
		category: "Audit and Compliance",
	},
	{
		path: "/accounting/debit-memo",
		label: "Debit Memo",
		category: "Audit and Compliance",
	},
	{
		path: "/accounting/transition-export",
		label: "Transition Export",
		category: "Audit and Compliance",
	},
	{
		path: "/accounting/incident-reports",
		label: "Incident Reports",
		category: "Audit and Compliance",
	},
	{
		path: "/accounting/platform-notices",
		label: "Platform Notices",
		category: "Audit and Compliance",
	},
	{
		path: "/accounting/support-settings",
		label: "Support Settings",
		category: "Audit and Compliance",
	},
	{
		path: "/accounting/support-tickets",
		label: "Support Tickets",
		category: "Audit and Compliance",
	},
] as const

// Additional routes used by active workspace pages and dashboard actions.
// BIR form children continue to inherit the existing /accounting/bir-forms grant.
const LEGACY_ADMINISTRATOR_MODULE_ROUTES = [
	{
		path: "/accounting/accounting-engine",
		label: "General Journal",
		category: "Accounting Extensions",
		navigation: false,
	},
	{
		path: "/accounting/accounts-receivable",
		label: "Accounts Receivable",
		category: "Accounting Extensions",
		navigation: true,
	},
	{
		path: "/accounting/billing-collections",
		label: "Billing & Collections",
		category: "Accounting Extensions",
		navigation: true,
	},
	{
		path: "/accounting/branch-setup",
		label: "Company Profile",
		category: "Accounting Extensions",
		navigation: false,
	},
	{
		path: "/accounting/finance",
		label: "Finance overview",
		category: "Accounting Extensions",
		navigation: true,
	},
	{
		path: "/accounting/reconciliation",
		label: "Reconciliation",
		category: "Accounting Extensions",
		navigation: true,
	},
	{
		path: "/accounting/sales-invoice-official-receipt",
		label: "Sales Invoice / Official Receipt",
		category: "Accounting Extensions",
		navigation: true,
	},
	{
		path: "/accounting/tax-management",
		label: "Tax Management",
		category: "Accounting Extensions",
		navigation: true,
	},
	{
		path: "/superadmin/approval-sequence",
		label: "Approval Sequence",
		category: "Administration",
		navigation: true,
	},
	{
		path: "/superadmin/audit-trails",
		label: "System Audit Trails",
		category: "Administration",
		navigation: true,
	},
	{
		path: "/enduser/my-items",
		label: "My Issued Items",
		category: "End-user Procurement",
		navigation: true,
	},
	{
		path: "/enduser/request-item",
		label: "Requisition",
		category: "End-user Procurement",
		navigation: true,
	},
	{
		path: "/reports/compile-reports",
		label: "Compile Reports",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/iar",
		label: "Inspection and Acceptance Report (IAR)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/ics",
		label: "Inventory Custodian Slip (ICS)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/iirup",
		label: "Inventory and Inspection Report of Unserviceable Property (IIRUP)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/iirusp",
		label: "Inventory and Inspection Report of Unserviceable Semi-Expendable Property (IIRUSP)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/itr",
		label: "Inventory Transfer Report (ITR)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/par",
		label: "Property Acknowledgement Receipt (PAR)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/ppelc",
		label: "Property, Plant and Equipment Ledger Card (PPELC)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/pr",
		label: "Purchase Request (PR)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/property-card",
		label: "Property Card",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/ptr",
		label: "Property Transfer Report (PTR)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/regspi",
		label: "Registry of Semi-Expendable Property Issued (RegSPI)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/ris",
		label: "Requisition and Issue Slip (RIS)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/rlsddp",
		label: "Report of Lost, Stolen, Damaged or Destroyed Property (RLSDDP)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/rlsddsp",
		label: "Report of Lost, Stolen, Damaged or Destroyed Semi-Expendable Property (RLSDDSP)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/rpci",
		label: "Report on the Physical Count of Inventories (RPCI)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/rpcppe",
		label: "Report on the Physical Count of Property, Plant and Equipment (RPCPPE)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/rpcsp",
		label: "Report on the Physical Count of Semi-Expendable Property (RPCSP)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/rrsp",
		label: "Receipt of Returned Semi-Expendable Property (RRSP)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/rsmi",
		label: "Report of Supplies and Materials Issued (RSMI)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/rspi",
		label: "Report of Semi-Expendable Property Issued (RSPI)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/spc",
		label: "Semi-Expendable Property Card (SPC)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/reports/splc",
		label: "Semi-Expendable Property Ledger Card (SPLC)",
		category: "GAM Reports",
		navigation: true,
	},
	{ path: "/reports/stock-card", label: "Stock Card", category: "GAM Reports", navigation: true },
	{
		path: "/reports/wmr",
		label: "Waste Material Report (WMR)",
		category: "GAM Reports",
		navigation: true,
	},
	{
		path: "/supply/audit-trails",
		label: "Supply Audit Trails",
		category: "Supply and Inventory",
		navigation: true,
	},
	{
		path: "/supply/batch-expiry-monitoring",
		label: "Batch & Expiry Monitoring",
		category: "Supply and Inventory",
		navigation: true,
	},
	{
		path: "/supply/delivery-tracking",
		label: "Return Delivery Tracking",
		category: "Supply and Inventory",
		navigation: true,
	},
	{
		path: "/supply/depreciation",
		label: "Inventory Depreciation",
		category: "Supply and Inventory",
		navigation: true,
	},
	{
		path: "/supply/inventory-item",
		label: "Inventory Item",
		category: "Supply and Inventory",
		navigation: true,
	},
	{
		path: "/supply/issued-items",
		label: "Issued Items Tracker",
		category: "Supply and Inventory",
		navigation: true,
	},
	{ path: "/compliance", label: "Compliance", category: "Workspace Services", navigation: true },
	{ path: "/help", label: "Help", category: "Workspace Services", navigation: true },
	{ path: "/privacy", label: "Privacy", category: "Workspace Services", navigation: true },
	{ path: "/settings", label: "Settings", category: "Workspace Services", navigation: true },
] as const

// Existing database grants remain stored unchanged. Only invoice routes are active
// in this application; legacy metadata above keeps shared contract types compatible.
export const INVOICE_ROUTE = "/accounting/sales-invoice" as const
export const CREDIT_MEMO_ROUTE = "/accounting/credit-memo" as const
const INVOICE_APP_ROUTE_PATHS: ReadonlySet<string> = new Set([
	DASHBOARD_ROUTE,
	"/account",
	"/accounting",
	"/accounting/company-profile",
	"/accounting/client-workspaces",
	"/accounting/branch-setup",
	"/accounting/tax-configuration",
	"/accounting/products-services",
	"/accounting/customers",
	"/accounting/pos-terminals",
	USER_MANAGEMENT_ROUTE,
	"/accounting/users-roles",
	"/accounting/receipt-template",
	INVOICE_ROUTE,
	CREDIT_MEMO_ROUTE,
	"/accounting/sales-invoice-official-receipt",
	"/accounting/manual-invoices",
	"/accounting/offline-official-numbers",
	"/accounting/offline-reconciliation",
	"/accounting/reports/invoices-issued-during-downtime",
])

const CORE_VISITABLE_APP_ROUTES = LEGACY_CORE_APP_ROUTES.filter(route =>
	INVOICE_APP_ROUTE_PATHS.has(route.path)
)
export const CORE_APP_ROUTE_PATHS = CORE_VISITABLE_APP_ROUTES.map(route => route.path)
export const ADMINISTRATOR_MODULE_ROUTES = LEGACY_ADMINISTRATOR_MODULE_ROUTES.filter(route =>
	INVOICE_APP_ROUTE_PATHS.has(route.path)
)
export const VISITABLE_APP_ROUTES = [
	...CORE_VISITABLE_APP_ROUTES,
	...ADMINISTRATOR_MODULE_ROUTES,
] as const

export const APP_ROUTE_PATHS = VISITABLE_APP_ROUTES.map(route => route.path) as [
	(typeof VISITABLE_APP_ROUTES)[number]["path"],
	...(typeof VISITABLE_APP_ROUTES)[number]["path"][],
]

export type AppRoutePath = (typeof APP_ROUTE_PATHS)[number]
export type AppRouteCategory = (typeof VISITABLE_APP_ROUTES)[number]["category"]

/** Tenant grants never include platform administration or another workspace's tools. */
export const COMPANY_ADMIN_APP_ROUTE_PATHS: AppRoutePath[] = APP_ROUTE_PATHS.filter(
	path =>
		path !== "/accounting/client-workspaces" &&
		(path === DASHBOARD_ROUTE ||
			path === "/account" ||
			path.startsWith("/accounting") ||
			path === "/shared/suppliers-directory" ||
			["/help", "/privacy", "/settings", "/compliance"].includes(path))
)

export const ACCOUNTANT_APP_ROUTE_PATHS: AppRoutePath[] = COMPANY_ADMIN_APP_ROUTE_PATHS.filter(
	path =>
		path !== USER_MANAGEMENT_ROUTE &&
		path !== "/accounting/users-roles" &&
		path !== "/accounting/company-profile" &&
		path !== "/accounting/branch-setup"
)

export const DEFAULT_ALLOWED_USER_ROUTES = [DASHBOARD_ROUTE] as const

export function isAppRoutePath(value: unknown): value is AppRoutePath {
	return typeof value === "string" && APP_ROUTE_PATHS.includes(value as AppRoutePath)
}

export function normalizeAllowedRoutes(
	routes: readonly string[] | null | undefined
): AppRoutePath[] {
	const routeSet = new Set<AppRoutePath>([DASHBOARD_ROUTE])

	for (const route of routes ?? []) {
		if (isAppRoutePath(route)) routeSet.add(route)
	}

	return APP_ROUTE_PATHS.filter(route => routeSet.has(route))
}

export function isRouteAllowedByUser(pathname: string, allowedRoutes: readonly string[]) {
	// The account-level chooser remains reachable without entering a company.
	if (pathname === "/accounting/client-workspaces") return true
	const hasInvoiceGrant =
		allowedRoutes.includes(INVOICE_ROUTE) ||
		allowedRoutes.includes("/accounting/sales-invoice-official-receipt")
	if (
		pathname === INVOICE_ROUTE ||
		pathname === CREDIT_MEMO_ROUTE ||
		pathname === "/accounting/sales-invoice-official-receipt" ||
		/^\/accounting\/sales-invoice\/scan\/[1-9]\d*$/.test(pathname)
	)
		return hasInvoiceGrant
	if (pathname === "/settings/branches") {
		return hasInvoiceGrant || allowedRoutes.includes("/accounting/company-profile")
	}
	// Old grants never reactivate removed accounting, procurement, or report pages.
	if (!isAppRoutePath(pathname)) return false
	if (
		pathname === "/accounting/manual-invoices" ||
		pathname === "/accounting/offline-official-numbers" ||
		pathname === "/accounting/offline-reconciliation" ||
		pathname === "/accounting/reports/invoices-issued-during-downtime"
	)
		return hasInvoiceGrant || allowedRoutes.includes(pathname)
	return allowedRoutes.includes(pathname)
}
