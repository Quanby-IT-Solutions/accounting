import { BadRequestException } from "@nestjs/common"
import { createHash } from "node:crypto"
import { sql } from "drizzle-orm"

import type { DBClient } from "@repo/db/client"

import type { V1Outputs } from "@/config/contract-types"
import { businessDateKey } from "@/modules/v1/sales-controls/business-day"

import { assertBirPeriod, cents, centsMoney, roundDivide } from "./bir-compliance.rules"

type SourceReview = NonNullable<V1Outputs["birForms"]["prefill"]["sourceReview"]>
export type Bir1701LedgerRow = {
	entryId: number
	entryDate: Date | string
	referenceNo: string
	sourceModule: string | null
	sourceDocumentType: string | null
	sourceDocumentId: string | null
	lineId: number | null
	accountCode: string | null
	accountName: string | null
	accountType: string | null
	debit: string | null
	credit: string | null
}

const knownAccountTypes = new Set([
	"asset",
	"liability",
	"equity",
	"income",
	"contra_income",
	"expense",
])
const MAX_ACCOUNT_DETAILS = 100
const MAX_REVIEW_WARNINGS = 50

export function annual1701Year(periodStart: string, periodEnd: string) {
	try {
		assertBirPeriod(periodStart, periodEnd)
	} catch (error) {
		throw new BadRequestException(
			error instanceof Error ? error.message : "Choose a valid annual period."
		)
	}
	const year = Number(periodStart.slice(0, 4))
	if (year < 2018)
		throw new BadRequestException(
			"The current Form 1701 template supports filing years from 2018 onward. Use the correct historical form for earlier years."
		)
	if (periodStart !== `${year}-01-01` || periodEnd !== `${year}-12-31`)
		throw new BadRequestException(
			"1701 autofill requires one complete calendar year, January 1 through December 31. Prepare short-period returns manually."
		)
	return year
}

/** These facts have no verified company-profile or income-tax mapping in the system. */
export function unresolved1701Fields(): SourceReview["unresolvedFields"] {
	return [
		{
			field: "taxpayerType",
			reason:
				"Verify the individual taxpayer category and Form 1701 applicability; free-text COR details do not establish it.",
		},
		{
			field: "taxpayerLastName",
			reason:
				"Personal name parts are not stored; do not infer a surname from the registered name.",
		},
		{ field: "dateOfBirth", reason: "Date of birth is not stored in Company Profile." },
		{ field: "taxpayerCitizenship", reason: "Citizenship is not stored in Company Profile." },
		{
			field: "civilStatus",
			reason: "Civil status and spouse income must be verified for the filing year.",
		},
		{
			field: "taxpayerTaxRate",
			reason:
				"Verify the annual income-tax election and eligibility. Non-VAT registration does not establish an 8% election.",
		},
		{
			field: "taxpayerDeductionMethod",
			reason:
				"Verify the year's deduction election; book expenses do not establish tax deductibility.",
		},
		{
			field: "taxpayerGraduated",
			reason:
				"Sales, returns, cost of sales and other tax lines require approved mappings and confirmation of the taxpayer's accounting method.",
		},
		{
			field: "taxpayerEightPercent",
			reason:
				"Taxable sales or actual/constructive receipts require a verified election, accounting method and tax-line mapping.",
		},
		{
			field: "taxpayerOrdinaryDeductions",
			reason:
				"Generic expense accounts do not establish the allowed income-tax deduction categories.",
		},
		{
			field: "taxpayerCredits",
			reason:
				"Verify prior returns, payment proofs and withholding certificates; customer collections and quarterly tax liabilities are not income-tax credits.",
		},
		{
			field: "spouse",
			reason:
				"Spouse, employer, compensation, special deductions, losses, tax relief and payment facts must be supplied from supporting records.",
		},
	]
}

export function reviewAnnual1701Ledger(
	companyId: string,
	periodStart: string,
	periodEnd: string,
	rows: Bir1701LedgerRow[],
	now = new Date()
): SourceReview {
	const year = annual1701Year(periodStart, periodEnd)
	const warnings = [
		"Book totals cover only records posted in this system; they do not establish a complete annual return, tax eligibility or a nil return.",
	]
	if (periodEnd >= businessDateKey(now))
		warnings.push(
			"The selected year is not yet complete. These are posted records available to date, not a complete annual income-tax return."
		)
	const problems = new Set<string>()
	const entries = new Map<number, { debit: bigint; credit: bigint; lines: number }>()
	const accounts = new Map<
		string,
		{ accountName: string; accountType: string; debit: bigint; credit: bigint }
	>()
	let shortenedDetail = false
	const detailText = (value: string, maximum: number) => {
		if (value.length <= maximum) return value
		shortenedDetail = true
		return `${value.slice(0, maximum)}…`
	}
	let lineCount = 0,
		revenue = 0n,
		contra = 0n,
		expenses = 0n,
		hasIncomeActivity = false
	for (const row of rows) {
		const journalLabel = detailText(row.referenceNo, 80)
		const entry = entries.get(row.entryId) ?? { debit: 0n, credit: 0n, lines: 0 }
		entries.set(row.entryId, entry)
		if (row.lineId === null) {
			problems.add(`Posted journal ${journalLabel} has no financial lines.`)
			continue
		}
		lineCount++
		entry.lines++
		let debit: bigint, credit: bigint
		try {
			debit = cents(row.debit ?? "invalid", "Recorded debit")
			credit = cents(row.credit ?? "invalid", "Recorded credit")
			if (debit < 0n || credit < 0n || (debit !== 0n && credit !== 0n))
				throw new Error("Invalid journal line")
		} catch {
			problems.add(`Posted journal ${journalLabel} contains an invalid debit or credit.`)
			continue
		}
		entry.debit += debit
		entry.credit += credit
		if (
			!row.accountCode ||
			!row.accountName ||
			!row.accountType ||
			!knownAccountTypes.has(row.accountType)
		) {
			problems.add(
				`Posted journal ${journalLabel} has a line without a company-owned chart-of-accounts mapping.`
			)
			continue
		}
		const account = accounts.get(row.accountCode) ?? {
			accountName: row.accountName,
			accountType: row.accountType,
			debit: 0n,
			credit: 0n,
		}
		account.debit += debit
		account.credit += credit
		accounts.set(row.accountCode, account)
		if (row.accountType === "income") revenue += credit - debit
		if (row.accountType === "contra_income") contra += debit - credit
		if (row.accountType === "expense") expenses += debit - credit
		if (
			["income", "contra_income", "expense"].includes(row.accountType) &&
			(debit !== 0n || credit !== 0n)
		)
			hasIncomeActivity = true
	}
	for (const [id, entry] of entries) {
		if (entry.lines < 2 || entry.debit !== entry.credit)
			problems.add(
				`Posted journal #${id} is incomplete or unbalanced. Review its recorded lines before income-tax autofill.`
			)
	}
	let accountTotals: SourceReview["accountTotals"] = []
	let bookRevenue = "0.00",
		bookContraRevenue = "0.00",
		bookExpenses = "0.00",
		bookNetIncome = "0.00"
	try {
		accountTotals = [...accounts]
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([accountCode, account]) => ({
				accountCode,
				accountName: account.accountName,
				accountType: account.accountType,
				debit: centsMoney(account.debit),
				credit: centsMoney(account.credit),
			}))
		bookRevenue = centsMoney(revenue)
		bookContraRevenue = centsMoney(contra)
		bookExpenses = centsMoney(expenses)
		bookNetIncome = centsMoney(revenue - contra - expenses)
	} catch {
		problems.add("Annual book totals exceed the supported monetary range.")
	}
	const status = problems.size ? "blocked" : hasIncomeActivity ? "available" : "empty"
	if (status !== "available") {
		accountTotals = []
		bookRevenue = bookContraRevenue = bookExpenses = bookNetIncome = "0.00"
	}
	if (status === "empty")
		warnings.push(
			"No validated posted income or expense activity is available for this year. Financial fields remain blank; this is not a verified nil return."
		)
	if (accountTotals.length > MAX_ACCOUNT_DETAILS)
		warnings.push(
			`Account review details are limited to ${MAX_ACCOUNT_DETAILS} accounts; ${accountTotals.length - MAX_ACCOUNT_DETAILS} additional accounts are omitted. Annual totals, counts and source hash include all recorded lines.`
		)
	accountTotals = accountTotals.slice(0, MAX_ACCOUNT_DETAILS).map(account => ({
		...account,
		accountCode: detailText(account.accountCode, 200),
		accountName: detailText(account.accountName, 300),
	}))
	if (shortenedDetail)
		warnings.push(
			"Some review labels or references are shortened for display. The source hash uses the complete recorded facts."
		)
	let reviewWarnings = [...warnings, ...problems]
	if (reviewWarnings.length > MAX_REVIEW_WARNINGS)
		reviewWarnings = [
			...reviewWarnings.slice(0, MAX_REVIEW_WARNINGS - 1),
			`${reviewWarnings.length - (MAX_REVIEW_WARNINGS - 1)} additional review warnings are omitted. Review details are truncated; validation, financial calculations, counts and source hash use all recorded lines.`,
		]
	const normalizedRows = rows.map(row => ({
		...row,
		entryDate: row.entryDate instanceof Date ? row.entryDate.toISOString() : row.entryDate,
	}))
	return {
		kind: "posted_annual_ledger",
		companyId,
		filingYear: year,
		periodStart,
		periodEnd,
		generatedAt: now.toISOString(),
		status,
		entryCount: entries.size,
		lineCount,
		sourceHash: createHash("sha256")
			.update(
				JSON.stringify({
					version: "1701-books-v1",
					companyId,
					periodStart,
					periodEnd,
					rows: normalizedRows,
				})
			)
			.digest("hex"),
		accountTotals,
		bookRevenue,
		bookContraRevenue,
		bookExpenses,
		bookNetIncome,
		unresolvedFields: unresolved1701Fields(),
		warnings: reviewWarnings,
	}
}

export async function loadAnnual1701Ledger(
	db: Pick<DBClient, "execute">,
	companyId: string,
	periodStart: string,
	periodEnd: string
) {
	annual1701Year(periodStart, periodEnd)
	const result = await db.execute(sql`
		SELECT e.id AS "entryId",e.entry_date AS "entryDate",e.reference_no AS "referenceNo",
		 e.source_module AS "sourceModule",e.source_document_type AS "sourceDocumentType",e.source_document_id AS "sourceDocumentId",
		 l.id AS "lineId",a.account_code AS "accountCode",a.account_name AS "accountName",a.account_type AS "accountType",
		 l.debit_amount::text AS debit,l.credit_amount::text AS credit
		 FROM gl_journal_entries e
		 LEFT JOIN gl_journal_entry_lines l ON l.entry_id=e.id
		 LEFT JOIN finance_chart_accounts f ON f.id=l.account_id
		 LEFT JOIN chart_of_accounts a ON a.company_id=e.company_id AND a.account_code=f.account_code
		 WHERE e.company_id=${companyId} AND e.status IN ('Posted','Reversed')
		 AND e.entry_date>=(${periodStart}::date::timestamp-interval '8 hours')
		 AND e.entry_date<((${periodEnd}::date+1)::timestamp-interval '8 hours')
		 ORDER BY e.entry_date,e.id,l.line_no,l.id
	`)
	const rows = (Array.isArray(result) ? result : result.rows) as Bir1701LedgerRow[]
	return reviewAnnual1701Ledger(companyId, periodStart, periodEnd, rows)
}

export function wholePesoBookIncome(source: SourceReview) {
	return String(roundDivide(cents(source.bookNetIncome), 100n))
}
