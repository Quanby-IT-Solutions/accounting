import { NextResponse } from "next/server"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { getSession } from "@/services/better-auth/auth-server"

export const dynamic = "force-dynamic"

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
			SELECT COALESCE(
				(SELECT company_id FROM users WHERE id = ${userId} LIMIT 1),
				(SELECT id FROM companies ORDER BY created_at ASC LIMIT 1)
			) AS company_id
		)
		SELECT
			t.company_id,
			-- 1. Company Profile: required identity fields all non-empty
			(
				c.id IS NOT NULL
				AND NULLIF(trim(c.legal_name), '')                         IS NOT NULL
				AND NULLIF(trim(c.trade_name), '')                         IS NOT NULL
				AND NULLIF(trim(c.tin), '')                                IS NOT NULL
				AND NULLIF(trim(c.branch_code), '')                        IS NOT NULL
				AND NULLIF(trim(c.rdo_code), '')                           IS NOT NULL
				AND NULLIF(trim(c.bir_certificate_of_registration_no), '') IS NOT NULL
				AND NULLIF(trim(c.ptu_accreditation_no), '')               IS NOT NULL
				AND NULLIF(trim(c.business_address), '')                   IS NOT NULL
				AND NULLIF(trim(c.registered_email), '')                   IS NOT NULL
				AND NULLIF(trim(c.registered_phone), '')                   IS NOT NULL
				AND NULLIF(trim(c.software_name), '')                      IS NOT NULL
				AND NULLIF(trim(c.software_version), '')                   IS NOT NULL
				AND c.issuing_scope IS NOT NULL
				AND c.invoice_strategy IS NOT NULL
				AND NULLIF(trim(c.dti_psic_descriptor), '')                IS NOT NULL
			) AS company_profile,
			-- 2. Chart of Accounts: all 11 required posting accounts present
			EXISTS (
				SELECT 1 FROM chart_of_accounts coa
				WHERE coa.company_id = t.company_id
				  AND coa.is_active = true
				  AND coa.account_code IN (
				    '1010','1020','1100','1300',
				    '2000','2100',
				    '3100',
				    '4000','4020','4030','5000'
				  )
				GROUP BY coa.company_id
				HAVING COUNT(DISTINCT coa.account_code) >= 11
			) AS chart_of_accounts,
			-- 3. Tax Configuration: active VAT + at least one non-VAT type
			(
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
			) AS tax_configuration,
			-- 4. Branch Setup: one active head office branch
			EXISTS (
				SELECT 1 FROM branches b
				WHERE b.company_id = t.company_id
				  AND b.is_head_office = true
				  AND b.is_active = true
			) AS branch_setup,
			-- 5. POS Terminals: one active terminal with a non-exhausted primary invoice series
			(
				EXISTS (
					SELECT 1 FROM pos_terminals pt
					JOIN branches bpt ON pt.branch_id = bpt.id
					WHERE bpt.company_id = t.company_id
					  AND pt.is_active = true
				)
				AND EXISTS (
					SELECT 1 FROM document_series ds
					JOIN pos_terminals pt2 ON ds.terminal_id = pt2.id
					JOIN branches b2 ON pt2.branch_id = b2.id
					WHERE b2.company_id = t.company_id
					  AND ds.is_active = true
					  AND ds.status = 'active'
					  AND ds.is_primary = true
					  AND ds.next_no <= ds.end_no
				)
			) AS pos_terminals,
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
			-- 8. Users & Roles: one non-suspended super administrator for this company
			EXISTS (
				SELECT 1 FROM users u
				WHERE u.company_id = t.company_id
				  AND u.role = 'super_administrator'
				  AND u.is_suspended = false
			) AS users_roles
		FROM target t
		LEFT JOIN companies c ON c.id = t.company_id
	`)

	return rowsFromResult(result)[0] ?? null
}

export type ChecklistStepId =
	| "company-profile"
	| "chart-of-accounts"
	| "tax-configuration"
	| "branch-setup"
	| "pos-terminals"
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
		description: "All 9 required posting accounts for sales, AR, VAT, and inventory.",
		href: "/accounting/chart-of-accounts",
		isRequired: true,
	},
	{
		id: "tax-configuration",
		label: "Tax Configuration",
		description: "Active VAT 12% and at least one non-VAT or exempt mapping.",
		href: "/accounting/tax-configuration",
		isRequired: true,
	},
	{
		id: "branch-setup",
		label: "Branch Setup",
		description: "One active head office branch with permit-to-use compliance data.",
		href: "/accounting/branch-setup",
		isRequired: true,
	},
	{
		id: "pos-terminals",
		label: "POS Terminals",
		description: "One active terminal with a non-exhausted primary invoice series.",
		href: "/accounting/pos-terminals",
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
	"branch-setup": "branch_setup",
	"pos-terminals": "pos_terminals",
	"products-services": "products_services",
	customers: "customers",
	"users-roles": "users_roles",
}

export async function GET() {
	const session = await getSession()

	if (!session) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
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

		return NextResponse.json(response)
	} catch (error) {
		console.error("[setup/checklist]", error)
		return NextResponse.json({ message: "Failed to load setup status." }, { status: 500 })
	}
}
