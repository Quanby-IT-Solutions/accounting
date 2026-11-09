// Retain the source labels used by previously recorded journal entries.
export type ManualJournalSource =
	"general" | "sales_book" | "cash_receipts" | "purchases_book" | "cash_disbursements"

export function manualJournalSourceLabel(source: ManualJournalSource) {
	return (
		{
			general: "General Journal",
			sales_book: "Sales Book Journal",
			cash_receipts: "Cash Receipts Journal",
			purchases_book: "Purchases Book Journal",
			cash_disbursements: "Cash Disbursement Journal",
		} as const
	)[source]
}
