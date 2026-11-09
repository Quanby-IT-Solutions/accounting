import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { workspaceCompanySql } from "@/common/security/workspace-sql"

import type { DataSession } from "./types"

type RawRow = Record<string, unknown>

function rowsFromResult(result: unknown): RawRow[] {
	if (Array.isArray(result)) return result as RawRow[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: RawRow[] }).rows ?? []) as RawRow[]
	}
	return []
}

async function queryAllSteps(userId: string) {
	const db = createDBClient()

	const result = await db.execute(sql`
		WITH target AS (
			SELECT ${workspaceCompanySql(userId)} AS company_id
			FROM users
			WHERE id = ${userId}
			LIMIT 1
		)
		SELECT
			t.company_id,
			-- 1. Company Profile: required identity fields all non-empty
			(
				c.id IS NOT NULL
				AND NULLIF(trim(c.legal_name), '')                         IS NOT NULL
				AND NULLIF(trim(c.trade_name), '')                         IS NOT NULL
				AND NULLIF(trim(c.tin), '')                                IS NOT NULL
				AND c.tin NOT LIKE 'PENDING:%'
					AND c.tin NOT LIKE 'TMP-%'
				AND NULLIF(trim(c.branch_code), '')                        IS NOT NULL
				AND c.tin_issuance_date IS NOT NULL
				AND c.registering_office IN ('head_office', 'branch')
				AND NULLIF(trim(c.business_address), '')                   IS NOT NULL
				AND NULLIF(trim(c.zip_code), '')                           IS NOT NULL
				AND NULLIF(trim(c.registered_email), '')                   IS NOT NULL
				AND NULLIF(trim(c.registered_phone), '')                   IS NOT NULL
				AND c.business_tax_regime IN ('vat', 'non_vat')
				AND c.vat_taxpayer_classification IN ('micro', 'small', 'medium', 'large')
				AND c.tax_relief IN ('yes', 'no')
				AND (c.tax_relief = 'no' OR NULLIF(trim(COALESCE(c.tax_relief_details, '')), '') IS NOT NULL)
				AND EXISTS (
					SELECT 1 FROM system_provider_profile provider
					WHERE provider.id = 'quanby'
						AND NULLIF(trim(provider.software_name), '') IS NOT NULL
						AND NULLIF(trim(provider.software_version), '') IS NOT NULL
				)
				AND c.issuing_scope IS NOT NULL
				AND c.invoice_strategy IS NOT NULL
				AND (
					(c.issuing_scope = 'goods_only' AND c.default_goods_invoice_title = 'Sales Invoice')
					OR (
						c.issuing_scope = 'services_only'
						AND c.default_services_invoice_title = 'Service Invoice'
					)
					OR (
						c.issuing_scope = 'goods_and_services'
						AND c.default_goods_invoice_title = 'Sales Invoice'
						AND c.default_services_invoice_title = 'Service Invoice'
					)
				)
			) AS company_profile,
			-- 2. Chart of Accounts: common accounts plus output VAT only for VAT sellers
			EXISTS (
				SELECT 1 FROM chart_of_accounts coa
				WHERE coa.company_id = t.company_id
				  AND c.business_tax_regime IN ('vat', 'non_vat')
				  AND coa.is_active = true
				  AND (coa.account_code IN (
				    '1010','1020','1100','1300',
				    '2000',
				    '3100',
				    '4000','4010','4020','4030','5000'
				  ) OR (c.business_tax_regime = 'vat' AND coa.account_code = '2100'))
				GROUP BY coa.company_id
				HAVING COUNT(DISTINCT coa.account_code) >=
				  CASE WHEN c.business_tax_regime = 'vat' THEN 12 ELSE 11 END
			) AS chart_of_accounts,
			-- 3. Tax Configuration: invoice treatments for the company's registration
			CASE WHEN c.business_tax_regime = 'non_vat' THEN
				EXISTS (
					SELECT 1 FROM tax_configurations tc_nonvat
					WHERE tc_nonvat.company_id = t.company_id
					  AND tc_nonvat.is_active = true
					  AND tc_nonvat.tax_type IN ('non_vat', 'vat_exempt', 'out_of_scope')
					  AND tc_nonvat.rate = 0
				)
			WHEN c.business_tax_regime = 'vat' THEN (
				EXISTS (
					SELECT 1 FROM tax_configurations tc_vat
					WHERE tc_vat.company_id = t.company_id
					  AND tc_vat.is_active = true
					  AND tc_vat.tax_type = 'vatable'
					  AND tc_vat.output_vat_account_id IS NOT NULL
				)
				AND EXISTS (
					SELECT 1 FROM tax_configurations tc_other
					WHERE tc_other.company_id = t.company_id
					  AND tc_other.is_active = true
					  AND tc_other.tax_type IN ('vat_exempt', 'zero_rated', 'non_vat', 'out_of_scope')
				)
			) ELSE false END AS tax_configuration,
			-- 4. Document Series: company-level primary invoice series
			EXISTS (
				SELECT 1 FROM document_series ds
				WHERE ds.company_id = t.company_id
				  AND ds.is_active = true
				  AND ds.status = 'active'
				  AND ds.is_primary = true
				  AND ds.next_no <= ds.end_no
			) AS document_series,
			-- 5. Opening Trial Balance: posted, balanced opening entry
			EXISTS (
				SELECT 1
				FROM gl_journal_entries je
				JOIN gl_journal_entry_lines line ON line.entry_id = je.id
				LEFT JOIN users opening_actor ON opening_actor.id = je.created_by_id
				WHERE je.description = 'Opening trial balance'
				  AND je.status = 'Posted'
				  AND (
				    je.company_id = t.company_id
				    OR (je.company_id IS NULL AND opening_actor.company_id = t.company_id)
				  )
				GROUP BY je.id
				HAVING
					ABS(
						COALESCE(SUM(line.debit_amount::numeric), 0)
						- COALESCE(SUM(line.credit_amount::numeric), 0)
					) < 0.01
					AND COALESCE(SUM(line.debit_amount::numeric), 0) > 0
			) AS opening_trial_balance,
			-- 6. Products & Services: one active sellable item
			EXISTS (
				SELECT 1 FROM products_services ps
				WHERE ps.company_id = t.company_id
				  AND LOWER(ps.status::text) = 'active'
			) AS products_services,
			-- 7. Customers: one active customer record
			EXISTS (
				SELECT 1 FROM customers cust
				WHERE cust.company_id = t.company_id
				  AND cust.is_active = true
			) AS customers,
			-- 8. Users & Roles: one active company administrator
			(EXISTS (
				SELECT 1 FROM users u
				WHERE u.company_id = t.company_id
				  AND u."isAdmin" = true
				  AND u.is_suspended = false
			) OR EXISTS (
				SELECT 1 FROM company_workspace_memberships membership
				JOIN users member ON member.id = membership.user_id
				JOIN companies firm ON firm.id = member.company_id
				WHERE membership.company_id = t.company_id AND membership.role = 'administrator'
					AND firm.id = c.managing_firm_company_id AND firm.workspace_type = 'accounting_firm'
					AND firm.workspace_status = 'active' AND NOT member.is_suspended AND member.locked_at IS NULL
			)) AS users_roles
		FROM target t
		LEFT JOIN companies c ON c.id = t.company_id
	`)

	return rowsFromResult(result)[0] ?? null
}

export type ChecklistStepId =
	| "company-profile"
	| "chart-of-accounts"
	| "tax-configuration"
	| "document-series"
	| "opening-trial-balance"
	| "products-services"
	| "customers"
	| "users-roles"

export type ChecklistStep = {
	id: ChecklistStepId
	label: string
	description: string
	href: string
	complete: boolean
	isRequired: boolean
}

export type ChecklistResponse = {
	steps: ChecklistStep[]
	isAllComplete: boolean
	requiredComplete: boolean
	nextHref: string | null
}

const STEP_META: Omit<ChecklistStep, "complete">[] = [
	{
		id: "company-profile",
		label: "Company Profile",
		description: "Taxpayer identity, BIR registration, and registered contact details.",
		href: "/accounting/company-profile",
		isRequired: true,
	},
	{
		id: "chart-of-accounts",
		label: "Chart of Accounts",
		description:
			"Required posting accounts for sales, service revenue, AR, inventory, and applicable taxes.",
		href: "/accounting/chart-of-accounts",
		isRequired: true,
	},
	{
		id: "tax-configuration",
		label: "Tax Configuration",
		description:
			"Active sales treatments and tax mappings appropriate to the business registration.",
		href: "/accounting/tax-configuration",
		isRequired: true,
	},
	{
		id: "document-series",
		label: "Invoice Template",
		description: "Saved invoice template and one active company-level primary invoice series.",
		href: "/accounting/receipt-template",
		isRequired: true,
	},
	{
		id: "opening-trial-balance",
		label: "Opening Trial Balance",
		description: "Beginning debit and credit balances are entered and balanced.",
		href: "/accounting/opening-trial-balance",
		isRequired: true,
	},
	{
		id: "products-services",
		label: "Products & Services",
		description: "One active sellable item with account and tax configuration mappings.",
		href: "/accounting/products-services",
		isRequired: true,
	},
	{
		id: "customers",
		label: "Customers",
		description: "At least one active customer (walk-in customer counts).",
		href: "/accounting/customers",
		isRequired: true,
	},
	{
		id: "users-roles",
		label: "Users & Roles",
		description: "One active, non-suspended Super Administrator linked to this company.",
		href: "/accounting/users-roles",
		isRequired: true,
	},
]

const STEP_DB_KEYS: Record<ChecklistStepId, string> = {
	"company-profile": "company_profile",
	"chart-of-accounts": "chart_of_accounts",
	"tax-configuration": "tax_configuration",
	"document-series": "document_series",
	"opening-trial-balance": "opening_trial_balance",
	"products-services": "products_services",
	"customers": "customers",
	"users-roles": "users_roles",
}

export async function GET(session: DataSession): Promise<Response> {
	if (!session) {
		return Response.json({ message: "Authentication required." }, { status: 401 })
	}

	try {
		const row = await queryAllSteps(session.user.id)

		const steps: ChecklistStep[] = STEP_META.map(meta => ({
			...meta,
			complete: row ? Boolean(row[STEP_DB_KEYS[meta.id]]) : false,
		}))

		const isAllComplete = steps.every(s => s.complete)
		const requiredComplete = steps.filter(s => s.isRequired).every(s => s.complete)
		const nextIncomplete = steps.find(s => !s.complete)
		const nextHref = nextIncomplete?.href ?? null

		const response: ChecklistResponse = {
			steps,
			isAllComplete,
			requiredComplete,
			nextHref,
		}

		return Response.json(response)
	} catch (error) {
		console.error("[setup/checklist]", error)
		return Response.json({ message: "Failed to load setup status." }, { status: 500 })
	}
}
