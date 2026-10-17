export const DASHBOARD_ROUTE = "/dashboard" as const
export const USER_MANAGEMENT_ROUTE = "/accounting/user-management" as const

export const VISITABLE_APP_ROUTES = [
	{ path: DASHBOARD_ROUTE, label: "Dashboard", category: "Workspace" },
	{ path: "/account", label: "My Account", category: "Workspace" },
	{ path: "/accounting", label: "Accounting", category: "Workspace" },
	{ path: "/accounting/company-profile", label: "Company Profile", category: "Setup" },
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
	{
		path: "/accounting/accounts-payable",
		label: "Purchase Invoice",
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
	{ path: "/accounting/bir-reports", label: "BIR Reports", category: "Reports" },
	{ path: "/accounting/bir-forms", label: "BIR Forms", category: "Reports" },
	{ path: "/accounting/schedules", label: "Schedules", category: "Reports" },
	{ path: "/accounting/payroll", label: "Payroll", category: "Reports" },
	{ path: "/accounting/bi-analytics", label: "BI Analytics", category: "Audit and Compliance" },
	{ path: "/accounting/task-manager", label: "Task Manager", category: "Audit and Compliance" },
	{ path: "/accounting/audit-trail", label: "Audit Trail", category: "Audit and Compliance" },
	{
		path: "/accounting/backup-disaster-recovery",
		label: "Backup and Disaster Recovery",
		category: "Audit and Compliance",
	},
] as const

export const APP_ROUTE_PATHS = VISITABLE_APP_ROUTES.map(route => route.path) as [
	(typeof VISITABLE_APP_ROUTES)[number]["path"],
	...(typeof VISITABLE_APP_ROUTES)[number]["path"][],
]

export type AppRoutePath = (typeof APP_ROUTE_PATHS)[number]
export type AppRouteCategory = (typeof VISITABLE_APP_ROUTES)[number]["category"]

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
	// Moving the existing stock view out of the catalog must preserve its existing access grant.
	if (pathname === "/accounting/inventory-listing") {
		return allowedRoutes.includes(pathname) || allowedRoutes.includes("/accounting/products-services")
	}
	if (isAppRoutePath(pathname)) {
		return allowedRoutes.includes(pathname)
	}

	return allowedRoutes.some(route => route !== "/accounting" && pathname.startsWith(`${route}/`))
}
