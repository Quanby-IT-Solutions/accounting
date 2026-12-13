import {
	isRouteAllowedByUser,
	roleHasAnyCapability,
	type AppCapability,
	type AppRole,
} from "@repo/contracts"

export type RouteAccessRule = {
	capabilities?: readonly AppCapability[]
	roles?: readonly AppRole[]
}

export const ROUTE_ACCESS_RULES: Partial<Record<string, RouteAccessRule>> = {
	"/dashboard": { capabilities: ["workspace.dashboard"] },
	"/accounting": {
		capabilities: [
			"setup.company_profile",
			"sales.invoice_receipt",
			"accounting.general_ledger",
			"reports.bir",
			"module.accounting.business-intelligence-and-analytics",
		],
	},
	"/accounting/company-profile": { capabilities: ["setup.company_profile"] },
	"/settings/branches": {
		capabilities: ["setup.company_profile", "sales.invoice_receipt"],
	},
	"/accounting/client-workspaces": {},
	"/accounting/chart-of-accounts": { capabilities: ["setup.chart_of_accounts"] },
	"/accounting/tax-configuration": { capabilities: ["setup.tax_configuration"] },
	"/accounting/products-services": { capabilities: ["setup.products_services"] },
	"/accounting/inventory-listing": { capabilities: ["setup.products_services"] },
	"/accounting/customers": { capabilities: ["setup.customers"] },
	"/accounting/pos-terminals": { capabilities: ["setup.pos_terminals"] },
	"/accounting/users-roles": { capabilities: ["setup.users_roles"] },
	"/accounting/user-management": { capabilities: ["setup.users_roles"] },
	"/accounting/receipt-template": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/sales-invoice": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/sales-invoice-official-receipt": {
		capabilities: ["sales.invoice_receipt"],
	},
	"/accounting/payments": { capabilities: ["sales.payments"] },
	"/accounting/receipts": { capabilities: ["sales.payments"] },
	"/accounting/accounts-payable": { capabilities: ["module.accounting.accounts-payable"] },
	"/accounting/purchase-orders": { capabilities: ["module.accounting.accounts-payable"] },
	"/shared/suppliers-directory": { capabilities: ["workspace.shared_suppliers"] },
	"/accounting/discounts": { capabilities: ["sales.discounts"] },
	"/accounting/void-transactions": { capabilities: ["sales.voids"] },
	"/accounting/refund-transactions": { capabilities: ["sales.refunds"] },
	"/accounting/sales-return": { capabilities: ["sales.returns"] },
	"/accounting/x-reading": { capabilities: ["reading.x_reading"] },
	"/accounting/z-reading": { capabilities: ["reading.z_reading"] },
	"/accounting/treasury": { capabilities: ["module.accounting.treasury"] },
	"/accounting/time-sheets": { capabilities: ["module.accounting.workflow-task-management"] },
	"/accounting/source-documents": { capabilities: ["accounting.general_journal"] },
	"/accounting/sales-book-journal": { capabilities: ["accounting.general_journal"] },
	"/accounting/statutory-sales-books": { capabilities: ["accounting.general_journal"] },
	"/accounting/statutory-sales-books/senior-citizen": {
		capabilities: ["accounting.general_journal"],
	},
	"/accounting/statutory-sales-books/pwd": { capabilities: ["accounting.general_journal"] },
	"/accounting/statutory-sales-books/national-athletes": {
		capabilities: ["accounting.general_journal"],
	},
	"/accounting/statutory-sales-books/solo-parent": { capabilities: ["accounting.general_journal"] },
	"/accounting/statutory-sales-books/mov": { capabilities: ["accounting.general_journal"] },
	"/accounting/manual-invoices": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/offline-official-numbers": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/offline-reconciliation": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/reports/invoices-issued-during-downtime": {
		capabilities: ["sales.invoice_receipt", "reports.bir", "accounting.financial_statements"],
	},
	"/accounting/cash-receipts-journal": { capabilities: ["accounting.general_journal"] },
	"/accounting/purchases-book-journal": { capabilities: ["accounting.general_journal"] },
	"/accounting/cash-disbursements-journal": { capabilities: ["accounting.general_journal"] },
	"/accounting/accounting-engine": { capabilities: ["accounting.general_journal"] },
	"/accounting/general-journal": { capabilities: ["accounting.general_journal"] },
	"/accounting/general-ledger": { capabilities: ["accounting.general_ledger"] },
	"/accounting/opening-trial-balance": { capabilities: ["accounting.trial_balance"] },
	"/accounting/trial-balance": { capabilities: ["accounting.trial_balance"] },
	"/accounting/financial-statements": { capabilities: ["accounting.financial_statements"] },
	"/accounting/adjustment-summary": { capabilities: ["reports.bir", "accounting.financial_statements"] },
	"/accounting/adjustment-series": { capabilities: ["sales.invoice_receipt", "reports.bir"] },
	"/accounting/bir-forms": { capabilities: ["reports.bir"] },
	"/accounting/bir-due-date-schedules": { capabilities: ["reports.bir"] },
	"/accounting/bir-forms/2307-sales": { capabilities: ["reports.bir"] },
	"/accounting/bir-forms/2307-purchases": { capabilities: ["reports.bir"] },
	"/accounting/schedules": { capabilities: ["accounting.financial_statements"] },
	"/accounting/payroll": { capabilities: ["module.accounting.treasury"] },
	"/accounting/payroll/my-payslips": { capabilities: ["module.accounting.treasury"] },
	"/accounting/payroll/runs": { capabilities: ["module.accounting.treasury"] },
	"/accounting/payroll/planning": { capabilities: ["module.accounting.treasury"] },
	"/accounting/payroll/imports": { capabilities: ["module.accounting.treasury"] },
	"/accounting/payroll/absence-disputes": { capabilities: ["module.accounting.treasury"] },
	"/accounting/payroll/dispute-review": { capabilities: ["module.accounting.treasury"] },
	"/accounting/payroll/employee-pay-records": { capabilities: ["module.accounting.treasury"] },
	"/accounting/payroll/service-records": { capabilities: ["module.accounting.treasury"] },
	"/accounting/payroll/reports-settings": { capabilities: ["module.accounting.treasury"] },
	"/accounting/bi-analytics": {
		capabilities: ["module.accounting.business-intelligence-and-analytics"],
	},
	"/accounting/task-manager": { capabilities: ["module.accounting.workflow-task-management"] },
	"/accounting/audit-trail": { capabilities: ["audit.trail"] },
	"/accounting/backup-disaster-recovery": { capabilities: ["compliance.backup_dr"] },
}

export function canAccessRouteUrl(role: AppRole | null | undefined, url: string) {
	if (!role) return false
	const rule = ROUTE_ACCESS_RULES[url]
	if (!rule) return true
	if (rule.roles?.length) return rule.roles.includes(role)
	if (rule.capabilities?.length) return roleHasAnyCapability(role, rule.capabilities)
	return true
}

export function canAccessRouteForUser(
	role: AppRole | null | undefined,
	url: string,
	allowedRoutes: readonly string[] | null | undefined
) {
	if (!canAccessRouteUrl(role, url)) return false
	if (!allowedRoutes?.length) return false
	return isRouteAllowedByUser(url, allowedRoutes)
}
