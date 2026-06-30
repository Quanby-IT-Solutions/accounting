import { NextResponse, type NextRequest } from "next/server"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { ensureStarterSetupData } from "@/core/lib/setup-starter-data"
import {
	ensureCompleteDemoLink,
	isCompleteDemoEmail,
	isFirstTimeSetupEmail,
	resolveSetupUser,
} from "@/core/lib/setup-users"
import { getSession } from "@/services/better-auth/auth-server"

type SetupStep = "company" | "accounts" | "tax"
type SetupDraft = Record<string, unknown>
type QueryRow = Record<string, unknown>

type SaveSetupStepInput = {
	step?: SetupStep
	draft?: SetupDraft
}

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
] as const

function rows<T extends QueryRow>(result: unknown): T[] {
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

function tempTinForUser(userId: string) {
	const suffix = userId.slice(0, 12).replace(/[^a-zA-Z0-9]/g, "")
	return `TMP-${suffix || "SETUP"}`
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
	return (
		rows<{ companyId: string | null }>(
			await db.execute(sql`
				SELECT "company_id" AS "companyId"
				FROM "users"
				WHERE "id" = ${userId}
				LIMIT 1
			`)
		)[0]?.companyId ?? null
	)
}

async function ensureCompanySetupColumns(db: ReturnType<typeof createDBClient>) {
	await db.execute(sql`
		DO $$
		BEGIN
			IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'issuing_scope') THEN
				CREATE TYPE issuing_scope AS ENUM ('goods_only', 'services_only', 'goods_and_services');
			END IF;

			IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'invoice_strategy') THEN
				CREATE TYPE invoice_strategy AS ENUM ('single_mixed', 'separate_goods_services');
			END IF;
		END $$;
	`)

	await db.execute(sql`
		ALTER TABLE "companies"
			ADD COLUMN IF NOT EXISTS "logo_url" text,
			ADD COLUMN IF NOT EXISTS "logo_alt" text,
			ADD COLUMN IF NOT EXISTS "profile_accent_color" text NOT NULL DEFAULT '#cc0880',
			ADD COLUMN IF NOT EXISTS "ptu_accreditation_no" text NOT NULL DEFAULT '',
			ADD COLUMN IF NOT EXISTS "issuing_scope" issuing_scope NOT NULL DEFAULT 'goods_and_services',
			ADD COLUMN IF NOT EXISTS "invoice_strategy" invoice_strategy NOT NULL DEFAULT 'single_mixed',
			ADD COLUMN IF NOT EXISTS "dti_psic_descriptor" text,
			ADD COLUMN IF NOT EXISTS "default_goods_invoice_title" text,
			ADD COLUMN IF NOT EXISTS "default_services_invoice_title" text
	`)
}

async function ensureCompanyForUser(
	db: ReturnType<typeof createDBClient>,
	userId: string,
	email: string | null | undefined,
	draft: SetupDraft = {}
) {
	const now = new Date()
	const existingCompanyId = await getUserCompanyId(db, userId)
	const shouldUpdateCompany = hasCompanyDraftValues(draft)

	if (existingCompanyId && !shouldUpdateCompany) return existingCompanyId

	const normalizedScope = issuingScope(draft.issuingScope)
	const defaultInvoiceTitle = invoiceTitleForScope(normalizedScope)
	const company = {
		legalName: stringValue(
			draft,
			"legalName",
			isFirstTimeSetupEmail(email) ? "New Company" : "Quanby Solutions Inc."
		),
		tradeName: stringValue(
			draft,
			"tradeName",
			isFirstTimeSetupEmail(email) ? "New Setup" : "QAcctg"
		),
		logoUrl: stringValue(draft, "logoUrl", "/qaccounting.png"),
		logoAlt: stringValue(draft, "logoAlt", "QAcctg logo"),
		profileAccentColor: stringValue(draft, "profileAccentColor", "#cc0880"),
		tin: stringValue(draft, "tin", tempTinForUser(userId)),
		branchCode: stringValue(draft, "branchCode", "00000"),
		rdoCode: stringValue(draft, "rdoCode", "043"),
		birCertificateOfRegistrationNo: stringValue(
			draft,
			"birCertificateOfRegistrationNo",
			"BIR-2303-QACCTG-2026"
		),
		ptuAccreditationNo: stringValue(draft, "ptuAccreditationNo", "PTU-2026-QACCTG-0001"),
		businessStyle: stringValue(draft, "businessStyle", ""),
		businessAddress: stringValue(
			draft,
			"businessAddress",
			"Unit 1201 Ortigas Center, Pasig City, Metro Manila"
		),
		registeredEmail: stringValue(draft, "registeredEmail", "admin@quanbyit.com"),
		registeredPhone: stringValue(draft, "registeredPhone", "+63 2 8000 0000"),
		softwareName: stringValue(draft, "softwareName", "QAcctg POS + Accounting"),
		softwareVersion: stringValue(draft, "softwareVersion", "1.0.0"),
		complianceNotes: stringValue(draft, "complianceNotes", ""),
		status: companyStatus(draft.status),
		issuingScope: normalizedScope,
		invoiceStrategy: "single_mixed",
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

	const existingByTin = rows<{ id: string }>(
		await db.execute(sql`
			SELECT "id"
			FROM "companies"
			WHERE "tin" = ${company.tin}
			LIMIT 1
		`)
	)[0]

	if (existingByTin?.id) {
		const owner = rows<{ id: string }>(
			await db.execute(sql`
				SELECT "id"
				FROM "users"
				WHERE "company_id" = ${existingByTin.id}
					AND "id" <> ${userId}
				LIMIT 1
			`)
		)[0]

		if (owner?.id) {
			if (!isFirstTimeSetupEmail(email)) {
				throw new Error("TIN is already used by another company profile.")
			}
			company.tin = tempTinForUser(userId)
		}

		if (owner?.id) {
			const fallbackByTin = rows<{ id: string }>(
				await db.execute(sql`
					SELECT "id"
					FROM "companies"
					WHERE "tin" = ${company.tin}
					LIMIT 1
				`)
			)[0]

			if (fallbackByTin?.id) {
				await db.execute(sql`
					UPDATE "users"
					SET "company_id" = ${fallbackByTin.id}
					WHERE "id" = ${userId}
				`)
				return fallbackByTin.id
			}

			const insertedFallback = rows<{ id: string }>(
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

			if (!insertedFallback?.id) throw new Error("Unable to save company profile.")

			await db.execute(sql`
				UPDATE "users"
				SET "company_id" = ${insertedFallback.id}
				WHERE "id" = ${userId}
			`)

			return insertedFallback.id
		}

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

	const inserted = rows<{ id: string }>(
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

	if (!inserted?.id) throw new Error("Unable to save company profile.")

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
	const account = rows<{ id: number }>(
		await db.execute(sql`
			SELECT "id"
			FROM "chart_of_accounts"
			WHERE "company_id" = ${companyId}
				AND "account_code" = '2100'
			LIMIT 1
		`)
	)[0]

	if (!account?.id) throw new Error("Output VAT account is missing.")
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

async function markSavedSetupStep(
	db: ReturnType<typeof createDBClient>,
	companyId: string,
	userId: string,
	step: SetupStep
) {
	const now = new Date()
	await db.execute(sql`
		INSERT INTO "setup_checklist" (
			"company_id",
			"company_profile_completed",
			"chart_of_accounts_completed",
			"tax_configuration_completed",
			"products_services_completed",
			"customers_completed",
			"users_roles_completed",
			"status",
			"completed_by_id",
			"created_at",
			"updated_at"
		)
		VALUES (
			${companyId},
			${step === "company"},
			${step === "accounts"},
			${step === "tax"},
			false,
			false,
			false,
			'pending',
			${userId},
			${now},
			${now}
		)
		ON CONFLICT ("company_id")
		DO UPDATE SET
			"company_profile_completed" =
				CASE
					WHEN "setup_checklist"."completed_by_id" = ${userId}
					THEN "setup_checklist"."company_profile_completed" OR ${step === "company"}
					ELSE ${step === "company"}
				END,
			"chart_of_accounts_completed" =
				CASE
					WHEN "setup_checklist"."completed_by_id" = ${userId}
					THEN "setup_checklist"."chart_of_accounts_completed" OR ${step === "accounts"}
					ELSE ${step === "accounts"}
				END,
			"tax_configuration_completed" =
				CASE
					WHEN "setup_checklist"."completed_by_id" = ${userId}
					THEN "setup_checklist"."tax_configuration_completed" OR ${step === "tax"}
					ELSE ${step === "tax"}
				END,
			"products_services_completed" =
				CASE
					WHEN "setup_checklist"."completed_by_id" = ${userId}
					THEN "setup_checklist"."products_services_completed"
					ELSE false
				END,
			"customers_completed" =
				CASE
					WHEN "setup_checklist"."completed_by_id" = ${userId}
					THEN "setup_checklist"."customers_completed"
					ELSE false
				END,
			"users_roles_completed" =
				CASE
					WHEN "setup_checklist"."completed_by_id" = ${userId}
					THEN "setup_checklist"."users_roles_completed"
					ELSE false
				END,
			"completed_by_id" = ${userId},
			"status" = 'pending',
			"updated_at" = ${now}
	`)
}

export async function POST(request: NextRequest) {
	const session = await getSession()
	if (!session?.user?.id) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	const input = (await request.json().catch(() => null)) as SaveSetupStepInput | null
	const step = input?.step
	const draft = input?.draft ?? {}

	if (!step || !["company", "accounts", "tax"].includes(step)) {
		return NextResponse.json({ message: "Invalid setup step." }, { status: 400 })
	}

	try {
		const db = createDBClient()
		await ensureCompanySetupColumns(db)

		const completeDemoUser = await ensureCompleteDemoLink(db, {
			id: session.user.id,
			email: session.user.email,
		})

		if (isCompleteDemoEmail(completeDemoUser.email)) {
			return NextResponse.json({
				ok: true,
				companyId: completeDemoUser.companyId,
				step,
				redirectTo: "/dashboard",
			})
		}

		const setupUser = await resolveSetupUser(db, {
			id: session.user.id,
			email: session.user.email,
		})
		const companyId = await ensureCompanyForUser(
			db,
			setupUser.id,
			setupUser.email,
			step === "company" ? draft : {}
		)

		if (step === "accounts") {
			await ensureRequiredAccounts(db, companyId, draft)
		}

		if (step === "tax") {
			await ensureTaxConfigurations(db, companyId, draft)
			await ensureStarterSetupData(db, companyId)
		}

		await markSavedSetupStep(db, companyId, setupUser.id, step)

		return NextResponse.json({ ok: true, companyId, step })
	} catch (error) {
		console.error("[setup/save-step] Failed to save setup step.", error)
		return NextResponse.json(
			{
				message:
					"Unable to save setup step. Please check the deployed server logs for [setup/save-step].",
			},
			{ status: 500 }
		)
	}
}
