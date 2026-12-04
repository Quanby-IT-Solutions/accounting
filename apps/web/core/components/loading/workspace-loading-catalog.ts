export type WorkspaceSkeletonFamily =
	"dashboard" | "catalog" | "register" | "settings" | "account" | "information" | "setup"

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
	"/dashboard": workspace("dashboard", "Dashboard", { metrics: 4, actions: 2 }),
	"/account": workspace("account", "Account", { actions: 0 }),
	"/settings/branches": workspace("settings", "Branches", { columns: 6, actions: 1 }),
	"/accounting": workspace("catalog", "Quanby E-Invoicing", {
		cards: 9,
		actions: 0,
	}),
	"/accounting/offline-reconciliation": register("Offline Invoice Reconciliation", 3, 6, 0, 0, 1),
	"/accounting/reports/invoices-issued-during-downtime": register(
		"Invoices Issued During Downtime (Offline)",
		4,
		15,
		2,
		0,
		2
	),
	"/accounting/client-workspaces": workspace("information", "Client Workspaces", {
		cards: 3,
		filters: 1,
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
	"/accounting/sales-invoice": register("Sales Invoice", 4, 9, 4, 0, 2),
	"/accounting/sales-invoice-official-receipt": register(
		"Sales Invoice / Official Receipt",
		4,
		8,
		2
	),
	"/accounting/tax-configuration": workspace("setup", "Tax Configuration", { setupVariant: "tax" }),
	"/accounting/user-management": register("User Management", 4, 7, 2),
	"/accounting/users-roles": {
		...register("User Management", 4, 7, 2),
		redirectTo: "/accounting/user-management",
	},
}

export function getWorkspaceLoadingSpec(pathname: string): WorkspaceLoadingSpec {
	const path = (pathname.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/"
	const exact = WORKSPACE_LOADING_ROUTES[path]
	if (exact) return exact
	// Unrecognized future routes retain a neutral shell, without inventing a register.
	return workspace("information", "Workspace", { cards: 1, actions: 0 })
}
