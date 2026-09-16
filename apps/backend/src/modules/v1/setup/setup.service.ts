import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { inArray, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { financeChartAccounts } from "@repo/db/schema"

type SetupStep = "company" | "accounts" | "tax"
type SetupDraft = Record<string, unknown>

export type SaveSetupStepInput = {
	step?: SetupStep
	draft?: SetupDraft
}

type OpeningBalanceInput = {
	accountCode?: unknown
	accountName?: unknown
	debit?: unknown
	credit?: unknown
	notes?: unknown
}

export type SaveOpeningBalancesInput = {
	draft?: boolean
	rows?: OpeningBalanceInput[]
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

const OPENING_ENTRY_DATE = new Date("2026-01-01T00:00:00+08:00")

const ACCOUNT_CODE_FALLBACKS: Record<string, string[]> = {
	"1010": ["1010"],
	"1120": ["1120", "1210", "1100"],
	"3010": ["3010", "3000"],
}

const SEEDED_COMPANY_TIN = "009-761-445-000"
const UI_PLACEHOLDER_SETUP_TIN = "TMP-000-001-000"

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
	"zipCode",
	"registeredEmail",
	"registeredPhone",
	"businessTaxRegime",
	"vatTaxpayerClassification",
	"taxRelief",
	"taxReliefDetails",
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

function nullableStringValue(draft: SetupDraft, key: string) {
	const value = draft[key]
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : null
}

function hasCompanyDraftValues(draft: SetupDraft) {
	return COMPANY_DRAFT_KEYS.some(key => key in draft)
}

function booleanFromYesNo(value: unknown, fallback: boolean) {
	if (typeof value !== "string") return fallback
	return value.trim().toLowerCase() === "yes"
}

function yesNoValue(value: unknown, fallback: "yes" | "no") {
	if (typeof value !== "string") return fallback
	return value.trim().toLowerCase() === "yes" ? "yes" : "no"
}

function vatTaxpayerClassification(value: unknown) {
	const normalized = typeof value === "string" ? value.trim().toLowerCase() : ""
	return ["micro", "small", "medium", "large"].includes(normalized) ? normalized : "small"
}

function businessTaxRegime(value: unknown) {
	const normalized = typeof value === "string" ? value.trim().toLowerCase() : ""
	if (normalized === "vat" || normalized === "vat_registered" || normalized === "vat registered") {
		return "vat"
	}
	if (normalized === "non_vat" || normalized === "non-vat" || normalized === "non vat") {
		return "non_vat"
	}
	return "unconfigured"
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

function setupSuffix(value: string) {
	return (
		value
			.replace(/[^a-zA-Z0-9]/g, "")
			.slice(0, 10)
			.toUpperCase() || "SETUP"
	)
}

function generatedTinForUser(userId: string) {
	const numeric = setupSuffix(userId)
		.split("")
		.reduce((total, char) => total + char.charCodeAt(0), 0)
	return `TMP-${String(numeric).padStart(9, "0")}-${setupSuffix(userId).slice(0, 4)}`
}

function generatedOpeningReference(companyId: string) {
	return `JE-SETUP-${setupSuffix(companyId).slice(0, 12)}`
}

function parseMoney(value: unknown) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function normalizeOpeningRows(rows: OpeningBalanceInput[]) {
	return rows
		.map(row => {
			const accountCode = String(row.accountCode ?? "").trim()
			const accountName = String(row.accountName ?? "").trim()
			const debit = parseMoney(row.debit)
			const credit = parseMoney(row.credit)
			const notes = String(row.notes ?? "").trim()

			return { accountCode, accountName, debit, credit, notes }
		})
		.filter(row => row.accountCode && (row.debit > 0 || row.credit > 0))
}

function getAccountCandidates(accountCode: string) {
	return Array.from(new Set([accountCode, ...(ACCOUNT_CODE_FALLBACKS[accountCode] ?? [])]))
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
			const state = await this.loadSetupCompletionState(userId)
			if (state.requirements.chartOfAccounts && state.requirements.taxConfiguration) {
				await this.ensureStarterSetupData(companyId)
			}
		}

		await this.markSavedSetupStep(companyId, userId, step)

		return { ok: true, companyId, step }
	}

	async initializeRecords(moduleKey: string, userId: string) {
		if (!["accounts", "tax"].includes(moduleKey))
			throw new BadRequestException("Invalid setup module.")
		const companyId = await this.getUserCompanyId(userId)
		if (!companyId) throw new BadRequestException("Save Company Profile first.")
		if (moduleKey === "accounts") await this.ensureRequiredAccounts(companyId)
		else await this.ensureTaxConfigurations(companyId)
		await this.markSavedSetupStep(companyId, userId, moduleKey as SetupStep)
		return { ok: true }
	}

	async updateRecord(moduleKey: string, id: number, draft: SetupDraft, userId: string) {
		if (!["accounts", "tax"].includes(moduleKey) || !Number.isSafeInteger(id) || id <= 0)
			throw new BadRequestException("Invalid setup record.")
		const companyId = await this.getUserCompanyId(userId)
		if (!companyId) throw new BadRequestException("Save Company Profile first.")
		const code = stringValue(draft, moduleKey === "accounts" ? "accountCode" : "code", "")
		const name = stringValue(draft, moduleKey === "accounts" ? "accountName" : "name", "")
		if (!code || !name) throw new BadRequestException("Code and name are required.")
		const active = !["Archived", "Inactive"].includes(String(draft.status))
		try {
			let result: unknown
			if (moduleKey === "accounts") {
				result = await this.db.execute(sql`UPDATE chart_of_accounts SET
     account_code = ${code}, account_name = ${name}, account_type = ${accountType(draft.accountType)}::account_type,
     normal_balance = ${normalBalance(draft.normalBalance)}::account_normal_balance,
     is_posting_account = ${booleanFromYesNo(draft.isPostingAccount, true)}, is_system_required = ${booleanFromYesNo(draft.isSystemRequired, false)},
     is_active = ${active}, account_notes = ${nullableStringValue(draft, "accountNotes")}, updated_at = now()
     WHERE id = ${id} AND company_id = ${companyId} RETURNING id`)
			} else {
				const accountCode = stringValue(draft, "outputVatAccount", "2100").split(" - ")[0]
				const [account] = rowsFromExecuteResult<{ id: number }>(
					await this.db.execute(
						sql`SELECT id FROM chart_of_accounts WHERE company_id = ${companyId} AND account_code = ${accountCode} LIMIT 1`
					)
				)
				if (!account) throw new BadRequestException("Choose an Output VAT account in your company.")
				result = await this.db.execute(sql`UPDATE tax_configurations SET
     code = ${code}, name = ${name}, tax_type = ${taxType(draft.taxType)}::tax_type, rate = ${taxRate(draft.rate)},
     output_vat_account_id = ${account.id}, is_default = ${booleanFromYesNo(draft.isDefault, false)}, is_active = ${active},
     effective_from = ${dateValue(draft.effectiveFrom)}, effective_to = ${nullableStringValue(draft, "effectiveTo")}::timestamp,
     discount_vat_rule = ${nullableStringValue(draft, "discountVatRule")}, tax_notes = ${nullableStringValue(draft, "taxNotes")},
     bir_payment_tax_type_code = ${nullableStringValue(draft, "birPaymentTaxTypeCode")}, bir_payment_atc = ${nullableStringValue(draft, "birPaymentAtc")}, updated_at = now()
     WHERE id = ${id} AND company_id = ${companyId} RETURNING id`)
			}
			if (!rowsFromExecuteResult(result).length)
				throw new NotFoundException("Record not found in your company.")
		} catch (error) {
			const pg = error as { code?: string; cause?: { code?: string } }
			if (pg.code === "23505" || pg.cause?.code === "23505")
				throw new ConflictException("This code already exists in your company.")
			throw error
		}
		return { ok: true }
	}

	async deleteRecord(moduleKey: string, id: number, userId: string) {
		if (!["accounts", "tax"].includes(moduleKey) || !Number.isSafeInteger(id) || id <= 0)
			throw new BadRequestException("Invalid setup record.")
		const companyId = await this.getUserCompanyId(userId)
		if (!companyId) throw new BadRequestException("Save Company Profile first.")
		const table = moduleKey === "accounts" ? sql`"chart_of_accounts"` : sql`"tax_configurations"`
		try {
			const deleted = rowsFromExecuteResult(
				await this.db.execute(
					sql`DELETE FROM ${table} WHERE id = ${id} AND company_id = ${companyId} RETURNING id`
				)
			)
			if (!deleted.length) throw new NotFoundException("Record not found in your company.")
		} catch (error) {
			const pg = error as {
				code?: string
				constraint?: string
				cause?: { code?: string; constraint?: string }
			}
			if (pg.code === "23503" || pg.cause?.code === "23503") {
				const constraint = pg.constraint ?? pg.cause?.constraint ?? ""
				throw new ConflictException(
					constraint.includes("products_services")
						? "This record is assigned to a product or service. Change that assignment in Products and Services before deleting it."
						: "This record is used by transactions or other setup records. Remove those references before deleting it."
				)
			}
			throw error
		}
		return { ok: true }
	}

	private async initializeCompanyRecords(
		companyId: string,
		moduleKey: "accounts" | "tax",
		effectiveFrom = new Date()
	) {
		const flag =
			moduleKey === "accounts" ? sql`accounts_initialized_at` : sql`tax_codes_initialized_at`
		await this.db.transaction(async tx => {
			// Lock the company row and mark initialization in the same transaction as the inserts.
			const claimed = rowsFromExecuteResult(
				await tx.execute(sql`
				UPDATE companies SET ${flag} = now() WHERE id = ${companyId} AND ${flag} IS NULL RETURNING id
			`)
			)
			if (!claimed.length) return
			if (moduleKey === "accounts") {
				for (const [code, name, type, balance] of REQUIRED_ACCOUNTS)
					await this.upsertAccount(companyId, code, name, type, balance, true, tx)
			} else {
				const [account] = rowsFromExecuteResult<{ id: number }>(
					await tx.execute(
						sql`SELECT id FROM chart_of_accounts WHERE company_id = ${companyId} AND account_code = '2100' LIMIT 1`
					)
				)
				if (!account)
					throw new BadRequestException(
						"Add account 2100 (Output VAT Payable) before configuring tax codes."
					)
				for (const [code, name, type, rate, isDefault] of DEFAULT_TAX_CODES)
					await this.upsertTaxCode(
						companyId,
						account.id,
						code,
						name,
						type,
						rate,
						isDefault,
						effectiveFrom,
						undefined,
						undefined,
						tx
					)
			}
		})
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
			state.requirements.chartOfAccounts &&
			state.requirements.taxConfiguration &&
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

	async getState(userId: string) {
		return this.loadSetupCompletionState(userId)
	}

	async listModuleRecords(userId: string, moduleKey: string | undefined) {
		const companyId = await this.getUserCompanyId(userId)
		if (!companyId) return { records: [] }

		if (moduleKey === "company-profile") {
			const records = rowsFromExecuteResult<{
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
				zipCode: string
				registeredEmail: string
				registeredPhone: string
				businessTaxRegime: string
				vatTaxpayerClassification: string
				taxRelief: string
				taxReliefDetails: string | null
				softwareName: string
				softwareVersion: string
				posSupplierName: string | null
				posSupplierTin: string | null
				posSupplierAddress: string | null
				posSupplierAccreditationNo: string | null
				posSupplierAccreditationIssuedAt: Date | null
				posSupplierAccreditationValidUntil: Date | null
				complianceNotes: string | null
				issuingScope: string
				invoiceStrategy: string
				dtiPsicDescriptor: string | null
				defaultGoodsInvoiceTitle: string | null
				defaultServicesInvoiceTitle: string | null
				status: string
			}>(
				await this.db.execute(sql`
					SELECT
						"id",
						"legal_name" AS "legalName",
						"trade_name" AS "tradeName",
						"logo_url" AS "logoUrl",
						"logo_alt" AS "logoAlt",
						"profile_accent_color" AS "profileAccentColor",
						"tin",
						"branch_code" AS "branchCode",
						"rdo_code" AS "rdoCode",
						"bir_certificate_of_registration_no" AS "birCertificateOfRegistrationNo",
						"ptu_accreditation_no" AS "ptuAccreditationNo",
						"business_style" AS "businessStyle",
						"business_address" AS "businessAddress",
						"zip_code" AS "zipCode",
						"registered_email" AS "registeredEmail",
						"registered_phone" AS "registeredPhone",
						"business_tax_regime"::text AS "businessTaxRegime",
						"vat_taxpayer_classification" AS "vatTaxpayerClassification",
						"tax_relief" AS "taxRelief",
						"tax_relief_details" AS "taxReliefDetails",
						"software_name" AS "softwareName",
						"software_version" AS "softwareVersion",
						"pos_supplier_name" AS "posSupplierName",
						"pos_supplier_tin" AS "posSupplierTin",
						"pos_supplier_address" AS "posSupplierAddress",
						"pos_supplier_accreditation_no" AS "posSupplierAccreditationNo",
						"pos_supplier_accreditation_issued_at" AS "posSupplierAccreditationIssuedAt",
						"pos_supplier_accreditation_valid_until" AS "posSupplierAccreditationValidUntil",
						"compliance_notes" AS "complianceNotes",
						"issuing_scope" AS "issuingScope",
						"invoice_strategy" AS "invoiceStrategy",
						"dti_psic_descriptor" AS "dtiPsicDescriptor",
						"default_goods_invoice_title" AS "defaultGoodsInvoiceTitle",
						"default_services_invoice_title" AS "defaultServicesInvoiceTitle",
						"status"::text
					FROM "companies"
					WHERE "id" = ${companyId}
					LIMIT 1
				`)
			).map((row, index) => ({
				...row,
				id: row.id,
				referenceNo: `CP-2026-${String(index + 1).padStart(4, "0")}`,
				status: statusLabel(row.status),
				businessTaxRegime:
					row.businessTaxRegime === "vat"
						? "VAT registered"
						: row.businessTaxRegime === "non_vat"
							? "Non-VAT"
							: "Unconfigured",
				issuingScope: accountTypeLabel(row.issuingScope),
			}))

			return { records }
		}

		if (moduleKey === "chart-of-accounts") {
			const records = rowsFromExecuteResult<{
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
				await this.db.execute(sql`
					SELECT
						"id",
						"account_code" AS "accountCode",
						"account_name" AS "accountName",
						"account_type"::text AS "accountType",
						"normal_balance"::text AS "normalBalance",
						"is_posting_account" AS "isPostingAccount",
						"is_system_required" AS "isSystemRequired",
						CASE "account_code"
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
						CASE "account_code"
							WHEN '2100' THEN 'VAT12'
							WHEN '4000' THEN 'VATable and non-VAT sales'
							WHEN '4010' THEN 'VATable and non-VAT sales'
							WHEN '4020' THEN 'VAT reversal'
							WHEN '4030' THEN 'Discount VAT impact'
							ELSE 'None'
						END AS "taxMapping",
						CASE "account_code"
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
						"account_notes" AS "accountNotes",
						"is_active" AS "isActive"
					FROM "chart_of_accounts"
					WHERE "company_id" = ${companyId}
					ORDER BY "account_code" ASC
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
				accountNotes: row.accountNotes ?? "",
			}))

			return { records }
		}

		if (moduleKey === "tax-configuration") {
			const records = rowsFromExecuteResult<{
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
				birPaymentTaxTypeCode: string | null
				birPaymentAtc: string | null
				isActive: boolean
			}>(
				await this.db.execute(sql`
					SELECT
						t."id",
						t."code",
						t."name",
						t."tax_type"::text AS "taxType",
						t."rate",
						CONCAT(coa."account_code", ' - ', coa."account_name") AS "outputVatAccount",
						t."effective_from" AS "effectiveFrom",
						t."effective_to" AS "effectiveTo",
						t."is_default" AS "isDefault",
						t."discount_vat_rule" AS "discountVatRule",
						t."tax_notes" AS "taxNotes",
						t."bir_payment_tax_type_code" AS "birPaymentTaxTypeCode",
						t."bir_payment_atc" AS "birPaymentAtc",
						t."is_active" AS "isActive"
					FROM "tax_configurations" t
					LEFT JOIN "chart_of_accounts" coa ON coa."id" = t."output_vat_account_id"
					WHERE t."company_id" = ${companyId}
					ORDER BY t."created_at" ASC
				`)
			).map((row, index) => ({
				...row,
				id: String(row.id),
				referenceNo: `TAX-2026-${String(index + 1).padStart(4, "0")}`,
				status: statusLabel(null, row.isActive),
				taxType: taxTypeLabel(row.taxType),
				effectiveFrom: row.effectiveFrom
					? new Date(row.effectiveFrom).toISOString().slice(0, 10)
					: "",
				effectiveTo: row.effectiveTo ? new Date(row.effectiveTo).toISOString().slice(0, 10) : "",
				isDefault: row.isDefault ? "Yes" : "No",
				outputVatAccount: row.outputVatAccount ?? "",
				discountVatRule: row.discountVatRule ?? "",
				taxNotes: row.taxNotes ?? "",
				birPaymentTaxTypeCode: row.birPaymentTaxTypeCode ?? "",
				birPaymentAtc: row.birPaymentAtc ?? "",
			}))

			return { records }
		}

		throw new BadRequestException("Unsupported setup module.")
	}

	async getOpeningBalances(userId: string) {
		const companyId = await this.getUserCompanyId(userId)
		if (!companyId) throw new ConflictException("Create a company profile first.")
		const accounts = rowsFromExecuteResult<{
			id: string
			accountCode: string
			accountName: string
			normalBalance: string
		}>(
			await this.db.execute(sql`
   SELECT id::text AS id, account_code AS "accountCode", account_name AS "accountName",
    CASE WHEN normal_balance = 'credit' THEN 'Credit' ELSE 'Debit' END AS "normalBalance"
   FROM chart_of_accounts WHERE company_id = ${companyId} AND is_active = true AND is_posting_account = true ORDER BY account_code
  `)
		)
		const saved = rowsFromExecuteResult<{
			accountCode: string
			debit: string
			credit: string
			notes: string
			savedAt: string
		}>(
			await this.db.execute(sql`
   SELECT a.account_code AS "accountCode", l.debit_amount AS debit, l.credit_amount AS credit, l.remarks AS notes, je.updated_at AS "savedAt"
   FROM gl_journal_entries je JOIN gl_journal_entry_lines l ON l.entry_id = je.id JOIN finance_chart_accounts a ON a.id = l.account_id
   WHERE je.reference_no = ${generatedOpeningReference(companyId)}
   ORDER BY l.line_no
  `)
		)
		return {
			accounts,
			rows: saved.map(row => {
				const account =
					accounts.find(a => a.accountCode === row.accountCode) ??
					accounts.find(a => getAccountCandidates(a.accountCode).includes(row.accountCode))
				return {
					...row,
					...account,
					id: account?.id ?? row.accountCode,
					accountName: account?.accountName ?? row.accountCode,
					normalBalance: account?.normalBalance ?? "",
				}
			}),
			savedAt: saved[0]?.savedAt ?? null,
		}
	}

	async saveOpeningBalances(input: SaveOpeningBalancesInput, userId: string) {
		if (
			!Array.isArray(input?.rows) ||
			input.rows.some(
				row =>
					!Number.isFinite(Number(row.debit ?? 0)) ||
					!Number.isFinite(Number(row.credit ?? 0)) ||
					Number(row.debit ?? 0) < 0 ||
					Number(row.credit ?? 0) < 0
			)
		)
			throw new BadRequestException("Enter valid non-negative debit and credit amounts.")
		const normalizedRows = normalizeOpeningRows(Array.isArray(input?.rows) ? input.rows : [])
		const totalDebit = normalizedRows.reduce((total, row) => total + row.debit, 0)
		const totalCredit = normalizedRows.reduce((total, row) => total + row.credit, 0)

		if (!input.draft && normalizedRows.length === 0) {
			throw new BadRequestException("Enter at least one opening balance line.")
		}

		if (normalizedRows.some(row => row.debit > 0 && row.credit > 0)) {
			throw new BadRequestException("Each account must use either debit or credit, not both.")
		}

		if (!input.draft && (Math.abs(totalDebit - totalCredit) >= 0.01 || totalDebit <= 0)) {
			throw new BadRequestException("Opening debit and credit totals must be balanced.")
		}

		const companyId = await this.getUserCompanyId(userId)
		if (!companyId)
			throw new ConflictException("Create a company profile before saving opening balances.")

		const companyAccounts = rowsFromExecuteResult<{
			accountCode: string
			accountName: string
			accountType: string
		}>(
			await this.db.execute(sql`
   SELECT account_code AS "accountCode", account_name AS "accountName", account_type AS "accountType"
   FROM chart_of_accounts WHERE company_id = ${companyId} AND is_active = true AND is_posting_account = true
  `)
		)
		if (new Set(normalizedRows.map(row => row.accountCode)).size !== normalizedRows.length)
			throw new BadRequestException("Only one opening balance is allowed per account.")
		for (const row of normalizedRows) {
			const account = companyAccounts.find(a => a.accountCode === row.accountCode)
			if (!account)
				throw new BadRequestException(
					`Account ${row.accountCode} is not an active posting account in your company.`
				)
			if (row.debit < 0 || row.credit < 0)
				throw new BadRequestException("Opening balances cannot be negative.")
			await this.db
				.execute(sql`INSERT INTO finance_chart_accounts (account_code,title,classification,is_active,created_at,updated_at)
    VALUES (${account.accountCode},${account.accountName},${accountTypeLabel(account.accountType)},true,now(),now()) ON CONFLICT (account_code) DO NOTHING`)
		}

		const now = new Date()
		const openingReference = generatedOpeningReference(companyId)

		await this.db.execute(sql`
			INSERT INTO "gl_currencies" (
				"currency_code",
				"name",
				"exchange_rate_to_php",
				"is_base",
				"is_active",
				"created_at",
				"updated_at"
			)
			VALUES ('PHP', 'Philippine Peso', 1.000000, true, true, ${now}, ${now})
			ON CONFLICT ("currency_code")
			DO UPDATE SET
				"name" = EXCLUDED."name",
				"exchange_rate_to_php" = EXCLUDED."exchange_rate_to_php",
				"is_base" = true,
				"is_active" = true,
				"updated_at" = ${now}
		`)

		const candidateCodes = Array.from(
			new Set(normalizedRows.flatMap(row => getAccountCandidates(row.accountCode)))
		)
		const accountRows = await this.db
			.select({
				id: financeChartAccounts.id,
				accountCode: financeChartAccounts.accountCode,
			})
			.from(financeChartAccounts)
			.where(inArray(financeChartAccounts.accountCode, candidateCodes))

		const accountByCode = new Map(accountRows.map(row => [row.accountCode, row.id]))
		const rowsWithAccounts = normalizedRows.map(row => {
			const resolvedCode = getAccountCandidates(row.accountCode).find(code =>
				accountByCode.has(code)
			)
			return {
				...row,
				accountId: resolvedCode ? accountByCode.get(resolvedCode) : null,
				resolvedCode,
			}
		})
		const missingAccounts = rowsWithAccounts
			.filter(row => !row.accountId)
			.map(row => `${row.accountCode}${row.accountName ? ` ${row.accountName}` : ""}`)

		if (missingAccounts.length > 0) {
			throw new BadRequestException(
				`Missing GL account mapping for: ${missingAccounts.join(", ")}.`
			)
		}

		await this.db.transaction(async tx => {
			const entryResult = await tx.execute(sql`
				INSERT INTO "gl_journal_entries" (
					"entry_date",
					"description",
					"reference_no",
					"period",
					"currency_code",
					"exchange_rate",
					"status",
					"fiscal_year",
					"created_by_id",
					"preparer_id",
					"posted_by_id",
					"posted_at",
					"created_at",
					"updated_at"
				)
				VALUES (
					${OPENING_ENTRY_DATE},
					'Opening trial balance',
					${openingReference},
					'Opening 2026',
					'PHP',
					1.000000,
					${input.draft ? "Draft" : "Posted"},
					'2026',
					${userId},
					${userId},
					${input.draft ? null : userId},
					${input.draft ? null : now},
					${now},
					${now}
				)
				ON CONFLICT ("reference_no")
				DO UPDATE SET
					"entry_date" = EXCLUDED."entry_date",
					"description" = EXCLUDED."description",
					"period" = EXCLUDED."period",
					"currency_code" = EXCLUDED."currency_code",
					"exchange_rate" = EXCLUDED."exchange_rate",
					"status" = EXCLUDED."status",
					"fiscal_year" = EXCLUDED."fiscal_year",
					"created_by_id" = COALESCE("gl_journal_entries"."created_by_id", EXCLUDED."created_by_id"),
					"preparer_id" = COALESCE("gl_journal_entries"."preparer_id", EXCLUDED."preparer_id"),
					"posted_by_id" = EXCLUDED."posted_by_id",
					"posted_at" = EXCLUDED."posted_at",
					"updated_at" = ${now}
				RETURNING "id"
			`)
			const [entry] = rowsFromExecuteResult<{ id: number }>(entryResult)
			if (!entry) throw new Error("Unable to create opening trial balance journal entry.")

			await tx.execute(sql`
				DELETE FROM "gl_journal_entry_lines"
				WHERE "entry_id" = ${entry.id}
			`)

			for (const [index, row] of rowsWithAccounts.entries()) {
				await tx.execute(sql`
					INSERT INTO "gl_journal_entry_lines" (
						"entry_id",
						"line_no",
						"account_id",
						"debit_amount",
						"credit_amount",
						"currency_amount",
						"remarks",
						"created_at",
						"updated_at"
					)
					VALUES (
						${entry.id},
						${index + 1},
						${row.accountId},
						${row.debit.toFixed(2)},
						${row.credit.toFixed(2)},
						${(row.debit || row.credit).toFixed(2)},
						${row.notes || `Opening balance for ${row.accountName || row.resolvedCode || row.accountCode}`},
						${now},
						${now}
					)
				`)
			}
		})

		return {
			ok: true,
			referenceNo: openingReference,
			totalDebit,
			totalCredit,
		}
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

	private async getUserEmail(userId: string) {
		return (
			rowsFromExecuteResult<{ email: string | null }>(
				await this.db.execute(sql`
					SELECT lower("email") AS "email"
					FROM "users"
					WHERE "id" = ${userId}
					LIMIT 1
				`)
			)[0]?.email ?? null
		)
	}

	private async isSeedCompanyLinkedToNonDemoUser(companyId: string, userId: string) {
		// A company explicitly migrated to a UUID remains a valid assignment,
		// even when its legal identity matches the original seeded company.
		return (
			companyId === "quanby-company-demo" &&
			(await this.getUserEmail(userId)) !== "admin@quanby.com"
		)
	}

	private async ensureCompanyForUser(userId: string, draft: SetupDraft = {}) {
		const now = new Date()
		let existingCompanyId = await this.getUserCompanyId(userId)
		const shouldUpdateCompany = hasCompanyDraftValues(draft)

		if (
			existingCompanyId &&
			(await this.isSeedCompanyLinkedToNonDemoUser(existingCompanyId, userId))
		) {
			existingCompanyId = null
		}

		if (existingCompanyId && !shouldUpdateCompany) {
			return existingCompanyId
		}

		const normalizedScope = issuingScope(draft.issuingScope)
		const suffix = setupSuffix(userId)
		const company = {
			legalName: stringValue(draft, "legalName", `Setup Company ${suffix}`),
			tradeName: stringValue(draft, "tradeName", `Setup Store ${suffix}`),
			logoUrl: stringValue(draft, "logoUrl", ""),
			logoAlt: `${stringValue(draft, "tradeName", stringValue(draft, "legalName", "Company"))} logo`,
			profileAccentColor: stringValue(draft, "profileAccentColor", "#0b5fff"),
			tin: stringValue(draft, "tin", generatedTinForUser(userId)),
			branchCode: stringValue(draft, "branchCode", "00000"),
			rdoCode: stringValue(draft, "rdoCode", "043"),
			birCertificateOfRegistrationNo: stringValue(
				draft,
				"birCertificateOfRegistrationNo",
				`BIR-2303-SETUP-${suffix}`
			),
			ptuAccreditationNo: stringValue(draft, "ptuAccreditationNo", `PTU-2026-SETUP-${suffix}`),
			businessStyle: stringValue(draft, "businessStyle", ""),
			businessAddress: stringValue(
				draft,
				"businessAddress",
				"Unit 1201 Ortigas Center, Pasig City, Metro Manila"
			),
			zipCode: stringValue(draft, "zipCode", ""),
			registeredEmail: stringValue(
				draft,
				"registeredEmail",
				`setup-${suffix.toLowerCase()}@quanbyit.com`
			),
			registeredPhone: stringValue(draft, "registeredPhone", "+63 2 8000 0000"),
			businessTaxRegime: businessTaxRegime(draft.businessTaxRegime),
			vatTaxpayerClassification: vatTaxpayerClassification(draft.vatTaxpayerClassification),
			taxRelief: yesNoValue(draft.taxRelief, "no"),
			taxReliefDetails: stringValue(draft, "taxReliefDetails", ""),
			softwareName: stringValue(draft, "softwareName", "Quanby POS + Accounting"),
			softwareVersion: stringValue(draft, "softwareVersion", "1.0.0"),
			posSupplierName: stringValue(draft, "posSupplierName", ""),
			posSupplierTin: stringValue(draft, "posSupplierTin", ""),
			posSupplierAddress: stringValue(draft, "posSupplierAddress", ""),
			posSupplierAccreditationNo: stringValue(draft, "posSupplierAccreditationNo", ""),
			posSupplierAccreditationIssuedAt: stringValue(draft, "posSupplierAccreditationIssuedAt", ""),
			posSupplierAccreditationValidUntil: stringValue(
				draft,
				"posSupplierAccreditationValidUntil",
				""
			),
			complianceNotes: stringValue(draft, "complianceNotes", ""),
			status: companyStatus(draft.status),
			issuingScope: normalizedScope,
			invoiceStrategy: invoiceStrategyForScope(),
			dtiPsicDescriptor: stringValue(draft, "dtiPsicDescriptor", ""),
			defaultGoodsInvoiceTitle: "Sales Invoice",
			defaultServicesInvoiceTitle: "Service Invoice",
		}

		if (company.tin === SEEDED_COMPANY_TIN || company.tin === UI_PLACEHOLDER_SETUP_TIN) {
			company.tin = generatedTinForUser(userId)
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
					"zip_code" = ${company.zipCode},
					"registered_email" = ${company.registeredEmail},
					"registered_phone" = ${company.registeredPhone},
					"business_tax_regime" = ${company.businessTaxRegime}::business_tax_regime,
					"vat_taxpayer_classification" = ${company.vatTaxpayerClassification},
					"tax_relief" = ${company.taxRelief},
					"tax_relief_details" = ${company.taxReliefDetails || null},
					"software_name" = ${company.softwareName},
					"software_version" = ${company.softwareVersion},
					"pos_supplier_name" = ${company.posSupplierName || null},
					"pos_supplier_tin" = ${company.posSupplierTin || null},
					"pos_supplier_address" = ${company.posSupplierAddress || null},
					"pos_supplier_accreditation_no" = ${company.posSupplierAccreditationNo || null},
					"pos_supplier_accreditation_issued_at" = ${company.posSupplierAccreditationIssuedAt || null}::timestamp,
					"pos_supplier_accreditation_valid_until" = ${company.posSupplierAccreditationValidUntil || null}::timestamp,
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
			if (!("tin" in draft) || company.tin === SEEDED_COMPANY_TIN) {
				company.tin = generatedTinForUser(userId)
			} else {
				throw new ConflictException("TIN is already used by another company profile.")
			}
		}

		const fallbackByTin = rowsFromExecuteResult<{ id: string }>(
			await this.db.execute(sql`
				SELECT "id"
				FROM "companies"
				WHERE "tin" = ${company.tin}
				LIMIT 1
			`)
		)[0]

		if (fallbackByTin?.id) {
			throw new ConflictException(
				"Generated setup TIN is already used. Please enter your company TIN."
			)
		}

		const inserted = rowsFromExecuteResult<{ id: string }>(
			await this.db.execute(sql`
				INSERT INTO "companies" (
					"accounts_initialized_at",
					"tax_codes_initialized_at",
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
					"zip_code",
					"registered_email",
					"registered_phone",
					"business_tax_regime",
					"vat_taxpayer_classification",
					"tax_relief",
					"tax_relief_details",
					"software_name",
					"software_version",
					"pos_supplier_name",
					"pos_supplier_tin",
					"pos_supplier_address",
					"pos_supplier_accreditation_no",
					"pos_supplier_accreditation_issued_at",
					"pos_supplier_accreditation_valid_until",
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
					NULL, NULL,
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
					${company.zipCode},
					${company.registeredEmail},
					${company.registeredPhone},
					${company.businessTaxRegime}::business_tax_regime,
					${company.vatTaxpayerClassification},
					${company.taxRelief},
					${company.taxReliefDetails || null},
					${company.softwareName},
					${company.softwareVersion},
					${company.posSupplierName || null},
					${company.posSupplierTin || null},
					${company.posSupplierAddress || null},
					${company.posSupplierAccreditationNo || null},
					${company.posSupplierAccreditationIssuedAt || null}::timestamp,
					${company.posSupplierAccreditationValidUntil || null}::timestamp,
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
		isPostingAccount = true,
		executor: Pick<typeof this.db, "execute"> = this.db
	) {
		const now = new Date()
		await executor.execute(sql`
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
		await this.initializeCompanyRecords(companyId, "accounts")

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
			await this.db.execute(sql`UPDATE chart_of_accounts SET
				is_system_required = ${booleanFromYesNo(draft.isSystemRequired, false)},
				is_active = ${!["Archived", "Inactive"].includes(String(draft.status))},
				account_notes = ${nullableStringValue(draft, "accountNotes")}
				WHERE company_id = ${companyId} AND account_code = ${draftCode}`)
		}
	}

	private async upsertTaxCode(
		companyId: string,
		outputVatAccountId: number,
		code: string,
		name: string,
		type: string,
		rate: string,
		isDefault: boolean,
		effectiveFrom = new Date(),
		birPaymentTaxTypeCode: string | null | undefined = undefined,
		birPaymentAtc: string | null | undefined = undefined,
		executor: Pick<typeof this.db, "execute"> = this.db
	) {
		const now = new Date()
		await executor.execute(sql`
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
				"bir_payment_tax_type_code",
				"bir_payment_atc",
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
				${birPaymentTaxTypeCode ?? null},
				${birPaymentAtc ?? null},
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
				"bir_payment_tax_type_code" = CASE
					WHEN ${birPaymentTaxTypeCode === undefined} THEN "tax_configurations"."bir_payment_tax_type_code"
					ELSE EXCLUDED."bir_payment_tax_type_code"
				END,
				"bir_payment_atc" = CASE
					WHEN ${birPaymentAtc === undefined} THEN "tax_configurations"."bir_payment_atc"
					ELSE EXCLUDED."bir_payment_atc"
				END,
				"updated_at" = EXCLUDED."updated_at"
		`)
	}

	private async ensureTaxConfigurations(companyId: string, draft: SetupDraft = {}) {
		await this.ensureRequiredAccounts(companyId)
		const effectiveFrom = dateValue(draft.effectiveFrom)
		await this.initializeCompanyRecords(companyId, "tax", effectiveFrom)

		const draftCode = stringValue(draft, "code", "")
		const draftName = stringValue(draft, "name", "")
		if (draftCode && draftName) {
			const outputCode = stringValue(draft, "outputVatAccount", "2100").split(" - ")[0]
			const [outputAccount] = rowsFromExecuteResult<{ id: number }>(
				await this.db.execute(
					sql`SELECT id FROM chart_of_accounts WHERE company_id = ${companyId} AND account_code = ${outputCode} LIMIT 1`
				)
			)
			if (!outputAccount)
				throw new BadRequestException("Choose an Output VAT account in your company.")
			const outputVatAccountId = outputAccount.id
			await this.upsertTaxCode(
				companyId,
				outputVatAccountId,
				draftCode,
				draftName,
				taxType(draft.taxType),
				taxRate(draft.rate),
				booleanFromYesNo(draft.isDefault, false),
				effectiveFrom,
				nullableStringValue(draft, "birPaymentTaxTypeCode"),
				nullableStringValue(draft, "birPaymentAtc")
			)
			await this.db.execute(sql`UPDATE tax_configurations SET
				is_active = ${!["Archived", "Inactive"].includes(String(draft.status))},
				effective_to = ${nullableStringValue(draft, "effectiveTo")}::timestamp,
				discount_vat_rule = ${nullableStringValue(draft, "discountVatRule")},
				tax_notes = ${nullableStringValue(draft, "taxNotes")}
				WHERE company_id = ${companyId} AND code = ${draftCode}`)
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
		const suffix = setupSuffix(companyId)
		const customerNo = `SETUP-${suffix.slice(0, 8)}`
		const productSku = `SETUP-PLATFORM-FEE-${suffix.slice(0, 8)}`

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
				${`INV-${suffix.slice(0, 4)}`},
				5000001,
				5000001,
				5000500,
				${`ATP-SETUP-2026-${suffix}`},
				${`PTU-SETUP-2026-${suffix}`},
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
				${customerNo},
				'company'::customer_type,
				${`Setup Customer ${suffix}`},
				${`TMP-CUST-${suffix}`},
				${`customer-${suffix.toLowerCase()}@quanbyit.com`},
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
				${productSku},
				${productSku},
				${`Setup Platform Fee ${suffix}`},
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
				WITH target_user AS (
					SELECT "id", lower("email") AS "email", "company_id"
					FROM "users"
					WHERE "id" = ${userId}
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
						AND NULLIF(trim(tc.zip_code), '') IS NOT NULL
						AND NULLIF(trim(tc.registered_email), '') IS NOT NULL
						AND NULLIF(trim(tc.registered_phone), '') IS NOT NULL
						AND tc.business_tax_regime IN ('vat', 'non_vat')
						AND tc.vat_taxpayer_classification IN ('micro', 'small', 'medium', 'large')
						AND tc.tax_relief IN ('yes', 'no')
						AND (tc.tax_relief = 'no' OR NULLIF(trim(COALESCE(tc.tax_relief_details, '')), '') IS NOT NULL)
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
							AND coa.is_posting_account = true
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
					WHERE je.description = 'Opening trial balance'
						AND je.status = 'Posted'
						AND opening_actor.company_id = tc.id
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
