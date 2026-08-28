import { createHash } from "node:crypto"

export type EJournalTextRow = {
	recordType: string
	sourceDocumentNo: string
	originalDocumentNo: string
	journalReference: string
	transactionAt: string
	taxTreatment: string
	taxableAmount: string
	vatAmount: string
	discountAmount: string
	debit: string
	credit: string
	status: string
	description: string
}

function safeText(value: unknown) {
	return String(value ?? "")
		.replace(/[|\r\n]+/g, " ")
		.replace(/\s+/g, " ")
		.trim()
}

export function renderEJournalTxt(input: {
	layoutVersion: string
	softwareName: string
	softwareVersion: string
	tin: string
	registeredName: string
	periodStart: string
	periodEnd: string
	branch: string
	terminal: string
	journalLineCount: number
	rows: EJournalTextRow[]
}) {
	const baseLines = [
		`EJOURNAL|${input.layoutVersion}|${safeText(input.softwareName)}|${safeText(input.softwareVersion)}|DRAFT_PENDING_ACCOUNTANT_BIR_REVIEW`,
		`TAXPAYER|${safeText(input.tin)}|${safeText(input.registeredName)}`,
		`SCOPE|${input.periodStart}|${input.periodEnd}|BRANCH:${input.branch}|TERMINAL:${input.terminal}`,
		"COLUMNS|RECORD_TYPE|SOURCE_DOCUMENT_NO|ORIGINAL_DOCUMENT_NO|JOURNAL_REFERENCE|TRANSACTION_AT|TAX_TREATMENT|TAXABLE_AMOUNT|VAT_AMOUNT|DISCOUNT_AMOUNT|DEBIT|CREDIT|STATUS|DESCRIPTION",
		...input.rows.map(row => Object.values(row).map(safeText).join("|")),
	]
	const checksum = createHash("sha256")
		.update(`${baseLines.join("\r\n")}\r\n`, "utf8")
		.digest("hex")
	return {
		checksum,
		content:
			[
				...baseLines,
				`TRAILER|SOURCE_ROWS:${input.rows.length}|JOURNAL_LINES:${input.journalLineCount}|SHA256:${checksum}`,
			].join("\r\n") + "\r\n",
	}
}
