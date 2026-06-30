import { cache } from "react"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

export const SETUP_START_PATH = "/accounting/company-profile"

const SETUP_ROUTE_PREFIXES = [
	SETUP_START_PATH,
	"/accounting/chart-of-accounts",
	"/accounting/tax-configuration",
	"/accounting/receipt-template",
	"/accounting/opening-trial-balance",
	"/accounting/products-services",
	"/accounting/customers",
	"/accounting/user-management",
	"/accounting/users-roles",
] as const

type SetupRequirementKey =
	| "companyProfile"
	| "chartOfAccounts"
	| "taxConfiguration"
	| "documentSeries"
	| "openingTrialBalance"
	| "productsServices"
	| "customers"
	| "usersRoles"

type SetupCompletionRow = Record<SetupRequirementKey, boolean> & {
	companyId: string | null
	checklistComplete: boolean
	companyMarkedComplete: boolean
	companyStatusActive: boolean
	isCompleteDemoUser: boolean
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

function rowsFromResult<T extends Record<string, unknown>>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	}
	return []
}

async function ensureCompleteDemoUserCompanyLink(
	db: ReturnType<typeof createDBClient>,
	userId: string
) {
	const user = rowsFromResult<{ email: string | null; companyId: string | null }>(
		await db.execute(sql`
			SELECT lower(email) AS email, company_id AS "companyId"
			FROM users
			WHERE id = ${userId}
			LIMIT 1
		`)
	)[0]

	if (user?.email !== "admin@quanby.com" || user.companyId) return

	const company = rowsFromResult<{ id: string }>(
		await db.execute(sql`
			SELECT id
			FROM companies
			WHERE id = 'quanby-company-demo'
				OR lower(registered_email) = 'admin@quanby.com'
				OR lower(trade_name) IN ('quanby', 'qacctg')
			ORDER BY
				CASE
					WHEN id = 'quanby-company-demo' THEN 0
					WHEN lower(registered_email) = 'admin@quanby.com' THEN 1
					ELSE 2
				END
			LIMIT 1
		`)
	)[0]

	if (!company) return

	await db.execute(sql`
		UPDATE users
		SET company_id = ${company.id},
			updated_at = NOW()
		WHERE id = ${userId}
			AND company_id IS NULL
	`)
}

export async function loadSetupCompletionState(userId: string): Promise<SetupCompletionState> {
	const incomplete: SetupCompletionState = {
		companyId: null,
		isComplete: false,
		requirements: {
			companyProfile: false,
			chartOfAccounts: false,
			taxConfiguration: false,
			documentSeries: false,
			openingTrialBalance: false,
			productsServices: false,
			customers: false,
			usersRoles: false,
		},
	}

	try {
		const db = getDbClient()
		await ensureCompleteDemoUserCompanyLink(db, userId)
		const result = await db.execute(sql`
			WITH target_user AS (
				SELECT id, lower(email) AS email, company_id
				FROM users
				WHERE id = ${userId}
				LIMIT 1
			),
			target_company AS (
				SELECT c.*, (tu.email = 'admin@quanby.com') AS is_complete_demo_user
				FROM target_user tu
				JOIN companies c ON c.id = tu.company_id
					OR (
						tu.email = 'admin@quanby.com'
						AND (
							c.id = 'quanby-company-demo'
							OR lower(c.registered_email) = 'admin@quanby.com'
							OR lower(c.trade_name) IN ('quanby', 'qacctg')
						)
					)
				ORDER BY
					CASE
						WHEN c.id = tu.company_id THEN 0
						WHEN c.id = 'quanby-company-demo' THEN 1
						WHEN lower(c.registered_email) = 'admin@quanby.com' THEN 2
						ELSE 3
					END
				LIMIT 1
			)
			SELECT
				tc.id AS "companyId",
				tc.is_complete_demo_user AS "isCompleteDemoUser",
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
					AND (
						(tc.issuing_scope = 'goods_only' AND tc.default_goods_invoice_title = 'Sales Invoice')
						OR (
							tc.issuing_scope = 'services_only'
							AND tc.default_services_invoice_title = 'Service Invoice'
						)
						OR (
							tc.issuing_scope = 'goods_and_services'
							AND tc.default_goods_invoice_title = 'Invoice'
							AND tc.default_services_invoice_title = 'Invoice'
						)
					)
				) AS "companyProfile",
				EXISTS (
					SELECT 1
					FROM chart_of_accounts coa
					WHERE coa.company_id = tc.id
						AND coa.is_active = true
						AND coa.account_code IN ('1010','1020','1100','1300','2000','2100','3100','4000','4010','4020','4030','5000')
					GROUP BY coa.company_id
					HAVING COUNT(DISTINCT coa.account_code) >= 12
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
					SELECT 1 FROM document_series ds
					WHERE ds.company_id = tc.id
						AND ds.is_active = true
						AND ds.status = 'active'
						AND ds.is_primary = true
						AND ds.next_no <= ds.end_no
					) AS "documentSeries",
					EXISTS (
						SELECT 1
						FROM gl_journal_entries je
						JOIN gl_journal_entry_lines line ON line.entry_id = je.id
						WHERE je.reference_no = 'JE-2026-0000'
							AND je.status = 'Posted'
						GROUP BY je.id
						HAVING
							ABS(
								COALESCE(SUM(line.debit_amount::numeric), 0)
								- COALESCE(SUM(line.credit_amount::numeric), 0)
							) < 0.01
							AND COALESCE(SUM(line.debit_amount::numeric), 0) > 0
					) AS "openingTrialBalance",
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
				(
					tc.setup_completed_at IS NOT NULL
					AND tc.setup_completed_by_id = ${userId}
				) AS "companyMarkedComplete",
				(tc.status = 'active') AS "companyStatusActive",
				EXISTS (
					SELECT 1
					FROM setup_checklist checklist
					WHERE checklist.company_id = tc.id
						AND checklist.status = 'complete'
						AND checklist.completed_by_id = ${userId}
							AND checklist.company_profile_completed = true
							AND checklist.chart_of_accounts_completed = true
							AND checklist.tax_configuration_completed = true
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
			documentSeries: Boolean(row.documentSeries),
			openingTrialBalance: Boolean(row.openingTrialBalance),
			productsServices: Boolean(row.productsServices),
			customers: Boolean(row.customers),
			usersRoles: Boolean(row.usersRoles),
		}
		const hasRequiredSetupData = Object.values(requirements).every(Boolean)
		const isCompleteDemoUser = Boolean(row.isCompleteDemoUser) && Boolean(row.companyId)

		return {
			companyId: row.companyId,
			isComplete:
				isCompleteDemoUser ||
				(hasRequiredSetupData &&
					(Boolean(row.companyMarkedComplete) ||
						Boolean(row.checklistComplete) ||
						Boolean(row.companyStatusActive))),
			requirements,
		}
	} catch (error) {
		console.error("[setup-completion] Failed to load setup completion state.", error)
		return incomplete
	}
}

export const getSetupCompletionState = cache(loadSetupCompletionState)
