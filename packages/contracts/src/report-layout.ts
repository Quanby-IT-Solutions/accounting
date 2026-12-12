import { z } from "zod"

export const ledgerReportColumns = {
	referenceNo: "Reference No",
	entryDate: "Entry Date",
	period: "Period",
	accountCode: "Account Code",
	accountTitle: "Account Title",
	description: "Description",
	debit: "Debit",
	credit: "Credit",
	sourceModule: "Source Module",
	sourceDocument: "Source Document",
	branch: "Branch",
	terminal: "Terminal",
	customer: "Customer",
	supplier: "Supplier",
} as const

export const taxReconciliationColumns = {
	period: "Period",
	source: "Source",
	documentDate: "Invoice Date",
	invoiceNo: "Invoice Number",
	invoiceId: "Invoice ID",
	lineId: "Line ID",
	lineNo: "Line No",
	description: "Description",
	journalEntryId: "Journal Entry ID",
	journalReference: "Journal Reference",
	accountCode: "Filing Account",
	taxType: "Filing Tax Type",
	lineTotal: "Filing Base PHP",
	outputVat: "Output VAT PHP",
	inputVat: "Recoverable Input VAT PHP",
	reviewNotes: "Review Notes",
} as const

type LedgerColumn = keyof typeof ledgerReportColumns
type TaxColumn = keyof typeof taxReconciliationColumns

function reportLayoutSchema<Column extends string>(columns: readonly Column[]) {
	return z
		.object({
			title: z
				.string()
				.trim()
				.min(1)
				.max(120)
				.regex(/^[^\p{Cc}]+$/u)
				.optional(),
			columns: z
				.array(z.enum(columns))
				.min(1)
				.max(columns.length)
				.refine(values => new Set(values).size === values.length, "Choose each column once."),
		})
		.strict()
}

export const LedgerReportLayoutSchema = reportLayoutSchema(
	Object.keys(ledgerReportColumns) as LedgerColumn[]
)
export const TaxReconciliationLayoutSchema = reportLayoutSchema(
	Object.keys(taxReconciliationColumns) as TaxColumn[]
)
export type LedgerReportLayout = z.infer<typeof LedgerReportLayoutSchema>
export type TaxReconciliationLayout = z.infer<typeof TaxReconciliationLayoutSchema>
