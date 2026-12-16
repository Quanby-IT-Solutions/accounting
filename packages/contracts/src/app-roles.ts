export const QUANBY_APP_ROLES = ["super_administrator", "accountant"] as const

export const APP_ROLES = QUANBY_APP_ROLES

export type QuanbyAppRole = (typeof QUANBY_APP_ROLES)[number]

export type LegacySystemAppRole =
	| "system_admin"
	| "department_user"
	| "budget_officer"
	| "accounting_officer"
	| "treasury_collections_officer"
	| "procurement_bac_officer"
	| "supply_property_officer"
	| "inspection_officer"
	| "internal_auditor"

export type AppRole = QuanbyAppRole | LegacySystemAppRole

export const LEGACY_SYSTEM_APP_ROLES = [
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

export const LEGACY_ACCESS_ROLES = [
	"superadmin",
	"accounting",
	"supply",
	"inspection",
	"enduser",
] as const

export type LegacyAccessRole = (typeof LEGACY_ACCESS_ROLES)[number]

export const APPROVAL_DESIGNATIONS = [
	"Owner",
	"Manager",
	"Accountant",
	"Department Head",
	"Finance Head",
	"Local Chief Executive",
] as const

export type ApprovalDesignation = (typeof APPROVAL_DESIGNATIONS)[number]

export const APP_ROLE_LABELS: Record<AppRole, string> = {
	super_administrator: "Admin",
	accountant: "Accountant (Cashier)",
	system_admin: "Super Administrator",
	department_user: "Super Administrator",
	budget_officer: "Super Administrator",
	accounting_officer: "Super Administrator",
	treasury_collections_officer: "Super Administrator",
	procurement_bac_officer: "Super Administrator",
	supply_property_officer: "Super Administrator",
	inspection_officer: "Super Administrator",
	internal_auditor: "Super Administrator",
}

/** Quanby staff who approve onboarding. A server list grants it; no stored role does. */
export const SUPERADMIN_LABEL = "Superadmin"

/** The role an account holds, for display only. It never grants access. */
export function accountRoleLabel(user: {
	role: AppRole
	isAdmin?: boolean | null
	isOnboardingAdmin?: boolean | null
}) {
	if (user.isOnboardingAdmin) return SUPERADMIN_LABEL
	return APP_ROLE_LABELS[user.isAdmin ? "super_administrator" : user.role]
}

export const APP_ROLE_DEFAULT_POSITION: Record<AppRole, string> = {
	super_administrator: "Company Administrator",
	accountant: "Accountant",
	system_admin: "Platform Super Administrator",
	department_user: "Platform Super Administrator",
	budget_officer: "Platform Super Administrator",
	accounting_officer: "Platform Super Administrator",
	treasury_collections_officer: "Platform Super Administrator",
	procurement_bac_officer: "Platform Super Administrator",
	supply_property_officer: "Platform Super Administrator",
	inspection_officer: "Platform Super Administrator",
	internal_auditor: "Platform Super Administrator",
}

export const LEGACY_ROLE_TO_APP_ROLE: Record<LegacyAccessRole, QuanbyAppRole> = {
	superadmin: "super_administrator",
	accounting: "super_administrator",
	supply: "super_administrator",
	inspection: "super_administrator",
	enduser: "super_administrator",
}

export const APP_ROLE_TO_LEGACY_ACCESS_ROLE: Record<AppRole, LegacyAccessRole> = {
	super_administrator: "superadmin",
	accountant: "accounting",
	system_admin: "superadmin",
	department_user: "superadmin",
	budget_officer: "superadmin",
	accounting_officer: "superadmin",
	treasury_collections_officer: "superadmin",
	procurement_bac_officer: "superadmin",
	supply_property_officer: "superadmin",
	inspection_officer: "superadmin",
	internal_auditor: "superadmin",
}

export type AppCapability =
	| "workspace.dashboard"
	| "workspace.accounting"
	| "workspace.finance_core"
	| "workspace.shared_suppliers"
	| "workspace.permits"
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
	| "module.accounting.treasury"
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
	| "setup.company_profile"
	| "setup.branch_setup"
	| "setup.pos_terminals"
	| "setup.users_roles"
	| "setup.chart_of_accounts"
	| "setup.tax_configuration"
	| "setup.products_services"
	| "setup.customers"
	| "sales.invoice_receipt"
	| "sales.payments"
	| "sales.discounts"
	| "sales.voids"
	| "sales.refunds"
	| "sales.returns"
	| "reading.x_reading"
	| "reading.z_reading"
	| "accounting.engine"
	| "accounting.general_journal"
	| "accounting.general_ledger"
	| "accounting.trial_balance"
	| "accounting.financial_statements"
	| "reports.bir"
	| "audit.trail"
	| "compliance.backup_dr"

export const SUPERADMIN_CAPABILITIES: readonly AppCapability[] = [
	"workspace.dashboard",
	"workspace.accounting",
	"workspace.finance_core",
	"workspace.shared_suppliers",
	"workspace.permits",
	"planning.ppmp",
	"planning.app",
	"planning.department_budget",
	"procurement.pr",
	"procurement.ris",
	"procurement.project",
	"workflow.queue",
	"inventory.items",
	"inventory.batch_monitoring",
	"inventory.depreciation",
	"inventory.barcode",
	"inventory.issued_tracker",
	"inventory.return_tracking",
	"reports.compile",
	"reports.iar",
	"reports.supply_suite",
	"reports.inspection_suite",
	"asset.property",
	"asset.depreciation",
	"admin.approval_sequence",
	"admin.user_management",
	"admin.department",
	"admin.audit_trails",
	"module.accounting.general-ledger",
	"module.accounting.accounts-payable",
	"module.accounting.accounts-receivable",
	"module.accounting.finance",
	"module.accounting.asset-management",
	"module.accounting.budgeting-and-forecasting",
	"module.accounting.tax-management",
	"module.accounting.treasury",
	"module.accounting.reconciliation",
	"module.accounting.business-intelligence-and-analytics",
	"module.accounting.financial-reporting-other-reports-generation",
	"module.accounting.workflow-task-management",
	"module.accounting.user-access-and-management",
	"module.accounting.system-configurability",
	"module.accounting.integration-capabilities",
	"module.accounting.security-and-audit-trail",
	"module.accounting.accounts-maintenance",
	"module.accounting.project-procurement-management",
	"module.accounting.billing-and-collections",
	"module.finance_core.budget-proposals",
	"module.finance_core.budget-allocations",
	"module.finance_core.fund-releases",
	"module.finance_core.revenue-collections",
	"module.finance_core.expenditure-reports",
	"module.finance_core.audit-reports",
	"setup.company_profile",
	"setup.branch_setup",
	"setup.pos_terminals",
	"setup.users_roles",
	"setup.chart_of_accounts",
	"setup.tax_configuration",
	"setup.products_services",
	"setup.customers",
	"sales.invoice_receipt",
	"sales.payments",
	"sales.discounts",
	"sales.voids",
	"sales.refunds",
	"sales.returns",
	"reading.x_reading",
	"reading.z_reading",
	"accounting.engine",
	"accounting.general_journal",
	"accounting.general_ledger",
	"accounting.trial_balance",
	"accounting.financial_statements",
	"reports.bir",
	"audit.trail",
	"compliance.backup_dr",
]

export const ACCOUNTANT_CAPABILITIES: readonly AppCapability[] = SUPERADMIN_CAPABILITIES.filter(
	capability =>
		!capability.startsWith("admin.") &&
		capability !== "setup.users_roles" &&
		capability !== "setup.company_profile" &&
		capability !== "module.accounting.user-access-and-management" &&
		capability !== "module.accounting.system-configurability"
)

export const ROLE_CAPABILITY_MAP: Record<AppRole, readonly AppCapability[]> = {
	super_administrator: SUPERADMIN_CAPABILITIES,
	accountant: ACCOUNTANT_CAPABILITIES,
	system_admin: SUPERADMIN_CAPABILITIES,
	department_user: SUPERADMIN_CAPABILITIES,
	budget_officer: SUPERADMIN_CAPABILITIES,
	accounting_officer: SUPERADMIN_CAPABILITIES,
	treasury_collections_officer: SUPERADMIN_CAPABILITIES,
	procurement_bac_officer: SUPERADMIN_CAPABILITIES,
	supply_property_officer: SUPERADMIN_CAPABILITIES,
	inspection_officer: SUPERADMIN_CAPABILITIES,
	internal_auditor: SUPERADMIN_CAPABILITIES,
}

export function isSuperAdministrator(role: AppRole | null | undefined) {
	return Boolean(
		role &&
		(role === "super_administrator" ||
			LEGACY_SYSTEM_APP_ROLES.includes(role as LegacySystemAppRole))
	)
}

export function isAppRole(value: unknown): value is AppRole {
	return (
		value === "super_administrator" ||
		value === "accountant" ||
		(typeof value === "string" && LEGACY_SYSTEM_APP_ROLES.includes(value as LegacySystemAppRole))
	)
}

export function isLegacyAccessRole(value: unknown): value is LegacyAccessRole {
	return typeof value === "string" && LEGACY_ACCESS_ROLES.includes(value as LegacyAccessRole)
}

export function toAppRole(value: unknown): QuanbyAppRole | null {
	if (isAppRole(value)) return value === "accountant" ? "accountant" : "super_administrator"
	if (isLegacyAccessRole(value)) return LEGACY_ROLE_TO_APP_ROLE[value]
	return null
}

export function toLegacyAccessRole(value: unknown): LegacyAccessRole | null {
	if (isAppRole(value)) return APP_ROLE_TO_LEGACY_ACCESS_ROLE[value]
	if (isLegacyAccessRole(value)) return value
	return null
}

export function roleHasCapability(role: AppRole | null | undefined, capability: AppCapability) {
	return Boolean(role && ROLE_CAPABILITY_MAP[role]?.includes(capability))
}

export function roleHasAnyCapability(
	role: AppRole | null | undefined,
	capabilities: readonly AppCapability[]
) {
	return capabilities.some(capability => roleHasCapability(role, capability))
}

export function defaultAppRole() {
	return "super_administrator" as const
}
