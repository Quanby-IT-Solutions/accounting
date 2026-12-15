// Search keeps every supported destination, including compatible legacy bookmarks.
export const INVOICE_PAGE_DIRECTORY = [
	{
		title: "Dashboard",
		href: "/dashboard",
		description: "Review invoice totals, statuses, and reports.",
		section: "invoice",
	},
	{
		title: "Invoice",
		href: "/accounting/sales-invoice",
		description: "Create, review, print, and download customer invoices.",
		section: "invoice",
	},
	{
		title: "Credit Memo",
		href: "/accounting/credit-memo",
		description: "Review and manage credit memos linked to issued invoices.",
		section: "invoice",
	},
	{
		title: "Audit Trail",
		href: "/accounting/audit-trail",
		description: "Review recorded activity, with protected values masked.",
		section: "invoice",
	},
	{
		title: "Invoice Setup",
		href: "/accounting/invoice-setup",
		description: "Customize and preview your invoice template.",
		section: "setup",
	},
	{
		title: "Manual Invoices During Downtime",
		href: "/accounting/manual-invoices",
		description: "Record pre-printed invoices issued during downtime.",
		section: "invoice",
	},
	{
		title: "Offline Official Numbers",
		href: "/accounting/offline-official-numbers",
		description: "Review historical reserved invoice numbers.",
		section: "invoice",
	},
	{
		title: "Offline Invoice Reconciliation",
		href: "/accounting/offline-reconciliation",
		description: "Review provisional invoices, final serials, and sync status.",
		section: "invoice",
	},
	{
		title: "Invoices Issued During Downtime",
		href: "/accounting/reports/invoices-issued-during-downtime",
		description: "Review offline and paper invoices issued during downtime.",
		section: "invoice",
	},
	{
		title: "Company Profile",
		href: "/accounting/company-profile",
		description: "Set the company and seller details used on invoices.",
		section: "setup",
	},
	{
		title: "Branches",
		href: "/settings/branches",
		description: "Manage the branches that issue invoices.",
		section: "setup",
	},
	{
		title: "Terminals",
		href: "/accounting/pos-terminals",
		description: "Manage registered invoice terminals and numbering.",
		section: "setup",
	},
	{
		title: "Tax Configuration",
		href: "/accounting/tax-configuration",
		description: "Configure the tax treatment used by invoices.",
		section: "setup",
	},
	{
		title: "Invoice Template",
		href: "/accounting/receipt-template",
		description: "Customize the invoice layout and seller information.",
		section: "setup",
	},
	{
		title: "Customers",
		href: "/accounting/customers",
		description: "Manage customers and buyer details for invoices.",
		section: "setup",
	},
	{
		title: "Products and Services",
		href: "/accounting/products-services",
		description: "Manage the products and services included on invoices.",
		section: "setup",
	},
	{
		title: "User Management",
		href: "/accounting/user-management",
		description: "Manage staff access to the invoicing workspace.",
		section: "setup",
	},
] as const

export const INVOICE_NAVIGATION = INVOICE_PAGE_DIRECTORY.filter(item =>
	[
		"/dashboard",
		"/accounting/sales-invoice",
		"/accounting/credit-memo",
		"/accounting/audit-trail",
	].includes(item.href)
)

const SETUP_LINKS = [
	["/accounting/company-profile", "Company Profile"],
	["/accounting/invoice-setup", "Invoice Setup"],
	["/accounting/tax-configuration", "Tax Settings"],
	["/settings/branches", "Branch & Numbering"],
	["/accounting/pos-terminals", "Terminals"],
	["/accounting/customers", "Customers"],
	["/accounting/products-services", "Products and Services"],
	["/accounting/user-management", "User Management"],
] as const

export const INVOICE_SETUP_NAVIGATION = SETUP_LINKS.map(([href, title]) => ({
	...INVOICE_PAGE_DIRECTORY.find(item => item.href === href)!,
	href,
	title,
}))
