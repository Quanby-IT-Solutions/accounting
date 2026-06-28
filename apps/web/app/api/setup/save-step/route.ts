import { NextResponse, type NextRequest } from "next/server"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { loadSetupCompletionState } from "@/core/lib/setup-completion"
import { getSession } from "@/services/better-auth/auth-server"

type SetupStep = "company" | "accounts" | "tax"

type SetupDraft = Record<string, unknown>

type SaveSetupStepBody = {
	step?: SetupStep
	draft?: SetupDraft
}

type QueryRow = Record<string, unknown>

const REQUIRED_ACCOUNTS = [
	["1010", "Cash on Hand", "asset", "debit"],
	["1020", "Cash in Bank", "asset", "debit"],
	["1100", "Accounts Receivable", "asset", "debit"],
	["1300", "Inventory", "asset", "debit"],
	["2000", "Accounts Payable", "liability", "credit"],
	["2100", "Output VAT Payable", "liability", "credit"],
	["3100", "Retained Earnings", "equity", "credit"],
	["4000", "Sales Revenue", "income", "credit"],
	["4010", "Service Revenue", "income", "credit"],
	["4020", "Sales Returns", "contra_income", "debit"],
	["4030", "Sales Discounts", "contra_income", "debit"],
	["5000", "Cost of Sales", "expense", "debit"],
] as const

const DEFAULT_TAX_CODES = [
	["VAT12", "VAT 12%", "vatable", "0.1200", true],
	["VATEX", "VAT Exempt", "vat_exempt", "0.0000", false],
	["ZERO", "Zero Rated", "zero_rated", "0.0000", false],
	["NONVAT", "Non-VAT", "non_vat", "0.0000", false],
] as const

const COMPANY_DRAFT_KEYS = [
	"legalName",
	"tradeName",
	"logoUrl",
	"logoAlt",
	"profileAccentColor",
	"tin",
	"branchCode",
	"rdoCode",
	"birCertificateOfRegistrationNo",
	"ptuAccreditationNo",
	"businessStyle",
	"businessAddress",
	"registeredEmail",
	"registeredPhone",
	"softwareName",
	"softwareVersion",
	"complianceNotes",
	"status",
	"issuingScope",
	"invoiceStrategy",
	"dtiPsicDescriptor",
	"defaultGoodsInvoiceTitle",
	"defaultServicesInvoiceTitle",
]

function rowsFromExecuteResult<T extends QueryRow>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	}
	return []
}

function stringValue(draft: SetupDraft, key: string, fallback: string) {
	const value = draft[key]
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback
}

function hasCompanyDraftValues(draft: SetupDraft) {
	return COMPANY_DRAFT_KEYS.some(key => key in draft)
}

function booleanFromYesNo(value: unknown, fallback: boolean) {
	if (typeof value !== "string") return fallback
	return value.trim().toLowerCase() === "yes"
}

function companyStatus(value: unknown) {
	if (typeof value !== "string") return "draft"
	const normalized = value.trim().toLowerCase()
	if (normalized === "active") return "active"
	if (normalized === "inactive" || normalized === "archived") return "inactive"
	return "draft"
}

function issuingScope(value: unknown) {
	const normalized =
		typeof value === "string"
			? value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ")
			: ""
	if (normalized === "goods" || normalized === "goods only") return "goods_only"
	if (normalized === "service" || normalized === "services" || normalized === "services only") {
		return "services_only"
	}
	return "goods_and_services"
}

function invoiceStrategyForScope() {
	return "single_mixed"
}

function invoiceTitleForScope(scope: string) {
	if (scope === "goods_only") return "Sales Invoice"
	if (scope === "services_only") return "Service Invoice"
	return "Invoice"
}

function accountType(value: unknown) {
	const normalized = typeof value === "string" ? value.trim().toLowerCase() : ""
	const type = normalized.replace(/\s+/g, "_").replace(/-/g, "_")
	if (["asset", "liability", "equity", "income", "expense", "contra_income"].includes(type)) {
		return type
	}
	return "income"
}

function normalBalance(value: unknown) {
	const normalized = typeof value === "string" ? value.trim().toLowerCase() : ""
	return normalized === "credit" ? "credit" : "debit"
}

function taxType(value: unknown) {
	const normalized = typeof value === "string" ? value.trim().toLowerCase() : ""
	if (normalized === "vatable") return "vatable"
	if (normalized === "vat exempt" || normalized === "vat_exempt") return "vat_exempt"
	if (normalized === "zero rated" || normalized === "zero_rated") return "zero_rated"
	if (normalized === "non-vat" || normalized === "non vat" || normalized === "non_vat") {
		return "non_vat"
	}
	if (normalized === "out of scope" || normalized === "out_of_scope") return "out_of_scope"
	return "vatable"
}

function taxRate(value: unknown) {
	const parsed = Number(String(value ?? "").trim())
	if (!Number.isFinite(parsed) || parsed < 0) return "0.0000"
	return (parsed > 1 ? parsed / 100 : parsed).toFixed(4)
}

function dateValue(value: unknown) {
	if (typeof value !== "string" || value.trim().length === 0) return new Date()
	const parsed = new Date(value)
	return Number.isNaN(parsed.getTime()) ? new Date() : parsed
}

async function getUserCompanyId(db: ReturnType<typeof createDBClient>, userId: string) {
	const user = rowsFromExecuteResult<{ companyId: string | null }>(
		await db.execute(sql`
			SELECT "company_id" AS "companyId"
			FROM "users"
			WHERE "id" = ${userId}
			LIMIT 1
		`)
	)[0]

	return user?.companyId ?? null
}

async function ensureCompanyForUser(
	db: ReturnType<typeof createDBClient>,
	userId: string,
	draft: SetupDraft = {}
) {
	const now = new Date()
	const existingCompanyId = await getUserCompanyId(db, userId)
	const shouldUpdateCompany = hasCompanyDraftValues(draft)

	if (existingCompanyId && !shouldUpdateCompany) {
		return existingCompanyId
	}

	const normalizedScope = issuingScope(draft.issuingScope)
	const defaultInvoiceTitle = invoiceTitleForScope(normalizedScope)
	const company = {
		legalName: stringValue(draft, "legalName", "Quanby Demo Retail Corporation"),
		tradeName: stringValue(draft, "tradeName", "Quanby Demo Store"),
		logoUrl: stringValue(draft, "logoUrl", "/quanby.png"),
		logoAlt: stringValue(draft, "logoAlt", "Quanby Demo Store logo"),
		profileAccentColor: stringValue(draft, "profileAccentColor", "#0b5fff"),
		tin: stringValue(draft, "tin", "009-761-445-000"),
		branchCode: stringValue(draft, "branchCode", "00000"),
		rdoCode: stringValue(draft, "rdoCode", "043"),
		birCertificateOfRegistrationNo: stringValue(
			draft,
			"birCertificateOfRegistrationNo",
			"BIR-2303-QBY-2026"
		),
		ptuAccreditationNo: stringValue(draft, "ptuAccreditationNo", "PTU-2026-QBY-0001"),
		businessStyle: stringValue(draft, "businessStyle", ""),
		businessAddress: stringValue(
			draft,
			"businessAddress",
			"Unit 1201 Ortigas Center, Pasig City, Metro Manila"
		),
		registeredEmail: stringValue(draft, "registeredEmail", "admin@quanby.com"),
		registeredPhone: stringValue(draft, "registeredPhone", "+63 2 8000 0000"),
		softwareName: stringValue(draft, "softwareName", "Quanby POS + Accounting"),
		softwareVersion: stringValue(draft, "softwareVersion", "1.0.0"),
		complianceNotes: stringValue(draft, "complianceNotes", ""),
		status: companyStatus(draft.status),
		issuingScope: normalizedScope,
		invoiceStrategy: invoiceStrategyForScope(),
		dtiPsicDescriptor: stringValue(draft, "dtiPsicDescriptor", ""),
		defaultGoodsInvoiceTitle: defaultInvoiceTitle,
		defaultServicesInvoiceTitle: defaultInvoiceTitle,
	}

	if (existingCompanyId) {
		await db.execute(sql`
			UPDATE "companies"
			SET
				"legal_name" = ${company.legalName},
				"trade_name" = ${company.tradeName},
				"logo_url" = ${company.logoUrl || null},
				"logo_alt" = ${company.logoAlt || null},
				"profile_accent_color" = ${company.profileAccentColor},
				"tin" = ${company.tin},
				"branch_code" = ${company.branchCode},
				"rdo_code" = ${company.rdoCode},
				"bir_certificate_of_registration_no" = ${company.birCertificateOfRegistrationNo},
				"ptu_accreditation_no" = ${company.ptuAccreditationNo},
				"business_style" = ${company.businessStyle || null},
				"business_address" = ${company.businessAddress},
				"registered_email" = ${company.registeredEmail},
				"registered_phone" = ${company.registeredPhone},
				"software_name" = ${company.softwareName},
				"software_version" = ${company.softwareVersion},
				"compliance_notes" = ${company.complianceNotes || null},
				"status" = ${company.status}::company_status,
				"issuing_scope" = ${company.issuingScope}::issuing_scope,
				"invoice_strategy" = ${company.invoiceStrategy}::invoice_strategy,
				"dti_psic_descriptor" = ${company.dtiPsicDescriptor || null},
				"default_goods_invoice_title" = ${company.defaultGoodsInvoiceTitle || null},
				"default_services_invoice_title" = ${company.defaultServicesInvoiceTitle || null},
				"updated_at" = ${now}
			WHERE "id" = ${existingCompanyId}
		`)
		return existingCompanyId
	}

	const existingByTin = rowsFromExecuteResult<{ id: string }>(
		await db.execute(sql`
			SELECT "id"
			FROM "companies"
			WHERE "tin" = ${company.tin}
			LIMIT 1
		`)
	)[0]

	if (existingByTin?.id) {
		await db.execute(sql`
			UPDATE "companies"
			SET
				"legal_name" = ${company.legalName},
				"trade_name" = ${company.tradeName},
				"logo_url" = ${company.logoUrl || null},
				"logo_alt" = ${company.logoAlt || null},
				"profile_accent_color" = ${company.profileAccentColor},
				"branch_code" = ${company.branchCode},
				"rdo_code" = ${company.rdoCode},
				"bir_certificate_of_registration_no" = ${company.birCertificateOfRegistrationNo},
				"ptu_accreditation_no" = ${company.ptuAccreditationNo},
				"business_style" = ${company.businessStyle || null},
				"business_address" = ${company.businessAddress},
				"registered_email" = ${company.registeredEmail},
				"registered_phone" = ${company.registeredPhone},
				"software_name" = ${company.softwareName},
				"software_version" = ${company.softwareVersion},
				"compliance_notes" = ${company.complianceNotes || null},
				"status" = ${company.status}::company_status,
				"issuing_scope" = ${company.issuingScope}::issuing_scope,
				"invoice_strategy" = ${company.invoiceStrategy}::invoice_strategy,
				"dti_psic_descriptor" = ${company.dtiPsicDescriptor || null},
				"default_goods_invoice_title" = ${company.defaultGoodsInvoiceTitle || null},
				"default_services_invoice_title" = ${company.defaultServicesInvoiceTitle || null},
				"updated_at" = ${now}
			WHERE "id" = ${existingByTin.id}
		`)
		await db.execute(sql`
			UPDATE "users"
			SET "company_id" = ${existingByTin.id}
			WHERE "id" = ${userId}
		`)
		return existingByTin.id
	}

	const inserted = rowsFromExecuteResult<{ id: string }>(
		await db.execute(sql`
			INSERT INTO "companies" (
				"legal_name",
				"trade_name",
				"logo_url",
				"logo_alt",
				"profile_accent_color",
				"tin",
				"branch_code",
				"rdo_code",
				"bir_certificate_of_registration_no",
				"ptu_accreditation_no",
				"business_style",
				"business_address",
				"registered_email",
				"registered_phone",
				"software_name",
				"software_version",
				"compliance_notes",
				"status",
				"issuing_scope",
				"invoice_strategy",
				"dti_psic_descriptor",
				"default_goods_invoice_title",
				"default_services_invoice_title",
				"created_by_id",
				"created_at",
				"updated_at"
			)
			VALUES (
				${company.legalName},
				${company.tradeName},
				${company.logoUrl || null},
				${company.logoAlt || null},
				${company.profileAccentColor},
				${company.tin},
				${company.branchCode},
				${company.rdoCode},
				${company.birCertificateOfRegistrationNo},
				${company.ptuAccreditationNo},
				${company.businessStyle || null},
				${company.businessAddress},
				${company.registeredEmail},
				${company.registeredPhone},
				${company.softwareName},
				${company.softwareVersion},
				${company.complianceNotes || null},
				${company.status}::company_status,
				${company.issuingScope}::issuing_scope,
				${company.invoiceStrategy}::invoice_strategy,
				${company.dtiPsicDescriptor || null},
				${company.defaultGoodsInvoiceTitle || null},
				${company.defaultServicesInvoiceTitle || null},
				${userId},
				${now},
				${now}
			)
			RETURNING "id"
		`)
	)[0]

	if (!inserted?.id) {
		throw new Error("Unable to save company profile.")
	}

	await db.execute(sql`
		UPDATE "users"
		SET "company_id" = ${inserted.id}
		WHERE "id" = ${userId}
	`)

	return inserted.id
}

async function upsertAccount(
	db: ReturnType<typeof createDBClient>,
	companyId: string,
	accountCode: string,
	accountName: string,
	type: string,
	balance: string,
	isPostingAccount = true
) {
	const now = new Date()
	await db.execute(sql`
		INSERT INTO "chart_of_accounts" (
			"company_id",
			"account_code",
			"account_name",
			"account_type",
			"normal_balance",
			"is_posting_account",
			"is_active",
			"created_at",
			"updated_at"
		)
		VALUES (
			${companyId},
			${accountCode},
			${accountName},
			${type}::account_type,
			${balance}::account_normal_balance,
			${isPostingAccount},
			true,
			${now},
			${now}
		)
		ON CONFLICT ("company_id", "account_code")
		DO UPDATE SET
			"account_name" = EXCLUDED."account_name",
			"account_type" = EXCLUDED."account_type",
			"normal_balance" = EXCLUDED."normal_balance",
			"is_posting_account" = EXCLUDED."is_posting_account",
			"is_active" = true,
			"updated_at" = EXCLUDED."updated_at"
	`)
}

async function ensureRequiredAccounts(
	db: ReturnType<typeof createDBClient>,
	companyId: string,
	draft: SetupDraft = {}
) {
	for (const [code, name, type, balance] of REQUIRED_ACCOUNTS) {
		await upsertAccount(db, companyId, code, name, type, balance)
	}

	const draftCode = stringValue(draft, "accountCode", "")
	const draftName = stringValue(draft, "accountName", "")
	if (draftCode && draftName) {
		await upsertAccount(
			db,
			companyId,
			draftCode,
			draftName,
			accountType(draft.accountType),
			normalBalance(draft.normalBalance),
			booleanFromYesNo(draft.isPostingAccount, true)
		)
	}
}

async function getOutputVatAccountId(db: ReturnType<typeof createDBClient>, companyId: string) {
	const account = rowsFromExecuteResult<{ id: number }>(
		await db.execute(sql`
			SELECT "id"
			FROM "chart_of_accounts"
			WHERE "company_id" = ${companyId}
				AND "account_code" = '2100'
			LIMIT 1
		`)
	)[0]

	if (!account?.id) {
		throw new Error("Output VAT account is missing.")
	}

	return account.id
}

async function upsertTaxCode(
	db: ReturnType<typeof createDBClient>,
	companyId: string,
	outputVatAccountId: number,
	code: string,
	name: string,
	type: string,
	rate: string,
	isDefault: boolean,
	effectiveFrom = new Date()
) {
	const now = new Date()
	await db.execute(sql`
		INSERT INTO "tax_configurations" (
			"company_id",
			"code",
			"name",
			"tax_type",
			"rate",
			"output_vat_account_id",
			"is_default",
			"is_active",
			"effective_from",
			"created_at",
			"updated_at"
		)
		VALUES (
			${companyId},
			${code},
			${name},
			${type}::tax_type,
			${rate},
			${outputVatAccountId},
			${isDefault},
			true,
			${effectiveFrom},
			${now},
			${now}
		)
		ON CONFLICT ("company_id", "code")
		DO UPDATE SET
			"name" = EXCLUDED."name",
			"tax_type" = EXCLUDED."tax_type",
			"rate" = EXCLUDED."rate",
			"output_vat_account_id" = EXCLUDED."output_vat_account_id",
			"is_default" = EXCLUDED."is_default",
			"is_active" = true,
			"effective_from" = EXCLUDED."effective_from",
			"updated_at" = EXCLUDED."updated_at"
	`)
}

async function ensureTaxConfigurations(
	db: ReturnType<typeof createDBClient>,
	companyId: string,
	draft: SetupDraft = {}
) {
	await ensureRequiredAccounts(db, companyId)
	const outputVatAccountId = await getOutputVatAccountId(db, companyId)
	const effectiveFrom = dateValue(draft.effectiveFrom)

	for (const [code, name, type, rate, isDefault] of DEFAULT_TAX_CODES) {
		await upsertTaxCode(
			db,
			companyId,
			outputVatAccountId,
			code,
			name,
			type,
			rate,
			isDefault,
			effectiveFrom
		)
	}

	const draftCode = stringValue(draft, "code", "")
	const draftName = stringValue(draft, "name", "")
	if (draftCode && draftName) {
		await upsertTaxCode(
			db,
			companyId,
			outputVatAccountId,
			draftCode,
			draftName,
			taxType(draft.taxType),
			taxRate(draft.rate),
			booleanFromYesNo(draft.isDefault, false),
			effectiveFrom
		)
	}
}

export async function POST(request: NextRequest) {
	const session = await getSession()

	if (!session) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	const body = (await request.json().catch(() => ({}))) as SaveSetupStepBody
	const step = body.step
	const draft = body.draft ?? {}

	if (!step || !["company", "accounts", "tax"].includes(step)) {
		return NextResponse.json({ message: "Invalid setup step." }, { status: 400 })
	}

	try {
		const db = createDBClient()
		const companyId = await ensureCompanyForUser(
			db,
			session.user.id,
			step === "company" ? draft : {}
		)

		if (step === "accounts") {
			await ensureRequiredAccounts(db, companyId, draft)
		}

		if (step === "tax") {
			await ensureTaxConfigurations(db, companyId, draft)
		}

		const state = await loadSetupCompletionState(session.user.id)
		return NextResponse.json({ ok: true, state })
	} catch (error) {
		return NextResponse.json(
			{
				message:
					error instanceof Error ? error.message : "Unable to save setup step. Please try again.",
			},
			{ status: 500 }
		)
	}
}
