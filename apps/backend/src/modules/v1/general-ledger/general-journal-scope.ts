import { and, inArray, not, or, sql, type SQLWrapper } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import { glJournalEntries, looseleafSourceDocuments } from "@repo/db/schema"

type JournalColumns = {
	id: SQLWrapper
	companyId: SQLWrapper
	sourceModule: SQLWrapper
	sourceDocumentType: SQLWrapper
}

// A manually prepared special-book entry still belongs to that book. Source
// identity also covers historical postings whose book projection is absent.
const SPECIAL_JOURNAL_MODULES = [
	"sales-book-journal",
	"cash-receipts-journal",
	"purchases-book-journal",
	"cash-disbursements-journal",
	"manual-sales-book",
	"manual-cash-receipts",
	"manual-purchases-book",
	"manual-cash-disbursements",
	"sales-invoice",
	"sales",
	"payments",
	"accounts-payable",
	"accounts-payable-reversal",
	"discounts",
	"void-transactions",
	"refund-transactions",
	"sales-returns",
]
const SPECIAL_JOURNAL_DOCUMENT_TYPES = [
	"looseleaf-source-document",
	"sales_invoice",
	"sales_payment",
	"sales_payment_refund",
	"sales_invoice_void",
	"sales_return",
	"refund_transaction",
	"purchase_invoice",
	"ap_supplier_invoice",
	"ap_supplier_invoice_reversal",
	"ap_voucher_payment",
	"ap_voucher_reversal",
]

function isSpecialJournal(entry: JournalColumns) {
	return or(
		inArray(sql`coalesce(${entry.sourceModule}, '')`, SPECIAL_JOURNAL_MODULES),
		inArray(sql`coalesce(${entry.sourceDocumentType}, '')`, SPECIAL_JOURNAL_DOCUMENT_TYPES),
		sql`exists (
			select 1 from ${looseleafSourceDocuments}
			where ${looseleafSourceDocuments.companyId} = ${entry.companyId}
				and ${looseleafSourceDocuments.canonicalJournalEntryId} = ${entry.id}
				and ${looseleafSourceDocuments.journalKind} in (
					'sales_book', 'cash_receipts', 'purchases_book', 'cash_disbursements'
				)
		)`
	)!
}

/** A list-only book boundary; never apply it to balances or the consolidated ledger. */
export function generalJournalScope() {
	const original = alias(glJournalEntries, "general_journal_original")
	return and(
		not(isSpecialJournal(glJournalEntries)),
		// Manual reversals use a general-ledger source label. Keep them with the
		// original journal instead of reclassifying a special-book reversal as GJ.
		sql`not exists (
			select 1 from ${glJournalEntries} as ${sql.identifier("general_journal_original")}
			where ${original.id} = ${glJournalEntries.reversedEntryId}
				and ${original.companyId} = ${glJournalEntries.companyId}
				and (${isSpecialJournal(original)})
		)`
	)!
}
