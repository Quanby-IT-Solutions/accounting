export type WorkspaceSkeletonFamily =
	| "dashboard"
	| "register"
	| "invoice-review"
	| "account"
	| "information"
	| "summary"
	| "export"
	| "setup"

export type WorkspaceLoadingSpec = {
	family: WorkspaceSkeletonFamily
	title: string
	metrics: number
	columns: number
	filters: number
	tabs: number
	actions: number
	cards?: number
	navTabs?: number
	setupVariant?: "profile" | "accounts" | "tax" | "template" | "opening"
	redirectTo?: string
}

function register(
	title: string,
	metrics: number,
	columns: number,
	filters = 3,
	tabs = 0,
	actions = 1
): WorkspaceLoadingSpec {
	return { family: "register", title, metrics, columns, filters, tabs, actions }
}

function workspace(
	family: WorkspaceSkeletonFamily,
	title: string,
	overrides: Partial<Omit<WorkspaceLoadingSpec, "family" | "title">> = {}
): WorkspaceLoadingSpec {
	return { family, title, metrics: 0, columns: 7, filters: 0, tabs: 0, actions: 1, ...overrides }
}

// Each entry corresponds to an actual workspace page, including redirect aliases.
// Counts describe the default visible page; invoice/payment creation lives in dialogs.
export const WORKSPACE_LOADING_ROUTES: Readonly<Record<string, WorkspaceLoadingSpec>> = {
	"/dashboard": workspace("dashboard", "Dashboard", {
		metrics: 5,
		columns: 12,
		filters: 6,
		actions: 1,
	}),
	"/account": workspace("account", "Account", { actions: 0 }),
	"/settings/branches": register("Branches", 0, 7, 0),
	"/settings/branches/request": workspace("setup", "Request a new branch", { actions: 0 }),
	"/accounting": {
		...register("Sales Invoice", 4, 9, 4, 0, 2),
		redirectTo: "/accounting/sales-invoice",
	},
	"/accounting/credit-memo": register("Credit Memo", 0, 8, 1, 0, 2),
	"/accounting/audit-trail": register("Audit Trail", 0, 8, 1, 0, 2),
	"/accounting/taxpayer-export": workspace("export", "Taxpayer Data Export", { actions: 0 }),
	"/accounting/manual-invoices": register("Manual Invoices During Downtime", 0, 8, 2, 0, 2),
	"/accounting/offline-official-numbers": register("Offline Official Numbers", 0, 7, 0),
	"/accounting/offline-reconciliation": register("Offline Invoice Reconciliation", 3, 6, 0, 0, 1),
	"/accounting/reports/invoices-issued-during-downtime": register(
		"Invoices Issued During Downtime (Offline)",
		4,
		16,
		3,
		0,
		3
	),
	"/accounting/client-workspaces": register("Client Workspaces", 0, 6, 1),
	"/accounting/support-tickets": workspace("information", "Support Tickets", {
		cards: 3,
		actions: 0,
	}),
	"/accounting/service-notices": workspace("information", "Service Notices", {
		cards: 3,
		actions: 0,
	}),
	"/accounting/release-log": workspace("information", "Release Log", { cards: 3, actions: 0 }),
	"/accounting/incident-reports": workspace("information", "Incident Reports", {
		cards: 3,
		actions: 0,
	}),
	"/accounting/operations-report": workspace("summary", "Operations Report", {
		metrics: 4,
		filters: 2,
		actions: 2,
	}),
	"/accounting/branch-setup": workspace("setup", "Company Profile", {
		setupVariant: "profile",
		redirectTo: "/accounting/company-profile",
	}),
	"/accounting/company-profile": workspace("setup", "Company Profile", { setupVariant: "profile" }),
	"/accounting/customers": register("Customers", 0, 7, 2),
	"/accounting/pos-terminals": register("POS Terminals", 0, 8, 2),
	"/accounting/products-services": { ...register("Products & Services", 0, 7, 2, 3), navTabs: 2 },
	"/accounting/receipt-template": workspace("setup", "Invoice Template", {
		setupVariant: "template",
	}),
	"/accounting/invoice-setup": workspace("setup", "Invoice Setup", {
		setupVariant: "template",
	}),
	"/accounting/sales-invoice": workspace("invoice-review", "Invoices", { actions: 2 }),
	"/accounting/sales-invoice/scan/[id]": {
		...register("Sales Invoice", 4, 9, 4, 0, 2),
		redirectTo: "/accounting/sales-invoice",
	},
	"/accounting/sales-invoice-official-receipt": register(
		"Sales Invoice / Official Receipt",
		4,
		8,
		2
	),
	"/accounting/tax-configuration": workspace("setup", "Tax Configuration", { setupVariant: "tax" }),
	"/accounting/user-management": register("User Management", 4, 6, 3),
	"/accounting/users-roles": {
		...register("User Management", 4, 6, 3),
		redirectTo: "/accounting/user-management",
	},
}

export function getWorkspaceLoadingSpec(pathname: string): WorkspaceLoadingSpec {
	const path = (pathname.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/"
	const route = /^\/accounting\/sales-invoice\/scan\/[^/]+$/.test(path)
		? "/accounting/sales-invoice/scan/[id]"
		: path
	// Unrecognized future routes retain a neutral shell, without inventing a register.
	return WORKSPACE_LOADING_ROUTES[route] ?? workspace("information", "Workspace", { actions: 0 })
}
