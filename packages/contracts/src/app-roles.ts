export const APP_ROLES = [
	"system_admin",
	"department_user",
	"budget_officer",
	"accounting_officer",
	"treasury_collections_officer",
	"procurement_bac_officer",
	"supply_property_officer",
	"inspection_officer",
	"internal_auditor",
] as const

export type AppRole = (typeof APP_ROLES)[number]

export const LEGACY_ACCESS_ROLES = [
	"superadmin",
	"accounting",
	"supply",
	"inspection",
	"enduser",
] as const

export type LegacyAccessRole = (typeof LEGACY_ACCESS_ROLES)[number]

export const APPROVAL_DESIGNATIONS = [
	"Department Head",
	"Finance Head",
	"Local Chief Executive",
] as const

export type ApprovalDesignation = (typeof APPROVAL_DESIGNATIONS)[number]

export const APP_ROLE_LABELS: Record<AppRole, string> = {
	system_admin: "System Administrator",
	department_user: "Department User",
	budget_officer: "Budget Officer",
	accounting_officer: "Accounting Officer",
	treasury_collections_officer: "Treasury and Collections Officer",
	procurement_bac_officer: "Procurement / BAC Officer",
	supply_property_officer: "Supply and Property Officer",
	inspection_officer: "Inspection Officer",
	internal_auditor: "Internal Auditor",
}

export const APP_ROLE_DEFAULT_POSITION: Record<AppRole, string> = {
	system_admin: "System Administrator",
	department_user: "Department User",
	budget_officer: "Budget Officer",
	accounting_officer: "Accounting Officer",
	treasury_collections_officer: "Treasury and Collections Officer",
	procurement_bac_officer: "BAC Secretariat",
	supply_property_officer: "Supply and Property Officer",
	inspection_officer: "Inspection Officer",
	internal_auditor: "Internal Auditor",
}

export const LEGACY_ROLE_TO_APP_ROLE: Record<LegacyAccessRole, AppRole> = {
	superadmin: "system_admin",
	enduser: "department_user",
	accounting: "accounting_officer",
	supply: "supply_property_officer",
	inspection: "inspection_officer",
}

export const APP_ROLE_TO_LEGACY_ACCESS_ROLE: Record<AppRole, LegacyAccessRole> = {
	system_admin: "superadmin",
	department_user: "enduser",
	budget_officer: "accounting",
	accounting_officer: "accounting",
	treasury_collections_officer: "accounting",
	procurement_bac_officer: "supply",
	supply_property_officer: "supply",
	inspection_officer: "inspection",
	internal_auditor: "accounting",
}

export type AppCapability =
	| "workspace.dashboard"
	| "workspace.accounting"
	| "workspace.finance_core"
	| "workspace.shared_suppliers"
	| "workspace.lgu_permits"
	| "planning.ppmp"
	| "planning.app"
	| "planning.department_budget"
	| "procurement.pr"
	| "procurement.ris"
	| "procurement.project"
	| "workflow.queue"
	| "inventory.items"
	| "inventory.batch_monitoring"
	| "inventory.depreciation"
	| "inventory.barcode"
	| "inventory.issued_tracker"
	| "inventory.return_tracking"
	| "reports.compile"
	| "reports.iar"
	| "reports.supply_suite"
	| "reports.inspection_suite"
	| "asset.property"
	| "asset.depreciation"
	| "admin.approval_sequence"
	| "admin.user_management"
	| "admin.department"
	| "admin.audit_trails"
	| "module.accounting.general-ledger"
	| "module.accounting.accounts-payable"
	| "module.accounting.accounts-receivable"
	| "module.accounting.finance"
	| "module.accounting.asset-management"
	| "module.accounting.budgeting-and-forecasting"
	| "module.accounting.tax-management"
	| "module.accounting.reconciliation"
	| "module.accounting.business-intelligence-and-analytics"
	| "module.accounting.financial-reporting-other-reports-generation"
	| "module.accounting.workflow-task-management"
	| "module.accounting.user-access-and-management"
	| "module.accounting.system-configurability"
	| "module.accounting.integration-capabilities"
	| "module.accounting.security-and-audit-trail"
	| "module.accounting.accounts-maintenance"
	| "module.accounting.project-procurement-management"
	| "module.accounting.billing-and-collections"
	| "module.finance_core.budget-proposals"
	| "module.finance_core.budget-allocations"
	| "module.finance_core.fund-releases"
	| "module.finance_core.revenue-collections"
	| "module.finance_core.expenditure-reports"
	| "module.finance_core.audit-reports"

export const ROLE_CAPABILITY_MAP: Record<AppRole, readonly AppCapability[]> = {
	system_admin: [],
	department_user: [
		"workspace.dashboard",
		"planning.ppmp",
		"planning.app",
		"procurement.pr",
		"procurement.ris",
		"workspace.lgu_permits",
		"workspace.finance_core",
		"module.finance_core.budget-proposals",
	],
	budget_officer: [
		"workspace.dashboard",
		"workspace.accounting",
		"workspace.finance_core",
		"module.accounting.budgeting-and-forecasting",
		"module.accounting.business-intelligence-and-analytics",
		"module.accounting.financial-reporting-other-reports-generation",
		"module.finance_core.budget-proposals",
		"module.finance_core.budget-allocations",
		"module.finance_core.fund-releases",
	],
	accounting_officer: [
		"workspace.dashboard",
		"workspace.accounting",
		"workspace.shared_suppliers",
		"reports.compile",
		"reports.iar",
		"module.accounting.general-ledger",
		"module.accounting.accounts-payable",
		"module.accounting.accounts-receivable",
		"module.accounting.tax-management",
		"module.accounting.reconciliation",
		"module.accounting.financial-reporting-other-reports-generation",
		"module.accounting.accounts-maintenance",
		"module.accounting.integration-capabilities",
		"module.accounting.workflow-task-management",
		"module.finance_core.expenditure-reports",
		"module.finance_core.audit-reports",
	],
	treasury_collections_officer: [
		"workspace.dashboard",
		"workspace.accounting",
		"workspace.finance_core",
		"module.accounting.finance",
		"module.accounting.reconciliation",
		"module.accounting.billing-and-collections",
		"module.finance_core.revenue-collections",
		"module.finance_core.fund-releases",
	],
	procurement_bac_officer: [
		"workspace.dashboard",
		"workspace.shared_suppliers",
		"planning.ppmp",
		"planning.app",
		"procurement.pr",
		"procurement.ris",
		"procurement.project",
		"workflow.queue",
		"module.accounting.project-procurement-management",
		"module.accounting.workflow-task-management",
	],
	supply_property_officer: [
		"workspace.dashboard",
		"workspace.shared_suppliers",
		"inventory.items",
		"inventory.batch_monitoring",
		"inventory.depreciation",
		"inventory.barcode",
		"inventory.issued_tracker",
		"inventory.return_tracking",
		"reports.iar",
		"reports.supply_suite",
		"asset.property",
		"asset.depreciation",
		"module.accounting.asset-management",
	],
	inspection_officer: [
		"workspace.dashboard",
		"inventory.issued_tracker",
		"reports.iar",
		"reports.inspection_suite",
	],
	internal_auditor: [
		"workspace.dashboard",
		"workspace.accounting",
		"workspace.finance_core",
		"reports.compile",
		"module.accounting.business-intelligence-and-analytics",
		"module.accounting.financial-reporting-other-reports-generation",
		"module.accounting.security-and-audit-trail",
		"module.finance_core.audit-reports",
	],
}

export function isAppRole(value: unknown): value is AppRole {
	return typeof value === "string" && APP_ROLES.includes(value as AppRole)
}

export function isLegacyAccessRole(value: unknown): value is LegacyAccessRole {
	return typeof value === "string" && LEGACY_ACCESS_ROLES.includes(value as LegacyAccessRole)
}

export function toAppRole(value: unknown): AppRole | null {
	if (isAppRole(value)) return value
	if (isLegacyAccessRole(value)) return LEGACY_ROLE_TO_APP_ROLE[value]
	return null
}

export function toLegacyAccessRole(value: unknown): LegacyAccessRole | null {
	if (isLegacyAccessRole(value)) return value
	if (isAppRole(value)) return APP_ROLE_TO_LEGACY_ACCESS_ROLE[value]
	return null
}

export function roleHasCapability(role: AppRole | null | undefined, capability: AppCapability) {
	if (!role) return false
	if (role === "system_admin") return true
	return ROLE_CAPABILITY_MAP[role].includes(capability)
}

export function roleHasAnyCapability(
	role: AppRole | null | undefined,
	capabilities: readonly AppCapability[],
) {
	if (!role) return false
	if (role === "system_admin") return true
	return capabilities.some(capability => roleHasCapability(role, capability))
}

export function defaultAppRole() {
	return "department_user" as const
}
