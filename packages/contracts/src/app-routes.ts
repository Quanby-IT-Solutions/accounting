export const DASHBOARD_ROUTE = "/dashboard" as const
export const USER_MANAGEMENT_ROUTE = "/accounting/user-management" as const

const CORE_VISITABLE_APP_ROUTES = [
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

// Preserve the existing page grants for non-administrator accounts.
export const CORE_APP_ROUTE_PATHS = CORE_VISITABLE_APP_ROUTES.map(route => route.path)

// Existing workspace pages omitted from the accounting-only navigation catalogue.
// BIR form children continue to inherit the existing /accounting/bir-forms grant.
export const ADMINISTRATOR_MODULE_ROUTES = [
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
		path: "/superadmin/accounts-maintenance",
		label: "Accounts Maintenance",
		category: "Administration",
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
		path: "/superadmin/dashboard",
		label: "Your workspace dashboard",
		category: "Administration",
		navigation: true,
	},
	{
		path: "/superadmin/department",
		label: "Departments",
		category: "Administration",
		navigation: true,
	},
	{
		path: "/superadmin/manage-asset",
		label: "Asset Management User Stories",
		category: "Administration",
		navigation: true,
	},
	{
		path: "/superadmin/manage-task",
		label: "Task Management User Stories",
		category: "Administration",
		navigation: true,
	},
	{
		path: "/superadmin/procurement-process",
		label: "Procurement Process",
		category: "Administration",
		navigation: true,
	},
	{
		path: "/superadmin/product-type",
		label: "Product Types",
		category: "Administration",
		navigation: true,
	},
	{
		path: "/superadmin/property-type",
		label: "Property Types",
		category: "Administration",
		navigation: true,
	},
	{
		path: "/superadmin/user-management",
		label: "User Management",
		category: "Administration",
		navigation: true,
	},
	{
		path: "/asset/asset-acquisition",
		label: "Asset Acquisition",
		category: "Asset and Property",
		navigation: true,
	},
	{
		path: "/asset/asset-audit-trail",
		label: "Asset Audit Trail",
		category: "Asset and Property",
		navigation: true,
	},
	{
		path: "/asset/asset-classification",
		label: "Asset Classification",
		category: "Asset and Property",
		navigation: true,
	},
	{
		path: "/asset/asset-disposal",
		label: "Asset Disposal",
		category: "Asset and Property",
		navigation: true,
	},
	{
		path: "/asset/asset-issuance",
		label: "Asset Issuance",
		category: "Asset and Property",
		navigation: true,
	},
	{
		path: "/asset/asset-lifecycle",
		label: "Asset Lifecycle",
		category: "Asset and Property",
		navigation: true,
	},
	{
		path: "/asset/asset-property",
		label: "Asset & Property Management",
		category: "Asset and Property",
		navigation: true,
	},
	{
		path: "/asset/asset-pullout",
		label: "Asset Pullout",
		category: "Asset and Property",
		navigation: true,
	},
	{
		path: "/asset/asset-return",
		label: "Asset Return",
		category: "Asset and Property",
		navigation: true,
	},
	{
		path: "/asset/asset-transfer",
		label: "Asset Transfer",
		category: "Asset and Property",
		navigation: true,
	},
	{
		path: "/asset/depreciation-tracking",
		label: "Asset Depreciation Tracking",
		category: "Asset and Property",
		navigation: true,
	},
	{
		path: "/enduser/app",
		label: "Annual Budget",
		category: "End-user Procurement",
		navigation: true,
	},
	{
		path: "/enduser/ca-certificates",
		label: "CA Certificates",
		category: "End-user Procurement",
		navigation: true,
	},
	{
		path: "/enduser/delivery-tracking",
		label: "Delivery Tracking",
		category: "End-user Procurement",
		navigation: true,
	},
	{
		path: "/enduser/inventory-items",
		label: "Inventory Items",
		category: "End-user Procurement",
		navigation: true,
	},
	{
		path: "/enduser/my-items",
		label: "My Issued Items",
		category: "End-user Procurement",
		navigation: true,
	},
	{
		path: "/enduser/obligation-requests",
		label: "Obligation Requests",
		category: "End-user Procurement",
		navigation: true,
	},
	{
		path: "/enduser/ppmp",
		label: "Budget Planning",
		category: "End-user Procurement",
		navigation: true,
	},
	{
		path: "/enduser/purchase-order",
		label: "Purchase Order",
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
		path: "/finance",
		label: "Financial Management",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/audit-reconciliation",
		label: "Audit and Reconciliation",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/audit-reports",
		label: "Audit Reports",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/budget-allocations",
		label: "Budget Allocations",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/budget-planning-preparation",
		label: "Budget Planning and Preparation",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/budget-proposals",
		label: "Budget Proposals",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/expenditure-reports",
		label: "Expenditure Reports",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/fund-release-disbursement",
		label: "Fund Release and Disbursement",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/fund-releases",
		label: "Fund Releases",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/monitoring-reporting",
		label: "Monitoring and Reporting",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/revenue-collection",
		label: "Revenue Collection",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/revenue-collections",
		label: "Revenue Collections",
		category: "Financial Management",
		navigation: true,
	},
	{
		path: "/finance/year-end-closing",
		label: "Year-End Closing and Audit",
		category: "Financial Management",
		navigation: true,
	},
	{ path: "/reports", label: "Reports", category: "GAM Reports", navigation: false },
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
		path: "/inspection/purchase-order",
		label: "Inspection Purchase Orders",
		category: "Inspection",
		navigation: true,
	},
	{
		path: "/inspection/receipt-approval",
		label: "Receipt Approval",
		category: "Inspection",
		navigation: true,
	},
	{
		path: "/inventory/barcode-operations",
		label: "Barcode Operations",
		category: "Inventory Barcode",
		navigation: true,
	},
	{
		path: "/shared/for-approvals",
		label: "For Approvals",
		category: "Shared Workflows",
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
		path: "/supply/delivery-receipts",
		label: "Delivery Receipts",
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
	{
		path: "/supply/manage-warehouse",
		label: "Manage Warehouse",
		category: "Supply and Inventory",
		navigation: true,
	},
	{
		path: "/supply/picking-criteria",
		label: "Picking Criteria Configuration",
		category: "Supply and Inventory",
		navigation: true,
	},
	{
		path: "/supply/purchase-order",
		label: "Supply Purchase Orders",
		category: "Supply and Inventory",
		navigation: true,
	},
	{
		path: "/supply/request-item",
		label: "Issue Slip",
		category: "Supply and Inventory",
		navigation: true,
	},
	{
		path: "/supply/special-receiving",
		label: "Special Receiving",
		category: "Supply and Inventory",
		navigation: true,
	},
	{
		path: "/supply/suppliers-directory",
		label: "Suppliers Directory",
		category: "Supply and Inventory",
		navigation: true,
	},
	{
		path: "/supply/supply-stocking",
		label: "Supply Stocking",
		category: "Supply and Inventory",
		navigation: true,
	},
	{ path: "/compliance", label: "Compliance", category: "Workspace Services", navigation: true },
	{ path: "/help", label: "Help", category: "Workspace Services", navigation: true },
	{
		path: "/permits",
		label: "Permits & Clearances",
		category: "Workspace Services",
		navigation: true,
	},
	{ path: "/privacy", label: "Privacy", category: "Workspace Services", navigation: true },
	{ path: "/settings", label: "Settings", category: "Workspace Services", navigation: true },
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
		return (
			allowedRoutes.includes(pathname) || allowedRoutes.includes("/accounting/products-services")
		)
	}
	if (isAppRoutePath(pathname)) {
		return allowedRoutes.includes(pathname)
	}

	return allowedRoutes.some(route => route !== "/accounting" && pathname.startsWith(`${route}/`))
}
