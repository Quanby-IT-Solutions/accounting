import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common"
import { and, eq } from "drizzle-orm"

import { fwtCents, fwtMoney, fwtTax } from "@repo/contracts/bir-0619f"
import { assertFqReady, fqPeriod, fqSchedules, type FqSource } from "@repo/contracts/bir-1601fq"
import { createDBClient } from "@repo/db/client"
import {
	birFormRecords,
	companies,
	finalWithholdingEvents,
	glJournalEntries,
	finalWithholdingQuarterReviews as reviews,
} from "@repo/db/schema"

import { philippineDateOnly } from "@/common/dates/philippine-business-date"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import type { V1Inputs } from "@/config/contract-types"

import { assertFwtBooksReady } from "./final-withholding.books"
import { FinalWithholdingService, fwtSourceHash as hash } from "./final-withholding.service"

function check(value: unknown, message: string): asserts value {
	if (!value) throw new BadRequestException(message)
}
const countries = new Set(
	"AU AT BH BD BE BR CA CN CZ DK FI FR DE HU IN ID IL IT JP KR KW MY MX NL NZ NG NO PK PL QA RO RU SG LK ES SE CH TH TR UAE GB US VN".split(
		" "
	)
)

@Injectable()
export class QuarterlyWithholdingService {
	private readonly db = createDBClient()
	private readonly fwt = new FinalWithholdingService()
	private async actor(actorId: string, write = false) {
		const actor = await requireCompanyActor(actorId)
		if (write && !canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Accounting access is required.")
		const [company] = await this.db
			.select()
			.from(companies)
			.where(eq(companies.id, actor.companyId))
		check(
			company?.registeredTaxTypes.some(t => t.formType === "1601-FQ"),
			"Register 1601-FQ in this company's verified tax settings first."
		)
		return actor
	}
	async state(input: V1Inputs["birForms"]["fqState"], actorId: string) {
		const actor = await this.actor(actorId),
			period = fqPeriod(input.year, input.quarter)
		const months = await Promise.all(period.months.map(month => this.fwt.state(month, actorId)))
		const reviewRows = await this.db
			.select()
			.from(reviews)
			.where(eq(reviews.companyId, actor.companyId))
			.orderBy(reviews.id)
		return {
			books: months.map(m => m.books),
			events: months.flatMap(m => m.events),
			reviews: reviewRows.map(r => ({ ...r, createdAt: r.createdAt.toISOString() })),
			remittances: months[0]!.remittances,
		}
	}
	async review(input: V1Inputs["birForms"]["fqReview"], actorId: string) {
		const actor = await this.actor(actorId, true)
		const [event] = await this.db
			.select()
			.from(finalWithholdingEvents)
			.where(
				and(
					eq(finalWithholdingEvents.id, input.eventId),
					eq(finalWithholdingEvents.companyId, actor.companyId)
				)
			)
		check(event, "Choose a withholding event from this company.")
		const source = await this.fwt.source(actor.companyId, event.journalLineId)
		check(
			hash(source) === event.snapshot.sourceHash,
			"The event's posted source changed. Reconcile it first."
		)
		check(
			input.validFrom <= event.recognitionDate && input.validTo >= event.recognitionDate,
			"The evidence must cover the recognition date."
		)
		const rule = event.snapshot.rule as Record<string, unknown>
		if (input.destination === "1601-FQ") {
			check(
				rule.category === "WF",
				"Deposit-related WB withholding belongs to its separate quarterly stream."
			)
			check(/^W[IC]\d{3}$/.test(String(rule.incomeAtc)), "Verify the WI/WC income ATC.")
		}
		if (input.treatment === "treaty")
			check(
				countries.has(String(input.country)),
				"Choose a treaty country code from the official schedule."
			)
		const [created] = await this.db
			.insert(reviews)
			.values({
				companyId: actor.companyId,
				eventId: event.id,
				destination: input.destination,
				evidence: { ...input, eventHash: hash(event) },
				reviewedById: actorId,
			})
			.onConflictDoNothing()
			.returning({ id: reviews.id })
		check(
			created,
			"This event already has a quarterly review. Reverse and replace an incorrect source; existing review evidence is retained."
		)
		return created
	}
	async generate(data: Record<string, unknown>, actorId: string, previewOnly = false) {
		const actor = await this.actor(actorId),
			period = fqPeriod(data.year, data.quarter)
		check(
			previewOnly || data.completenessConfirmed === true,
			"Confirm that all three months' withholding sources and BIR payments have been reviewed, including any nil activity."
		)
		const months = await Promise.all(period.months.map(month => this.fwt.state(month, actorId)))
		const ruleRows = months[0]!.rules
		for (const month of months) assertFwtBooksReady(month.books)
		check(
			ruleRows.some(
				r =>
					r.category === "WF" &&
					String(r.effectiveFrom) <= period.end &&
					String(r.effectiveTo) >= period.start
			),
			"A reviewed WF rule covering this quarter is required, including for a nil return."
		)
		const events = months.flatMap(m => m.events)
		const reviewRows = await this.db
			.select()
			.from(reviews)
			.where(eq(reviews.companyId, actor.companyId))
			.orderBy(reviews.id)
		const sources: (FqSource & Record<string, unknown>)[] = [],
			excluded: Record<string, unknown>[] = []
		const seen = new Set<number>()
		const liabilityAccounts = new Set(ruleRows.map(r => Number(r.payableAccountId)))
		const eventByLine = new Map(events.map(e => [Number(e.journalLineId), e]))
		for (const line of months
			.flatMap(m => m.lines)
			.filter(l => liabilityAccounts.has(l.accountId) && fwtCents(l.credit) > 0n)) {
			const [entry] = await this.db
				.select()
				.from(glJournalEntries)
				.where(
					and(
						eq(glJournalEntries.id, line.entryId),
						eq(glJournalEntries.companyId, actor.companyId)
					)
				)
			check(entry, "Source journal is unavailable.")
			const reversals = await this.db
				.select()
				.from(glJournalEntries)
				.where(
					and(
						eq(glJournalEntries.companyId, actor.companyId),
						eq(glJournalEntries.reversedEntryId, entry.id),
						eq(glJournalEntries.status, "Posted")
					)
				)
			if (entry.reversedEntryId) continue
			const event = eventByLine.get(line.id)
			if (reversals.length) {
				check(
					reversals.every(
						r =>
							philippineDateOnly(r.entryDate) >= period.start &&
							philippineDateOnly(r.entryDate) <= period.end
					),
					"A reversal crosses quarters. Resolve the amendment/period adjustment with your reviewer."
				)
				if (event) seen.add(Number(event.id))
				excluded.push({ journalLineId: line.id, reason: "Reversed within quarter" })
				continue
			}
			check(
				event,
				`Unclassified FWT liability in ${line.reference}, line ${line.id}. Review it in the withholding register.`
			)
			seen.add(Number(event.id))
			const source = await this.fwt.source(actor.companyId, line.id),
				snapshot = event.snapshot as Record<string, unknown>
			check(
				hash(source) === snapshot.sourceHash,
				`Source ${line.reference} changed after classification.`
			)
			check(
				event.recognitionDate === philippineDateOnly(entry.entryDate),
				"Withholding recognition date differs from its posted period."
			)
			if (event.purchaseInvoiceId)
				check(
					hash(snapshot.invoice) ===
						hash(
							await this.fwt.invoice(
								actor.companyId,
								Number(event.purchaseInvoiceId),
								Number(event.supplierId)
							)
						),
					"A linked purchase invoice changed after review."
				)
			const rule = snapshot.rule as Record<string, unknown>
			check(
				rule &&
					String(rule.effectiveFrom) <= String(event.recognitionDate) &&
					String(rule.effectiveTo) >= String(event.recognitionDate),
				"The source has no applicable reviewed rule."
			)
			check(
				fwtTax(String(event.taxBase), String(rule.rate)) === String(event.taxWithheld) &&
					fwtCents(event.taxWithheld) === fwtCents(line.credit),
				"The reviewed withholding does not reconcile to the liability."
			)
			if (rule.category === "WB") {
				excluded.push({ eventId: event.id, reason: "WB deposit-related stream; outside 1601-FQ" })
				continue
			}
			const review = reviewRows.find(r => r.eventId === event.id)
			check(review, `Event ${event.id} needs a quarterly destination and tax-treatment review.`)
			check(
				review.evidence.eventHash ===
					hash({ ...event, createdAt: new Date(String(event.createdAt)) }),
				"Quarterly source evidence changed after review."
			)
			if (review.destination !== "1601-FQ") {
				excluded.push({
					eventId: event.id,
					reason: `Routed to ${review.destination}`,
					reviewId: review.id,
				})
				continue
			}
			const evidence = review.evidence
			check(
				String(evidence.validFrom) <= String(event.recognitionDate) &&
					String(evidence.validTo) >= String(event.recognitionDate),
				"Quarterly evidence does not cover the income date."
			)
			const treatment = evidence.treatment as FqSource["treatment"]
			check(
				treatment === "regular" || treatment === "treaty",
				"Unsupported relief treatment; keep it in a manual workpaper until reviewed support is available."
			)
			if (treatment === "treaty")
				check(
					countries.has(String(evidence.country)) &&
						evidence.treatyArticle &&
						evidence.residencyEvidence &&
						evidence.eligibilityEvidence,
					"Incomplete treaty evidence."
				)
			sources.push({
				eventId: Number(event.id),
				taxBase: String(event.taxBase),
				taxWithheld: String(event.taxWithheld),
				atc: String(rule.incomeAtc),
				rate: String(rule.rate),
				treatment,
				country: treatment === "treaty" ? String(evidence.country) : undefined,
				incomeNature: String(rule.incomeNature),
				reliefBasis: treatment === "treaty" ? String(evidence.treatyArticle) : undefined,
				recognitionDate: event.recognitionDate,
				journalLineId: line.id,
				journalReference: line.reference,
				purchaseInvoiceId: event.purchaseInvoiceId,
				payee: snapshot.payee,
				reviewId: review.id,
				evidence,
				sourceHash: hash(source),
				eventHash: hash(event),
			})
		}
		check(
			events.every(e => seen.has(Number(e.id))),
			"A registered event is missing or moved from the posted quarter. Reconcile before generation."
		)
		const schedules = fqSchedules(sources)
		const forms = await this.db
			.select()
			.from(birFormRecords)
			.where(eq(birFormRecords.companyId, actor.companyId))
		const quarterlyChain = new Set<number>(),
			originalFormId = Number(data.originalFormId) || null
		let cursor = originalFormId
		while (cursor) {
			check(!quarterlyChain.has(cursor), "Invalid amendment chain.")
			quarterlyChain.add(cursor)
			const original = forms.find(f => f.id === cursor)
			check(
				original?.formType === "1601-FQ" &&
					original.status === "submitted" &&
					original.formData.fqVersion === 1 &&
					original.formData.year === period.year &&
					original.formData.quarter === period.quarter,
				"Link a filed generated 1601-FQ for the same company and quarter."
			)
			cursor = Number(original.formData.originalFormId) || null
		}
		const sums = [0n, 0n, 0n],
			paymentSnapshots: Record<string, unknown>[] = []
		for (const payment of months[0]!.remittances) {
			const form = forms.find(f => f.id === payment.formId)
			if (!form) continue
			let bucket = quarterlyChain.has(form.id) ? 2 : -1
			if (form.formType === "0619-F" && form.formData.taxTypeCode === "WF")
				bucket = period.months.slice(0, 2).indexOf(String(form.formData.monthOf))
			if (bucket < 0) continue
			check(
				form.status === "submitted",
				"A claimed remittance must reference an actually filed return."
			)
			if (bucket < 2) {
				const monthlySources = form.formData.fwtSources as { eventId: number }[] | undefined
				check(monthlySources?.length, "This monthly payment has no traceable source events.")
				const destinations = monthlySources.map(
					s => reviewRows.find(r => r.eventId === s.eventId)?.destination
				)
				if (destinations.every(d => d && d !== "1601-FQ")) continue
				check(
					destinations.every(d => d === "1601-FQ"),
					"A monthly remittance mixes quarterly destinations or has unreviewed sources. Obtain an explicit payment allocation before claiming it."
				)
			}
			const source = await this.fwt.source(actor.companyId, Number(payment.journalLineId))
			check(
				(payment.snapshot as Record<string, unknown>).sourceHash === hash(source),
				"A claimed BIR remittance changed or was reversed."
			)
			check(
				fwtCents(source.line.debitAmount) === fwtCents(payment.basicTax) &&
					fwtCents(source.line.creditAmount) === 0n,
				"Claim only the verified basic-tax debit, excluding penalties and supplier payments."
			)
			sums[bucket] = sums[bucket]! + fwtCents(payment.basicTax)
			paymentSnapshots.push({
				...payment,
				bucket,
				filedFormId: form.id,
				formPeriod: form.formData.monthOf ?? `${period.year}-Q${period.quarter}`,
			})
		}
		const relief = [
			...new Set(
				sources.filter(s => s.treatment === "treaty").map(s => `${s.country}: ${s.reliefBasis}`)
			),
		].join("; ")
		const identity = { year: period.year, quarter: period.quarter, originalFormId }
		return {
			...identity,
			...schedules,
			fqVersion: 1,
			completenessConfirmed: !previewOnly,
			fqSources: sources,
			fqBooks: months.map(m => m.books),
			fqExcluded: excluded,
			fqRemittances: paymentSnapshots,
			fqSourceHash: hash({
				books: months.map(m => m.books),
				identity,
				sources,
				excluded,
				paymentSnapshots,
				rules: ruleRows.filter(
					r => String(r.effectiveFrom) <= period.end && String(r.effectiveTo) >= period.start
				),
			}),
			amendedReturn: originalFormId ? "yes" : "no",
			taxesWithheld: sources.length ? "yes" : "no",
			taxTreatyPayees: sources.some(s => s.treatment === "treaty") ? "yes" : "no",
			taxReliefSpecification: relief,
			firstMonthRemittance: fwtMoney(sums[0]!),
			secondMonthRemittance: fwtMoney(sums[1]!),
			previouslyFiledRemittance: fwtMoney(sums[2]!),
		}
	}
	async verify(data: Record<string, unknown>, actorId: string, ready = false) {
		const current = await this.generate(data, actorId)
		check(
			data.fqVersion === 1 && data.fqSourceHash === current.fqSourceHash,
			"Quarterly sources changed or this is a manual draft. Generate/refresh the return before continuing."
		)
		for (const field of [
			"fqBooks",
			"regularTaxRows",
			"treatyScheduleRows",
			"firstMonthRemittance",
			"secondMonthRemittance",
			"previouslyFiledRemittance",
			"amendedReturn",
			"taxesWithheld",
			"taxTreatyPayees",
			"taxReliefSpecification",
		] as const)
			check(
				hash(data[field]) === hash(current[field]),
				"Generated quarterly amounts/classifications cannot be overridden. Correct the source and refresh."
			)
		if (ready) {
			try {
				assertFqReady(data)
			} catch (e) {
				throw new BadRequestException((e as Error).message)
			}
		}
		return current
	}
}
