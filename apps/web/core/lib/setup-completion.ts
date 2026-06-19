import { cache } from "react"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

export const SETUP_START_PATH = "/accounting/company-profile"

const SETUP_ROUTE_PREFIXES = [
	SETUP_START_PATH,
	"/accounting/chart-of-accounts",
	"/accounting/tax-configuration",
	"/accounting/branch-setup",
	"/accounting/pos-terminals",
	"/accounting/products-services",
	"/accounting/customers",
	"/accounting/users-roles",
] as const

type SetupRequirementKey =
	| "companyProfile"
	| "chartOfAccounts"
	| "taxConfiguration"
	| "branchSetup"
	| "posTerminals"
	| "productsServices"
	| "customers"
	| "usersRoles"

type SetupCompletionRow = Record<SetupRequirementKey, boolean> & {
	companyId: string | null
	checklistComplete: boolean
	companyMarkedComplete: boolean
}

let dbClient: ReturnType<typeof createDBClient> | null = null

export type SetupCompletionState = {
	companyId: string | null
	isComplete: boolean
	requirements: Record<SetupRequirementKey, boolean>
}

export function isSetupRoute(pathname: string) {
	return SETUP_ROUTE_PREFIXES.some(
		prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)
	)
}

function rowsFromExecuteResult(result: unknown): SetupCompletionRow[] {
	if (Array.isArray(result)) return result as SetupCompletionRow[]
	if (result && typeof result === "object" && "rows" in result) {
		return (result as { rows?: SetupCompletionRow[] }).rows ?? []
	}
	return []
}

function getDbClient() {
	dbClient ??= createDBClient()
	return dbClient
}

export async function loadSetupCompletionState(userId: string): Promise<SetupCompletionState> {
	const incomplete: SetupCompletionState = {
		companyId: null,
		isComplete: false,
		requirements: {
			companyProfile: false,
			chartOfAccounts: false,
			taxConfiguration: false,
			branchSetup: false,
			posTerminals: false,
			productsServices: false,
			customers: false,
			usersRoles: false,
		},
	}

	try {
		const db = getDbClient()
		const result = await db.execute(sql`
			WITH target_company AS (
				SELECT c.*
				FROM companies c
				WHERE c.id = COALESCE(
					(SELECT company_id FROM users WHERE id = ${userId}),
					(SELECT id FROM companies ORDER BY created_at ASC LIMIT 1)
				)
				LIMIT 1
			)
			SELECT
				tc.id AS "companyId",
				(
					tc.id IS NOT NULL
					AND NULLIF(trim(tc.legal_name), '') IS NOT NULL
					AND NULLIF(trim(tc.trade_name), '') IS NOT NULL
					AND NULLIF(trim(tc.tin), '') IS NOT NULL
					AND NULLIF(trim(tc.branch_code), '') IS NOT NULL
					AND NULLIF(trim(tc.rdo_code), '') IS NOT NULL
					AND NULLIF(trim(tc.bir_certificate_of_registration_no), '') IS NOT NULL
					AND NULLIF(trim(tc.business_address), '') IS NOT NULL
					AND NULLIF(trim(tc.registered_email), '') IS NOT NULL
					AND NULLIF(trim(tc.registered_phone), '') IS NOT NULL
					AND NULLIF(trim(tc.ptu_accreditation_no), '') IS NOT NULL
					AND NULLIF(trim(tc.software_name), '') IS NOT NULL
					AND NULLIF(trim(tc.software_version), '') IS NOT NULL
					AND tc.issuing_scope IS NOT NULL
					AND tc.invoice_strategy IS NOT NULL
					AND NULLIF(trim(tc.dti_psic_descriptor), '') IS NOT NULL
				) AS "companyProfile",
				EXISTS (
					SELECT 1
					FROM chart_of_accounts coa
					WHERE coa.company_id = tc.id
						AND coa.is_active = true
						AND coa.account_code IN ('1010','1020','1100','1300','2000','2100','3100','4000','4020','4030','5000')
					GROUP BY coa.company_id
					HAVING COUNT(DISTINCT coa.account_code) >= 11
				) AS "chartOfAccounts",
				(
					EXISTS (
						SELECT 1 FROM tax_configurations tax
						WHERE tax.company_id = tc.id
							AND tax.is_active = true
							AND tax.tax_type = 'vatable'
							AND tax.output_vat_account_id IS NOT NULL
					)
					AND EXISTS (
						SELECT 1 FROM tax_configurations tax
						WHERE tax.company_id = tc.id
							AND tax.is_active = true
							AND tax.tax_type IN ('vat_exempt', 'zero_rated', 'non_vat', 'out_of_scope')
					)
				) AS "taxConfiguration",
				EXISTS (
					SELECT 1 FROM branches b
					WHERE b.company_id = tc.id
						AND b.is_head_office = true
						AND b.is_active = true
				) AS "branchSetup",
				(
					EXISTS (
						SELECT 1 FROM pos_terminals pt
						JOIN branches bpt ON pt.branch_id = bpt.id
						WHERE bpt.company_id = tc.id
							AND pt.is_active = true
					)
					AND EXISTS (
						SELECT 1 FROM document_series ds
						JOIN pos_terminals pt2 ON ds.terminal_id = pt2.id
						JOIN branches b2 ON pt2.branch_id = b2.id
						WHERE b2.company_id = tc.id
							AND ds.is_active = true
							AND ds.status = 'active'
							AND ds.is_primary = true
							AND ds.next_no <= ds.end_no
					)
				) AS "posTerminals",
				EXISTS (
					SELECT 1 FROM products_services ps
					WHERE ps.company_id = tc.id
						AND LOWER(ps.status::text) = 'active'
				) AS "productsServices",
				EXISTS (
					SELECT 1 FROM customers cust
					WHERE cust.company_id = tc.id
						AND cust.is_active = true
				) AS "customers",
				EXISTS (
					SELECT 1 FROM users u
					WHERE u.company_id = tc.id
						AND u.role = 'super_administrator'
						AND u.is_suspended = false
				) AS "usersRoles",
				(tc.setup_completed_at IS NOT NULL) AS "companyMarkedComplete",
				EXISTS (
					SELECT 1
					FROM setup_checklist checklist
					WHERE checklist.company_id = tc.id
						AND checklist.status = 'complete'
						AND checklist.company_profile_completed = true
						AND checklist.chart_of_accounts_completed = true
						AND checklist.tax_configuration_completed = true
						AND checklist.branch_setup_completed = true
						AND checklist.pos_terminals_completed = true
						AND checklist.products_services_completed = true
						AND checklist.customers_completed = true
						AND checklist.users_roles_completed = true
				) AS "checklistComplete"
			FROM target_company tc
		`)
		const row = rowsFromExecuteResult(result)[0]

		if (!row) return incomplete

		const requirements = {
			companyProfile: Boolean(row.companyProfile),
			chartOfAccounts: Boolean(row.chartOfAccounts),
			taxConfiguration: Boolean(row.taxConfiguration),
			branchSetup: Boolean(row.branchSetup),
			posTerminals: Boolean(row.posTerminals),
			productsServices: Boolean(row.productsServices),
			customers: Boolean(row.customers),
			usersRoles: Boolean(row.usersRoles),
		}
		const hasRequiredSetupData = Object.values(requirements).every(Boolean)

		return {
			companyId: row.companyId,
			isComplete:
				hasRequiredSetupData &&
				(Boolean(row.companyMarkedComplete) || Boolean(row.checklistComplete)),
			requirements,
		}
	} catch {
		return incomplete
	}
}

export const getSetupCompletionState = cache(loadSetupCompletionState)
