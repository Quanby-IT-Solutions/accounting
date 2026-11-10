import { BadRequestException } from "@nestjs/common"
import { and, eq, gte, inArray, lt, or } from "drizzle-orm"

import { fwtCents, fwtMoney } from "@repo/contracts/bir-0619f"
import type { createDBClient } from "@repo/db/client"
import {
	looseleafSourceDocuments as documents,
	glJournalEntries as entries,
	glJournalEntryLines as lines,
} from "@repo/db/schema"

import { philippineDateOnly as date } from "@/common/dates/philippine-business-date"

type Entry = typeof entries.$inferSelect
type Line = typeof lines.$inferSelect
type Document = typeof documents.$inferSelect
export type FwtBookJournal = { entry: Entry; line: Line }
const specialBooks = {
	sales_book: "Sales Book Journal",
	purchases_book: "Purchases Book Journal",
	cash_receipts: "Cash Receipts Journal",
	cash_disbursements: "Cash Disbursements Journal",
} as const
const bookNames = [...Object.values(specialBooks), "General Journal", "General Ledger"]

/** Pure projection: special books are provenance, never additional tax amounts. */
export function reconcileFwtBooks(
	companyId: string,
	periodStart: string,
	periodEnd: string,
	journalRows: FwtBookJournal[],
	bookRows: { document: Document; entry: Entry | null }[],
	accountIds: ReadonlySet<number>
) {
	const inPeriod = (value: Date) => date(value) >= periodStart && date(value) <= periodEnd
	const journals = [
		...new Map(
			journalRows
				.filter(
					j =>
						j.entry.companyId === companyId &&
						["Posted", "Reversed"].includes(j.entry.status) &&
						inPeriod(j.entry.entryDate)
				)
				.map(j => [j.line.id, j])
		).values(),
	].sort((a, b) => a.line.id - b.line.id)
	const links = new Map<number, Document>()
	const postedEntryIds = new Set(journals.map(j => j.entry.id))
	const issues: string[] = []
	const records = bookRows.filter(
		r =>
			r.document.companyId === companyId &&
			(inPeriod(r.document.documentDate) ||
				(r.entry?.companyId === companyId && inPeriod(r.entry.entryDate)))
	)
	for (const { document: d, entry } of records) {
		const label = `${specialBooks[d.journalKind]} ${d.referenceNo} (record ${d.id})`
		if (
			!d.canonicalJournalEntryId ||
			!entry ||
			entry.companyId !== companyId ||
			!["Posted", "Reversed"].includes(entry.status) ||
			!["posted", "reversed"].includes(d.postingStatus)
		) {
			issues.push(
				`${label}: reconcile its link to a posted General Ledger entry before generation.`
			)
			continue
		}
		if (date(d.documentDate) !== date(entry.entryDate) || d.branchId !== entry.branchId)
			issues.push(`${label}: book date or branch differs from its General Ledger entry.`)
		if (links.has(entry.id) && links.get(entry.id)!.id !== d.id)
			issues.push(`${label}: more than one book record links to the same journal entry.`)
		links.set(entry.id, d)
		if (!postedEntryIds.has(entry.id))
			issues.push(`${label}: no posted journal lines exist in the reporting period.`)
	}
	const origin = (entry: Entry) => {
		const linked = links.get(entry.id)
		if (linked) return specialBooks[linked.journalKind]
		const manual =
			entry.isManual &&
			((!entry.sourceModule && !entry.sourceDocumentType && !entry.sourceDocumentId) ||
				(["manual", "general-journal"].includes(entry.sourceModule ?? "") &&
					entry.sourceDocumentType === "manual-journal") ||
				(entry.sourceModule === "general-ledger" &&
					entry.sourceDocumentType === "manual-journal-reversal"))
		return manual ? "General Journal" : "General Ledger"
	}
	const coverage = bookNames.map(book => {
		const rows =
			book === "General Ledger" ? journals : journals.filter(j => origin(j.entry) === book)
		const liabilities = rows.filter(
			j => j.line.accountId !== null && accountIds.has(j.line.accountId)
		)
		return {
			book,
			entries: new Set(rows.map(j => j.entry.id)).size,
			liabilityDebit: fwtMoney(
				liabilities.reduce((sum, j) => sum + fwtCents(j.line.debitAmount), 0n)
			),
			liabilityCredit: fwtMoney(
				liabilities.reduce((sum, j) => sum + fwtCents(j.line.creditAmount), 0n)
			),
		}
	})
	const provenance = journals
		.filter(j => j.line.accountId !== null && accountIds.has(j.line.accountId))
		.map(({ entry, line }) => {
			const d = links.get(entry.id)
			return {
				journalLineId: line.id,
				journalEntryId: entry.id,
				book: origin(entry),
				bookRecordId: d?.id ?? null,
				reference: entry.referenceNo,
				date: date(entry.entryDate),
				sourceModule: entry.sourceModule,
				sourceDocumentType: entry.sourceDocumentType,
				sourceDocumentId: entry.sourceDocumentId,
				bookReference: d?.referenceNo ?? null,
				bookSourceModule: d?.sourceModule ?? null,
				bookSourceRecordId: d?.sourceRecordId ?? null,
			}
		})
	return {
		journals,
		review: { periodStart, periodEnd, coverage, issues: [...new Set(issues)], provenance },
	}
}

/** Company-wide, unpaginated, and inclusive of all six Books pages. */
export async function loadFwtBooks(
	db: ReturnType<typeof createDBClient>,
	companyId: string,
	periodStart: string,
	periodEnd: string,
	accountIds: ReadonlySet<number>
) {
	const start = new Date(`${periodStart}T00:00:00+08:00`)
	const end = new Date(new Date(`${periodEnd}T00:00:00+08:00`).getTime() + 86400000)
	const [journals, books] = await Promise.all([
		db
			.select({ entry: entries, line: lines })
			.from(lines)
			.innerJoin(entries, eq(entries.id, lines.entryId))
			.where(
				and(
					eq(entries.companyId, companyId),
					inArray(entries.status, ["Posted", "Reversed"]),
					gte(entries.entryDate, start),
					lt(entries.entryDate, end)
				)
			)
			.orderBy(lines.id),
		db
			.select({ document: documents, entry: entries })
			.from(documents)
			.leftJoin(
				entries,
				and(eq(entries.id, documents.canonicalJournalEntryId), eq(entries.companyId, companyId))
			)
			.where(
				and(
					eq(documents.companyId, companyId),
					or(
						and(gte(documents.documentDate, start), lt(documents.documentDate, end)),
						and(gte(entries.entryDate, start), lt(entries.entryDate, end))
					)
				)
			)
			.orderBy(documents.id),
	])
	return reconcileFwtBooks(companyId, periodStart, periodEnd, journals, books, accountIds)
}

export function assertFwtBooksReady(review: { issues: string[] }) {
	if (review.issues.length)
		throw new BadRequestException(`Books reconciliation required: ${review.issues.join(" ")}`)
}
