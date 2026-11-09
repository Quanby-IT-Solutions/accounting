import { cents, money, type ReportingLedgerLine } from "./trial-balance.calculation"

export type SourceInvoice = {
	kind: "sales" | "purchase"
	id: number
	entryId: number
	invoiceNo: string
	amount: string
	date: Date
	partyKey: string
	partyName: string
	bookSourceId: number | null
}
export type SourceMovement = {
	invoiceKey: string
	entryId: number
	date: Date
	amount: string
	supported: boolean
}
export const invoiceKey = (invoice: Pick<SourceInvoice, "kind" | "id">) =>
	`${invoice.kind}:${invoice.id}`
const dateText = (value: Date) =>
	new Date(value.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
const link = (invoice: SourceInvoice) => ({
	kind: invoice.kind,
	id: invoice.id,
	invoiceNo: invoice.invoiceNo,
	bookSourceId: invoice.bookSourceId,
})

/** Independently sum source amounts; GL is used only to establish recorded account attribution. */
export function reconcileSupportingSchedule(
	input: {
		runId: number
		lineId: number
		accountId: number | null
		accountCode: string
		accountName: string
		normalBalance: "debit" | "credit" | null
		periodStart: string
		periodEnd: string
		endingDebit: string
		endingCredit: string
	},
	ledger: ReportingLedgerLine[],
	sources: SourceInvoice[],
	movements: SourceMovement[]
) {
	const start = new Date(`${input.periodStart}T00:00:00+08:00`)
	const end = new Date(`${input.periodEnd}T23:59:59.999+08:00`)
	const rows = ledger.filter(row => row.entryDate <= end)
	const selected = rows.filter(row =>
		input.accountId !== null
			? row.accountId === input.accountId
			: row.accountCode === input.accountCode
	)
	const entryRows = new Map<number, ReportingLedgerLine[]>()
	for (const row of rows) {
		const lines = entryRows.get(row.entryId) ?? []
		lines.push(row)
		entryRows.set(row.entryId, lines)
	}
	const selectedLineIds = new Set(selected.map(row => row.lineId))
	const recognized: SourceInvoice[] = []
	const references = new Map<number, SourceInvoice | null>()
	const bind = (entryId: number, invoice: SourceInvoice) => {
		if (!references.has(entryId)) references.set(entryId, invoice)
		else if (
			references.get(entryId) &&
			invoiceKey(references.get(entryId)!) !== invoiceKey(invoice)
		)
			references.set(entryId, null)
	}
	for (const invoice of sources) {
		bind(invoice.entryId, invoice)
		const original = entryRows.get(invoice.entryId) ?? []
		// Existing posting workflows use a single full-value AR debit or AP credit.
		// Ambiguous/split control postings deliberately do not receive a guessed mapping.
		const controls = original.filter(row =>
			invoice.kind === "sales"
				? row.classification === "asset" &&
					row.normalBalance === "debit" &&
					cents(row.debitAmount) === cents(invoice.amount) &&
					cents(row.creditAmount) === 0n &&
					cents(invoice.amount) > 0n
				: row.classification === "liability" &&
					row.normalBalance === "credit" &&
					cents(row.creditAmount) === cents(invoice.amount) &&
					cents(row.debitAmount) === 0n &&
					cents(invoice.amount) > 0n
		)
		if (controls.length === 1 && selectedLineIds.has(controls[0]!.lineId)) recognized.push(invoice)
	}
	const byKey = new Map(sources.map(invoice => [invoiceKey(invoice), invoice]))
	const movementsByInvoice = new Map<string, SourceMovement[]>()
	for (const movement of movements) {
		const events = movementsByInvoice.get(movement.invoiceKey) ?? []
		events.push(movement)
		movementsByInvoice.set(movement.invoiceKey, events)
		const invoice = byKey.get(movement.invoiceKey)
		if (invoice) bind(movement.entryId, invoice)
	}
	const kinds = new Set(recognized.map(invoice => invoice.kind))
	const basis =
		kinds.size === 1
			? recognized[0]!.kind === "purchase"
				? ("credit" as const)
				: ("debit" as const)
			: (input.normalBalance ?? "debit")
	const sign = basis === "credit" ? -1n : 1n
	const control = (cents(input.endingDebit) - cents(input.endingCredit)) * sign
	const live = selected.reduce(
		(sum, row) => sum + (cents(row.debitAmount) - cents(row.creditAmount)) * sign,
		0n
	)
	const supportedEntries = new Set<number>()
	let incompleteSource = selected.some(row => row.primaryAccountId === null)
	const invoices = recognized.map(invoice => {
		const events: SourceMovement[] = [
			{
				invoiceKey: invoiceKey(invoice),
				entryId: invoice.entryId,
				date: invoice.date,
				amount: invoice.amount,
				supported: true,
			},
			...(movementsByInvoice.get(invoiceKey(invoice)) ?? []),
		]
		let opening = 0n
		let movementTotal = 0n
		for (const event of events) {
			const entry = entryRows.get(event.entryId)?.[0]
			if (event.date > end || !entry) {
				if (entry) incompleteSource = true
				continue
			}
			if (!event.supported) {
				incompleteSource = true
				continue
			}
			if (references.get(event.entryId) === null) incompleteSource = true
			supportedEntries.add(event.entryId)
			// Posting/source dates disagree: retain the source calculation, but never certify coverage.
			if (dateText(entry.entryDate) !== dateText(event.date)) incompleteSource = true
			if (event.date < start) opening += cents(event.amount)
			else movementTotal += cents(event.amount)
		}
		return {
			invoice: link(invoice),
			partyKey: invoice.partyKey,
			partyName: invoice.partyName,
			opening: money(opening),
			movement: money(movementTotal),
			closing: money(opening + movementTotal),
		}
	})
	const parties = new Map<
		string,
		{ key: string; name: string; opening: bigint; movement: bigint; closing: bigint }
	>()
	for (const row of invoices) {
		const party = parties.get(row.partyKey) ?? {
			key: row.partyKey,
			name: row.partyName,
			opening: 0n,
			movement: 0n,
			closing: 0n,
		}
		party.opening += cents(row.opening)
		party.movement += cents(row.movement)
		party.closing += cents(row.closing)
		parties.set(row.partyKey, party)
	}
	const hasSource = invoices.length > 0 && kinds.size === 1
	const total = hasSource ? invoices.reduce((sum, row) => sum + cents(row.closing), 0n) : null
	const difference = total === null ? null : total - control
	const uncovered = selected.filter(row => !supportedEntries.has(row.entryId))
	const issues: string[] = []
	if (difference !== null && difference !== 0n)
		issues.push(
			`The independent source total differs from the saved Trial Balance by ${money(difference)} (${basis}-positive basis).`
		)
	if (!hasSource)
		issues.push(
			"No unambiguous source-invoice control account mapping was established. Ledger detail is available; independent reconciliation is not certified."
		)
	if (uncovered.length)
		issues.push(
			`${uncovered.length} ledger lines have no supported independent source movement, including possible manual/opening or adjustment entries. No residual has been allocated to an invoice.`
		)
	if (incompleteSource)
		issues.push(
			"Company COA linkage, source dates or adjustment coverage require review; the schedule is incomplete."
		)
	if (live !== control)
		issues.push(
			"The current ledger differs from this saved Trial Balance. Regenerate the Trial Balance before reporting."
		)
	let status: "reconciled" | "mismatch" | "unsupported" | "no-source-data" | "stale"
	if (live !== control) status = "stale"
	else if (!selected.length && !hasSource) status = "no-source-data"
	else if (!hasSource || incompleteSource || uncovered.length) status = "unsupported"
	else status = difference === 0n ? "reconciled" : "mismatch"
	return {
		runId: input.runId,
		lineId: input.lineId,
		accountCode: input.accountCode,
		accountName: input.accountName,
		periodStart: input.periodStart,
		periodEnd: input.periodEnd,
		basis,
		status,
		controlBalance: money(control),
		ledgerBalance: money(live),
		scheduleTotal: total === null ? null : money(total),
		difference: difference === null ? null : money(difference),
		issues,
		parties: [...parties.values()].map(party => ({
			...party,
			opening: money(party.opening),
			movement: money(party.movement),
			closing: money(party.closing),
		})),
		invoices,
		entries: selected.map(row => ({
			lineId: row.lineId,
			entryId: row.entryId,
			date: dateText(row.entryDate),
			referenceNo: row.referenceNo,
			description: row.description,
			debit: row.debitAmount,
			credit: row.creditAmount,
			invoice: references.get(row.entryId) ? link(references.get(row.entryId)!) : null,
			sourceSupported: supportedEntries.has(row.entryId) && references.get(row.entryId) !== null,
		})),
	}
}
