import { and, eq, not, or, sql, type SQLWrapper } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import { glJournalEntries, looseleafSourceDocuments } from "@repo/db/schema"

type JournalColumns = {
	id: SQLWrapper
	companyId: SQLWrapper
	isManual: SQLWrapper
	reversedEntryId: SQLWrapper
	sourceModule: SQLWrapper
	sourceDocumentType: SQLWrapper
	sourceDocumentId: SQLWrapper
}

function hasSpecialBookLink(entry: JournalColumns) {
	return sql`exists (
		select 1 from ${looseleafSourceDocuments}
		where ${looseleafSourceDocuments.companyId} = ${entry.companyId}
			and ${looseleafSourceDocuments.canonicalJournalEntryId} = ${entry.id}
			and ${looseleafSourceDocuments.journalKind} in (
				'sales_book', 'cash_receipts', 'purchases_book', 'cash_disbursements'
			)
	)`
}

function manualOriginal(entry: JournalColumns) {
	return and(
		sql`${entry.isManual} = true`,
		sql`${entry.reversedEntryId} is null`,
		or(
			// Older manual General Journal entries did not carry a source identity.
			and(
				sql`coalesce(trim(${entry.sourceModule}), '') = ''`,
				sql`coalesce(trim(${entry.sourceDocumentType}), '') = ''`,
				sql`coalesce(trim(${entry.sourceDocumentId}), '') = ''`
			),
			and(eq(entry.sourceModule, "manual"), eq(entry.sourceDocumentType, "manual-journal")),
			and(eq(entry.sourceModule, "general-journal"), eq(entry.sourceDocumentType, "manual-journal"))
		),
		not(hasSpecialBookLink(entry))
	)!
}

/** A list-only manual-GJ boundary; never apply it to the consolidated ledger or balances. */
export function generalJournalScope() {
	const original = alias(glJournalEntries, "general_journal_original")
	return or(
		manualOriginal(glJournalEntries),
		and(
			sql`${glJournalEntries.isManual} = true`,
			eq(glJournalEntries.sourceModule, "general-ledger"),
			eq(glJournalEntries.sourceDocumentType, "manual-journal-reversal"),
			not(hasSpecialBookLink(glJournalEntries)),
			// A reversal belongs here only when its owned original is also manual GJ.
			sql`exists (
				select 1 from ${glJournalEntries} as ${sql.identifier("general_journal_original")}
				where ${original.id} = ${glJournalEntries.reversedEntryId}
					and ${original.companyId} = ${glJournalEntries.companyId}
					and (${manualOriginal(original)})
			)`
		)
	)!
}
