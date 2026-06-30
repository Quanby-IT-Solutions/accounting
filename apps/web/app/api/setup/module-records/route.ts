import { NextResponse, type NextRequest } from "next/server"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { getSession } from "@/services/better-auth/auth-server"

type QueryRow = Record<string, unknown>

function rows<T extends QueryRow>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	}
	return []
}

async function getCompanyId(db: ReturnType<typeof createDBClient>, userId: string) {
	return (
		rows<{ id: string }>(
			await db.execute(sql`
				SELECT company_id AS id
				FROM users
				WHERE id = ${userId}
				LIMIT 1
			`)
		)[0]?.id ?? null
	)
}

function statusLabel(status: unknown, isActive?: unknown) {
	const value = String(status ?? "").toLowerCase()
	if (value === "active") return "Active"
	if (value === "for_review") return "For Review"
	if (value === "archived" || value === "inactive") return "Archived"
	if (value === "draft") return "Draft"
	return isActive === false ? "Archived" : "Active"
}

function normalBalanceLabel(value: unknown) {
	const normalized = String(value ?? "").toLowerCase()
	return normalized === "credit" ? "Credit" : "Debit"
}

function accountTypeLabel(value: unknown) {
	return String(value ?? "")
		.split("_")
		.map(part => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ")
}

function taxTypeLabel(value: unknown) {
	const normalized = String(value ?? "").toLowerCase()
	if (normalized === "vatable") return "VATable"
	if (normalized === "vat_exempt") return "VAT Exempt"
	if (normalized === "zero_rated") return "Zero Rated"
	if (normalized === "non_vat") return "Non-VAT"
	if (normalized === "out_of_scope") return "Out of Scope"
	return String(value ?? "")
}

export async function GET(request: NextRequest) {
	const session = await getSession()
	if (!session?.user?.id) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	const moduleKey = request.nextUrl.searchParams.get("module")
	const db = createDBClient()

	try {
		const companyId = await getCompanyId(db, session.user.id)
		if (!companyId) return NextResponse.json({ records: [] })

		if (moduleKey === "company-profile") {
			const records = rows<{
				id: string
				legalName: string
				tradeName: string
				logoUrl: string | null
				logoAlt: string | null
				profileAccentColor: string | null
				tin: string
				branchCode: string
				rdoCode: string
				birCertificateOfRegistrationNo: string
				ptuAccreditationNo: string
				businessStyle: string | null
				businessAddress: string
				registeredEmail: string
				registeredPhone: string
				softwareName: string
				softwareVersion: string
				complianceNotes: string | null
				issuingScope: string
				invoiceStrategy: string
				dtiPsicDescriptor: string | null
				defaultGoodsInvoiceTitle: string | null
				defaultServicesInvoiceTitle: string | null
				status: string
			}>(
				await db.execute(sql`
					SELECT
						id,
						legal_name AS "legalName",
						trade_name AS "tradeName",
						logo_url AS "logoUrl",
						logo_alt AS "logoAlt",
						profile_accent_color AS "profileAccentColor",
						tin,
						branch_code AS "branchCode",
						rdo_code AS "rdoCode",
						bir_certificate_of_registration_no AS "birCertificateOfRegistrationNo",
						ptu_accreditation_no AS "ptuAccreditationNo",
						business_style AS "businessStyle",
						business_address AS "businessAddress",
						registered_email AS "registeredEmail",
						registered_phone AS "registeredPhone",
						software_name AS "softwareName",
						software_version AS "softwareVersion",
						compliance_notes AS "complianceNotes",
						issuing_scope AS "issuingScope",
						invoice_strategy AS "invoiceStrategy",
						dti_psic_descriptor AS "dtiPsicDescriptor",
						default_goods_invoice_title AS "defaultGoodsInvoiceTitle",
						default_services_invoice_title AS "defaultServicesInvoiceTitle",
						status::text
					FROM companies
					WHERE id = ${companyId}
					LIMIT 1
				`)
			).map((row, index) => ({
				...row,
				id: row.id,
				referenceNo: `CP-2026-${String(index + 1).padStart(4, "0")}`,
				status: statusLabel(row.status),
				issuingScope: accountTypeLabel(row.issuingScope),
			}))

			return NextResponse.json({ records })
		}

		if (moduleKey === "chart-of-accounts") {
			const records = rows<{
				id: number
				accountCode: string
				accountName: string
				accountType: string
				normalBalance: string
				isPostingAccount: boolean
				isSystemRequired: boolean
				postingUse: string
				taxMapping: string
				requiredUse: string
				accountNotes: string | null
				isActive: boolean
			}>(
				await db.execute(sql`
					SELECT
						id,
						account_code AS "accountCode",
						account_name AS "accountName",
						account_type::text AS "accountType",
						normal_balance::text AS "normalBalance",
						is_posting_account AS "isPostingAccount",
						is_system_required AS "isSystemRequired",
						CASE account_code
							WHEN '1010' THEN 'Cash sale debit and cashier accountability'
							WHEN '1020' THEN 'Bank deposits, card settlements, and treasury'
							WHEN '1100' THEN 'Credit sales and collections'
							WHEN '1300' THEN 'Inventory item purchases and returns'
							WHEN '2000' THEN 'Supplier invoices and payments'
							WHEN '2100' THEN 'Output VAT credit and reversal'
							WHEN '3100' THEN 'Closing entry and equity balance'
							WHEN '4000' THEN 'Product sales revenue'
							WHEN '4010' THEN 'Service sales revenue'
							WHEN '4020' THEN 'Refunds and returns'
							WHEN '4030' THEN 'Statutory and promotional discounts'
							WHEN '5000' THEN 'COGS posting for inventory items'
							ELSE ''
						END AS "postingUse",
						CASE account_code
							WHEN '2100' THEN 'VAT12'
							WHEN '4000' THEN 'VATable and non-VAT sales'
							WHEN '4010' THEN 'VATable and non-VAT sales'
							WHEN '4020' THEN 'VAT reversal'
							WHEN '4030' THEN 'Discount VAT impact'
							ELSE 'None'
						END AS "taxMapping",
						CASE account_code
							WHEN '1010' THEN 'Cash sales'
							WHEN '1020' THEN 'Bank and treasury'
							WHEN '1100' THEN 'AR control'
							WHEN '1300' THEN 'Inventory control'
							WHEN '2000' THEN 'AP control'
							WHEN '2100' THEN 'Output VAT'
							WHEN '3100' THEN 'Equity close'
							WHEN '4000' THEN 'Sales revenue'
							WHEN '4010' THEN 'Service revenue'
							WHEN '4020' THEN 'Returns'
							WHEN '4030' THEN 'Discounts'
							WHEN '5000' THEN 'COGS'
							ELSE ''
						END AS "requiredUse",
						account_notes AS "accountNotes",
						is_active AS "isActive"
					FROM chart_of_accounts
					WHERE company_id = ${companyId}
					ORDER BY account_code ASC
				`)
			).map((row, index) => ({
				...row,
				id: String(row.id),
				referenceNo: `COA-2026-${String(index + 1).padStart(4, "0")}`,
				status: statusLabel(null, row.isActive),
				accountType: accountTypeLabel(row.accountType),
				normalBalance: normalBalanceLabel(row.normalBalance),
				isPostingAccount: row.isPostingAccount ? "Yes" : "No",
				isSystemRequired: row.isSystemRequired ? "Yes" : "No",
				postingUse: row.postingUse,
				taxMapping: row.taxMapping,
				requiredUse: row.requiredUse,
				accountNotes: row.accountNotes ?? "",
			}))

			return NextResponse.json({ records })
		}

		if (moduleKey === "tax-configuration") {
			const records = rows<{
				id: number
				code: string
				name: string
				taxType: string
				rate: string
				outputVatAccount: string | null
				effectiveFrom: Date | string
				effectiveTo: Date | string | null
				isDefault: boolean
				discountVatRule: string | null
				taxNotes: string | null
				isActive: boolean
			}>(
				await db.execute(sql`
					SELECT
						t.id,
						t.code,
						t.name,
						t.tax_type::text AS "taxType",
						t.rate,
						CONCAT(coa.account_code, ' - ', coa.account_name) AS "outputVatAccount",
						t.effective_from AS "effectiveFrom",
						t.effective_to AS "effectiveTo",
						t.is_default AS "isDefault",
						t.discount_vat_rule AS "discountVatRule",
						t.tax_notes AS "taxNotes",
						t.is_active AS "isActive"
					FROM tax_configurations t
					LEFT JOIN chart_of_accounts coa ON coa.id = t.output_vat_account_id
					WHERE t.company_id = ${companyId}
					ORDER BY t.created_at ASC
				`)
			).map((row, index) => ({
				...row,
				id: String(row.id),
				referenceNo: `TAX-2026-${String(index + 1).padStart(4, "0")}`,
				status: statusLabel(null, row.isActive),
				taxType: taxTypeLabel(row.taxType),
				effectiveFrom: row.effectiveFrom ? new Date(row.effectiveFrom).toISOString().slice(0, 10) : "",
				effectiveTo: row.effectiveTo ? new Date(row.effectiveTo).toISOString().slice(0, 10) : "",
				isDefault: row.isDefault ? "Yes" : "No",
				outputVatAccount: row.outputVatAccount ?? "",
				discountVatRule: row.discountVatRule ?? "",
				taxNotes: row.taxNotes ?? "",
			}))

			return NextResponse.json({ records })
		}

		return NextResponse.json({ message: "Unsupported setup module." }, { status: 400 })
	} catch (error) {
		console.error(`[setup/module-records] Failed to load ${moduleKey ?? "unknown"}.`, error)
		return NextResponse.json({
			records: [],
			message: "Setup records could not be loaded from the database.",
		})
	}
}
