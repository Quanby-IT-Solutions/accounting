export const DASHBOARD_ROUTE = "/dashboard" as const
export const USER_MANAGEMENT_ROUTE = "/accounting/user-management" as const
export const INVOICE_ROUTE = "/accounting/sales-invoice" as const
export const INVOICE_SETUP_ROUTE = "/accounting/invoice-setup" as const
export const CREDIT_MEMO_ROUTE = "/accounting/credit-memo" as const
export const AUDIT_TRAIL_ROUTE = "/accounting/audit-trail" as const
export const RELEASE_LOG_ROUTE = "/accounting/release-log" as const
export const INCIDENT_REPORTS_ROUTE = "/accounting/incident-reports" as const
export const SUPPORT_TICKETS_ROUTE = "/accounting/support-tickets" as const
export const TAXPAYER_EXPORT_ROUTE = "/accounting/taxpayer-export" as const
export const SERVICE_NOTICES_ROUTE = "/accounting/service-notices" as const
export const OPERATIONS_REPORT_ROUTE = "/accounting/operations-report" as const
export const ONBOARDING_APPLICATIONS_ROUTE = "/accounting/onboarding-applications" as const

const CORE_VISITABLE_APP_ROUTES = [
	{ path: DASHBOARD_ROUTE, label: "Dashboard", category: "Workspace" },
	{ path: "/account", label: "My Account", category: "Workspace" },
	{ path: SUPPORT_TICKETS_ROUTE, label: "Support", category: "Workspace" },
	{ path: SERVICE_NOTICES_ROUTE, label: "Service Notices", category: "Workspace" },
	{ path: "/accounting", label: "Accounting", category: "Workspace" },
	{ path: "/accounting/company-profile", label: "Company Profile", category: "Setup" },
	{ path: INVOICE_SETUP_ROUTE, label: "Invoice Setup", category: "Setup" },
	{ path: TAXPAYER_EXPORT_ROUTE, label: "Taxpayer Data Export", category: "Setup" },
	{ path: "/accounting/client-workspaces", label: "Client Workspaces", category: "Setup" },
	{ path: "/accounting/tax-configuration", label: "Tax Configuration", category: "Setup" },
	{ path: "/accounting/products-services", label: "Products and Services", category: "Setup" },
	{ path: "/accounting/customers", label: "Customers", category: "Setup" },
	{ path: "/accounting/pos-terminals", label: "POS Terminals", category: "Setup" },
	{ path: USER_MANAGEMENT_ROUTE, label: "User Management", category: "Setup" },
	{ path: "/accounting/users-roles", label: "Users and Roles", category: "Setup" },
	{ path: "/accounting/receipt-template", label: "Invoice Template", category: "Sales" },
	{ path: INVOICE_ROUTE, label: "Invoice", category: "Sales" },
	{ path: CREDIT_MEMO_ROUTE, label: "Credit Memo", category: "Sales" },
	{ path: AUDIT_TRAIL_ROUTE, label: "Audit Trail", category: "Reports" },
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
] as const

export const CORE_APP_ROUTE_PATHS = CORE_VISITABLE_APP_ROUTES.map(route => route.path)
export const ADMINISTRATOR_MODULE_ROUTES = [
	{
		path: ONBOARDING_APPLICATIONS_ROUTE,
		label: "Onboarding Applications",
		category: "Setup",
		navigation: true,
	},
	{
		path: OPERATIONS_REPORT_ROUTE,
		label: "Operations Report",
		category: "Setup",
		navigation: true,
	},
	{
		path: INCIDENT_REPORTS_ROUTE,
		label: "Incident Reports",
		category: "Setup",
		navigation: true,
	},
	{
		path: RELEASE_LOG_ROUTE,
		label: "Release Log",
		category: "Setup",
		navigation: true,
	},
	{
		path: "/accounting/branch-setup",
		label: "Company Profile",
		category: "Accounting Extensions",
		navigation: false,
	},
	{
		path: "/accounting/sales-invoice-official-receipt",
		label: "Sales Invoice / Official Receipt",
		category: "Accounting Extensions",
		navigation: true,
	},
] as const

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
		path !== RELEASE_LOG_ROUTE &&
		path !== INCIDENT_REPORTS_ROUTE &&
		path !== ONBOARDING_APPLICATIONS_ROUTE &&
		path !== OPERATIONS_REPORT_ROUTE
)

export const ACCOUNTANT_APP_ROUTE_PATHS: AppRoutePath[] = COMPANY_ADMIN_APP_ROUTE_PATHS.filter(
	path =>
		path !== USER_MANAGEMENT_ROUTE &&
		path !== TAXPAYER_EXPORT_ROUTE &&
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
	if (
		pathname === "/accounting/client-workspaces" ||
		pathname === SUPPORT_TICKETS_ROUTE ||
		pathname === SERVICE_NOTICES_ROUTE
	)
		return true
	const hasInvoiceGrant =
		allowedRoutes.includes(INVOICE_ROUTE) ||
		allowedRoutes.includes("/accounting/sales-invoice-official-receipt")
	if (pathname === INVOICE_SETUP_ROUTE)
		return (
			hasInvoiceGrant ||
			[
				INVOICE_SETUP_ROUTE,
				"/accounting/receipt-template",
				"/accounting/company-profile",
				"/accounting/branch-setup",
				"/accounting/tax-configuration",
			].some(route => allowedRoutes.includes(route))
		)
	if (
		pathname === INVOICE_ROUTE ||
		pathname === CREDIT_MEMO_ROUTE ||
		pathname === "/accounting/sales-invoice-official-receipt" ||
		/^\/accounting\/sales-invoice\/scan\/[1-9]\d*$/.test(pathname)
	)
		return hasInvoiceGrant
	// Same grant as the branch request routes on the server.
	if (pathname === "/settings/branches/request")
		return allowedRoutes.includes("/accounting/company-profile")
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
