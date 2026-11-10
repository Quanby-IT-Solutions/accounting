import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common"
import { createHash } from "node:crypto"
import { and, eq, gte, lte, sql } from "drizzle-orm"

import { assertFwtReady, fwtCents, fwtMoney, fwtPeriod, fwtTax } from "@repo/contracts/bir-0619f"
import { fqTotals } from "@repo/contracts/bir-1601fq"
import { createDBClient } from "@repo/db/client"
import {
	apSupplierInvoices,
	birFormRecords,
	glJournalEntries as entries,
	finalWithholdingEvents as events,
	financeChartAccounts,
	glJournalEntryLines as lines,
	finalWithholdingRemittances as remittances,
	finalWithholdingRules as rules,
	suppliers,
} from "@repo/db/schema"

import { philippineDateOnly } from "@/common/dates/philippine-business-date"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import type { V1Inputs } from "@/config/contract-types"

import { assertFwtBooksReady, loadFwtBooks } from "./final-withholding.books"

function canonical(value: unknown): unknown {
	if (value instanceof Date) return value.toISOString()
	if (Array.isArray(value)) return value.map(canonical)
	if (value && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value)
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([key, item]) => [key, canonical(item)])
		)
	return value
}
export const fwtSourceHash = (value: unknown) =>
	createHash("sha256")
		.update(JSON.stringify(canonical(value)))
		.digest("hex")
const hash = fwtSourceHash
const date = philippineDateOnly
function requireThat(condition: unknown, message: string): asserts condition {
	if (!condition) throw new BadRequestException(message)
}

@Injectable()
export class FinalWithholdingService {
	private readonly db = createDBClient()
	private async actor(actorId: string, write = false) {
		const actor = await requireCompanyActor(actorId)
		if (write && !canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Accounting access is required.")
		return actor
	}
	async source(companyId: string, lineId: number) {
		const [source] = await this.db
			.select({ line: lines, entry: entries })
			.from(lines)
			.innerJoin(entries, eq(entries.id, lines.entryId))
			.where(and(eq(lines.id, lineId), eq(entries.companyId, companyId)))
		requireThat(source, "The journal line does not belong to this company.")
		const reversals = await this.db
			.select({ id: entries.id })
			.from(entries)
			.where(
				and(
					eq(entries.companyId, companyId),
					eq(entries.reversedEntryId, source.entry.id),
					eq(entries.status, "Posted")
				)
			)
		requireThat(
			source.entry.status === "Posted" && !source.entry.reversedEntryId && !reversals.length,
			"The withholding journal is unposted or reversed. Use its posted replacement."
		)
		requireThat(
			!source.entry.currencyCode || source.entry.currencyCode === "PHP",
			"Convert and post the withholding liability in PHP before classification."
		)
		return source
	}
	async invoice(companyId: string, id: number, supplierId: number) {
		const [invoice] = await this.db
			.select()
			.from(apSupplierInvoices)
			.where(and(eq(apSupplierInvoices.id, id), eq(apSupplierInvoices.companyId, companyId)))
		requireThat(
			invoice &&
				invoice.supplierId === supplierId &&
				invoice.postingStatus === "posted" &&
				invoice.journalEntryId &&
				!invoice.reversalJournalEntryId,
			"Choose a posted, unreversed purchase invoice for this company and payee."
		)
		return {
			id: invoice.id,
			invoiceNo: invoice.invoiceNo,
			invoiceDate: date(invoice.invoiceDate),
			supplierId: invoice.supplierId,
			grossAmount: invoice.grossAmount,
			journalEntryId: invoice.journalEntryId,
		}
	}
	async state(month: string, actorId: string) {
		const actor = await this.actor(actorId)
		requireThat(/^\d{4}-(0[1-9]|1[0-2])$/.test(month), "Choose a valid month.")
		// Source invoices are stored at Philippine midnight, often on the previous UTC day.
		const end = new Date(
			Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1) - 8 * 60 * 60 * 1000
		)
		const [ruleRows, eventRows, paymentRows, accountRows, supplierRows, invoices] =
			await Promise.all([
				this.db.select().from(rules).where(eq(rules.companyId, actor.companyId)).orderBy(rules.id),
				this.db
					.select()
					.from(events)
					.where(
						and(
							eq(events.companyId, actor.companyId),
							gte(events.recognitionDate, `${month}-01`),
							lte(events.recognitionDate, date(new Date(end.getTime() - 1)))
						)
					)
					.orderBy(events.id),
				this.db
					.select()
					.from(remittances)
					.where(eq(remittances.companyId, actor.companyId))
					.orderBy(remittances.id),
				this.db
					.select({
						id: financeChartAccounts.id,
						code: financeChartAccounts.accountCode,
						name: financeChartAccounts.title,
					})
					.from(financeChartAccounts)
					.where(eq(financeChartAccounts.isActive, true)),
				this.db
					.select({ id: suppliers.id, name: suppliers.name, tin: suppliers.tin })
					.from(suppliers)
					.where(eq(suppliers.companyId, actor.companyId)),
				this.db
					.select({
						id: apSupplierInvoices.id,
						invoiceNo: apSupplierInvoices.invoiceNo,
						supplierId: apSupplierInvoices.supplierId,
						grossAmount: apSupplierInvoices.grossAmount,
					})
					.from(apSupplierInvoices)
					.where(
						and(
							eq(apSupplierInvoices.companyId, actor.companyId),
							eq(apSupplierInvoices.postingStatus, "posted")
						)
					),
			])
		const books = await loadFwtBooks(
			this.db,
			actor.companyId,
			`${month}-01`,
			date(new Date(end.getTime() - 1)),
			new Set(ruleRows.map(r => r.payableAccountId))
		)
		return {
			books: books.review,
			rules: ruleRows.map(r => ({ ...r, createdAt: r.createdAt.toISOString() })),
			events: eventRows.map(r => ({ ...r, createdAt: r.createdAt.toISOString() })),
			remittances: paymentRows.map(r => ({ ...r, createdAt: r.createdAt.toISOString() })),
			accounts: accountRows,
			suppliers: supplierRows,
			invoices: invoices.filter(
				(r): r is typeof r & { supplierId: number } => r.supplierId !== null
			),
			lines: books.journals
				.filter(r => r.line.accountId)
				.map(r => ({
					id: r.line.id,
					entryId: r.entry.id,
					reference: r.entry.referenceNo,
					date: date(r.entry.entryDate),
					accountId: r.line.accountId!,
					debit: r.line.debitAmount,
					credit: r.line.creditAmount,
				})),
		}
	}
	async addRule(input: V1Inputs["birForms"]["fwtRule"], actorId: string) {
		const actor = await this.actor(actorId, true)
		const [account] = await this.db
			.select()
			.from(financeChartAccounts)
			.where(eq(financeChartAccounts.id, input.payableAccountId))
		requireThat(
			account?.isActive && /liabilit/i.test(account.classification ?? ""),
			"Select an active liability account dedicated to final withholding tax."
		)
		requireThat(
			!["WMF10", "WMF20"].includes(input.incomeAtc),
			"Use the income-level ATC, not the remittance ATC."
		)
		// Income ATCs (e.g. WI/WC) are distinct from remittance categories WB/WF.
		// The reviewed legal basis determines routing, never an ATC prefix guess.
		fwtTax("100.00", input.rate)
		return this.db.transaction(async tx => {
			await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${actor.companyId}))`)
			const existing = await tx
				.select()
				.from(rules)
				.where(
					and(
						eq(rules.companyId, actor.companyId),
						eq(rules.payableAccountId, input.payableAccountId)
					)
				)
			requireThat(
				existing.every(r => r.category === input.category),
				"WB and WF must use separate liability accounts for reconciliation."
			)
			requireThat(
				!existing.some(
					r =>
						r.effectiveFrom <= input.effectiveTo &&
						r.effectiveTo >= input.effectiveFrom &&
						r.configuration.incomeAtc === input.incomeAtc &&
						r.configuration.payeeClassification === input.payeeClassification &&
						r.configuration.residency === input.residency
				),
				"This classification already has a rule for overlapping dates. Add a non-overlapping effective period."
			)
			const [row] = await tx
				.insert(rules)
				.values({
					companyId: actor.companyId,
					category: input.category,
					payableAccountId: input.payableAccountId,
					effectiveFrom: input.effectiveFrom,
					effectiveTo: input.effectiveTo,
					configuration: input,
					reviewedById: actorId,
				})
				.returning({ id: rules.id })
			return row!
		})
	}
	async addEvent(input: V1Inputs["birForms"]["fwtEvent"], actorId: string) {
		const actor = await this.actor(actorId, true)
		const [rule] = await this.db
			.select()
			.from(rules)
			.where(and(eq(rules.id, input.ruleId), eq(rules.companyId, actor.companyId)))
		requireThat(
			rule &&
				rule.effectiveFrom <= input.recognitionDate &&
				rule.effectiveTo >= input.recognitionDate,
			"No applicable reviewed rule for this recognition date."
		)
		const source = await this.source(actor.companyId, input.journalLineId)
		requireThat(
			source.line.accountId === rule.payableAccountId && fwtCents(source.line.debitAmount) === 0n,
			"Select a credit to the rule's final-withholding liability account."
		)
		requireThat(
			date(source.entry.entryDate) === input.recognitionDate,
			"Recognition date must match the posted liability date. Correct the journal period if needed."
		)
		const [payee] = await this.db
			.select()
			.from(suppliers)
			.where(and(eq(suppliers.id, input.supplierId), eq(suppliers.companyId, actor.companyId)))
		requireThat(payee?.tin, "Select this company's payee with a verified TIN.")
		requireThat(
			!source.entry.supplierId || source.entry.supplierId === payee.id,
			"The journal payee does not match this classification."
		)
		const invoice = input.purchaseInvoiceId
			? await this.invoice(actor.companyId, input.purchaseInvoiceId, input.supplierId)
			: null
		if (invoice) {
			requireThat(
				fwtCents(input.taxBase) <= fwtCents(invoice.grossAmount),
				"The taxable base cannot exceed the linked invoice's pre-VAT amount."
			)
			requireThat(
				input.recognitionDate <= invoice.invoiceDate,
				"The invoice indicates an earlier withholding trigger. Correct the liability date before generation."
			)
		}
		const tax = fwtTax(input.taxBase, String(rule.configuration.rate))
		requireThat(
			fwtCents(tax) > 0n && fwtCents(tax) === fwtCents(source.line.creditAmount),
			"Tax base × reviewed rate must equal the posted FWT credit exactly. Split mixed journal lines before classification."
		)
		return this.db.transaction(async tx => {
			await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${actor.companyId}))`)
			if (invoice) {
				const prior = await tx
					.select({ base: events.taxBase, entryId: entries.id })
					.from(events)
					.innerJoin(lines, eq(lines.id, events.journalLineId))
					.innerJoin(entries, eq(entries.id, lines.entryId))
					.where(
						and(
							eq(events.companyId, actor.companyId),
							eq(events.purchaseInvoiceId, invoice.id),
							eq(entries.status, "Posted")
						)
					)
				let allocated = 0n
				for (const row of prior) {
					const reversed = await tx
						.select({ id: entries.id })
						.from(entries)
						.where(
							and(
								eq(entries.companyId, actor.companyId),
								eq(entries.reversedEntryId, row.entryId),
								eq(entries.status, "Posted")
							)
						)
					if (!reversed.length) allocated += fwtCents(row.base)
				}
				requireThat(
					allocated + fwtCents(input.taxBase) <= fwtCents(invoice.grossAmount),
					"This invoice base is already allocated to reviewed withholding entries. Do not classify the same income twice."
				)
			}
			const [created] = await tx
				.insert(events)
				.values({
					companyId: actor.companyId,
					ruleId: rule.id,
					journalLineId: input.journalLineId,
					supplierId: payee.id,
					purchaseInvoiceId: input.purchaseInvoiceId ?? null,
					recognitionDate: input.recognitionDate,
					taxBase: input.taxBase,
					taxWithheld: tax,
					reviewedById: actorId,
					snapshot: {
						recognitionBasis: input.recognitionBasis,
						evidenceReference: input.evidenceReference,
						rule: rule.configuration,
						payee: { id: payee.id, name: payee.name, tin: payee.tin },
						sourceHash: hash(source),
						invoice,
					},
				})
				.onConflictDoNothing()
				.returning({ id: events.id })
			requireThat(
				created,
				"This journal line has already been classified. Reverse and replace an incorrect posting instead of duplicating it."
			)
			return created
		})
	}
	async addRemittance(input: V1Inputs["birForms"]["fwtRemittance"], actorId: string) {
		const actor = await this.actor(actorId, true)
		const [form] = await this.db
			.select()
			.from(birFormRecords)
			.where(
				and(eq(birFormRecords.id, input.formId), eq(birFormRecords.companyId, actor.companyId))
			)
		requireThat(
			form?.status === "submitted" &&
				((form.formType === "0619-F" && form.formData.fwtVersion === 1) ||
					(form.formType === "1601-FQ" && form.formData.fqVersion === 1)),
			"Link an actually filed system-generated 0619-F or 1601-FQ return."
		)
		const source = await this.source(actor.companyId, input.journalLineId)
		const accounts = await this.db
			.select()
			.from(rules)
			.where(
				and(
					eq(rules.companyId, actor.companyId),
					eq(rules.category, form.formType === "1601-FQ" ? "WF" : String(form.formData.taxTypeCode))
				)
			)
		requireThat(
			accounts.some(r => r.payableAccountId === source.line.accountId) &&
				fwtCents(source.line.creditAmount) === 0n &&
				fwtCents(source.line.debitAmount) === fwtCents(input.basicTax) &&
				fwtCents(input.basicTax) > 0n,
			"Use the exact basic-tax debit to this category's FWT liability, not a supplier payment or penalty line."
		)
		requireThat(
			date(source.entry.entryDate) === input.paymentDate &&
				input.paymentDate >=
					(form.formType === "1601-FQ"
						? date(form.periodStart!)
						: `${String(form.formData.monthOf)}-01`),
			"Payment date must agree with the posted BIR remittance."
		)
		return this.db.transaction(async tx => {
			await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${actor.companyId}))`)
			const allocated = await tx
				.select()
				.from(remittances)
				.where(and(eq(remittances.companyId, actor.companyId), eq(remittances.formId, form.id)))
			const due =
				form.formType === "1601-FQ"
					? fqTotals(form.formData).due
					: fwtMoney(
							fwtCents(form.formData.wmf10Amount) +
								fwtCents(form.formData.wmf20Amount) -
								fwtCents(form.formData.previouslyRemittedAmount)
						)
			requireThat(
				!due.startsWith("-") &&
					allocated.reduce((sum, row) => sum + fwtCents(row.basicTax), 0n) +
						fwtCents(input.basicTax) <=
						fwtCents(due),
				"Payment allocations exceed the basic tax still due on this filed return."
			)
			const [created] = await tx
				.insert(remittances)
				.values({
					companyId: actor.companyId,
					formId: form.id,
					journalLineId: input.journalLineId,
					basicTax: input.basicTax,
					paymentDate: input.paymentDate,
					reviewedById: actorId,
					snapshot: {
						reference: input.reference,
						evidenceReference: input.evidenceReference,
						sourceHash: hash(source),
						category: form.formType === "1601-FQ" ? "WF" : form.formData.taxTypeCode,
						month: form.formData.monthOf,
					},
				})
				.onConflictDoNothing()
				.returning({ id: remittances.id })
			requireThat(created, "This payment line has already been allocated to a BIR return.")
			return created
		})
	}
	async generate(data: Record<string, unknown>, actorId: string, previewOnly = false) {
		const actor = await this.actor(actorId)
		const month = String(data.monthOf),
			category = String(data.taxTypeCode)
		let period: ReturnType<typeof fwtPeriod>
		try {
			period = fwtPeriod(month)
		} catch (e) {
			throw new BadRequestException((e as Error).message)
		}
		requireThat(
			["WB", "WF"].includes(category) && (previewOnly || data.completenessConfirmed === true),
			"Select WB or WF and confirm that all withholding liabilities have been posted and classified."
		)
		const state = await this.state(month, actorId)
		assertFwtBooksReady(state.books)
		const categoryRules = state.rules.filter(r => r.category === category)
		requireThat(
			categoryRules.some(
				r => String(r.effectiveFrom) <= period.end && String(r.effectiveTo) >= period.start
			),
			"Configure a reviewed final-withholding rule for this month, even for a nil return."
		)
		const accountIds = new Set(categoryRules.map(r => r.payableAccountId))
		const categoryEvents = state.events.filter(e => categoryRules.some(r => r.id === e.ruleId))
		let total = 0n
		const sources: Record<string, unknown>[] = []
		for (const line of state.lines.filter(
			l => accountIds.has(l.accountId) && fwtCents(l.credit) > 0n
		)) {
			// Reversal pairs are excluded together; a replacement credit must be classified independently.
			const [entry] = await this.db.select().from(entries).where(eq(entries.id, line.entryId))
			if (entry?.reversedEntryId) continue
			const reversal = await this.db
				.select({ id: entries.id, entryDate: entries.entryDate })
				.from(entries)
				.where(
					and(
						eq(entries.companyId, actor.companyId),
						eq(entries.reversedEntryId, line.entryId),
						eq(entries.status, "Posted")
					)
				)
			if (reversal.length) {
				requireThat(
					reversal.every(r => date(r.entryDate).startsWith(month)),
					"A withholding reversal belongs to another month. Have the tax reviewer resolve the period adjustment before regenerating this return."
				)
				continue
			}
			const event = categoryEvents.find(e => e.journalLineId === line.id)
			requireThat(
				event,
				`Unclassified FWT liability in ${line.reference}, line ${line.id}. Review it before generation.`
			)
			const source = await this.source(actor.companyId, line.id)
			const snapshot = event.snapshot as Record<string, unknown>
			const rule = snapshot.rule as Record<string, unknown>
			requireThat(
				event.recognitionDate === date(source.entry.entryDate) &&
					rule?.category === category &&
					String(rule.effectiveFrom) <= event.recognitionDate &&
					String(rule.effectiveTo) >= event.recognitionDate &&
					fwtTax(event.taxBase, String(rule.rate)) === event.taxWithheld &&
					fwtCents(event.taxWithheld) === fwtCents(line.credit) &&
					fwtCents(line.debit) === 0n,
				`Withholding in ${line.reference} does not reconcile to its posted date, liability and reviewed rule.`
			)
			requireThat(
				snapshot.sourceHash === hash(source),
				`Journal ${line.reference} changed after classification. Reconcile it before generation.`
			)
			if (event.purchaseInvoiceId)
				requireThat(
					hash(snapshot.invoice) ===
						hash(
							await this.invoice(
								actor.companyId,
								Number(event.purchaseInvoiceId),
								Number(event.supplierId)
							)
						),
					"A linked invoice changed after classification."
				)
			total += fwtCents(event.taxWithheld)
			sources.push({
				eventId: event.id,
				journalLineId: line.id,
				journalReference: line.reference,
				purchaseInvoiceId: event.purchaseInvoiceId,
				taxBase: event.taxBase,
				taxWithheld: event.taxWithheld,
				recognitionDate: event.recognitionDate,
				snapshot,
			})
		}
		// A registered event that disappeared or moved month must not silently become a nil return.
		for (const event of categoryEvents) {
			if (sources.some(s => s.eventId === event.id)) continue
			const [original] = await this.db
				.select({ entry: entries })
				.from(lines)
				.innerJoin(entries, eq(entries.id, lines.entryId))
				.where(
					and(eq(lines.id, Number(event.journalLineId)), eq(entries.companyId, actor.companyId))
				)
			const reversal = original
				? await this.db
						.select({ id: entries.id, entryDate: entries.entryDate })
						.from(entries)
						.where(
							and(
								eq(entries.companyId, actor.companyId),
								eq(entries.reversedEntryId, original.entry.id),
								eq(entries.status, "Posted")
							)
						)
				: []
			requireThat(
				reversal.length,
				"A registered withholding event is missing from the posted monthly books. Reconcile it before generation."
			)
			requireThat(
				reversal.every(r => date(r.entryDate).startsWith(month)),
				"A withholding reversal belongs to another month. Resolve the period adjustment with the tax reviewer."
			)
		}
		let previous = 0n
		const paymentSnapshots: unknown[] = []
		const originalFormId = Number(data.originalFormId) || null
		if (originalFormId) {
			const seen = new Set<number>()
			let cursor: number | null = originalFormId
			while (cursor) {
				requireThat(!seen.has(cursor), "Invalid amendment chain.")
				seen.add(cursor)
				const [original] = await this.db
					.select()
					.from(birFormRecords)
					.where(and(eq(birFormRecords.id, cursor), eq(birFormRecords.companyId, actor.companyId)))
				requireThat(
					original?.formType === "0619-F" &&
						original.status === "submitted" &&
						original.formData.monthOf === month &&
						original.formData.taxTypeCode === category,
					"The amendment must link a filed return for the same month and category."
				)
				for (const payment of state.remittances.filter(p => p.formId === cursor)) {
					const source = await this.source(actor.companyId, Number(payment.journalLineId))
					requireThat(
						(payment.snapshot as Record<string, unknown>).sourceHash === hash(source),
						"A prior BIR payment changed after verification."
					)
					previous += fwtCents(payment.basicTax)
					paymentSnapshots.push(payment)
				}
				cursor = Number(original.formData.originalFormId) || null
			}
		}
		requireThat(
			previous <= total,
			"Prior payments exceed withholding. Resolve the over-remittance with the tax reviewer before generation."
		)
		const identity = { monthOf: month, taxTypeCode: category, originalFormId }
		return {
			...identity,
			fwtVersion: 1,
			completenessConfirmed: !previewOnly,
			fwtSources: sources,
			fwtBooks: state.books,
			fwtRemittances: paymentSnapshots,
			fwtSourceHash: hash({
				books: state.books,
				identity,
				sources,
				paymentSnapshots,
				// Future/past rules still identify liability accounts above, but cannot
				// invalidate an unchanged return for a different effective period.
				rules: categoryRules.filter(
					r => String(r.effectiveFrom) <= period.end && String(r.effectiveTo) >= period.start
				),
			}),
			amendedForm: originalFormId ? "yes" : "no",
			taxesWithheld: total > 0n ? "yes" : "no",
			wmf10Amount: category === "WB" ? fwtMoney(total) : "0.00",
			wmf20Amount: category === "WF" ? fwtMoney(total) : "0.00",
			previouslyRemittedAmount: fwtMoney(previous),
		}
	}
	async verify(data: Record<string, unknown>, actorId: string, ready = false) {
		const current = await this.generate(data, actorId)
		requireThat(
			data.fwtVersion === 1 && current.fwtSourceHash === data.fwtSourceHash,
			"Withholding sources changed or this is a legacy manual draft. Generate/refresh this return before continuing."
		)
		for (const key of [
			"wmf10Amount",
			"wmf20Amount",
			"previouslyRemittedAmount",
			"amendedForm",
			"taxesWithheld",
		] as const)
			requireThat(
				data[key] === current[key],
				"Generated amounts cannot be overridden. Refresh the source register."
			)
		requireThat(
			hash(data.fwtBooks) === hash(current.fwtBooks),
			"Books evidence changed. Refresh the return."
		)
		if (ready) {
			try {
				assertFwtReady(data)
			} catch (e) {
				throw new BadRequestException((e as Error).message)
			}
		}
		return current
	}
}
