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

type SetupRequirementKey = "companyProfile" | "chartOfAccounts" | "taxConfiguration"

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
					AND tc.issuing_scope IN ('goods_only', 'services_only', 'goods_and_services')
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
				(tc.setup_completed_at IS NOT NULL) AS "companyMarkedComplete",
				EXISTS (
					SELECT 1
					FROM setup_checklist checklist
					WHERE checklist.company_id = tc.id
						AND checklist.status = 'complete'
						AND checklist.company_profile_completed = true
						AND checklist.chart_of_accounts_completed = true
						AND checklist.tax_configuration_completed = true
				) AS "checklistComplete"
			FROM target_company tc
		`)
		const row = rowsFromExecuteResult(result)[0]

		if (!row) return incomplete

		const requirements = {
			companyProfile: Boolean(row.companyProfile),
			chartOfAccounts: Boolean(row.chartOfAccounts),
			taxConfiguration: Boolean(row.taxConfiguration),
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
