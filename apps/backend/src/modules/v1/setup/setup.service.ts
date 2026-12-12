import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { createHash } from "node:crypto"
import { inArray, sql } from "drizzle-orm"

import { BIR_FORM_CODES } from "@repo/contracts/bir-filing"
import { chartAccountImportSchema } from "@repo/contracts/src/chart-account-import"
import { createDBClient, type DBClient } from "@repo/db/client"
import { financeChartAccounts } from "@repo/db/schema"
import { schemaCapability } from "@repo/db/schema-capability"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { publicCompanyTin } from "@/common/company/company-identity"
import {
	loadSystemProviderProfile,
	normalizeProviderSoftwareName,
} from "@/common/provider/system-provider-profile"
import {
	canWriteCompanyAccounting,
	isPlatformAdministrator,
	requireCompanyActor,
	requireCurrentActor,
} from "@/common/security/actor-policy"
import {
	loadSetupCompletionState,
	type SetupCompletionState,
	type SetupRequirementKey,
} from "@/common/security/setup-completion"
import { getWorkspaceActor } from "@/common/security/workspace-context"
import {
	formatMoneyCents,
	recordedMoneyCents,
} from "@/modules/v1/payments/effective-invoice-amount"

import { normalizeCompanyCorTaxDetails } from "./company-cor-tax-details"
import { validateCompanyProfileDraft } from "./company-profile-validation"

type SetupStep = "company" | "accounts" | "tax"
type OnboardingStep = SetupStep | "template" | "opening"
const ONBOARDING_STEPS: OnboardingStep[] = ["company", "accounts", "tax", "template", "opening"]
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
	["1310", "Input VAT", "asset", "debit"],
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
	["OOS", "Out of Scope", "out_of_scope", "0.0000", false],
] as const

const NON_VAT_TAX_CODES = [
	["NONVAT", "Non-VAT sales (percentage tax if applicable)", "non_vat", "0.0000", true],
	["VATEX", "Exempt sales (no VAT / percentage tax)", "vat_exempt", "0.0000", false],
	["OOS", "Out of Scope", "out_of_scope", "0.0000", false],
] as const

type PresetAccount = readonly [string, string, string, string]
const NON_VAT_ACCOUNTS: readonly PresetAccount[] = [
	...REQUIRED_ACCOUNTS.filter(account => !["1310", "2100"].includes(account[0])),
	["2190", "Percentage Tax Payable", "liability", "credit"],
	["5100", "Percentage Tax Expense", "expense", "debit"],
]

const OPENING_ENTRY_DATE = new Date("2026-01-01T00:00:00+08:00")

const ACCOUNT_CODE_FALLBACKS: Record<string, string[]> = {
	"1010": ["1010"],
	"1120": ["1120", "1210", "1100"],
	"3010": ["3010", "3000"],
}

const COMPANY_DRAFT_KEYS = [
	"legalName",
	"tradeName",
	"logoUrl",
	"logoAlt",
	"profileAccentColor",
	"tin",
	"branchCode",
	"tinIssuanceDate",
	"registeringOffice",
	"rdoCode",
	"birCertificateOfRegistrationNo",
	"ptuAccreditationNo",
	"eInvoicePermitNo",
	"eInvoicePermitIssuedAt",
	"eInvoicePermitValidUntil",
	"businessStyle",
	"businessAddress",
	"zipCode",
	"registeredEmail",
	"registeredPhone",
	"businessTaxRegime",
	"vatTaxpayerClassification",
	"taxRelief",
	"taxReliefDetails",
	"taxpayerType",
	"psicCode",
	"businessRegistrationCategory",
	"businessRegistrationDate",
	"registeredTaxTypes",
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

async function statutoryDiscountAccountId(
	db: DBClient,
	companyId: string | null,
	draft: SetupDraft,
	previousProfile: Record<string, unknown> | null
) {
	if (!Object.prototype.hasOwnProperty.call(draft, "statutoryDiscountAccountCode")) {
		const saved = previousProfile?.statutory_discount_account_id
		return typeof saved === "number" ? saved : null
	}
	const code =
		typeof draft.statutoryDiscountAccountCode === "string"
			? draft.statutoryDiscountAccountCode.trim()
			: ""
	if (!code) return null
	if (!companyId)
		throw new BadRequestException(
			"Save the company profile before choosing the sales discount account."
		)
	const account = rowsFromExecuteResult<{
		id: number
		accountType: string
		accountName: string
		isPosting: boolean
		isActive: boolean
		status: string | null
	}>(
		await db.execute(sql`
			SELECT id,
				account_type AS "accountType",
				account_name AS "accountName",
				is_posting_account AS "isPosting",
				is_active AS "isActive",
				status
			FROM chart_of_accounts
			WHERE company_id = ${companyId} AND account_code = ${code}
			LIMIT 1
		`)
	)[0]
	if (
		!account ||
		!account.isActive ||
		!account.isPosting ||
		(account.status !== null && account.status !== "active") ||
		account.accountType !== "contra_income"
	) {
		throw new BadRequestException(
			"Choose an active posting contra-income account for the statutory sales discount. The books were not changed."
		)
	}
	return account.id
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

function vatTaxpayerClassification(value: unknown) {
	const normalized = typeof value === "string" ? value.trim().toLowerCase() : ""
	return ["micro", "small", "medium", "large"].includes(normalized) ? normalized : ""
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
	if (
		[
			"asset",
			"liability",
			"equity",
			"income",
			"expense",
			"contra_income",
			"contra_asset",
			"contra_equity",
		].includes(type)
	) {
		return type
	}
	return "income"
}

function normalBalance(value: unknown, type?: unknown) {
	const normalized = typeof value === "string" ? value.trim().toLowerCase() : ""
	if (!normalized && accountType(type) === "contra_asset") return "credit"
	return normalized === "credit" ? "credit" : "debit"
}

function accountStatus(value: unknown) {
	if (value === undefined) return "active"
	const status = typeof value === "string" ? value.trim().toLowerCase().replace(/\s+/g, "_") : ""
	if (status === "inactive") return "archived"
	if (["draft", "active", "for_review", "archived"].includes(status)) return status
	throw new BadRequestException("Choose Draft, Active, For Review, or Archived status.")
}

function taxType(value: unknown) {
	const normalized = typeof value === "string" ? value.trim().toLowerCase() : ""
	if (normalized === "vatable") return "vatable"
	if (["vat exempt", "vat_exempt", "exempt sales (no vat / percentage tax)"].includes(normalized))
		return "vat_exempt"
	if (normalized === "zero rated" || normalized === "zero_rated") return "zero_rated"
	if (normalized === "non-vat" || normalized === "non vat" || normalized === "non_vat") {
		return "non_vat"
	}
	if (normalized === "out of scope" || normalized === "out_of_scope") return "out_of_scope"
	throw new BadRequestException("Choose a valid tax treatment.")
}

function taxRate(value: unknown) {
	const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : ""
	const parsed = Number(text)
	if (!text || !Number.isFinite(parsed) || parsed < 0 || parsed / 100 > 999.9999)
		throw new BadRequestException("Rate must be a valid non-negative percentage.")
	// The form always uses Rate (%); database consumers use a fraction, including rates <= 1%.
	return (parsed / 100).toFixed(4)
}

function taxDate(value: unknown, label: string, required: true): Date
function taxDate(value: unknown, label: string, required?: false): Date | null
function taxDate(value: unknown, label: string, required = false) {
	if (
		!required &&
		(value === undefined || value === null || (typeof value === "string" && !value.trim()))
	)
		return null
	const text = typeof value === "string" ? value.trim() : ""
	const date = new Date(`${text}T00:00:00.000Z`)
	if (
		!/^\d{4}-\d{2}-\d{2}$/.test(text) ||
		!Number.isFinite(date.getTime()) ||
		date.toISOString().slice(0, 10) !== text
	)
		throw new BadRequestException(`${label} must be a valid date.`)
	return date
}

function taxDraftValues(draft: SetupDraft) {
	const isDefault = typeof draft.isDefault === "string" ? draft.isDefault.trim().toLowerCase() : ""
	if (isDefault !== "yes" && isDefault !== "no")
		throw new BadRequestException("Choose Yes or No for Default Tax Code.")
	const effectiveFrom = taxDate(draft.effectiveFrom, "Effective-from date", true)
	const effectiveTo = taxDate(draft.effectiveTo, "Effective-to date")
	if (effectiveTo && effectiveTo <= effectiveFrom)
		throw new BadRequestException("Effective-to date must be after effective-from date.")
	return {
		status: accountStatus(draft.status),
		type: taxType(draft.taxType),
		rate: taxRate(draft.rate),
		isDefault: isDefault === "yes",
		effectiveFrom,
		effectiveTo,
	}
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

function legacyOpeningReference(companyId: string) {
	return `JE-SETUP-${setupSuffix(companyId).slice(0, 12)}`
}

function generatedOpeningReference(companyId: string) {
	return `JE-SETUP-${createHash("sha256").update(companyId).digest("hex")}`
}

function ownedOpeningEntry(companyId: string) {
	return sql`je.description = 'Opening trial balance' AND (
		(je.company_id = ${companyId} AND je.reference_no IN (${generatedOpeningReference(companyId)}, ${legacyOpeningReference(companyId)}, 'JE-2026-0000'))
		OR (je.company_id IS NULL AND je.reference_no IN (${legacyOpeningReference(companyId)}, 'JE-2026-0000')
			AND EXISTS (SELECT 1 FROM users creator WHERE creator.id = je.created_by_id AND creator.company_id = ${companyId}))
	)`
}

function parseOpeningCents(value: unknown) {
	if (value === undefined || value === null || value === "") return 0n
	const text = typeof value === "string" ? value.trim() : String(value)
	if (!text && typeof value === "string") return 0n
	if ((typeof value !== "number" && typeof value !== "string") || !/^\d+(?:\.\d{1,2})?$/.test(text))
		throw new BadRequestException(
			"Enter valid non-negative debit and credit amounts with at most two decimal places."
		)
	const amount = recordedMoneyCents(text)
	if (amount > 9_999_999_999_999_999n)
		throw new BadRequestException("Opening amounts cannot exceed 99,999,999,999,999.99.")
	return amount
}

function normalizeOpeningRows(rows: OpeningBalanceInput[]) {
	return rows
		.map(row => {
			const accountCode = String(row.accountCode ?? "").trim()
			const accountName = String(row.accountName ?? "").trim()
			const debit = parseOpeningCents(row.debit)
			const credit = parseOpeningCents(row.credit)
			const notes = String(row.notes ?? "").trim()

			return { accountCode, accountName, debit, credit, notes }
		})
		.filter(row => row.accountCode && (row.debit > 0n || row.credit > 0n))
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

	async prepareCompanyLogoUpload(userId: string) {
		await requireCurrentActor(userId)
		// Selecting the first logo is an explicit setup action. Create only the
		// owner's private Draft company so the normal scoped upload can run before
		// the required Company Profile fields are ready to save.
		const companyId = await this.ensureCompanyForUser(userId, {}, { requireAdmin: true })
		return { ok: true, companyId }
	}

	async saveStep(input: SaveSetupStepInput, userId: string) {
		const step = input?.step
		const draft = input?.draft ?? {}
		if (typeof draft !== "object" || Array.isArray(draft))
			throw new BadRequestException("Invalid setup details.")

		if (!step || !["company", "accounts", "tax"].includes(step)) {
			throw new BadRequestException("Invalid setup step.")
		}
		if (step === "accounts" || step === "tax") {
			if (Object.keys(draft).length === 0) {
				// Continue may reuse saved records, but it must not turn an empty
				// form into a successful save or mark Draft records ready to post.
				const state = await this.loadSetupCompletionState(userId)
				const requirement = step === "accounts" ? "chartOfAccounts" : "taxConfiguration"
				if (!state.companyId || !state.requirements[requirement])
					throw new ConflictException(
						step === "accounts"
							? "Activate at least one posting account in this client workspace before continuing, or choose Skip for now. Draft and For Review accounts are not active."
							: "Add and activate the required tax configurations in this client workspace before continuing, or choose Skip for now."
					)
				return { ok: true, companyId: state.companyId, step }
			}
			const codeKey = step === "accounts" ? "accountCode" : "code"
			const nameKey = step === "accounts" ? "accountName" : "name"
			if (!stringValue(draft, codeKey, "") || !stringValue(draft, nameKey, ""))
				throw new BadRequestException(
					step === "accounts"
						? "Account code and name are required."
						: "Tax code and name are required."
				)
		}

		const companyId = await this.ensureCompanyForUser(userId, step === "company" ? draft : {}, {
			requireAdmin: step === "company",
			validateProfile: step === "company",
		})

		if (step === "accounts") {
			await this.ensureRequiredAccounts(companyId, draft)
		}

		if (step === "tax") {
			await this.ensureTaxConfigurations(companyId, draft)
		}

		await this.markSavedSetupStep(companyId, userId, step)

		return { ok: true, companyId, step }
	}

	async initializeRecords(moduleKey: string, userId: string) {
		if (moduleKey !== "accounts" && moduleKey !== "tax")
			throw new BadRequestException("Invalid setup module.")
		// This explicit action creates a private workspace even when Company Profile is skipped.
		const companyId = await this.ensureCompanyForUser(userId, {})
		const added = await this.initializeCompanyRecords(companyId, moduleKey)
		return { ok: true, companyId, added }
	}

	async importChartAccounts(input: unknown, userId: string) {
		const actor = await requireCompanyActor(userId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Chart of Accounts write access is required.")
		const parsed = chartAccountImportSchema.safeParse(input)
		if (!parsed.success) {
			throw new BadRequestException(
				parsed.error.issues.map(issue => {
					const row = issue.path[1]
					return typeof row === "number" ? `CSV row ${row + 2}: ${issue.message}` : issue.message
				})
			)
		}
		const rows = parsed.data.rows.map(row => ({
			...row,
			accountCode: row.accountCode.toUpperCase(),
		}))
		if (new Set(rows.map(row => row.accountCode)).size !== rows.length)
			throw new BadRequestException("The file contains duplicate account codes.")
		return this.db.transaction(async tx => {
			for (const row of rows.sort((left, right) =>
				left.accountCode.localeCompare(right.accountCode)
			)) {
				try {
					await this.upsertAccount(
						actor.companyId,
						row.accountCode,
						row.accountName,
						row.accountType,
						row.normalBalance,
						row.isPostingAccount,
						tx,
						{ status: "Active" },
						true
					)
				} catch (error) {
					if (error instanceof ConflictException)
						throw new ConflictException(
							`Account code ${row.accountCode} already exists. Remove existing account codes and retry.`
						)
					throw error
				}
			}
			await recordWorkspaceAudit(tx, {
				companyId: actor.companyId,
				userId: actor.id,
				userName: actor.name,
				action: "create",
				module: "chart-of-accounts",
				entityName: "Account import",
				activity: `Imported ${rows.length} accounts from CSV.`,
				newValues: { accountCodes: rows.map(row => row.accountCode) },
			})
			return { imported: rows.length }
		})
	}

	async updateRecord(moduleKey: string, id: number, draft: SetupDraft, userId: string) {
		if (!["accounts", "tax"].includes(moduleKey) || !Number.isSafeInteger(id) || id <= 0)
			throw new BadRequestException("Invalid setup record.")
		const companyId = await this.getUserCompanyId(userId)
		if (!companyId) throw new BadRequestException("Save Company Profile first.")
		const code = stringValue(draft, moduleKey === "accounts" ? "accountCode" : "code", "")
		const name = stringValue(draft, moduleKey === "accounts" ? "accountName" : "name", "")
		if (!code || !name) throw new BadRequestException("Code and name are required.")
		try {
			let result: unknown
			if (moduleKey === "accounts") {
				const status = accountStatus(draft.status)
				result = await this.db.execute(sql`UPDATE chart_of_accounts SET
     account_code = ${code}, account_name = ${name}, account_type = ${accountType(draft.accountType)}::account_type,
     normal_balance = ${normalBalance(draft.normalBalance, draft.accountType)}::account_normal_balance,
     is_posting_account = ${booleanFromYesNo(draft.isPostingAccount, true)}, is_system_required = ${booleanFromYesNo(draft.isSystemRequired, false)},
     is_active = ${status === "active"}, status = ${status}, account_notes = ${nullableStringValue(draft, "accountNotes")}, updated_at = now()
     WHERE id = ${id} AND company_id = ${companyId} RETURNING id`)
			} else {
				const values = taxDraftValues(draft)
				await this.validateTaxRegistration(companyId, values.type, values.rate)
				const accountCode = stringValue(draft, "outputVatAccount", "").split(" - ")[0]?.trim()
				if (!accountCode && values.type === "vatable")
					throw new BadRequestException("Choose an Output VAT account in your company.")
				const [account] = accountCode
					? rowsFromExecuteResult<{ id: number }>(
							await this.db.execute(
								sql`SELECT id FROM chart_of_accounts WHERE company_id = ${companyId} AND account_code = ${accountCode} LIMIT 1`
							)
						)
					: []
				if (accountCode && !account)
					throw new BadRequestException("Choose an Output VAT account in your company.")
				result = await this.db.execute(sql`UPDATE tax_configurations SET
     code = ${code}, name = ${name}, tax_type = ${values.type}::tax_type, rate = ${values.rate},
     output_vat_account_id = ${account?.id ?? null}, is_default = ${values.isDefault}, is_active = ${values.status === "active"}, status = ${values.status},
     effective_from = ${values.effectiveFrom}, effective_to = ${values.effectiveTo},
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

	async updateRecordStatus(moduleKey: string, id: number, status: unknown, userId: string) {
		if (!["accounts", "tax"].includes(moduleKey) || !Number.isSafeInteger(id) || id <= 0)
			throw new BadRequestException("Invalid setup record.")
		if (status !== "Archived" && status !== "Active")
			throw new BadRequestException("Choose Active or Archived status.")
		const companyId = await this.getUserCompanyId(userId)
		if (!companyId) throw new BadRequestException("Save Company Profile first.")
		const table = moduleKey === "accounts" ? sql`"chart_of_accounts"` : sql`"tax_configurations"`
		await this.db.transaction(async tx => {
			const [record] = rowsFromExecuteResult<{
				id: number
				isSystemRequired: boolean
				taxType?: string
				rate?: string
			}>(
				await tx.execute(sql`
					SELECT id, ${moduleKey === "accounts" ? sql`is_system_required` : sql`false`} AS "isSystemRequired",
					${moduleKey === "tax" ? sql`tax_type::text` : sql`NULL`} AS "taxType", ${moduleKey === "tax" ? sql`rate` : sql`NULL`} AS rate
					FROM ${table} WHERE id = ${id} AND company_id = ${companyId} FOR UPDATE
				`)
			)
			if (!record) throw new NotFoundException("Record not found in your company.")
			if (status === "Archived" && record.isSystemRequired)
				throw new ConflictException("System-required accounts cannot be archived.")
			if (moduleKey === "tax" && status === "Active")
				await this.validateTaxRegistration(companyId, record.taxType ?? "", record.rate ?? "0", tx)
			// Status changes must not overwrite fields from a potentially stale browser snapshot.
			await tx.execute(sql`
				UPDATE ${table} SET is_active = ${status === "Active"},
				status = ${status.toLowerCase()},
				updated_at = now()
				WHERE id = ${id} AND company_id = ${companyId}
			`)
		})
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
		return this.db.transaction(async tx => {
			// Serialize explicit presets for this company without touching another tenant's data.
			const [company] = rowsFromExecuteResult<{ id: string; businessTaxRegime?: string }>(
				await tx.execute(
					sql`SELECT id, business_tax_regime AS "businessTaxRegime" FROM companies WHERE id = ${companyId} FOR UPDATE`
				)
			)
			if (!company) throw new NotFoundException("Company not found.")
			if (businessTaxRegime(company.businessTaxRegime) === "unconfigured")
				throw new BadRequestException(
					"Choose Business Tax Registration in Company Profile before applying a preset."
				)
			const nonVat = businessTaxRegime(company.businessTaxRegime) === "non_vat"
			let added = 0
			const insertAccount = async (account: PresetAccount) => {
				const [code, name, type, balance] = account
				const inserted = rowsFromExecuteResult(
					await tx.execute(sql`
						INSERT INTO chart_of_accounts
							(company_id, account_code, account_name, account_type, normal_balance,
							 is_posting_account, is_system_required, is_active, status, created_at, updated_at)
						VALUES (${companyId}, ${code}, ${name}, ${type}::account_type,
							${balance}::account_normal_balance, true, ${code !== "2190" && code !== "5100"}, true, 'active', now(), now())
						ON CONFLICT (company_id, account_code) DO NOTHING RETURNING id
					`)
				)
				return inserted.length
			}
			if (moduleKey === "accounts") {
				for (const account of nonVat ? NON_VAT_ACCOUNTS : REQUIRED_ACCOUNTS)
					added += await insertAccount(account)
			} else {
				// A tax preset needs only its output account, never the whole chart or demo records.
				if (!nonVat) await insertAccount(REQUIRED_ACCOUNTS.find(account => account[0] === "2100")!)
				const [account] = rowsFromExecuteResult<{
					id: number
					isActive: boolean
					isPosting: boolean
				}>(
					await tx.execute(sql`
						SELECT id, is_active AS "isActive", is_posting_account AS "isPosting"
						FROM chart_of_accounts WHERE company_id = ${companyId} AND account_code = '2100' LIMIT 1
					`)
				)
				if (!nonVat && (!account?.isActive || !account.isPosting))
					throw new BadRequestException(
						"Account 2100 must be an active posting account in your company. Review it before applying the tax preset."
					)
				const [existingDefault] = rowsFromExecuteResult<{ id: number }>(
					await tx.execute(sql`
						SELECT id FROM tax_configurations WHERE company_id = ${companyId}
						AND is_default = true AND is_active = true LIMIT 1
					`)
				)
				for (const [code, name, type, rate, isDefault] of nonVat
					? NON_VAT_TAX_CODES
					: DEFAULT_TAX_CODES) {
					const inserted = rowsFromExecuteResult(
						await tx.execute(sql`
							INSERT INTO tax_configurations
								(company_id, code, name, tax_type, rate, output_vat_account_id,
								 is_default, is_active, status, effective_from, created_at, updated_at)
							VALUES (${companyId}, ${code}, ${name}, ${type}::tax_type, ${rate}, ${nonVat ? null : account!.id},
								${isDefault && !existingDefault}, true, 'active', ${effectiveFrom}, now(), now())
							ON CONFLICT (company_id, code) DO NOTHING RETURNING id
						`)
					)
					added += inserted.length
				}
			}
			const flag =
				moduleKey === "accounts" ? sql`accounts_initialized_at` : sql`tax_codes_initialized_at`
			await tx.execute(
				sql`UPDATE companies SET ${flag} = COALESCE(${flag}, now()) WHERE id = ${companyId}`
			)
			return added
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

		const missing = this.getMissingRequirements(state)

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
		const state = await this.loadSetupCompletionState(userId)
		const progress = state.companyId
			? rowsFromExecuteResult<{
					skippedSteps: OnboardingStep[]
					finishedAt: Date | null
					templateSaved: boolean
					quanbyBirAdmin?: boolean
					registeredTaxTypes: unknown
				}>(
					await this.db.execute(sql`
					SELECT p.skipped_steps AS "skippedSteps", p.finished_at AS "finishedAt",
                        c.registered_tax_types AS "registeredTaxTypes",
                        EXISTS (SELECT 1 FROM users a WHERE a.id = ${userId} AND a.company_id = c.id AND a."isAdmin" = true AND lower(trim(a.email)) = 'admin@quanby.com') AS "quanbyBirAdmin",
						EXISTS (SELECT 1 FROM receipt_templates t WHERE t.company_id = c.id) AS "templateSaved"
					FROM companies c LEFT JOIN company_onboarding_progress p ON p.company_id = c.id
					WHERE c.id = ${state.companyId}
				`)
				)[0]
			: undefined
		const setupSteps = {
			company: state.requirements.companyProfile,
			accounts: state.requirements.chartOfAccounts,
			tax: state.requirements.taxConfiguration,
			template: Boolean(progress?.templateSaved),
			opening: state.requirements.openingTrialBalance,
		}
		return {
			...state,
			onboardingFinished: state.isComplete || Boolean(progress?.finishedAt),
			registeredBirForms:
				progress?.quanbyBirAdmin === true || isPlatformAdministrator(userId)
					? [...BIR_FORM_CODES]
					: Array.isArray(progress?.registeredTaxTypes)
						? progress.registeredTaxTypes.flatMap((row: unknown) => {
								if (!row || typeof row !== "object") return []
								const code = (row as Record<string, unknown>).formType
								return typeof code === "string" && code.trim() ? [code.trim()] : []
							})
						: [],
			skippedSteps: (progress?.skippedSteps ?? []).filter(step => !setupSteps[step]),
			setupSteps,
		}
	}

	async skipStep(step: unknown, userId: string) {
		if (typeof step !== "string" || !ONBOARDING_STEPS.includes(step as OnboardingStep))
			throw new BadRequestException("Invalid setup step.")
		const companyId = await this.ensureCompanyForUser(userId, {}, { requireAdmin: true })
		await this.db.execute(sql`
			INSERT INTO company_onboarding_progress (company_id, skipped_steps, updated_by_id)
			VALUES (${companyId}, ARRAY[${step}]::text[], ${userId})
			ON CONFLICT (company_id) DO UPDATE SET
				skipped_steps = ARRAY(SELECT DISTINCT unnest(company_onboarding_progress.skipped_steps || EXCLUDED.skipped_steps)),
				updated_by_id = ${userId}, updated_at = now()
		`)
		return { ok: true, ...(await this.getState(userId)) }
	}

	async finishOnboarding(userId: string) {
		const companyId = await this.ensureCompanyForUser(userId, {}, { requireAdmin: true })
		await this.db.execute(sql`
			INSERT INTO company_onboarding_progress (company_id, finished_at, updated_by_id)
			VALUES (${companyId}, now(), ${userId})
			ON CONFLICT (company_id) DO UPDATE SET
				finished_at = COALESCE(company_onboarding_progress.finished_at, EXCLUDED.finished_at),
				updated_by_id = ${userId}, updated_at = now()
		`)
		return { ok: true, redirectTo: "/dashboard", ...(await this.getState(userId)) }
	}

	async listModuleRecords(userId: string, moduleKey: string | undefined) {
		const companyId = await this.getUserCompanyId(userId)

		if (moduleKey === "company-profile") {
			const provider = rowsFromExecuteResult<{
				softwareName: string | null
				softwareVersion: string | null
				posSupplierAccreditationNo: string | null
			}>(
				await this.db.execute(sql`
					SELECT software_name AS "softwareName", software_version AS "softwareVersion",
						pos_supplier_accreditation_no AS "posSupplierAccreditationNo"
					FROM system_provider_profile WHERE id = 'quanby' LIMIT 1
				`)
			)[0]
			const providerText = (value: unknown) => (typeof value === "string" ? value.trim() : "")
			const managedFields = {
				softwareName: normalizeProviderSoftwareName(providerText(provider?.softwareName)),
				softwareVersion: providerText(provider?.softwareVersion),
				posSupplierAccreditationNo: providerText(provider?.posSupplierAccreditationNo),
			}
			if (!companyId) return { records: [], managedFields }
			const ready = await schemaCapability(this.db)

			const records = rowsFromExecuteResult<{
				id: string
				legalName: string
				tradeName: string
				logoUrl: string | null
				logoAlt: string | null
				profileAccentColor: string | null
				tin: string
				branchCode: string
				tinIssuanceDate: string | null
				registeringOffice: string | null
				rdoCode: string
				birCertificateOfRegistrationNo: string
				ptuAccreditationNo: string
				databaseUpdateNotice: string | null
				businessStyle: string | null
				businessAddress: string
				zipCode: string
				registeredEmail: string
				registeredPhone: string
				businessTaxRegime: string
				vatTaxpayerClassification: string
				taxRelief: string
				taxReliefDetails: string | null
				taxpayerType: string | null
				psicCode: string | null
				businessRegistrationCategory: string | null
				businessRegistrationDate: string | null
				registeredTaxTypes: unknown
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
						"tin_issuance_date"::text AS "tinIssuanceDate",
						"registering_office" AS "registeringOffice",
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
						"taxpayer_type" AS "taxpayerType",
						"psic_code" AS "psicCode",
						"business_registration_category" AS "businessRegistrationCategory",
						"business_registration_date"::text AS "businessRegistrationDate",
						"registered_tax_types" AS "registeredTaxTypes",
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
				tin: publicCompanyTin(row.tin),
				tinIssuanceDate: row.tinIssuanceDate ?? "",
				taxpayerType: row.taxpayerType ?? "",
				psicCode: row.psicCode ?? "",
				businessRegistrationCategory: row.businessRegistrationCategory ?? "",
				businessRegistrationDate: row.businessRegistrationDate ?? "",
				registeredTaxTypes: JSON.stringify(
					Array.isArray(row.registeredTaxTypes) ? row.registeredTaxTypes : []
				),
				registeringOffice:
					row.registeringOffice === "head_office"
						? "Head office"
						: row.registeringOffice === "branch"
							? "Branch"
							: "",
				status: statusLabel(row.status),
				businessTaxRegime:
					row.businessTaxRegime === "vat"
						? "VAT registered"
						: row.businessTaxRegime === "non_vat"
							? "Non-VAT"
							: "Unconfigured",
				issuingScope: accountTypeLabel(row.issuingScope),
				eInvoicePermitNo: "",
				eInvoicePermitIssuedAt: "",
				eInvoicePermitValidUntil: "",
				statutoryDiscountAccountCode: "",
				databaseUpdateNotice: ready.birFunctional
					? ""
					: "E-invoice permit, permit validity, and the statutory discount account need a database update. The rest of this profile can still be saved.",
			}))
			if (ready.birFunctional && records[0]) {
				const extra = rowsFromExecuteResult<{
					eInvoicePermitNo: string | null
					eInvoicePermitIssuedAt: string | null
					eInvoicePermitValidUntil: string | null
					statutoryDiscountAccountCode: string | null
				}>(
					await this.db.execute(sql`
						SELECT e_invoice_permit_no AS "eInvoicePermitNo",
							e_invoice_permit_issued_at::text AS "eInvoicePermitIssuedAt",
							e_invoice_permit_valid_until::text AS "eInvoicePermitValidUntil",
							(SELECT account_code FROM chart_of_accounts WHERE id = companies.statutory_discount_account_id) AS "statutoryDiscountAccountCode"
						FROM companies WHERE id = ${companyId} LIMIT 1
					`)
				)[0]
				if (extra) {
					records[0].eInvoicePermitNo = extra.eInvoicePermitNo ?? ""
					records[0].eInvoicePermitIssuedAt = extra.eInvoicePermitIssuedAt ?? ""
					records[0].eInvoicePermitValidUntil = extra.eInvoicePermitValidUntil ?? ""
					records[0].statutoryDiscountAccountCode = extra.statutoryDiscountAccountCode ?? ""
				}
			}

			return { records, managedFields }
		}

		if (!companyId) return { records: [] }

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
				status: string | null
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
							WHEN '2190' THEN 'Accrue and settle percentage tax when applicable'
							WHEN '5100' THEN 'Record percentage tax expense when applicable'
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
							WHEN '2190' THEN 'Percentage tax, if applicable'
							WHEN '5100' THEN 'Percentage tax, if applicable'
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
							WHEN '2190' THEN 'Optional business tax liability'
							WHEN '5100' THEN 'Optional business tax expense'
							WHEN '3100' THEN 'Equity close'
							WHEN '4000' THEN 'Sales revenue'
							WHEN '4010' THEN 'Service revenue'
							WHEN '4020' THEN 'Returns'
							WHEN '4030' THEN 'Discounts'
							WHEN '5000' THEN 'COGS'
							ELSE ''
						END AS "requiredUse",
						"account_notes" AS "accountNotes",
						"status",
						"is_active" AS "isActive"
					FROM "chart_of_accounts"
					WHERE "company_id" = ${companyId}
					ORDER BY "account_code" ASC
				`)
			).map((row, index) => ({
				...row,
				id: String(row.id),
				referenceNo: `COA-2026-${String(index + 1).padStart(4, "0")}`,
				status: statusLabel(row.status, row.isActive),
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
				status: string | null
			}>(
				await this.db.execute(sql`
					SELECT
						t."id",
						t."code",
						t."name",
						t."tax_type"::text AS "taxType",
						t."rate",
						CASE WHEN coa."id" IS NOT NULL THEN CONCAT(coa."account_code", ' - ', coa."account_name") ELSE '' END AS "outputVatAccount",
						t."effective_from" AS "effectiveFrom",
						t."effective_to" AS "effectiveTo",
						t."is_default" AS "isDefault",
						t."discount_vat_rule" AS "discountVatRule",
						t."tax_notes" AS "taxNotes",
						t."bir_payment_tax_type_code" AS "birPaymentTaxTypeCode",
						t."bir_payment_atc" AS "birPaymentAtc",
						t."status",
						t."is_active" AS "isActive"
					FROM "tax_configurations" t
					LEFT JOIN "chart_of_accounts" coa ON coa."id" = t."output_vat_account_id" AND coa."company_id" = t."company_id"
					WHERE t."company_id" = ${companyId}
					ORDER BY t."created_at" ASC
				`)
			).map((row, index) => ({
				...row,
				id: String(row.id),
				referenceNo: `TAX-2026-${String(index + 1).padStart(4, "0")}`,
				status: statusLabel(row.status, row.isActive),
				rate: (Number(row.rate) * 100).toFixed(4),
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
		if (!companyId) return { accounts: [], rows: [], savedAt: null, status: null }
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
			entryId: number | null
			status: string
			savedAt: string
			accountCode: string
			debit: string
			credit: string
			notes: string
		}>(
			await this.db.execute(sql`
			WITH selected_opening AS (
				SELECT je.id, je.status, je.updated_at FROM gl_journal_entries je
				WHERE ${ownedOpeningEntry(companyId)}
				ORDER BY (je.reference_no IN (${legacyOpeningReference(companyId)}, 'JE-2026-0000')) DESC, je.id DESC LIMIT 1
			)
			SELECT l.entry_id AS "entryId", opening.status AS status, opening.updated_at AS "savedAt",
			 coalesce(a.account_code,'UNMAPPED-LINE-' || l.id::text) AS "accountCode",
			 l.debit_amount AS debit, l.credit_amount AS credit, coalesce(l.remarks,'') AS notes
			FROM selected_opening opening
			LEFT JOIN gl_journal_entry_lines l ON l.entry_id=opening.id
			LEFT JOIN finance_chart_accounts a ON a.id=l.account_id
			ORDER BY l.line_no,l.id
		`)
		)
		const entry = saved[0]
		return {
			accounts,
			rows: saved
				.filter(row => row.entryId !== null)
				.map(row => {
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
			savedAt: entry?.savedAt ?? null,
			status: entry?.status === "Draft" || entry?.status === "Posted" ? entry.status : null,
		}
	}

	async saveOpeningBalances(input: SaveOpeningBalancesInput, userId: string) {
		if (
			!Array.isArray(input?.rows) ||
			input.rows.some(row => !row || typeof row !== "object" || Array.isArray(row))
		)
			throw new BadRequestException("Enter valid non-negative debit and credit amounts.")
		const normalizedRows = normalizeOpeningRows(Array.isArray(input?.rows) ? input.rows : [])
		const totalDebit = normalizedRows.reduce((total, row) => total + row.debit, 0n)
		const totalCredit = normalizedRows.reduce((total, row) => total + row.credit, 0n)

		if (!input.draft && normalizedRows.length === 0) {
			throw new BadRequestException("Enter at least one opening balance line.")
		}

		if (normalizedRows.some(row => row.debit > 0n && row.credit > 0n)) {
			throw new BadRequestException("Each account must use either debit or credit, not both.")
		}

		if (!input.draft && (totalDebit !== totalCredit || totalDebit <= 0n)) {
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
			if (row.debit < 0n || row.credit < 0n)
				throw new BadRequestException("Opening balances cannot be negative.")
		}

		const openingReference = await this.db.transaction(async tx => {
			const [company] = rowsFromExecuteResult<{ id: string }>(
				await tx.execute(sql`SELECT id FROM companies WHERE id = ${companyId} FOR UPDATE`)
			)
			if (!company) throw new NotFoundException("Company profile not found.")
			const [existing] = rowsFromExecuteResult<{ id: number; referenceNo: string }>(
				await tx.execute(sql`
					SELECT je.id, je.reference_no AS "referenceNo" FROM gl_journal_entries je
					WHERE ${ownedOpeningEntry(companyId)}
					ORDER BY (je.reference_no IN (${legacyOpeningReference(companyId)}, 'JE-2026-0000')) DESC, je.id DESC
					LIMIT 1 FOR UPDATE OF je
				`)
			)
			const reference = existing?.referenceNo ?? generatedOpeningReference(companyId)
			for (const row of normalizedRows) {
				const account = companyAccounts.find(account => account.accountCode === row.accountCode)!
				await tx.execute(sql`INSERT INTO finance_chart_accounts (account_code,title,classification,is_active,created_at,updated_at)
					VALUES (${account.accountCode},${account.accountName},${accountTypeLabel(account.accountType)},true,now(),now())
					ON CONFLICT (account_code) DO NOTHING`)
			}

			const now = new Date()

			await tx.execute(sql`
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
			DO NOTHING
		`)

			const candidateCodes = Array.from(
				new Set(normalizedRows.flatMap(row => getAccountCandidates(row.accountCode)))
			)
			const accountRows = await tx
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

			const entryResult = await tx.execute(sql`
				INSERT INTO "gl_journal_entries" (
					"company_id",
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
					${companyId},
					${OPENING_ENTRY_DATE},
					'Opening trial balance',
					${reference},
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
					"company_id" = EXCLUDED."company_id",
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
				WHERE "gl_journal_entries"."description" = 'Opening trial balance'
					AND ("gl_journal_entries"."company_id" = ${companyId}
						OR ("gl_journal_entries"."company_id" IS NULL
							AND "gl_journal_entries"."reference_no" IN (${legacyOpeningReference(companyId)}, 'JE-2026-0000')
							AND EXISTS (SELECT 1 FROM users creator
								WHERE creator.id = "gl_journal_entries"."created_by_id" AND creator.company_id = ${companyId})))
				RETURNING "id"
			`)
			const [entry] = rowsFromExecuteResult<{ id: number }>(entryResult)
			if (!entry)
				throw new ConflictException(
					"This opening balance reference belongs to another company or document. No balances were changed."
				)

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
						${formatMoneyCents(row.debit)},
						${formatMoneyCents(row.credit)},
						${formatMoneyCents(row.debit || row.credit)},
						${row.notes || `Opening balance for ${row.accountName || row.resolvedCode || row.accountCode}`},
						${now},
						${now}
					)
				`)
			}
			return reference
		})

		return {
			ok: true,
			referenceNo: openingReference,
			totalDebit: Number(formatMoneyCents(totalDebit)),
			totalCredit: Number(formatMoneyCents(totalCredit)),
			status: input.draft ? ("Draft" as const) : ("Posted" as const),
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
		const scoped = getWorkspaceActor(userId)
		if (scoped) return scoped.companyId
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

	private async ensureCompanyForUser(
		userId: string,
		draft: SetupDraft = {},
		options: { requireAdmin?: boolean; validateProfile?: boolean } = {}
	) {
		try {
			return await this.db.transaction(async tx =>
				this.saveCompanyForUser(userId, draft, tx, options)
			)
		} catch (error) {
			const pg = error as { code?: string; cause?: { code?: string } }
			if (pg.code === "23505" || pg.cause?.code === "23505")
				throw new ConflictException("TIN is already used by another company profile.")
			throw error
		}
	}

	private async saveCompanyForUser(
		userId: string,
		draft: SetupDraft,
		db: DBClient,
		options: { requireAdmin?: boolean; validateProfile?: boolean }
	) {
		const now = new Date()
		// Serialize company creation for this user, including simultaneous skip/preset clicks.
		const homeActor = rowsFromExecuteResult<{
			companyId: string | null
			isAdmin: boolean
			email: string
		}>(
			await db.execute(sql`SELECT company_id AS "companyId", "isAdmin" AS "isAdmin", lower(email) AS email
				FROM users WHERE id = ${userId} FOR UPDATE`)
		)[0]
		const scoped = getWorkspaceActor(userId)
		const actor =
			homeActor && scoped
				? { ...homeActor, companyId: scoped.companyId, isAdmin: scoped.isAdmin }
				: homeActor
		if (!actor) throw new ForbiddenException("An authenticated company administrator is required.")
		let existingCompanyId = actor.companyId
		const shouldUpdateCompany = hasCompanyDraftValues(draft)
		if ((options.requireAdmin || !existingCompanyId || shouldUpdateCompany) && !actor.isAdmin)
			throw new ForbiddenException("Company administrator access is required for Company Profile.")
		if (options.validateProfile) {
			validateCompanyProfileDraft(draft)
			const status = typeof draft.status === "string" ? draft.status.trim().toLowerCase() : ""
			if (!status || status === "draft") draft = { ...draft, status: "Active" }
		}

		if (existingCompanyId === "quanby-company-demo" && actor.email !== "admin@quanby.com") {
			existingCompanyId = null
		}

		if (existingCompanyId && !shouldUpdateCompany) {
			return existingCompanyId
		}

		if (!actor.isAdmin)
			throw new ForbiddenException("Company administrator access is required to create a company.")

		let previousProfile: Record<string, unknown> | null = null
		if (existingCompanyId) {
			const current = rowsFromExecuteResult<{ profile: Record<string, unknown> }>(
				await db.execute(
					sql`SELECT to_jsonb(c) AS profile FROM companies c WHERE c.id = ${existingCompanyId} FOR UPDATE`
				)
			)[0]?.profile
			if (!current) throw new NotFoundException("Company profile not found.")
			previousProfile = current
			const saved = Object.fromEntries(
				COMPANY_DRAFT_KEYS.map(key => [
					key,
					current[key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`)],
				])
			)
			draft = { ...saved, ...draft }
		}
		const normalizedScope = issuingScope(draft.issuingScope)
		const provider = await loadSystemProviderProfile(db)
		const company = {
			...normalizeCompanyCorTaxDetails(draft),
			legalName: stringValue(draft, "legalName", ""),
			tradeName: stringValue(draft, "tradeName", ""),
			logoUrl: stringValue(draft, "logoUrl", ""),
			logoAlt: `${stringValue(draft, "tradeName", stringValue(draft, "legalName", "Company"))} logo`,
			profileAccentColor: stringValue(draft, "profileAccentColor", "#0b5fff"),
			tin: stringValue(draft, "tin", `PENDING:${crypto.randomUUID()}`),
			branchCode: stringValue(draft, "branchCode", "00000"),
			tinIssuanceDate: nullableStringValue(draft, "tinIssuanceDate"),
			registeringOffice:
				stringValue(draft, "registeringOffice", "").toLowerCase().replace(/[_-]/g, " ") ===
				"head office"
					? "head_office"
					: stringValue(draft, "registeringOffice", "").toLowerCase() === "branch"
						? "branch"
						: null,
			rdoCode: stringValue(draft, "rdoCode", ""),
			birCertificateOfRegistrationNo: stringValue(draft, "birCertificateOfRegistrationNo", ""),
			ptuAccreditationNo: stringValue(draft, "ptuAccreditationNo", ""),
			businessStyle: stringValue(draft, "businessStyle", ""),
			businessAddress: stringValue(draft, "businessAddress", ""),
			zipCode: stringValue(draft, "zipCode", ""),
			registeredEmail: stringValue(draft, "registeredEmail", ""),
			registeredPhone: stringValue(draft, "registeredPhone", ""),
			businessTaxRegime: businessTaxRegime(draft.businessTaxRegime),
			vatTaxpayerClassification: vatTaxpayerClassification(draft.vatTaxpayerClassification),
			taxRelief:
				typeof draft.taxRelief === "string" &&
				["yes", "no"].includes(draft.taxRelief.trim().toLowerCase())
					? draft.taxRelief.trim().toLowerCase()
					: "",
			taxReliefDetails: stringValue(draft, "taxReliefDetails", ""),
			...provider,
			status: companyStatus(draft.status),
			issuingScope: normalizedScope,
			invoiceStrategy: invoiceStrategyForScope(),
			dtiPsicDescriptor: stringValue(draft, "dtiPsicDescriptor", ""),
			defaultGoodsInvoiceTitle: "Sales Invoice",
			defaultServicesInvoiceTitle: "Service Invoice",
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
					"tin_issuance_date" = ${company.tinIssuanceDate}::date,
					"registering_office" = ${company.registeringOffice},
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
					"taxpayer_type" = ${company.taxpayerType},
					"psic_code" = ${company.psicCode},
					"business_registration_category" = ${company.businessRegistrationCategory},
					"business_registration_date" = ${company.businessRegistrationDate}::date,
					"registered_tax_types" = ${JSON.stringify(company.registeredTaxTypes)}::jsonb,
					"status" = ${company.status}::company_status,
					"issuing_scope" = ${company.issuingScope}::issuing_scope,
					"invoice_strategy" = ${company.invoiceStrategy}::invoice_strategy,
					"dti_psic_descriptor" = ${company.dtiPsicDescriptor || null},
					"default_goods_invoice_title" = ${company.defaultGoodsInvoiceTitle || null},
					"default_services_invoice_title" = ${company.defaultServicesInvoiceTitle || null},
					"updated_at" = ${now}
				WHERE "id" = ${existingCompanyId}
			`)
			await this.recordCompanySettings(
				db,
				userId,
				existingCompanyId,
				"update",
				company,
				previousProfile
			)
			await this.persistBirCompanyFields(db, existingCompanyId, draft, previousProfile)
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
			throw new ConflictException("TIN is already used by another company profile.")
		}

		const inserted = rowsFromExecuteResult<{ id: string }>(
			await db.execute(sql`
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
					"tin_issuance_date",
					"registering_office",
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
					"taxpayer_type",
					"psic_code",
					"business_registration_category",
					"business_registration_date",
					"registered_tax_types",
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
					${company.tinIssuanceDate}::date,
					${company.registeringOffice},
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
					${company.taxpayerType},
					${company.psicCode},
					${company.businessRegistrationCategory},
					${company.businessRegistrationDate}::date,
					${JSON.stringify(company.registeredTaxTypes)}::jsonb,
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

		await db.execute(sql`
			UPDATE "users"
			SET "company_id" = ${inserted.id}
			WHERE "id" = ${userId}
		`)

		await this.recordCompanySettings(db, userId, inserted.id, "create", company, null)
		await this.persistBirCompanyFields(db, inserted.id, draft, null)
		return inserted.id
	}

	private async persistBirCompanyFields(
		db: DBClient,
		companyId: string,
		draft: SetupDraft,
		previousProfile: Record<string, unknown> | null
	) {
		const ready = await schemaCapability(db)
		if (!ready.birFunctional) return
		const accountId = await statutoryDiscountAccountId(db, companyId, draft, previousProfile)
		await db.execute(sql`
			UPDATE companies
			SET e_invoice_permit_no = ${nullableStringValue(draft, "eInvoicePermitNo")},
				e_invoice_permit_issued_at = ${nullableStringValue(draft, "eInvoicePermitIssuedAt")}::date,
				e_invoice_permit_valid_until = ${nullableStringValue(draft, "eInvoicePermitValidUntil")}::date,
				statutory_discount_account_id = ${accountId}
			WHERE id = ${companyId}
		`)
	}

	private async recordCompanySettings(
		db: DBClient,
		userId: string,
		companyId: string,
		action: "create" | "update",
		company: {
			legalName: string
			tradeName: string
			status: string
			issuingScope: string
			tin: string
			registeredEmail: string
			registeredPhone: string
			businessAddress: string
		},
		before: Record<string, unknown> | null
	) {
		await recordWorkspaceAudit(db, {
			companyId,
			userId,
			action,
			module: "company-profile",
			entityName: "company",
			entityId: companyId,
			activity: `${action === "create" ? "Created" : "Updated"} company profile ${company.legalName}`,
			oldValues: before
				? {
						legalName: before.legal_name ?? null,
						tradeName: before.trade_name ?? null,
						status: before.status ?? null,
						tin: before.tin ?? null,
						registeredEmail: before.registered_email ?? null,
						registeredPhone: before.registered_phone ?? null,
						businessAddress: before.business_address ?? null,
					}
				: null,
			newValues: {
				legalName: company.legalName,
				tradeName: company.tradeName,
				status: company.status,
				issuingScope: company.issuingScope,
				tin: company.tin,
				registeredEmail: company.registeredEmail,
				registeredPhone: company.registeredPhone,
				businessAddress: company.businessAddress,
			},
		})
	}

	private async upsertAccount(
		companyId: string,
		accountCode: string,
		accountName: string,
		type: string,
		balance: string,
		isPostingAccount = true,
		executor: Pick<typeof this.db, "execute"> = this.db,
		draft: SetupDraft = {},
		insertOnly = false
	) {
		const now = new Date()
		const status = accountStatus(draft.status)
		const result = await executor.execute(sql`
			INSERT INTO "chart_of_accounts" (
				"company_id",
				"account_code",
				"account_name",
				"account_type",
				"normal_balance",
				"is_posting_account",
				"is_system_required",
				"is_active",
				"status",
				"account_notes",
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
				${booleanFromYesNo(draft.isSystemRequired, false)},
				${status === "active"},
				${status},
				${nullableStringValue(draft, "accountNotes")},
				${now},
				${now}
			)
			ON CONFLICT ("company_id", "account_code")
			${
				insertOnly
					? sql`DO NOTHING`
					: sql`
			DO UPDATE SET
				"account_name" = EXCLUDED."account_name",
				"account_type" = EXCLUDED."account_type",
				"normal_balance" = EXCLUDED."normal_balance",
				"is_posting_account" = EXCLUDED."is_posting_account",
				"is_system_required" = EXCLUDED."is_system_required",
				"is_active" = EXCLUDED."is_active",
				"status" = EXCLUDED."status",
				"account_notes" = EXCLUDED."account_notes",
				"updated_at" = EXCLUDED."updated_at"
			`
			}
			${insertOnly ? sql`RETURNING id` : sql``}
		`)
		if (insertOnly && !rowsFromExecuteResult(result).length)
			throw new ConflictException("This code already exists in your company.")
	}

	private async ensureRequiredAccounts(companyId: string, draft: SetupDraft = {}) {
		const draftCode = stringValue(draft, "accountCode", "")
		const draftName = stringValue(draft, "accountName", "")
		if (draftCode && draftName) {
			await this.upsertAccount(
				companyId,
				draftCode,
				draftName,
				accountType(draft.accountType),
				normalBalance(draft.normalBalance, draft.accountType),
				booleanFromYesNo(draft.isPostingAccount, true),
				this.db,
				draft,
				true
			)
		}
	}

	private async upsertTaxCode(
		companyId: string,
		outputVatAccountId: number | null,
		code: string,
		name: string,
		type: string,
		rate: string,
		isDefault: boolean,
		effectiveFrom = new Date(),
		birPaymentTaxTypeCode: string | null | undefined = undefined,
		birPaymentAtc: string | null | undefined = undefined,
		executor: Pick<typeof this.db, "execute"> = this.db,
		draft: SetupDraft = {},
		insertOnly = false
	) {
		const now = new Date()
		const status = accountStatus(draft.status)
		const result = await executor.execute(sql`
			INSERT INTO "tax_configurations" (
				"company_id",
				"code",
				"name",
				"tax_type",
				"rate",
				"output_vat_account_id",
				"is_default",
				"is_active",
				"status",
				"effective_from",
				"effective_to",
				"discount_vat_rule",
				"tax_notes",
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
				${status === "active"},
				${status},
				${effectiveFrom},
				${taxDate(draft.effectiveTo, "Effective-to date")},
				${nullableStringValue(draft, "discountVatRule")},
				${nullableStringValue(draft, "taxNotes")},
				${birPaymentTaxTypeCode ?? null},
				${birPaymentAtc ?? null},
				${now},
				${now}
			)
			ON CONFLICT ("company_id", "code")
			${
				insertOnly
					? sql`DO NOTHING`
					: sql`
			DO UPDATE SET
				"name" = EXCLUDED."name",
				"tax_type" = EXCLUDED."tax_type",
				"rate" = EXCLUDED."rate",
				"output_vat_account_id" = EXCLUDED."output_vat_account_id",
				"is_default" = EXCLUDED."is_default",
				"is_active" = EXCLUDED."is_active",
				"status" = EXCLUDED."status",
				"effective_from" = EXCLUDED."effective_from",
				"effective_to" = EXCLUDED."effective_to",
				"discount_vat_rule" = EXCLUDED."discount_vat_rule",
				"tax_notes" = EXCLUDED."tax_notes",
				"bir_payment_tax_type_code" = CASE
					WHEN ${birPaymentTaxTypeCode === undefined} THEN "tax_configurations"."bir_payment_tax_type_code"
					ELSE EXCLUDED."bir_payment_tax_type_code"
				END,
				"bir_payment_atc" = CASE
					WHEN ${birPaymentAtc === undefined} THEN "tax_configurations"."bir_payment_atc"
					ELSE EXCLUDED."bir_payment_atc"
				END,
				"updated_at" = EXCLUDED."updated_at"
			`
			}
			${insertOnly ? sql`RETURNING id` : sql``}
		`)
		if (insertOnly && !rowsFromExecuteResult(result).length)
			throw new ConflictException("This code already exists in your company.")
	}

	private async ensureTaxConfigurations(companyId: string, draft: SetupDraft = {}) {
		const draftCode = stringValue(draft, "code", "")
		const draftName = stringValue(draft, "name", "")
		const values = draftCode && draftName ? taxDraftValues(draft) : undefined
		const outputCode = stringValue(draft, "outputVatAccount", "").split(" - ")[0]?.trim()
		if (values && !outputCode && values.type === "vatable")
			throw new BadRequestException("Choose an Output VAT account in your company.")
		const effectiveFrom = values?.effectiveFrom ?? new Date()

		if (draftCode && draftName && values) {
			await this.validateTaxRegistration(companyId, values.type, values.rate)
			const [outputAccount] = outputCode
				? rowsFromExecuteResult<{ id: number }>(
						await this.db.execute(
							sql`SELECT id FROM chart_of_accounts WHERE company_id = ${companyId} AND account_code = ${outputCode} LIMIT 1`
						)
					)
				: []
			if (outputCode && !outputAccount)
				throw new BadRequestException("Choose an Output VAT account in your company.")
			const outputVatAccountId = outputAccount?.id ?? null
			await this.upsertTaxCode(
				companyId,
				outputVatAccountId,
				draftCode,
				draftName,
				values.type,
				values.rate,
				values.isDefault,
				effectiveFrom,
				nullableStringValue(draft, "birPaymentTaxTypeCode"),
				nullableStringValue(draft, "birPaymentAtc"),
				this.db,
				draft,
				true
			)
		}
	}

	private async validateTaxRegistration(
		companyId: string,
		type: string,
		rate: string,
		executor: Pick<typeof this.db, "execute"> = this.db
	) {
		const [company] = rowsFromExecuteResult<{ businessTaxRegime?: string }>(
			await executor.execute(
				sql`SELECT business_tax_regime AS "businessTaxRegime" FROM companies WHERE id = ${companyId} LIMIT 1`
			)
		)
		if (!company) throw new NotFoundException("Company not found.")
		if (businessTaxRegime(company?.businessTaxRegime) === "non_vat") {
			if (type === "vatable" || type === "zero_rated")
				throw new BadRequestException(
					"NON-VAT companies cannot configure VATable or zero-rated sales. Choose Non-VAT, Exempt sales, or Out of Scope."
				)
			if (Number(rate) !== 0)
				throw new BadRequestException(
					"NON-VAT invoice tax rates must be zero. Percentage tax is the seller's liability and is not added to the invoice."
				)
		}
	}

	private async markSavedSetupStep(companyId: string, userId: string, step: SetupStep) {
		const columns = await this.getTableColumns("setup_checklist")
		const column = {
			company: "company_profile_completed",
			accounts: "chart_of_accounts_completed",
			tax: "tax_configuration_completed",
		}[step]
		if (!columns.has("company_id") || !columns.has(column)) return
		const existing = rowsFromExecuteResult<{ status: string; companyMarkedComplete: boolean }>(
			await this.db.execute(sql`
				SELECT checklist.status, (company.setup_completed_at IS NOT NULL) AS "companyMarkedComplete"
				FROM companies company LEFT JOIN setup_checklist checklist ON checklist.company_id = company.id
				WHERE company.id = ${companyId}
			`)
		)[0]
		if (existing?.status === "complete" || existing?.companyMarkedComplete) return
		// A save by another company member never clears previously completed work.
		await this.db.execute(sql`
			INSERT INTO setup_checklist (company_id, ${quotedColumn(column)}, completed_by_id)
			VALUES (${companyId}, true, ${userId})
			ON CONFLICT (company_id) DO UPDATE SET
				${quotedColumn(column)} = true, updated_at = now()
		`)
	}

	private async loadSetupCompletionState(userId: string): Promise<SetupCompletionState> {
		return loadSetupCompletionState(this.db, { userId })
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
