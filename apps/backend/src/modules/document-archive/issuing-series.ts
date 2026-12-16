import { sql } from "drizzle-orm"

import {
	fiveDigitBranchCode,
	HEAD_OFFICE_SERIES_CODE,
	seriesBranchCode,
} from "@repo/contracts/bir-functional"
import { normalizeInvoiceNumberDigits } from "@repo/contracts/receipt-template"

type Row = Record<string, any>
type Executable = { execute(query: any): Promise<any> }

export interface SeriesFacts {
	documentType: string
	startNo: number
	nextNo: number
	endNo: number
	isActive?: boolean | null
	status?: string | null
	/** Only a branch series prints its prefix. */
	printedPrefix?: string | null
}

/** The type posting numbers by: an older general invoice counts as a sales invoice. */
export function seriesDocumentType(documentType: unknown) {
	return documentType === "service_invoice" || documentType === "commercial_invoice"
		? documentType
		: "sales_invoice"
}

/**
 * The series that numbers this invoice: `000` is the head office (company) series.
 * A number keeps the code saved with it. A draft uses its branch's code, as posting
 * will. Null means the branch has no usable code, so nothing may be printed for it.
 */
export function invoiceSeriesCode(input: {
	savedCode?: string | null
	/** The `branches` row as stored, or null when the invoice names no branch. */
	branch?: Row | null
	number: string
}): string | null {
	const saved = input.savedCode?.trim()
	if (input.number && saved) return seriesBranchCode(saved)
	const branch = input.branch
	if (!branch) return HEAD_OFFICE_SERIES_CODE
	if (branch.is_head_office === true) return HEAD_OFFICE_SERIES_CODE
	const code = String(branch.series_code || branch.code || "").trim()
	return code ? seriesBranchCode(code) : null
}

/** Empty before the branch numbering update: `series_code` arrived with its permit columns. */
export async function loadBranchSeries(
	db: Executable,
	input: { companyId: string; code: string | null; branch?: Row | null; documentType: unknown }
): Promise<Row[]> {
	if (!input.code || input.code === HEAD_OFFICE_SERIES_CODE) return []
	if (!input.branch || !("series_code" in input.branch)) return []
	const result = await db.execute(sql`
		SELECT to_jsonb(s) AS series FROM branch_document_series s
		WHERE s.company_id = ${input.companyId}
			AND s.branch_code IN (${input.code}, ${fiveDigitBranchCode(input.code)})
			AND s.document_type = ${seriesDocumentType(input.documentType)}
	`)
	const rows: Row[] = Array.isArray(result) ? result : (result?.rows ?? [])
	return rows.map(row => row.series)
}

export const storedSeriesFacts = (row: Row): SeriesFacts => ({
	documentType: String(row.document_type),
	startNo: Number(row.start_no),
	nextNo: Number(row.next_no),
	endNo: Number(row.end_no),
	isActive: row.is_active,
	status: row.status,
	printedPrefix: printedSeriesPrefix(row),
})

/** The company series numbers without its prefix, so a saved company prefix is never printed. */
export function printedSeriesPrefix(row: Row) {
	return row.branch_code === undefined ? "" : String(row.prefix ?? "").trim()
}

function holdsNumber(series: SeriesFacts, number: string) {
	const prefix = series.printedPrefix ?? ""
	const body = number.startsWith(prefix) ? number.slice(prefix.length) : ""
	const serial = /^\d+$/.test(body) ? Number(body) : NaN
	return (
		Number.isSafeInteger(serial) && serial > 0 && serial >= series.startNo && serial <= series.endNo
	)
}

/**
 * The one series an invoice was numbered from, or that a draft will be numbered
 * from. Retired rows still name the numbers they issued. A missing or ambiguous
 * match gives none: a range is never borrowed.
 */
export function selectIssuingSeries<T>(
	rows: T[],
	facts: (row: T) => SeriesFacts,
	invoice: { documentType: unknown; number: string }
): T | undefined {
	const type = seriesDocumentType(invoice.documentType)
	const possible = rows
		.map(row => ({ row, facts: facts(row) }))
		.filter(({ facts: series }) =>
			invoice.number
				? holdsNumber(series, invoice.number)
				: series.isActive === true && (series.status ?? "active") === "active"
		)
	const exact = possible.filter(({ facts: series }) => series.documentType === type)
	const candidates = exact.length
		? exact
		: possible.filter(({ facts: series }) => series.documentType === "invoice")
	const [match] = candidates
	if (!match || candidates.length > 1) return undefined
	// Posting refuses a used-up series, so a draft does not promise it.
	if (!invoice.number && !(match.facts.nextNo <= match.facts.endNo)) return undefined
	return match.row
}

/** A saved number keeps its issued width even after the company changes its setting. */
export function approvedSeriesRange(
	range: { startNo: number; endNo: number },
	print: { number: string; digits?: unknown; prefix?: string }
) {
	const prefix = print.prefix ?? ""
	const width = print.number
		? Math.max(6, print.number.length - prefix.length)
		: normalizeInvoiceNumberDigits(print.digits)
	const show = (serial: number) => `${prefix}${String(serial).padStart(width, "0")}`
	return `${show(range.startNo)} to ${show(range.endNo)}`
}
