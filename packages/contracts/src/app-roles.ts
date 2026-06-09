export const QUANBY_APP_ROLES = [
	"super_administrator",
] as const

export const COMPAT_QUANBY_APP_ROLES = [
	"super_administrator",
	"business_owner",
	"branch_manager",
	"cashier",
	"accountant",
	"auditor",
	"it_administrator",
] as const

export type QuanbyAppRole = (typeof COMPAT_QUANBY_APP_ROLES)[number]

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

export const APP_ROLES = [...COMPAT_QUANBY_APP_ROLES, ...LEGACY_SYSTEM_APP_ROLES] as const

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
	super_administrator: "Super Administrator",
	business_owner: "Super Administrator",
	branch_manager: "Super Administrator",
	cashier: "Super Administrator",
	accountant: "Super Administrator",
	auditor: "Super Administrator",
	it_administrator: "Super Administrator",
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

export const APP_ROLE_DEFAULT_POSITION: Record<AppRole, string> = {
	super_administrator: "Platform Super Administrator",
	business_owner: "Platform Super Administrator",
	branch_manager: "Platform Super Administrator",
	cashier: "Platform Super Administrator",
	accountant: "Platform Super Administrator",
	auditor: "Platform Super Administrator",
	it_administrator: "Platform Super Administrator",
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

export const LEGACY_ROLE_TO_APP_ROLE: Record<LegacyAccessRole, AppRole> = {
	superadmin: "super_administrator",
	accounting: "super_administrator",
	supply: "super_administrator",
	inspection: "super_administrator",
	enduser: "super_administrator",
}

export const APP_ROLE_TO_LEGACY_ACCESS_ROLE: Record<AppRole, LegacyAccessRole> = {
	super_administrator: "superadmin",
	business_owner: "superadmin",
	branch_manager: "superadmin",
	cashier: "superadmin",
	accountant: "superadmin",
	auditor: "superadmin",
	it_administrator: "superadmin",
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

const OWNER_CAPABILITIES: readonly AppCapability[] = [
	"workspace.dashboard",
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

export const ROLE_CAPABILITY_MAP: Record<AppRole, readonly AppCapability[]> = {
	super_administrator: OWNER_CAPABILITIES,
	business_owner: OWNER_CAPABILITIES,
	branch_manager: [
		"workspace.dashboard",
		"setup.branch_setup",
		"setup.pos_terminals",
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
		"reports.bir",
		"audit.trail",
	],
	cashier: [
		"workspace.dashboard",
		"sales.invoice_receipt",
		"sales.payments",
		"sales.discounts",
		"sales.voids",
		"sales.refunds",
		"sales.returns",
		"reading.x_reading",
	],
	accountant: [
		"workspace.dashboard",
		"setup.chart_of_accounts",
		"setup.tax_configuration",
		"setup.products_services",
		"setup.customers",
		"sales.invoice_receipt",
		"reading.x_reading",
		"reading.z_reading",
		"accounting.engine",
		"accounting.general_journal",
		"accounting.general_ledger",
		"accounting.trial_balance",
		"accounting.financial_statements",
		"reports.bir",
		"audit.trail",
	],
	auditor: [
		"workspace.dashboard",
		"reading.x_reading",
		"reading.z_reading",
		"accounting.general_journal",
		"accounting.general_ledger",
		"accounting.trial_balance",
		"accounting.financial_statements",
		"reports.bir",
		"audit.trail",
	],
	it_administrator: [
		"workspace.dashboard",
		"setup.company_profile",
		"setup.branch_setup",
		"setup.pos_terminals",
		"setup.users_roles",
		"audit.trail",
		"compliance.backup_dr",
	],
	system_admin: OWNER_CAPABILITIES,
	department_user: [
		"workspace.dashboard",
		"sales.invoice_receipt",
		"sales.payments",
		"sales.discounts",
		"reading.x_reading",
	],
	budget_officer: [
		"workspace.dashboard",
		"setup.chart_of_accounts",
		"setup.tax_configuration",
		"accounting.engine",
		"accounting.general_journal",
		"accounting.general_ledger",
		"accounting.trial_balance",
		"accounting.financial_statements",
		"reports.bir",
	],
	accounting_officer: [
		"workspace.dashboard",
		"setup.chart_of_accounts",
		"setup.tax_configuration",
		"accounting.engine",
		"accounting.general_journal",
		"accounting.general_ledger",
		"accounting.trial_balance",
		"accounting.financial_statements",
		"reports.bir",
		"audit.trail",
	],
	treasury_collections_officer: [
		"workspace.dashboard",
		"sales.invoice_receipt",
		"sales.payments",
		"sales.discounts",
		"sales.voids",
		"sales.refunds",
		"sales.returns",
		"reading.x_reading",
		"reading.z_reading",
		"reports.bir",
	],
	procurement_bac_officer: [
		"workspace.dashboard",
		"setup.products_services",
		"setup.customers",
		"sales.invoice_receipt",
		"sales.payments",
	],
	supply_property_officer: [
		"workspace.dashboard",
		"setup.branch_setup",
		"setup.pos_terminals",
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
		"reports.bir",
		"audit.trail",
	],
	inspection_officer: [
		"workspace.dashboard",
		"reading.x_reading",
		"reading.z_reading",
		"reports.bir",
		"audit.trail",
	],
	internal_auditor: [
		"workspace.dashboard",
		"accounting.general_journal",
		"accounting.general_ledger",
		"accounting.trial_balance",
		"accounting.financial_statements",
		"reports.bir",
		"audit.trail",
	],
}

export function isSuperAdministrator(role: AppRole | null | undefined) {
	return Boolean(
		role &&
			(COMPAT_QUANBY_APP_ROLES.includes(role as QuanbyAppRole) ||
				LEGACY_SYSTEM_APP_ROLES.includes(role as LegacySystemAppRole))
	)
}

export function isAppRole(value: unknown): value is AppRole {
	return (
		typeof value === "string" &&
		(COMPAT_QUANBY_APP_ROLES.includes(value as QuanbyAppRole) ||
			LEGACY_SYSTEM_APP_ROLES.includes(value as LegacySystemAppRole))
	)
}

export function isLegacyAccessRole(value: unknown): value is LegacyAccessRole {
	return typeof value === "string" && LEGACY_ACCESS_ROLES.includes(value as LegacyAccessRole)
}

export function toAppRole(value: unknown): AppRole | null {
	if (isAppRole(value)) return "super_administrator"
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
	if (isSuperAdministrator(role)) return true
	return Boolean(ROLE_CAPABILITY_MAP[role]?.includes(capability))
}

export function roleHasAnyCapability(
	role: AppRole | null | undefined,
	capabilities: readonly AppCapability[],
) {
	if (!role) return false
	return capabilities.some(capability => roleHasCapability(role, capability))
}

export function defaultAppRole() {
	return "super_administrator" as const
}
