export const MANUAL_JOURNAL_SOURCES = [
	"sales_book",
	"cash_receipts",
	"purchases_book",
	"cash_disbursements",
] as const

// Existing General Journal entries retain their source labels and edit behavior.
export type ManualJournalSource = (typeof MANUAL_JOURNAL_SOURCES)[number] | "general"

export function isBookJournalSource(
	source: ManualJournalSource
): source is Exclude<ManualJournalSource, "general"> {
	return source !== "general"
}

type AccountOption = {
	id: number
	accountCode: string
	title?: string
	accountName?: string
}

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

export function manualJournalSourceModule(source: ManualJournalSource) {
	return (
		{
			general: undefined,
			sales_book: "sales-book-journal",
			cash_receipts: "cash-receipts-journal",
			purchases_book: "purchases-book-journal",
			cash_disbursements: "cash-disbursements-journal",
		} as const
	)[source]
}

function accountIdByCodes(accounts: AccountOption[], codes: string[]) {
	return accounts.find(account => codes.includes(account.accountCode))?.id ?? null
}

export function manualJournalPreset(source: ManualJournalSource, accounts: AccountOption[]) {
	const cash = accountIdByCodes(accounts, ["1010", "1020"])
	const receivable = accountIdByCodes(accounts, ["1120", "1100", "1210"])
	const payable = accountIdByCodes(accounts, ["2110", "2000"])
	const revenue = accountIdByCodes(accounts, ["4000", "4010"])
	const purchaseExpense = accountIdByCodes(accounts, ["5020", "5000", "5030"])

	switch (source) {
		case "sales_book":
			return {
				description: "Manual Sales Book Journal entry",
				debitAccountId: receivable,
				creditAccountId: revenue,
			}
		case "cash_receipts":
			return {
				description: "Manual Cash Receipts Journal entry",
				debitAccountId: cash,
				creditAccountId: receivable,
			}
		case "purchases_book":
			return {
				description: "Manual Purchases Book Journal entry",
				debitAccountId: purchaseExpense,
				creditAccountId: payable,
			}
		case "cash_disbursements":
			return {
				description: "Manual Cash Disbursements Journal entry",
				debitAccountId: payable,
				creditAccountId: cash,
			}
		default:
			return { description: "", debitAccountId: null, creditAccountId: null }
	}
}
