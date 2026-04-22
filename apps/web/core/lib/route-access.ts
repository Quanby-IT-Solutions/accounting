import { roleHasAnyCapability, type AppCapability, type AppRole } from "@repo/contracts"

export type RouteAccessRule = {
	capabilities?: readonly AppCapability[]
	roles?: readonly AppRole[]
}

export const ROUTE_ACCESS_RULES: Partial<Record<string, RouteAccessRule>> = {
	"/dashboard": { capabilities: ["workspace.dashboard"] },
	"/superadmin/dashboard": { roles: ["system_admin"] },
	"/superadmin/approval-sequence": { roles: ["system_admin"] },
	"/superadmin/user-management": { roles: ["system_admin"] },
	"/superadmin/department": { roles: ["system_admin"] },
	"/superadmin/accounts-maintenance": {
		capabilities: ["module.accounting.accounts-maintenance"],
	},
	"/superadmin/audit-trails": { roles: ["system_admin"] },
	"/settings": {
		capabilities: [
			"module.accounting.system-configurability",
			"module.accounting.integration-capabilities",
		],
	},
	"/reports/pr": { capabilities: ["procurement.pr"] },
	"/reports/ris": { capabilities: ["procurement.ris"] },
	"/enduser/ppmp": { capabilities: ["planning.ppmp"] },
	"/enduser/app": { capabilities: ["planning.app"] },
	"/enduser/my-items": { roles: ["department_user"] },
	"/enduser/delivery-tracking": { roles: ["department_user"] },
	"/supply/inventory-item": { capabilities: ["inventory.items"] },
	"/supply/batch-expiry-monitoring": { capabilities: ["inventory.batch_monitoring"] },
	"/supply/depreciation": { capabilities: ["inventory.depreciation"] },
	"/inventory/barcode-operations": { capabilities: ["inventory.barcode"] },
	"/supply/issued-items": {
		roles: ["supply_property_officer", "inspection_officer"],
	},
	"/supply/delivery-tracking": { roles: ["supply_property_officer"] },
	"/supply/audit-trails": { roles: ["supply_property_officer"] },
	"/reports/iar": {
		roles: ["supply_property_officer", "inspection_officer", "accounting_officer"],
	},
	"/reports/wmr": { roles: ["supply_property_officer"] },
	"/reports/stock-card": { roles: ["supply_property_officer"] },
	"/reports/property-card": { roles: ["supply_property_officer"] },
	"/reports/rsmi": { roles: ["supply_property_officer"] },
	"/reports/ptr": { roles: ["supply_property_officer"] },
	"/reports/ppelc": { roles: ["supply_property_officer"] },
	"/reports/spc": { roles: ["supply_property_officer"] },
	"/reports/splc": { roles: ["supply_property_officer"] },
	"/reports/regspi": { roles: ["supply_property_officer"] },
	"/reports/itr": { roles: ["supply_property_officer"] },
	"/reports/rrsp": { roles: ["supply_property_officer"] },
	"/reports/rspi": { roles: ["supply_property_officer"] },
	"/reports/rlsddsp": { roles: ["supply_property_officer"] },
	"/reports/par": { roles: ["supply_property_officer"] },
	"/reports/ics": { roles: ["supply_property_officer"] },
	"/reports/rlsddp": { roles: ["supply_property_officer"] },
	"/reports/rpci": {
		roles: ["supply_property_officer", "inspection_officer"],
	},
	"/reports/rpcppe": { roles: ["inspection_officer"] },
	"/reports/iirup": { roles: ["inspection_officer"] },
	"/reports/iirusp": { roles: ["inspection_officer"] },
	"/reports/rpcsp": { roles: ["inspection_officer"] },
	"/reports/compile-reports": {
		roles: [
			"budget_officer",
			"accounting_officer",
			"treasury_collections_officer",
			"internal_auditor",
		],
	},
	"/lgu/fms/budget-planning-preparation": { roles: ["budget_officer"] },
	"/lgu/fms/fund-release-disbursement": { roles: ["budget_officer"] },
	"/lgu/fms/monitoring-reporting": { roles: ["budget_officer", "accounting_officer"] },
	"/lgu/fms/revenue-collection": { roles: ["accounting_officer"] },
	"/lgu/fms/audit-reconciliation": { roles: ["accounting_officer"] },
	"/lgu/fms/year-end-closing": { roles: ["accounting_officer"] },
	"/accounting/billing-collections": {
		capabilities: ["module.accounting.billing-and-collections"],
	},
	"/accounting/bi-analytics": {
		capabilities: ["module.accounting.business-intelligence-and-analytics"],
	},
	"/accounting/treasury": { capabilities: ["module.accounting.finance"] },
	"/accounting/finance": { capabilities: ["module.accounting.finance"] },
	"/asset/asset-property": { capabilities: ["asset.property"] },
	"/asset/depreciation-tracking": { capabilities: ["asset.depreciation"] },
	"/shared/for-approvals": { roles: ["procurement_bac_officer"] },
	"/shared/suppliers-directory": { capabilities: ["workspace.shared_suppliers"] },
}

export function canAccessRouteUrl(role: AppRole | null | undefined, url: string) {
	if (!role) return false
	if (role === "system_admin") return true
	const rule = ROUTE_ACCESS_RULES[url]
	if (!rule) return true
	if (rule.roles?.length) return rule.roles.includes(role)
	if (rule.capabilities?.length) return roleHasAnyCapability(role, rule.capabilities)
	return true
}
