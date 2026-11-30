export type WorkspaceSkeletonFamily =
	| "dashboard"
	| "analytics"
	| "catalog"
	| "source-links"
	| "register"
	| "receivables"
	| "ledger"
	| "statement"
	| "treasury"
	| "reconciliation"
	| "settings"
	| "account"
	| "bir-returns"
	| "inventory"
	| "approval"
	| "compile-reports"
	| "information"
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
	"/dashboard": workspace("dashboard", "Dashboard", { metrics: 4, actions: 2 }),
	"/account": workspace("account", "Account", { actions: 0 }),
	"/settings": workspace("settings", "Settings", { metrics: 4, tabs: 2, filters: 2, columns: 6 }),
	"/settings/branches": workspace("settings", "Branches", { columns: 6, actions: 1 }),
	"/help": workspace("information", "Help", { cards: 1, actions: 0 }),
	"/privacy": workspace("information", "Privacy", { cards: 4, actions: 0 }),
	"/compliance": workspace("information", "Compliance", { cards: 4, actions: 0 }),
	"/accounting": workspace("catalog", "Quanby Computerized Accounting System", {
		cards: 9,
		actions: 0,
	}),
	"/accounting/accounting-engine": workspace("ledger", "General Journal", {
		metrics: 4,
		filters: 4,
		columns: 8,
		redirectTo: "/accounting/general-journal",
	}),
	"/accounting/accounts-payable": register("Purchase Invoices", 3, 6, 1, 0, 2),
	"/accounting/purchase-orders": register("Purchase Orders", 3, 6, 1, 0, 2),
	"/accounting/accounts-receivable": workspace("receivables", "Accounts Receivable", {
		metrics: 5,
		tabs: 6,
		filters: 1,
		columns: 11,
		actions: 0,
	}),
	"/accounting/adjustment-series": register("Adjustment Series", 0, 6, 0, 0, 1),
	"/accounting/adjustment-summary": register("Summary of Adjustments", 1, 15, 3, 0, 2),
	"/accounting/offline-reconciliation": register("Offline Invoice Reconciliation", 3, 6, 0, 0, 1),
	"/accounting/reports/invoices-issued-during-downtime": register(
		"Invoices Issued During Downtime (Offline)",
		4,
		15,
		2,
		0,
		2
	),
	"/accounting/audit-trail": register("Audit Trail", 0, 7, 5, 0, 2),
	"/accounting/client-workspaces": workspace("information", "Client Workspaces", {
		cards: 3,
		filters: 1,
	}),
	"/accounting/backup-disaster-recovery": register("Backup & Disaster Recovery", 0, 8, 2),
	"/accounting/bi-analytics": workspace("analytics", "Business Intelligence & Analytics", {
		metrics: 4,
		tabs: 5,
		filters: 4,
		cards: 3,
		actions: 2,
	}),
	"/accounting/billing-collections": register("Billing & Collections", 5, 9, 1, 3, 2),
	"/accounting/bir-forms": register("BIR Forms", 0, 5, 0, 0, 0),
	"/accounting/bir-due-date-schedules": register("BIR Due-Date Schedules", 0, 5, 0),
	"/accounting/bir-forms/2307-sales": register("2307 Withholding Tax — Sales", 0, 6, 2),
	"/accounting/bir-forms/2307-purchases": register("2307 Withholding Tax — Purchases", 0, 6, 2),
	"/accounting/bir-forms/[formSlug]": workspace("bir-returns", "BIR Tax Return", {
		filters: 2,
		columns: 7,
	}),
	"/accounting/branch-setup": workspace("setup", "Company Profile", {
		setupVariant: "profile",
		redirectTo: "/accounting/company-profile",
	}),
	"/accounting/cash-disbursements-journal": workspace("ledger", "Cash Disbursements Journal", {
		metrics: 4,
		filters: 4,
		columns: 9,
		actions: 3,
	}),
	"/accounting/cash-receipts-journal": workspace("ledger", "Cash Receipts Journal", {
		metrics: 4,
		filters: 4,
		columns: 9,
		actions: 3,
	}),
	"/accounting/chart-of-accounts": workspace("setup", "Chart of Accounts", {
		setupVariant: "accounts",
	}),
	"/accounting/company-profile": workspace("setup", "Company Profile", { setupVariant: "profile" }),
	"/accounting/customers": register("Customers", 0, 7, 2),
	"/accounting/discounts": register("Discounts", 4, 9, 1, 4, 1),
	"/accounting/finance": workspace("catalog", "Finance", { cards: 6, actions: 0 }),
	"/accounting/financial-statements": workspace("statement", "Financial Statements", {
		metrics: 4,
		filters: 3,
		columns: 7,
		actions: 1,
	}),
	"/accounting/general-journal": workspace("ledger", "General Journal", {
		metrics: 4,
		filters: 1,
		columns: 8,
		tabs: 6,
		actions: 1,
	}),
	"/accounting/general-ledger": workspace("ledger", "General Ledger", {
		metrics: 4,
		filters: 5,
		columns: 7,
		actions: 3,
	}),
	"/accounting/inventory-listing": workspace("inventory", "Inventory Listing", {
		metrics: 4,
		columns: 8,
		filters: 1,
		tabs: 2,
		actions: 0,
	}),
	"/accounting/opening-trial-balance": workspace("setup", "Opening Trial Balance", {
		setupVariant: "opening",
	}),
	"/accounting/payments": register("Payments", 4, 8, 2, 0),
	"/accounting/payroll": register("Payroll", 0, 7, 2),
	"/accounting/pos-terminals": register("POS Terminals", 0, 8, 2),
	"/accounting/products-services": { ...register("Products & Services", 0, 7, 2, 3), navTabs: 2 },
	"/accounting/purchases-book-journal": workspace("ledger", "Purchases Book Journal", {
		metrics: 4,
		filters: 4,
		columns: 10,
		actions: 3,
	}),
	"/accounting/receipt-template": workspace("setup", "Invoice Template", {
		setupVariant: "template",
	}),
	"/accounting/receipts": register("Receipts", 4, 10, 2, 0),
	"/accounting/reconciliation": workspace("reconciliation", "Reconciliation", {
		metrics: 6,
		filters: 3,
		columns: 7,
		tabs: 4,
		actions: 2,
	}),
	"/accounting/refund-transactions": register("Refund Transactions", 4, 14, 1, 0),
	"/accounting/sales-book-journal": workspace("ledger", "Sales Book Journal", {
		metrics: 4,
		filters: 4,
		columns: 10,
		actions: 3,
	}),
	"/accounting/sales-invoice": register("Sales Invoice", 4, 9, 4, 0, 2),
	"/accounting/sales-invoice-official-receipt": register(
		"Sales Invoice / Official Receipt",
		4,
		8,
		2
	),
	"/accounting/sales-return": register("Sales Returns", 4, 13, 1),
	"/accounting/schedules": register("Schedules", 0, 7, 2),
	"/accounting/source-documents": workspace("source-links", "Source Documents", {
		cards: 3,
		actions: 0,
	}),
	"/accounting/task-manager": register("Task Manager", 4, 8, 3, 5),
	"/accounting/tax-configuration": workspace("setup", "Tax Configuration", { setupVariant: "tax" }),
	"/accounting/tax-management": register("Tax Management", 4, 9, 1, 3, 2),
	"/accounting/time-sheets": register("Time Sheets", 0, 7, 2),
	"/accounting/treasury": workspace("treasury", "Treasury", {
		metrics: 4,
		tabs: 4,
		columns: 7,
		actions: 0,
	}),
	"/accounting/trial-balance": workspace("statement", "Trial Balance", {
		metrics: 4,
		filters: 3,
		columns: 6,
		actions: 2,
	}),
	"/accounting/user-management": register("User Management", 4, 7, 2),
	"/accounting/users-roles": {
		...register("User Management", 4, 7, 2),
		redirectTo: "/accounting/user-management",
	},
	"/accounting/void-transactions": register("Void Transactions", 4, 13, 1),
	"/accounting/x-reading": register("X Reading", 4, 11, 5, 0, 2),
	"/accounting/z-reading": register("Z Reading", 4, 12, 5, 0, 2),
	"/enduser/my-items": register("My Issued Items", 4, 8, 4, 3, 0),
	"/enduser/request-item": register("Requisition", 6, 10, 3, 5),
	"/shared/suppliers-directory": register("Suppliers Directory", 4, 6, 2),
	"/superadmin/approval-sequence": workspace("approval", "Approval Sequence", {
		columns: 7,
		filters: 3,
		actions: 0,
	}),
	"/superadmin/audit-trails": register("Audit Trails", 4, 7, 4, 0, 2),
	"/supply/audit-trails": register("Supply Audit Trails", 4, 8, 4, 4, 0),
	"/supply/batch-expiry-monitoring": register("Batch & Expiry Monitoring", 4, 5, 3, 5),
	"/supply/delivery-tracking": register("Return Delivery Tracking", 0, 8, 3, 5),
	"/supply/depreciation": register("Inventory Depreciation", 3, 10, 2, 3, 0),
	"/supply/inventory-item": register("Inventory Item", 5, 10, 4, 2, 2),
	"/supply/issued-items": register("Issued Items Tracker", 0, 10, 4, 4),
	"/reports/compile-reports": workspace("compile-reports", "Compile Reports", {
		metrics: 2,
		columns: 4,
		filters: 3,
		actions: 2,
	}),
	"/reports/iar": register("Inspection and Acceptance Report", 5, 7, 4, 0, 2),
	"/reports/ics": register("Inventory Custodian Slip", 4, 7, 2, 0, 2),
	"/reports/iirup": register("Unserviceable Property Report", 4, 8, 2, 0, 2),
	"/reports/iirusp": register("Unserviceable Semi-Expendable Property Report", 4, 8, 3, 4, 2),
	"/reports/itr": register("Inventory Transfer Report", 4, 7, 3, 4, 2),
	"/reports/par": register("Property Acknowledgment Receipt", 4, 7, 2, 0, 2),
	"/reports/ppelc": register("Property, Plant and Equipment Ledger Card", 5, 7, 4, 0, 2),
	"/reports/pr": register("Purchase Request", 4, 8, 3, 5, 2),
	"/reports/property-card": register("Property Card", 5, 7, 4, 0, 2),
	"/reports/ptr": register("Property Transfer Report", 4, 7, 2, 0, 2),
	"/reports/regspi": register("Registry of Semi-Expendable Property Issued", 4, 7, 3, 4, 2),
	"/reports/ris": register("Requisition and Issue Slip", 4, 8, 3, 5, 2),
	"/reports/rlsddp": register("Lost, Stolen, Damaged or Destroyed Property", 4, 7, 2, 0, 2),
	"/reports/rlsddsp": register(
		"Lost, Stolen, Damaged or Destroyed Semi-Expendable Property",
		4,
		7,
		3,
		4,
		2
	),
	"/reports/rpci": register("Physical Count of Inventories", 4, 8, 3, 4, 2),
	"/reports/rpcppe": register("Physical Count of Property, Plant and Equipment", 4, 8, 3, 4, 2),
	"/reports/rpcsp": register("Physical Count of Semi-Expendable Property", 4, 8, 3, 4, 2),
	"/reports/rrsp": register("Returned Semi-Expendable Property", 4, 7, 3, 4, 2),
	"/reports/rsmi": register("Supplies and Materials Issued", 4, 7, 3, 0, 2),
	"/reports/rspi": register("Semi-Expendable Property Issued", 4, 7, 3, 4, 2),
	"/reports/spc": register("Semi-Expendable Property Card", 4, 8, 3, 4, 2),
	"/reports/splc": register("Supplies Ledger Card", 5, 7, 4, 0, 2),
	"/reports/stock-card": register("Stock Card", 5, 7, 4, 0, 2),
	"/reports/wmr": register("Waste Material Report", 4, 8, 3, 5, 2),
}

export function getWorkspaceLoadingSpec(pathname: string): WorkspaceLoadingSpec {
	const path = (pathname.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/"
	const exact = WORKSPACE_LOADING_ROUTES[path]
	if (exact) return exact
	if (path.startsWith("/accounting/statutory-sales-books")) {
		return register("Statutory Sales Book", 4, 9, 3, 0, 2)
	}
	const birForm = /^\/accounting\/bir-forms\/([^/]+)$/.exec(path)
	if (birForm) {
		const slug = birForm[1]!.toLowerCase()
		const columns = slug === "2550q" ? 9 : slug === "2551q" || slug === "2000-dst" ? 8 : 7
		return workspace("bir-returns", `BIR Form ${slug.toUpperCase()}`, {
			columns,
			filters: 2,
			metrics: slug === "2550q" ? 4 : 0,
		})
	}
	// Unrecognized future routes retain a neutral shell, without inventing a register.
	return workspace("information", "Workspace", { cards: 1, actions: 0 })
}
