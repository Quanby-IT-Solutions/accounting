import { BadRequestException, ConflictException, Injectable } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

type SetupStep = "company" | "accounts" | "tax"
type SetupDraft = Record<string, unknown>

export type SaveSetupStepInput = {
	step?: SetupStep
	draft?: SetupDraft
}

type QueryRow = Record<string, unknown>

type SetupRequirementKey =
	| "companyProfile"
	| "chartOfAccounts"
	| "taxConfiguration"
	| "documentSeries"
	| "openingTrialBalance"
	| "productsServices"
	| "customers"
	| "usersRoles"

type SetupCompletionState = {
	companyId: string | null
	isComplete: boolean
	requirements: Record<SetupRequirementKey, boolean>
}

const REQUIREMENT_LABELS: Record<SetupRequirementKey, string> = {
	companyProfile: "Company Profile",
	chartOfAccounts: "Chart of Accounts",
	taxConfiguration: "Tax Configuration",
	documentSeries: "Document Series",
	openingTrialBalance: "Opening Trial Balance",
	productsServices: "Products & Services",
	customers: "Customers",
	usersRoles: "Users & Roles",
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

function quotedColumn(column: string) {
	return sql.raw(`"${column}"`)
}

@Injectable()
export class SetupService {
	private readonly db = createDBClient()

	async saveStep(input: SaveSetupStepInput, userId: string) {
		const step = input.step
		const draft = input.draft ?? {}

		if (!step || !["company", "accounts", "tax"].includes(step)) {
			throw new BadRequestException("Invalid setup step.")
		}

		const companyId = await this.ensureCompanyForUser(userId, step === "company" ? draft : {})

		if (step === "accounts") {
			await this.ensureRequiredAccounts(companyId, draft)
		}

		if (step === "tax") {
			await this.ensureTaxConfigurations(companyId, draft)
			await this.ensureStarterSetupData(companyId)
		}

		await this.markSavedSetupStep(companyId, userId, step)

		return { ok: true, companyId, step }
	}

	async complete(userId: string) {
		const state = await this.loadSetupCompletionState(userId)

		if (!state.companyId) {
			throw new ConflictException({
				message: "Create a company profile before finishing setup.",
				missing: this.getMissingRequirements(state),
			})
		}

		let missing = this.getMissingRequirements(state)
		if (
			missing.some(item => ["Document Series", "Products & Services", "Customers"].includes(item))
		) {
			await this.ensureStarterSetupData(state.companyId)
			missing = this.getMissingRequirements(await this.loadSetupCompletionState(userId))
		}

		if (missing.length > 0) {
			throw new ConflictException({
				message: "Finish each required setup step first.",
				missing,
			})
		}

		await this.markSetupComplete(state.companyId, userId)

		const updatedState = await this.loadSetupCompletionState(userId)
		if (!updatedState.isComplete) {
			throw new ConflictException({
				message: "Setup was saved, but the completion check is still failing.",
				missing: this.getMissingRequirements(updatedState),
			})
		}

		return { ok: true, redirectTo: "/dashboard" }
	}

	private getMissingRequirements(state: SetupCompletionState) {
		return Object.entries(state.requirements)
			.filter(([, met]) => !met)
			.map(([key]) => REQUIREMENT_LABELS[key as SetupRequirementKey])
	}

	private async getTableColumns(tableName: string) {
		const result = rowsFromExecuteResult<{ columnName: string }>(
			await this.db.execute(sql`
				SELECT column_name AS "columnName"
				FROM information_schema.columns
				WHERE table_schema = current_schema()
					AND table_name = ${tableName}
			`)
		)

		return new Set(result.map(row => row.columnName))
	}

	private async tableExists(tableName: string) {
		return Boolean(
			rowsFromExecuteResult<{ exists: boolean }>(
				await this.db.execute(sql`
					SELECT EXISTS (
						SELECT 1
						FROM information_schema.tables
						WHERE table_schema = current_schema()
							AND table_name = ${tableName}
					) AS "exists"
				`)
			)[0]?.exists
		)
	}

	private async getUserCompanyId(userId: string) {
		const user = rowsFromExecuteResult<{ companyId: string | null }>(
			await this.db.execute(sql`
				SELECT "company_id" AS "companyId"
				FROM "users"
				WHERE "id" = ${userId}
				LIMIT 1
			`)
		)[0]

		return user?.companyId ?? null
	}

	private async ensureCompanyForUser(userId: string, draft: SetupDraft = {}) {
		const now = new Date()
		const existingCompanyId = await this.getUserCompanyId(userId)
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
			await this.db.execute(sql`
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
			await this.db.execute(sql`
				SELECT "id"
				FROM "companies"
				WHERE "tin" = ${company.tin}
				LIMIT 1
			`)
		)[0]

		if (existingByTin?.id) {
			await this.db.execute(sql`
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
			await this.db.execute(sql`
				UPDATE "users"
				SET "company_id" = ${existingByTin.id}
				WHERE "id" = ${userId}
			`)
			return existingByTin.id
		}

		const inserted = rowsFromExecuteResult<{ id: string }>(
			await this.db.execute(sql`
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

		await this.db.execute(sql`
			UPDATE "users"
			SET "company_id" = ${inserted.id}
			WHERE "id" = ${userId}
		`)

		return inserted.id
	}

	private async upsertAccount(
		companyId: string,
		accountCode: string,
		accountName: string,
		type: string,
		balance: string,
		isPostingAccount = true
	) {
		const now = new Date()
		await this.db.execute(sql`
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

	private async ensureRequiredAccounts(companyId: string, draft: SetupDraft = {}) {
		for (const [code, name, type, balance] of REQUIRED_ACCOUNTS) {
			await this.upsertAccount(companyId, code, name, type, balance)
		}

		const draftCode = stringValue(draft, "accountCode", "")
		const draftName = stringValue(draft, "accountName", "")
		if (draftCode && draftName) {
			await this.upsertAccount(
				companyId,
				draftCode,
				draftName,
				accountType(draft.accountType),
				normalBalance(draft.normalBalance),
				booleanFromYesNo(draft.isPostingAccount, true)
			)
		}
	}

	private async getOutputVatAccountId(companyId: string) {
		const account = rowsFromExecuteResult<{ id: number }>(
			await this.db.execute(sql`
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

	private async upsertTaxCode(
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
		await this.db.execute(sql`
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

	private async ensureTaxConfigurations(companyId: string, draft: SetupDraft = {}) {
		await this.ensureRequiredAccounts(companyId)
		const outputVatAccountId = await this.getOutputVatAccountId(companyId)
		const effectiveFrom = dateValue(draft.effectiveFrom)

		for (const [code, name, type, rate, isDefault] of DEFAULT_TAX_CODES) {
			await this.upsertTaxCode(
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
			await this.upsertTaxCode(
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

	private async markSavedSetupStep(companyId: string, userId: string, step: SetupStep) {
		if (!(await this.tableExists("setup_checklist"))) return

		const now = new Date()
		const columns = await this.getTableColumns("setup_checklist")
		if (!columns.has("company_id")) return

		const existing = rowsFromExecuteResult<{
			id: number
			companyProfileCompleted: boolean
			chartOfAccountsCompleted: boolean
			taxConfigurationCompleted: boolean
			productsServicesCompleted: boolean
			customersCompleted: boolean
			usersRolesCompleted: boolean
			completedById: string | null
		}>(
			await this.db.execute(sql`
				SELECT
					"id",
					${columns.has("company_profile_completed") ? sql`"company_profile_completed"` : sql`false`} AS "companyProfileCompleted",
					${columns.has("chart_of_accounts_completed") ? sql`"chart_of_accounts_completed"` : sql`false`} AS "chartOfAccountsCompleted",
					${columns.has("tax_configuration_completed") ? sql`"tax_configuration_completed"` : sql`false`} AS "taxConfigurationCompleted",
					${columns.has("products_services_completed") ? sql`"products_services_completed"` : sql`false`} AS "productsServicesCompleted",
					${columns.has("customers_completed") ? sql`"customers_completed"` : sql`false`} AS "customersCompleted",
					${columns.has("users_roles_completed") ? sql`"users_roles_completed"` : sql`false`} AS "usersRolesCompleted",
					${columns.has("completed_by_id") ? sql`"completed_by_id"` : sql`NULL`} AS "completedById"
				FROM "setup_checklist"
				WHERE "company_id" = ${companyId}
				LIMIT 1
			`)
		)[0]

		if (existing) {
			const sameUser = existing.completedById === userId
			const values = {
				company_profile_completed: sameUser
					? existing.companyProfileCompleted || step === "company"
					: step === "company",
				chart_of_accounts_completed: sameUser
					? existing.chartOfAccountsCompleted || step === "accounts"
					: step === "accounts",
				tax_configuration_completed: sameUser
					? existing.taxConfigurationCompleted || step === "tax"
					: step === "tax",
				products_services_completed: sameUser ? existing.productsServicesCompleted : false,
				customers_completed: sameUser ? existing.customersCompleted : false,
				users_roles_completed: sameUser ? existing.usersRolesCompleted : false,
				completed_by_id: userId,
				status: "pending",
				updated_at: now,
			} satisfies Record<string, unknown>
			const entries = Object.entries(values).filter(([column]) => columns.has(column))
			if (entries.length === 0) return

			await this.db.execute(sql`
				UPDATE "setup_checklist"
				SET ${sql.join(
					entries.map(([column, value]) => sql`${quotedColumn(column)} = ${value}`),
					sql`, `
				)}
				WHERE "id" = ${existing.id}
			`)
			return
		}

		const values = {
			company_id: companyId,
			company_profile_completed: step === "company",
			chart_of_accounts_completed: step === "accounts",
			tax_configuration_completed: step === "tax",
			products_services_completed: false,
			customers_completed: false,
			users_roles_completed: false,
			status: "pending",
			completed_by_id: userId,
			created_at: now,
			updated_at: now,
		} satisfies Record<string, unknown>
		const entries = Object.entries(values).filter(([column]) => columns.has(column))

		await this.db.execute(sql`
			INSERT INTO "setup_checklist" (
				${sql.join(
					entries.map(([column]) => quotedColumn(column)),
					sql`, `
				)}
			)
			VALUES (
				${sql.join(
					entries.map(([, value]) => sql`${value}`),
					sql`, `
				)}
			)
		`)
	}

	private async ensureStarterSetupData(companyId: string) {
		const now = new Date()

		await this.db.execute(sql`
			INSERT INTO "document_series" (
				"company_id",
				"document_type",
				"document_title",
				"prefix",
				"start_no",
				"next_no",
				"end_no",
				"atp_no",
				"ptu_no",
				"date_issued",
				"is_vat",
				"is_primary",
				"status",
				"is_active",
				"notes",
				"created_at",
				"updated_at"
			)
			VALUES (
				${companyId},
				'invoice'::series_doc_type,
				'Invoice',
				'INV',
				5000001,
				5000001,
				5000500,
				'ATP-QACCTG-2026-0001',
				'PTU-2026-QACCTG-0001',
				'2026-06-01',
				true,
				true,
				'active'::document_series_status,
				true,
				'Starter BIR invoice series for first-login setup.',
				${now},
				${now}
			)
			ON CONFLICT DO NOTHING
		`)

		await this.db.execute(sql`
			INSERT INTO "customers" (
				"company_id",
				"customer_no",
				"type",
				"name",
				"tin",
				"email",
				"phone",
				"address",
				"credit_limit",
				"ar_status",
				"is_protected",
				"notes",
				"is_active",
				"created_at",
				"updated_at"
			)
			VALUES (
				${companyId},
				'QUANBY',
				'company'::customer_type,
				'Quanby Solutions Inc.',
				'009-761-445-000',
				'billing@quanbyit.com',
				'+63 2 8000 0000',
				'Unit 1201 Ortigas Center, Pasig City, Metro Manila',
				'150000.00',
				'good_standing'::customer_ar_status,
				true,
				'Starter customer for first-login sales and receivable setup.',
				true,
				${now},
				${now}
			)
			ON CONFLICT ("company_id", "customer_no")
			DO UPDATE SET
				"type" = EXCLUDED."type",
				"name" = EXCLUDED."name",
				"tin" = EXCLUDED."tin",
				"email" = EXCLUDED."email",
				"phone" = EXCLUDED."phone",
				"address" = EXCLUDED."address",
				"credit_limit" = EXCLUDED."credit_limit",
				"ar_status" = EXCLUDED."ar_status",
				"is_protected" = true,
				"is_active" = true,
				"updated_at" = ${now}
		`)

		const taxConfig = rowsFromExecuteResult<{ id: number }>(
			await this.db.execute(sql`
				SELECT "id"
				FROM "tax_configurations"
				WHERE "company_id" = ${companyId}
					AND "code" = 'VAT12'
					AND "is_active" = true
				LIMIT 1
			`)
		)[0]
		const salesAccount = rowsFromExecuteResult<{ id: number }>(
			await this.db.execute(sql`
				SELECT "id"
				FROM "chart_of_accounts"
				WHERE "company_id" = ${companyId}
					AND "account_code" = '4010'
					AND "is_active" = true
					AND "is_posting_account" = true
				LIMIT 1
			`)
		)[0]

		if (!taxConfig?.id || !salesAccount?.id) return

		await this.db.execute(sql`
			INSERT INTO "products_services" (
				"company_id",
				"sku",
				"barcode",
				"name",
				"description",
				"type",
				"unit",
				"unit_price",
				"cost",
				"tax_config_id",
				"sales_account_id",
				"inventory_account_id",
				"cogs_account_id",
				"discountable",
				"notes",
				"status",
				"created_at",
				"updated_at"
			)
			VALUES (
				${companyId},
				'QACCTG-PLATFORM-FEE',
				'QACCTG-PLATFORM-FEE',
				'QAcctg Platform Fee',
				'Platform access and accounting service fee.',
				'service'::product_type,
				'month',
				'100.00',
				'0.00',
				${taxConfig.id},
				${salesAccount.id},
				null,
				null,
				false,
				'Starter service item for first-login invoice setup.',
				'active'::product_status,
				${now},
				${now}
			)
			ON CONFLICT ("company_id", "sku")
			DO UPDATE SET
				"barcode" = EXCLUDED."barcode",
				"name" = EXCLUDED."name",
				"description" = EXCLUDED."description",
				"type" = EXCLUDED."type",
				"unit" = EXCLUDED."unit",
				"unit_price" = EXCLUDED."unit_price",
				"cost" = EXCLUDED."cost",
				"tax_config_id" = EXCLUDED."tax_config_id",
				"sales_account_id" = EXCLUDED."sales_account_id",
				"inventory_account_id" = null,
				"cogs_account_id" = null,
				"discountable" = false,
				"status" = 'active'::product_status,
				"updated_at" = ${now}
		`)
	}

	private async loadSetupCompletionState(userId: string): Promise<SetupCompletionState> {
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
			await this.db.execute(sql`
				WITH target_company AS (
					SELECT c.*
					FROM "users" u
					JOIN "companies" c ON c.id = u.company_id
					WHERE u.id = ${userId}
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
						AND NULLIF(trim(tc.ptu_accreditation_no), '') IS NOT NULL
						AND NULLIF(trim(tc.business_address), '') IS NOT NULL
						AND NULLIF(trim(tc.registered_email), '') IS NOT NULL
						AND NULLIF(trim(tc.registered_phone), '') IS NOT NULL
						AND NULLIF(trim(tc.software_name), '') IS NOT NULL
						AND NULLIF(trim(tc.software_version), '') IS NOT NULL
						AND tc.issuing_scope IS NOT NULL
						AND tc.invoice_strategy IS NOT NULL
					) AS "companyProfile",
					EXISTS (
						SELECT 1
						FROM "chart_of_accounts" coa
						WHERE coa.company_id = tc.id
							AND coa.is_active = true
							AND coa.account_code IN ('1010','1020','1100','1300','2000','2100','3100','4000','4010','4020','4030','5000')
						GROUP BY coa.company_id
						HAVING COUNT(DISTINCT coa.account_code) >= 12
					) AS "chartOfAccounts",
					(
						EXISTS (
							SELECT 1 FROM "tax_configurations" tax
							WHERE tax.company_id = tc.id
								AND tax.is_active = true
								AND tax.tax_type = 'vatable'
								AND tax.output_vat_account_id IS NOT NULL
						)
						AND EXISTS (
							SELECT 1 FROM "tax_configurations" tax
							WHERE tax.company_id = tc.id
								AND tax.is_active = true
								AND tax.tax_type IN ('vat_exempt', 'zero_rated', 'non_vat', 'out_of_scope')
						)
					) AS "taxConfiguration",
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
						WHERE je.reference_no = 'JE-2026-0000'
							AND je.status = 'Posted'
							AND (
								opening_actor.company_id = tc.id
								OR je.created_by_id IS NULL
							)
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
					EXISTS (
						SELECT 1 FROM "users" u
						WHERE u.company_id = tc.id
							AND u.role = 'super_administrator'
							AND u.is_suspended = false
					) AS "usersRoles",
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
				Object.values(requirements).every(Boolean) ||
				Boolean(row.companyMarkedComplete) ||
				Boolean(row.checklistComplete),
			requirements,
		}
	}

	private async markSetupComplete(companyId: string, userId: string) {
		const now = new Date()

		await this.db.execute(sql`
			UPDATE "companies"
			SET
				"status" = 'active',
				"setup_completed_at" = ${now},
				"setup_completed_by_id" = ${userId},
				"updated_at" = ${now}
			WHERE "id" = ${companyId}
		`)

		if (!(await this.tableExists("setup_checklist"))) return

		const columns = await this.getTableColumns("setup_checklist")
		if (!columns.has("company_id")) return

		const values = {
			company_id: companyId,
			company_profile_completed: true,
			chart_of_accounts_completed: true,
			tax_configuration_completed: true,
			products_services_completed: true,
			customers_completed: true,
			users_roles_completed: true,
			status: "complete",
			completed_at: now,
			completed_by_id: userId,
			created_at: now,
			updated_at: now,
		} satisfies Record<string, unknown>
		const entries = Object.entries(values).filter(([column]) => columns.has(column))
		const updateEntries = entries.filter(
			([column]) => column !== "company_id" && column !== "created_at"
		)

		await this.db.execute(sql`
			INSERT INTO "setup_checklist" (
				${sql.join(
					entries.map(([column]) => quotedColumn(column)),
					sql`, `
				)}
			)
			VALUES (
				${sql.join(
					entries.map(([, value]) => sql`${value}`),
					sql`, `
				)}
			)
			ON CONFLICT ("company_id")
			DO UPDATE SET ${sql.join(
				updateEntries.map(([column, value]) => sql`${quotedColumn(column)} = ${value}`),
				sql`, `
			)}
		`)
	}
}
