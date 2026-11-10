import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common"
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm"

import { fwtCents, fwtMoney, fwtTax } from "@repo/contracts/bir-0619f"
import { fqTotals } from "@repo/contracts/bir-1601fq"
import {
	afAttachmentSheets,
	afCheck,
	afPeriod,
	afQuarter,
	AfReviewSchema,
	afSchedules,
	assertAfReady,
	type AfIncome,
	type AfPayment,
	type AfStream,
} from "@repo/contracts/bir-1604f"
import { createDBClient } from "@repo/db/client"
import {
	birFormRecords,
	companies,
	finalWithholdingEvents,
	finalWithholdingQuarterReviews,
	finalWithholdingRemittances,
	finalWithholdingRules,
	glJournalEntries,
	glJournalEntryLines,
	suppliers,
} from "@repo/db/schema"

import { philippineDateOnly as date } from "@/common/dates/philippine-business-date"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"

import { assertFwtBooksReady, loadFwtBooks } from "./final-withholding.books"
import { FinalWithholdingService, fwtSourceHash as hash } from "./final-withholding.service"

@Injectable()
export class AnnualWithholdingService {
	private readonly db = createDBClient()
	private readonly fwt = new FinalWithholdingService()
	private async actor(actorId: string) {
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Accounting access is required for annual source review.")
		const [company] = await this.db
			.select()
			.from(companies)
			.where(eq(companies.id, actor.companyId))
		if (!company?.registeredTaxTypes.some(t => t.formType === "1604-F"))
			throw new BadRequestException("Register 1604-F in the company's verified tax settings first.")
		return actor
	}
	private async load(year: unknown, actorId: string) {
		const actor = await this.actor(actorId),
			period = afPeriod(year)
		const [events, rules, reviews, payments, payees, forms, journals] = await Promise.all([
			this.db
				.select()
				.from(finalWithholdingEvents)
				.where(
					and(
						eq(finalWithholdingEvents.companyId, actor.companyId),
						gte(finalWithholdingEvents.recognitionDate, period.start),
						lte(finalWithholdingEvents.recognitionDate, period.end)
					)
				)
				.orderBy(finalWithholdingEvents.id),
			this.db
				.select()
				.from(finalWithholdingRules)
				.where(eq(finalWithholdingRules.companyId, actor.companyId))
				.orderBy(finalWithholdingRules.id),
			this.db
				.select()
				.from(finalWithholdingQuarterReviews)
				.where(eq(finalWithholdingQuarterReviews.companyId, actor.companyId))
				.orderBy(finalWithholdingQuarterReviews.id),
			this.db
				.select()
				.from(finalWithholdingRemittances)
				.where(eq(finalWithholdingRemittances.companyId, actor.companyId))
				.orderBy(finalWithholdingRemittances.id),
			this.db
				.select()
				.from(suppliers)
				.where(eq(suppliers.companyId, actor.companyId))
				.orderBy(suppliers.id),
			this.db
				.select()
				.from(birFormRecords)
				.where(
					and(
						eq(birFormRecords.companyId, actor.companyId),
						eq(birFormRecords.filingYear, Number(period.year))
					)
				)
				.orderBy(birFormRecords.id),
			this.db
				.select({ entry: glJournalEntries, line: glJournalEntryLines })
				.from(glJournalEntryLines)
				.innerJoin(glJournalEntries, eq(glJournalEntries.id, glJournalEntryLines.entryId))
				.where(
					and(
						eq(glJournalEntries.companyId, actor.companyId),
						inArray(glJournalEntries.status, ["Posted", "Reversed"]),
						gte(glJournalEntries.entryDate, new Date(`${period.start}T00:00:00+08:00`)),
						sql`${glJournalEntries.entryDate} < ${`${Number(period.year) + 2}-01-01T00:00:00+08:00`}::timestamptz`
					)
				)
				.orderBy(glJournalEntryLines.id),
		])
		const books = await loadFwtBooks(
			this.db,
			actor.companyId,
			period.start,
			period.end,
			new Set(rules.map(r => r.payableAccountId))
		)
		return {
			actor,
			period,
			events,
			rules,
			reviews,
			payments,
			payees,
			forms,
			journals,
			books: books.review,
		}
	}
	async state(year: number, actorId: string) {
		const s = await this.load(year, actorId)
		const accounts = new Set(s.rules.map(r => r.payableAccountId))
		return {
			books: s.books,
			events: s.events.map(e => ({
				...e,
				createdAt: e.createdAt.toISOString(),
				eventHash: hash(e),
			})),
			payees: s.payees.map(p => ({
				id: p.id,
				name: p.name,
				tin: p.tin,
				address: p.address,
				taxpayerClassification: p.taxpayerClassification,
			})),
			quarterReviews: s.reviews.map(r => ({ ...r, createdAt: r.createdAt.toISOString() })),
			returns: s.forms
				.filter(f => ["0619-F", "1601-FQ", "1604-F"].includes(f.formType))
				.map(f => ({
					id: f.id,
					formType: f.formType,
					formNumber: f.formNumber,
					status: f.status,
					formData: f.formData,
				})),
			remittances: s.payments
				.filter(p => s.forms.some(f => f.id === p.formId))
				.map(p => ({ ...p, createdAt: p.createdAt.toISOString() })),
			lines: s.journals
				.filter(j => accounts.has(j.line.accountId!))
				.map(j => ({
					id: j.line.id,
					reference: j.entry.referenceNo,
					date: date(j.entry.entryDate),
					accountId: j.line.accountId,
					debit: j.line.debitAmount,
					credit: j.line.creditAmount,
				})),
		}
	}
	async generate(data: Record<string, unknown>, actorId: string) {
		try {
			return await this.build(data, actorId)
		} catch (e) {
			if (e instanceof ForbiddenException || e instanceof BadRequestException) throw e
			throw new BadRequestException(
				e instanceof Error ? e.message : "Annual sources could not be validated."
			)
		}
	}
	/** Read-only preview of known native facts; never invent annual identity or attestations. */
	async preview(year: unknown, actorId: string) {
		const s = await this.load(year, actorId)
		const issues = [...s.books.issues]
		const accounts = new Set(s.rules.map(r => r.payableAccountId))
		const routes = new Map<number, string>()
		const schedule4: {
			sequenceNumber: string
			tin: string
			name: string
			address: string
			status: string
			atc: string
			natureOfIncome: string
			amountOfIncomePayment: string
			taxRate: string
			actualTaxWithheld: string
		}[] = []
		const seen = new Set<number>()
		for (const { entry, line } of s.journals) {
			if (
				!accounts.has(line.accountId!) ||
				fwtCents(line.creditAmount) === 0n ||
				!date(entry.entryDate).startsWith(`${s.period.year}-`) ||
				entry.reversedEntryId
			)
				continue
			const event = s.events.find(e => e.journalLineId === line.id)
			if (!event) {
				issues.push(`Classify FWT liability ${entry.referenceNo}, line ${line.id}.`)
				continue
			}
			seen.add(event.id)
			try {
				const source = await this.fwt.source(s.actor.companyId, line.id)
				const rule = event.snapshot.rule as Record<string, unknown>
				const review = s.reviews.find(r => r.eventId === event.id)
				if (
					event.snapshot.sourceHash !== hash(source) ||
					event.recognitionDate !== date(entry.entryDate) ||
					!rule ||
					String(rule.effectiveFrom) > event.recognitionDate ||
					String(rule.effectiveTo) < event.recognitionDate ||
					fwtTax(event.taxBase, String(rule.rate)) !== event.taxWithheld ||
					fwtCents(event.taxWithheld) !== fwtCents(line.creditAmount) ||
					fwtCents(line.debitAmount) !== 0n
				)
					throw new BadRequestException(
						`Event ${event.id}: reconcile its posted liability and reviewed rule.`
					)
				if (
					event.purchaseInvoiceId &&
					hash(event.snapshot.invoice) !==
						hash(
							await this.fwt.invoice(s.actor.companyId, event.purchaseInvoiceId, event.supplierId)
						)
				)
					throw new BadRequestException(
						`Event ${event.id}: linked invoice changed after classification.`
					)
				if (
					review &&
					(review.evidence.eventHash !== hash(event) ||
						String(review.evidence.validFrom) > event.recognitionDate ||
						String(review.evidence.validTo) < event.recognitionDate)
				)
					throw new BadRequestException(`Event ${event.id}: quarterly evidence needs refreshing.`)
				const destination = review?.destination ?? (rule.category === "WB" ? "1602Q" : null)
				if (!destination || (rule.category === "WB" && destination !== "1602Q"))
					throw new BadRequestException(
						`Event ${event.id}: review its quarterly destination before annual autofill.`
					)
				routes.set(event.id, destination)
				if (destination === "1603Q") {
					issues.push(`Event ${event.id}: review fringe valuation and gross-up to fill Schedule 5.`)
					continue
				}
				const payee = event.snapshot.payee as Record<string, unknown>
				schedule4.push({
					sequenceNumber: String(schedule4.length + 1),
					tin: String(payee.tin ?? ""),
					name: String(payee.name ?? ""),
					address: s.payees.find(p => p.id === event.supplierId)?.address ?? "",
					status: "",
					atc: String(rule.incomeAtc),
					natureOfIncome: String(rule.incomeNature),
					amountOfIncomePayment: event.taxBase,
					taxRate: String(rule.rate),
					actualTaxWithheld: event.taxWithheld,
				})
			} catch (error) {
				if (!(error instanceof BadRequestException)) throw error
				issues.push(error.message)
			}
		}
		for (const event of s.events)
			if (!seen.has(event.id))
				issues.push(`Event ${event.id} is missing from the posted annual books.`)
		const payments: AfPayment[] = []
		for (const payment of s.payments) {
			const form = s.forms.find(f => f.id === payment.formId)
			if (!form) continue
			try {
				const source = await this.fwt.source(s.actor.companyId, payment.journalLineId)
				if (
					form.status !== "submitted" ||
					payment.snapshot.sourceHash !== hash(source) ||
					!accounts.has(source.line.accountId!) ||
					fwtCents(source.line.debitAmount) !== fwtCents(payment.basicTax) ||
					fwtCents(source.line.creditAmount) !== 0n
				)
					throw new BadRequestException(
						`Payment ${payment.id}: reconcile the filed return and posted remittance.`
					)
				const monthlyEvents = form.formData.fwtSources as { eventId: number }[] | undefined
				const destinations = new Set(monthlyEvents?.map(e => routes.get(e.eventId)))
				const stream =
					form.formType === "1601-FQ"
						? "1601-FQ"
						: form.formType === "0619-F" && destinations.size === 1
							? [...destinations][0]
							: undefined
				const quarter =
					form.formType === "1601-FQ"
						? Number(form.formData.quarter)
						: afQuarter(String(form.formData.monthOf))
				if (
					!stream ||
					![1, 2, 3, 4].includes(quarter) ||
					!s.rules.some(
						r =>
							r.payableAccountId === source.line.accountId &&
							r.category === (stream === "1602Q" ? "WB" : "WF")
					)
				)
					throw new BadRequestException(
						`Payment ${payment.id}: review its annual stream and quarter allocation.`
					)
				payments.push({
					key: `payment:${payment.journalLineId}`,
					journalLineId: payment.journalLineId,
					stream: stream as AfPayment["stream"],
					quarter,
					date: payment.paymentDate,
					reference: String(payment.snapshot.reference ?? ""),
					basic: payment.basicTax,
					penalties: "",
					evidenceReference: String(payment.snapshot.evidenceReference ?? ""),
					sourceHash: hash(source),
				})
			} catch (error) {
				if (!(error instanceof BadRequestException)) throw error
				issues.push(error.message)
			}
		}
		const remittance = (stream: string) =>
			[1, 2, 3, 4].map(quarter => {
				const rows = payments.filter(p => p.stream === stream && p.quarter === quarter)
				return {
					dateOfRemittance: rows.length === 1 ? rows[0]!.date : "",
					referenceNumber:
						rows.length === 1 ? rows[0]!.reference : rows.length ? "SEE PAYMENT DETAIL" : "",
					taxesWithheld: rows.length
						? fwtMoney(rows.reduce((sum, p) => sum + fwtCents(p.basic), 0n))
						: "",
					penalties: "",
				}
			})
		const schedules = {
			schedule1: remittance("1601-FQ"),
			schedule2: remittance("1602Q"),
			schedule3: remittance("1603Q"),
			schedule4,
			schedule5: [],
			schedule6: [],
		}
		return {
			year: s.period.year,
			afVersion: 1,
			afBooks: s.books,
			afPayments: payments,
			...schedules,
			sheetsAttached: String(afAttachmentSheets({ ...schedules, afPayments: payments })),
			autoFillIssues: [
				...new Set([
					...issues,
					"Review annual payee status, all quarterly controls, payment penalties, fringe benefits and exempt income before saving.",
				]),
			],
		}
	}
	private async build(data: Record<string, unknown>, actorId: string) {
		const review = AfReviewSchema.parse(data.afReview)
		const s = await this.load(data.year, actorId)
		const { actor, period } = s
		assertFwtBooksReady(s.books)
		// Export filenames and audit timestamps are not changes to a source return.
		const formEvidence = (f: typeof birFormRecords.$inferSelect) => ({
			id: f.id,
			formType: f.formType,
			formNumber: f.formNumber,
			filingYear: f.filingYear,
			periodStart: f.periodStart,
			periodEnd: f.periodEnd,
			status: f.status,
			formData: f.formData,
		})
		const unique = (rows: number[], label: string) =>
			afCheck(new Set(rows).size === rows.length, `Duplicate ${label}.`)
		unique(
			review.payees.map(p => p.supplierId),
			"payee identity"
		)
		unique(
			review.events.map(e => e.eventId),
			"event review"
		)
		unique(
			review.payments.map(p => p.journalLineId),
			"payment review"
		)
		unique(
			review.debitExclusions.map(p => p.journalLineId),
			"debit exclusion"
		)
		const accounts = new Set(s.rules.map(r => r.payableAccountId))
		const income: AfIncome[] = [],
			excluded: Record<string, unknown>[] = [],
			evidence: unknown[] = []
		const seen = new Set<number>()
		const routes = new Map<number, Exclude<AfStream, "exempt">>()
		for (const { entry, line } of s.journals) {
			if (
				!accounts.has(line.accountId!) ||
				fwtCents(line.creditAmount) === 0n ||
				!date(entry.entryDate).startsWith(`${period.year}-`) ||
				entry.reversedEntryId
			)
				continue
			const event = s.events.find(e => e.journalLineId === line.id)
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
			if (reversals.length) {
				afCheck(
					reversals.every(r => date(r.entryDate).startsWith(`${period.year}-`)),
					"A withholding reversal crosses years. Reconcile the amendment before annual generation."
				)
				if (event) seen.add(event.id)
				excluded.push({
					journalLineId: line.id,
					reason: "Reversed within reporting year",
					reversals: reversals.map(r => r.id),
				})
				continue
			}
			afCheck(
				event,
				`Unclassified FWT liability ${entry.referenceNo}, line ${line.id}. Review it in 0619-F first.`
			)
			seen.add(event.id)
			const source = await this.fwt.source(actor.companyId, line.id)
			afCheck(
				event.snapshot.sourceHash === hash(source),
				`Event ${event.id}: posted source changed after review.`
			)
			afCheck(
				event.recognitionDate === date(entry.entryDate),
				"Withholding recognition moved from its original journal date."
			)
			if (event.purchaseInvoiceId)
				afCheck(
					hash(event.snapshot.invoice) ===
						hash(
							await this.fwt.invoice(actor.companyId, event.purchaseInvoiceId, event.supplierId)
						),
					"A linked invoice changed after classification."
				)
			const rule = event.snapshot.rule as Record<string, unknown>
			afCheck(
				rule &&
					String(rule.effectiveFrom) <= event.recognitionDate &&
					String(rule.effectiveTo) >= event.recognitionDate,
				"No reviewed tax rule covers this income date."
			)
			afCheck(
				fwtTax(event.taxBase, String(rule.rate)) === event.taxWithheld &&
					fwtCents(line.creditAmount) === fwtCents(event.taxWithheld) &&
					fwtCents(line.debitAmount) === 0n,
				"Withholding no longer agrees with the posted liability and reviewed rate."
			)
			const detail = review.events.find(r => r.eventId === event.id)
			afCheck(
				detail && detail.eventHash === hash(event),
				`Review annual classification for event ${event.id}; its snapshot may have changed.`
			)
			const quarterly = s.reviews.find(r => r.eventId === event.id)
			if (quarterly) {
				afCheck(quarterly.evidence.eventHash === hash(event), "Quarterly classification is stale.")
				afCheck(
					detail.destination === quarterly.destination &&
						detail.treatment === quarterly.evidence.treatment,
					"Annual classification must agree with the reviewed quarterly destination/treatment."
				)
				evidence.push(quarterly)
			}
			afCheck(
				rule.category !== "WB" || detail.destination === "1602Q",
				"WB deposit withholding must remain in the interest stream."
			)
			afCheck(
				detail.destination !== "1603Q" || /^WF(330|360)$/.test(String(rule.incomeAtc)),
				"Fringe events require a supported fringe ATC."
			)
			const identity = review.payees.find(p => p.supplierId === event.supplierId)?.identity
			afCheck(identity, `Review payee identity for supplier ${event.supplierId}.`)
			const snap = event.snapshot.payee as Record<string, unknown>
			afCheck(
				identity.tin === String(snap.tin).replace(/\D/g, "").slice(0, 9),
				"Annual payee TIN does not match the classified source. Correct the source first."
			)
			afCheck(
				s.payees.some(p => p.id === event.supplierId),
				"Payee no longer belongs to this company."
			)
			routes.set(event.id, detail.destination)
			income.push({
				key: `event:${event.id}`,
				stream: detail.destination,
				date: event.recognitionDate,
				payee: identity,
				atc: String(rule.incomeAtc),
				nature: String(rule.incomeNature),
				base: event.taxBase,
				rate: String(rule.rate),
				tax: event.taxWithheld,
				treatment: detail.treatment,
				legalBasis: detail.legalBasis,
				reliefEvidence: detail.reliefEvidence,
				certificateReference: detail.certificateReference,
				benefitAmount: detail.benefitAmount,
				grossedUpValue: detail.grossedUpValue,
				valuationEvidence: detail.valuationEvidence,
				nonRankAndFileConfirmed: detail.nonRankAndFileConfirmed,
				evidenceReference: String(event.snapshot.evidenceReference),
				sourceHash: hash(source),
			})
			evidence.push({ event, payee: s.payees.find(p => p.id === event.supplierId) })
		}
		afCheck(
			s.events.every(e => seen.has(e.id)),
			"A registered annual event is missing from the posted books; reconcile moved or unposted sources."
		)
		afCheck(
			review.events.every(r => s.events.some(e => e.id === r.eventId)),
			"Annual review contains an event outside this company/year."
		)
		afCheck(
			review.payees.every(p => s.events.some(e => e.supplierId === p.supplierId)),
			"Annual payee review contains an unrelated supplier."
		)
		for (const row of review.externalIncome) {
			income.push({ ...row, key: `external:${row.key}`, sourceHash: hash(row) })
		}
		const payments: AfPayment[] = []
		const postedPayment = async (
			lineId: number,
			penaltyLineId: number | undefined,
			stream: Exclude<AfStream, "exempt">,
			quarter: number,
			reference: string,
			proof: string
		) => {
			const source = await this.fwt.source(actor.companyId, lineId)
			afCheck(
				accounts.has(source.line.accountId!) &&
					fwtCents(source.line.debitAmount) > 0n &&
					fwtCents(source.line.creditAmount) === 0n,
				"Select an actual FWT liability debit, not a supplier payment."
			)
			const matchingRules = s.rules.filter(r => r.payableAccountId === source.line.accountId)
			afCheck(
				matchingRules.some(r => r.category === (stream === "1602Q" ? "WB" : "WF")),
				"Payment liability account differs from its tax stream."
			)
			afCheck(
				date(source.entry.entryDate) >=
					`${period.year}-${String((quarter - 1) * 3 + 1).padStart(2, "0")}-01`,
				"Payment precedes its claimed obligation period."
			)
			let penalties = "0.00",
				penalty: unknown = null
			if (penaltyLineId) {
				const p = await this.fwt.source(actor.companyId, penaltyLineId)
				afCheck(
					p.entry.id === source.entry.id &&
						!accounts.has(p.line.accountId!) &&
						fwtCents(p.line.debitAmount) > 0n &&
						fwtCents(p.line.creditAmount) === 0n,
					"Select the separate penalty debit in this BIR remittance journal."
				)
				penalties = p.line.debitAmount
				penalty = p
			}
			payments.push({
				key: `payment:${lineId}`,
				journalLineId: lineId,
				penaltyJournalLineId: penaltyLineId,
				stream,
				quarter,
				date: date(source.entry.entryDate),
				reference,
				evidenceReference: proof,
				basic: source.line.debitAmount,
				penalties,
				sourceHash: hash({ source, penalty }),
			})
		}
		for (const payment of s.payments) {
			const form = s.forms.find(f => f.id === payment.formId)
			if (!form) continue
			afCheck(
				form.status === "submitted",
				"A registered remittance references an unfiled/voided source return."
			)
			let stream: Exclude<AfStream, "exempt">, quarter: number
			if (form.formType === "1601-FQ") {
				stream = "1601-FQ"
				quarter = Number(form.formData.quarter)
			} else if (form.formType === "0619-F") {
				quarter = afQuarter(String(form.formData.monthOf))
				const sources = form.formData.fwtSources as { eventId: number }[]
				afCheck(sources?.length, "Monthly remittance has no traceable withholding events.")
				const destinations = new Set(sources.map(e => routes.get(e.eventId)))
				afCheck(
					destinations.size === 1 && !destinations.has(undefined),
					"Monthly payment mixes destinations or includes unavailable events. Split/reconcile its allocation before generation."
				)
				stream = [...destinations][0]!
			} else throw new Error("Unsupported source remittance form.")
			afCheck([1, 2, 3, 4].includes(quarter), "Payment obligation quarter is missing.")
			const source = await this.fwt.source(actor.companyId, payment.journalLineId)
			afCheck(
				payment.snapshot.sourceHash === hash(source) &&
					payment.basicTax === source.line.debitAmount,
				"Registered remittance changed or was reversed."
			)
			const reviewed = review.payments.find(p => p.journalLineId === payment.journalLineId)
			if (reviewed)
				afCheck(
					reviewed.stream === stream &&
						reviewed.quarter === quarter &&
						reviewed.reference === payment.snapshot.reference,
					"Do not reroute or relabel an existing verified remittance."
				)
			await postedPayment(
				payment.journalLineId,
				reviewed?.penaltyJournalLineId,
				stream,
				quarter,
				String(payment.snapshot.reference),
				String(payment.snapshot.evidenceReference)
			)
			evidence.push({ payment, sourceReturn: formEvidence(form) })
		}
		for (const payment of review.payments) {
			if (payments.some(p => p.journalLineId === payment.journalLineId)) continue
			afCheck(
				!s.payments.some(p => p.journalLineId === payment.journalLineId),
				"This remittance is already assigned to another year's obligation."
			)
			await postedPayment(
				payment.journalLineId,
				payment.penaltyJournalLineId,
				payment.stream,
				payment.quarter,
				payment.reference,
				payment.evidenceReference
			)
		}
		// Account for every current-year liability debit, including prior-year settlements
		// and corrections. An unallocated debit must never silently disappear.
		const debitIds = new Set<number>()
		for (const { entry, line } of s.journals) {
			if (
				!accounts.has(line.accountId!) ||
				fwtCents(line.debitAmount) <= 0n ||
				!date(entry.entryDate).startsWith(`${period.year}-`)
			)
				continue
			debitIds.add(line.id)
			const omission = review.debitExclusions.find(r => r.journalLineId === line.id)
			const allocated = payments.some(p => p.journalLineId === line.id)
			afCheck(!allocated || !omission, "A payment line cannot also be excluded.")
			if (allocated) continue
			if (entry.reversedEntryId) {
				const original = s.journals.find(j => j.entry.id === entry.reversedEntryId)?.entry
				afCheck(
					original && date(original.entryDate).startsWith(`${period.year}-`),
					"A liability reversal crosses years; reconcile the amendment before generation."
				)
				excluded.push({
					journalLineId: line.id,
					reason: "Same-year reversal debit",
					sourceHash: hash({ entry, line }),
				})
				continue
			}
			afCheck(
				omission,
				`Unallocated FWT liability debit ${entry.referenceNo}, line ${line.id}. Add its BIR payment allocation or a supported exclusion.`
			)
			excluded.push({ ...omission, sourceHash: hash({ entry, line }) })
		}
		afCheck(
			review.debitExclusions.every(r => debitIds.has(r.journalLineId)),
			"Debit exclusions must identify current-year posted FWT liability debits in this company."
		)
		for (const q of review.quarters) {
			if (!q.returnId) continue
			const form = s.forms.find(f => f.id === q.returnId)
			afCheck(
				form?.formType === q.stream &&
					form.status !== "voided" &&
					String(form.formData.quarter) === String(q.quarter),
				"Quarterly control return must belong to this company/year/stream/quarter."
			)
			afCheck(
				form.formType === "1601-FQ" && form.formData.fqVersion === 1,
				"Use a generated FQ return or an explicitly reviewed external control workpaper."
			)
			afCheck(
				fqTotals(form.formData).withheld === fwtMoney(fwtCents(q.returnTax)),
				"Quarter control amount differs from the linked return."
			)
			const expected = income
				.filter(i => i.stream === q.stream && afQuarter(i.date) === q.quarter)
				.map(i => i.key)
				.sort()
			const actual = (form.formData.fqSources as { eventId: number }[])
				.map(r => `event:${r.eventId}`)
				.sort()
			afCheck(
				hash(expected) === hash(actual),
				"Quarterly return source set differs from the annual income detail; refresh the quarter first."
			)
			evidence.push(formEvidence(form))
		}
		const originalFormId = Number(data.originalFormId) || null,
			chain = new Set<number>()
		let cursor = originalFormId
		while (cursor) {
			afCheck(!chain.has(cursor), "Invalid annual amendment chain.")
			chain.add(cursor)
			const original = s.forms.find(f => f.id === cursor)
			afCheck(
				original?.formType === "1604-F" &&
					original.status === "submitted" &&
					original.formData.afVersion === 1,
				"An annual amendment must link a filed generated return for the same company/year."
			)
			evidence.push(formEvidence(original))
			cursor = Number(original.formData.originalFormId) || null
		}
		const calculated = afSchedules(period.year, income, payments, review)
		return {
			year: period.year,
			originalFormId,
			amendedReturn: originalFormId ? "yes" : "no",
			afVersion: 1 as const,
			afReview: review,
			afIncome: income,
			afBooks: s.books,
			afPayments: payments,
			afExcluded: excluded,
			...calculated,
			sheetsAttached: String(
				afAttachmentSheets({ ...calculated, afPayments: payments, afReview: review })
			),
			afSourceHash: hash({
				books: s.books,
				year: period.year,
				originalFormId,
				review,
				income,
				payments,
				excluded,
				evidence,
				rules: s.rules.filter(r => r.effectiveFrom <= period.end && r.effectiveTo >= period.start),
			}),
		}
	}
	async verify(data: Record<string, unknown>, actorId: string, ready = false, filed = false) {
		const current = await this.generate(data, actorId)
		if (data.afVersion !== 1 || data.afSourceHash !== current.afSourceHash)
			throw new BadRequestException(
				"Annual sources changed. Generate/refresh this draft before continuing."
			)
		for (const field of [
			"afBooks",
			"year",
			"originalFormId",
			"amendedReturn",
			"schedule1",
			"schedule2",
			"schedule3",
			"schedule4",
			"schedule5",
			"schedule6",
			"afIncome",
			"afPayments",
			"afExcluded",
			"afReconciliation",
			"hasTaxRelief",
			"taxReliefDetails",
			"sheetsAttached",
		] as const)
			if (hash(data[field]) !== hash(current[field]))
				throw new BadRequestException(
					`Generated ${field} cannot be overridden. Correct its source and refresh.`
				)
		if (ready) {
			try {
				assertAfReady(data, filed)
			} catch (e) {
				throw new BadRequestException((e as Error).message)
			}
		}
		return current
	}
}
