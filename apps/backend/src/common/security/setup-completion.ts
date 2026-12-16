import { sql } from "drizzle-orm"

import type { DBClient } from "@repo/db/client"

import { getWorkspaceActor } from "./workspace-context"

export type SetupRequirementKey =
	| "companyProfile"
	| "chartOfAccounts"
	| "taxConfiguration"
	| "documentSeries"
	| "openingTrialBalance"
	| "productsServices"
	| "customers"
	| "usersRoles"

export type SetupCompletionState = {
	companyId: string | null
	isComplete: boolean
	requirements: Record<SetupRequirementKey, boolean>
}

// A saved customer is not one of them: a cash sale may have none, and a company
// starts with no customers (owner, 2026-12-17).
export const INVOICE_SETUP_REQUIREMENTS: readonly SetupRequirementKey[] = [
	"companyProfile",
	"taxConfiguration",
	"documentSeries",
	"productsServices",
	"usersRoles",
]

type SetupCompletionTarget = { userId: string } | { companyId: string }

function rowsFromExecuteResult<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	}
	return []
}

export async function loadSetupCompletionState(
	db: DBClient,
	target: SetupCompletionTarget
): Promise<SetupCompletionState> {
	if ("userId" in target) {
		const scoped = getWorkspaceActor(target.userId)
		if (scoped?.companyId) target = { companyId: scoped.companyId }
	}
	const companySelection =
		"userId" in target
			? sql`
				target_user AS (
					SELECT "id", lower("email") AS "email", "company_id"
					FROM "users"
					WHERE "id" = ${target.userId}
					LIMIT 1
				),
				target_company AS (
					SELECT c.*
					FROM target_user u
					JOIN "companies" c ON c.id = u.company_id
					WHERE
						u.email = 'admin@quanby.com'
						OR NOT (
							c."id" = 'quanby-company-demo'
						)
					LIMIT 1
				)
			`
			: sql`
				target_company AS (
					SELECT c.*
					FROM "companies" c
					WHERE c.id = ${target.companyId}
					LIMIT 1
				)
			`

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

	const row = rowsFromExecuteResult<
		Record<SetupRequirementKey, boolean> & {
			companyId: string | null
			checklistComplete: boolean
			companyMarkedComplete: boolean
		}
	>(
		await db.execute(sql`
			WITH ${companySelection}
			SELECT
				tc.id AS "companyId",
				(
					tc.id IS NOT NULL
					AND NULLIF(trim(tc.legal_name), '') IS NOT NULL
					AND NULLIF(trim(tc.trade_name), '') IS NOT NULL
					AND NULLIF(trim(tc.tin), '') IS NOT NULL
					AND tc.tin NOT LIKE 'PENDING:%'
					AND tc.tin NOT LIKE 'TMP-%'
					AND NULLIF(trim(tc.branch_code), '') IS NOT NULL
					AND tc.tin_issuance_date IS NOT NULL
					AND tc.registering_office IN ('head_office', 'branch')
					AND NULLIF(trim(tc.business_address), '') IS NOT NULL
					AND NULLIF(trim(tc.zip_code), '') IS NOT NULL
					AND NULLIF(trim(tc.registered_email), '') IS NOT NULL
					AND NULLIF(trim(tc.registered_phone), '') IS NOT NULL
					AND tc.business_tax_regime IN ('vat', 'non_vat')
					AND tc.vat_taxpayer_classification IN ('micro', 'small', 'medium', 'large')
					AND tc.tax_relief IN ('yes', 'no')
					AND (tc.tax_relief = 'no' OR NULLIF(trim(COALESCE(tc.tax_relief_details, '')), '') IS NOT NULL)
					AND EXISTS (
						SELECT 1 FROM system_provider_profile provider
						WHERE provider.id = 'quanby'
							AND NULLIF(trim(provider.software_name), '') IS NOT NULL
							AND NULLIF(trim(provider.software_version), '') IS NOT NULL
					)
					AND tc.issuing_scope IS NOT NULL
					AND tc.invoice_strategy IS NOT NULL
				) AS "companyProfile",
				EXISTS (
					SELECT 1
					FROM "chart_of_accounts" coa
					WHERE coa.company_id = tc.id
						AND coa.is_active = true
						AND coa.is_posting_account = true
				) AS "chartOfAccounts",
				CASE WHEN tc.business_tax_regime = 'non_vat' THEN
					EXISTS (
						SELECT 1 FROM "tax_configurations" tax
						WHERE tax.company_id = tc.id
							AND tax.is_active = true
							AND tax.tax_type IN ('non_vat', 'vat_exempt', 'out_of_scope')
							AND tax.rate = 0
					)
				WHEN tc.business_tax_regime = 'vat' THEN (
					EXISTS (
						SELECT 1 FROM "tax_configurations" tax
						WHERE tax.company_id = tc.id
							AND tax.is_active = true
							AND tax.tax_type = 'vatable'
					)
					AND EXISTS (
						SELECT 1 FROM "tax_configurations" tax
						WHERE tax.company_id = tc.id
							AND tax.is_active = true
							AND tax.tax_type IN ('vat_exempt', 'zero_rated', 'non_vat', 'out_of_scope')
					)
				) ELSE false END AS "taxConfiguration",
				EXISTS (
					SELECT 1 FROM "document_series" ds
					WHERE ds.company_id = tc.id
						AND ds.is_active = true
						AND ds.status = 'active'
						AND ds.is_primary = true
						AND ds.next_no <= ds.end_no
				) AS "documentSeries",
				EXISTS (
					SELECT 1
					FROM "gl_journal_entries" je
					JOIN "gl_journal_entry_lines" line ON line.entry_id = je.id
					LEFT JOIN "users" opening_actor ON opening_actor.id = je.created_by_id
				WHERE je.description = 'Opening trial balance'
					AND je.status = 'Posted'
					AND (je.company_id = tc.id OR (je.company_id IS NULL AND opening_actor.company_id = tc.id))
					GROUP BY je.id
					HAVING
						ABS(
							COALESCE(SUM(line.debit_amount::numeric), 0)
							- COALESCE(SUM(line.credit_amount::numeric), 0)
						) < 0.01
						AND COALESCE(SUM(line.debit_amount::numeric), 0) > 0
				) AS "openingTrialBalance",
				EXISTS (
					SELECT 1 FROM "products_services" ps
					WHERE ps.company_id = tc.id
						AND LOWER(ps.status::text) = 'active'
				) AS "productsServices",
				EXISTS (
					SELECT 1 FROM "customers" cust
					WHERE cust.company_id = tc.id
						AND cust.is_active = true
				) AS "customers",
				(EXISTS (
					SELECT 1 FROM "users" u
					WHERE u.company_id = tc.id
						AND u."isAdmin" = true
						AND u.is_suspended = false
				) OR EXISTS (
					SELECT 1 FROM company_workspace_memberships membership
					JOIN users member ON member.id = membership.user_id
					JOIN companies firm ON firm.id = member.company_id
					WHERE membership.company_id = tc.id AND membership.role = 'administrator'
						AND firm.id = tc.managing_firm_company_id AND firm.workspace_type = 'accounting_firm'
						AND firm.workspace_status = 'active' AND NOT member.is_suspended AND member.locked_at IS NULL
				)) AS "usersRoles",
				(tc.setup_completed_at IS NOT NULL) AS "companyMarkedComplete",
				EXISTS (
					SELECT 1
					FROM "setup_checklist" checklist
					WHERE checklist.company_id = tc.id
						AND checklist.status = 'complete'
				) AS "checklistComplete"
			FROM target_company tc
		`)
	)[0]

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

	return {
		companyId: row.companyId,
		isComplete:
			INVOICE_SETUP_REQUIREMENTS.every(requirement => requirements[requirement]) ||
			Boolean(row.companyMarkedComplete) ||
			Boolean(row.checklistComplete),
		requirements,
	}
}
