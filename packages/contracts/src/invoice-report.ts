export type InvoiceReportAmountFacts = {
	/** Server admission: confirmed, issued electronic invoices only. */
	includedInFinancials: boolean
	originalAmount: string
	postedCreditMemoAmount: string
	/** Old standalone financial refunds; linked credit-memo settlements are excluded. */
	postedStandaloneRefundAmount: string
	/** Actual tender returned, including settlements of a previously posted credit memo. */
	postedTenderRefundAmount: string
	/** Recorded remaining charge after credits and applied settlements, derived by the server. */
	outstandingAmount: string
}

export type InvoiceReportAmounts = {
	includedInFinancials: boolean
	originalAmount: string
	creditAmount: string
	netAmount: string
	outstandingAmount: string
	tenderRefundAmount: string
}
export type InvoiceReportAmountTotals = Omit<InvoiceReportAmounts, "includedInFinancials">

function cents(value: string): bigint {
	if (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value))
		throw new Error("INVOICE_REPORT_AMOUNT_INVALID")
	const [whole, fraction = ""] = value.split(".")
	return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))
}

function money(value: bigint): string {
	return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`
}

/** Recorded source amounts only: tender settlement does not create a second financial credit. */
export function deriveInvoiceReportAmounts(facts: InvoiceReportAmountFacts): InvoiceReportAmounts {
	if (typeof facts.includedInFinancials !== "boolean")
		throw new Error("INVOICE_REPORT_ADMISSION_REQUIRED")
	const original = cents(facts.originalAmount)
	const credits = cents(facts.postedCreditMemoAmount) + cents(facts.postedStandaloneRefundAmount)
	const tenderRefunds = cents(facts.postedTenderRefundAmount)
	const outstanding = cents(facts.outstandingAmount)
	if (!facts.includedInFinancials)
		return {
			includedInFinancials: false,
			originalAmount: money(original),
			creditAmount: "0.00",
			netAmount: "0.00",
			outstandingAmount: "0.00",
			tenderRefundAmount: money(tenderRefunds),
		}
	if (credits > original) throw new Error("INVOICE_REPORT_CREDITS_EXCEED_ORIGINAL")
	const net = original - credits
	if (outstanding > net) throw new Error("INVOICE_REPORT_OUTSTANDING_EXCEEDS_NET")
	return {
		includedInFinancials: true,
		originalAmount: money(original),
		creditAmount: money(credits),
		netAmount: money(net),
		outstandingAmount: money(outstanding),
		tenderRefundAmount: money(tenderRefunds),
	}
}

/** Sales totals use admitted rows; verified tender refunds remain across all filtered rows. */
export function sumInvoiceReportAmounts(
	rows: readonly InvoiceReportAmounts[]
): InvoiceReportAmountTotals {
	const totals = {
		originalAmount: 0n,
		creditAmount: 0n,
		netAmount: 0n,
		outstandingAmount: 0n,
		tenderRefundAmount: 0n,
	}
	for (const row of rows) {
		totals.tenderRefundAmount += cents(row.tenderRefundAmount)
		if (!row.includedInFinancials) continue
		for (const field of Object.keys(totals) as (keyof typeof totals)[])
			if (field !== "tenderRefundAmount") totals[field] += cents(row[field])
	}
	return {
		originalAmount: money(totals.originalAmount),
		creditAmount: money(totals.creditAmount),
		netAmount: money(totals.netAmount),
		outstandingAmount: money(totals.outstandingAmount),
		tenderRefundAmount: money(totals.tenderRefundAmount),
	}
}

export type InvoiceReportCsvCell = string | number | null | undefined

function csvCell(value: InvoiceReportCsvCell): string {
	if (typeof value === "number" && !Number.isFinite(value))
		throw new Error("INVOICE_REPORT_CSV_NUMBER_INVALID")
	let text = value === null || value === undefined ? "" : String(value)
	// A quote prefix keeps untrusted labels as text, including operators hidden after whitespace.
	if (/^[\s\u0000-\u001f\u007f-\u009f\uFEFF]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text))
		text = `'${text}`
	return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** UTF-8 BOM and CRLF for spreadsheet export; callers supply the exact applied-filter rows. */
export function invoiceReportCsv(
	headers: readonly string[],
	rows: readonly (readonly InvoiceReportCsvCell[])[]
): string {
	if (rows.some(row => row.length !== headers.length))
		throw new Error("INVOICE_REPORT_CSV_COLUMN_MISMATCH")
	return `\uFEFF${[headers, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n")}\r\n`
}
