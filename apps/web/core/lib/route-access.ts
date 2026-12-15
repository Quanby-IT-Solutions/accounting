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
	"/accounting": { capabilities: ["sales.invoice_receipt", "setup.company_profile"] },
	"/accounting/company-profile": { capabilities: ["setup.company_profile"] },
	"/settings/branches": { capabilities: ["setup.company_profile", "sales.invoice_receipt"] },
	"/accounting/client-workspaces": {},
	"/accounting/tax-configuration": { capabilities: ["setup.tax_configuration"] },
	"/accounting/products-services": { capabilities: ["setup.products_services"] },
	"/accounting/customers": { capabilities: ["setup.customers"] },
	"/accounting/pos-terminals": { capabilities: ["setup.pos_terminals"] },
	"/accounting/users-roles": { capabilities: ["setup.users_roles"] },
	"/accounting/user-management": { capabilities: ["setup.users_roles"] },
	"/accounting/receipt-template": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/invoice-setup": { capabilities: ["sales.invoice_receipt", "setup.company_profile"] },
	"/accounting/sales-invoice": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/credit-memo": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/audit-trail": { capabilities: ["audit.trail"] },
	"/accounting/sales-invoice-official-receipt": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/manual-invoices": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/offline-official-numbers": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/offline-reconciliation": { capabilities: ["sales.invoice_receipt"] },
	"/accounting/reports/invoices-issued-during-downtime": {
		capabilities: ["sales.invoice_receipt"],
	},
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
