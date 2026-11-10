import { BadRequestException } from "@nestjs/common"

import { AF_STREAMS } from "@repo/contracts/bir-1604f"
import { createDBClient } from "@repo/db/client"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { AnnualWithholdingService } from "./annual-withholding.service"
import { reconcileFwtBooks, type FwtBookJournal } from "./final-withholding.books"
import { FinalWithholdingService, fwtSourceHash as hash } from "./final-withholding.service"
import { QuarterlyWithholdingService } from "./quarterly-withholding.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: () => true,
}))

const actor = { companyId: "company-a" }
const rule = {
	id: 1,
	payableAccountId: 21,
	category: "WF",
	effectiveFrom: "2026-01-01",
	effectiveTo: "2026-12-31",
}
const identity = {
	tin: "123456789",
	branchCode: "00000",
	status: "E",
	registeredName: "Test Payee",
	address: "Test Address",
	evidenceReference: "Reviewed identity",
}
const journals = [1, 2, 3, 4, 5].map(id => ({
	entry: {
		id,
		companyId: actor.companyId,
		branchId: null,
		status: "Posted",
		referenceNo: `J-${id}`,
		entryDate: new Date("2026-10-01T00:00:00+08:00"),
		isManual: true,
		sourceModule: "general-journal",
		sourceDocumentType: "manual-journal",
		sourceDocumentId: String(id),
		reversedEntryId: null,
	},
	line: { id, entryId: id, accountId: 21, debitAmount: "0.00", creditAmount: "100.00" },
})) as FwtBookJournal[]
const bookRows = ["sales_book", "purchases_book", "cash_receipts", "cash_disbursements"].map(
	(journalKind, i) => ({
		entry: journals[i]!.entry,
		document: {
			id: i + 1,
			companyId: actor.companyId,
			branchId: null,
			postingStatus: "posted",
			canonicalJournalEntryId: i + 1,
			journalKind,
			documentDate: journals[i]!.entry.entryDate,
			referenceNo: `B-${i + 1}`,
			sourceModule: "test",
			sourceRecordId: String(i + 1),
		},
	})
) as Parameters<typeof reconcileFwtBooks>[4]
const books = reconcileFwtBooks(
	actor.companyId,
	"2026-10-01",
	"2026-10-31",
	journals,
	bookRows,
	new Set([21])
).review
const events = journals.map(j => ({
	id: j.line.id,
	journalLineId: j.line.id,
	ruleId: 1,
	supplierId: 1,
	purchaseInvoiceId: null,
	taxBase: "1000.00",
	taxWithheld: "100.00",
	recognitionDate: "2026-10-01",
	createdAt: new Date("2026-10-02T00:00:00Z"),
	snapshot: {
		sourceHash: hash(j),
		rule: { ...rule, rate: "10", incomeAtc: "WC250", incomeNature: "Reviewed test income" },
		payee: { id: 1, name: "Test Payee", tin: identity.tin },
		evidenceReference: "Source evidence",
	},
}))
const reviews = events.map(e => ({
	id: e.id,
	eventId: e.id,
	destination: "1601-FQ",
	evidence: {
		eventHash: hash(e),
		treatment: "regular",
		validFrom: rule.effectiveFrom,
		validTo: rule.effectiveTo,
	},
}))
const monthlyState = (month: string) => ({
	books:
		month === "2026-10"
			? structuredClone(books)
			: { ...structuredClone(books), periodStart: `${month}-01`, coverage: [], provenance: [] },
	rules: [rule],
	events:
		month === "2026-10" ? events.map(e => ({ ...e, createdAt: e.createdAt.toISOString() })) : [],
	remittances: [],
	accounts: [],
	suppliers: [],
	invoices: [],
	lines:
		month === "2026-10"
			? journals.map(j => ({
					id: j.line.id,
					entryId: j.entry.id,
					reference: j.entry.referenceNo,
					date: "2026-10-01",
					accountId: 21,
					debit: "0.00",
					credit: "100.00",
				}))
			: [],
})
function queuedReads(rows: unknown[][]) {
	const db = {
		select: jest.fn(() => {
			if (!rows.length) throw new Error("Unexpected mocked read; no database is available")
			const value = rows.shift()!
			const query = {
				from: jest.fn(),
				where: jest.fn(),
				orderBy: jest.fn(),
				then: (resolve: (v: unknown) => unknown) => Promise.resolve(value).then(resolve),
			}
			query.from.mockReturnValue(query)
			query.where.mockReturnValue(query)
			query.orderBy.mockReturnValue(query)
			return query
		}),
	}
	jest.mocked(createDBClient).mockReturnValue(db as never)
	return db
}
const annualReview = {
	payees: [{ supplierId: 1, identity }],
	events: events.map(e => ({
		eventId: e.id,
		eventHash: hash(e),
		destination: "1601-FQ",
		treatment: "regular",
		legalBasis: "Test rule",
	})),
	quarters: AF_STREAMS.flatMap(stream =>
		[1, 2, 3, 4].map(quarter => ({
			stream,
			quarter,
			status: stream === "1601-FQ" && quarter === 4 ? "complete" : "nil",
			evidenceReference: "Reviewed quarter",
			returnReference: "TEST",
			returnTax: stream === "1601-FQ" && quarter === 4 ? "500.00" : "0.00",
			differenceExplanation: "Unremitted test liability",
			penaltiesConfirmed: true,
		}))
	),
	completenessConfirmed: true,
	remittancePresentationConfirmed: true,
}
function annualService(issues: string[] = []) {
	queuedReads(journals.map(() => [])) // reversal lookups only; all sources are synthetic
	const service = new AnnualWithholdingService()
	Object.defineProperty(service, "load", {
		value: jest.fn().mockResolvedValue({
			actor,
			period: { year: "2026", start: "2026-01-01", end: "2026-12-31" },
			events,
			rules: [rule],
			reviews,
			payments: [],
			payees: [{ id: 1, ...identity }],
			forms: [],
			journals,
			books: { ...books, issues },
		}),
	})
	return service
}
beforeEach(() => {
	jest.mocked(requireCompanyActor).mockResolvedValue(actor as never)
	jest
		.spyOn(FinalWithholdingService.prototype, "state")
		.mockImplementation(async month => monthlyState(month) as never)
	jest
		.spyOn(FinalWithholdingService.prototype, "source")
		.mockImplementation(async (_company, id) => journals.find(j => j.line.id === id)!)
})
afterEach(() => jest.restoreAllMocks())

describe("FWT generation from all Books sources using mocked reads only", () => {
	it("monthly preview calculates real source amounts without confirming completeness", async () => {
		queuedReads(journals.flatMap(j => [[j.entry], []]))
		const result = await new FinalWithholdingService().generate(
			{ monthOf: "2026-10", taxTypeCode: "WF" },
			"actor",
			true
		)
		expect(result.wmf20Amount).toBe("500.00")
		expect(result.completenessConfirmed).toBe(false)
	})
	it("quarterly preview calculates real source amounts without confirming completeness", async () => {
		queuedReads([
			[{ registeredTaxTypes: [{ formType: "1601-FQ" }] }],
			reviews,
			...journals.flatMap(j => [[j.entry], []]),
			[],
		])
		const result = await new QuarterlyWithholdingService().generate(
			{ year: 2026, quarter: 4 },
			"actor",
			true
		)
		expect(result.fqSources).toHaveLength(5)
		expect(result.completenessConfirmed).toBe(false)
	})
	it("annual preview fills known payee income and leaves unreviewed status blank", async () => {
		const result = await annualService().preview(2026, "actor")
		expect(result.schedule4).toHaveLength(5)
		expect(result.schedule4.reduce((sum, row) => sum + Number(row.actualTaxWithheld), 0)).toBe(500)
		expect(result.schedule4.every(row => row.status === "")).toBe(true)
		expect(result.autoFillIssues.join(" ")).toContain("Review annual payee status")
		expect(result.sheetsAttached).toBe("3")
	})
	it("annual preview excludes a stale/reversed source and reports the omitted event", async () => {
		const service = annualService()
		jest
			.spyOn(FinalWithholdingService.prototype, "source")
			.mockRejectedValue(new BadRequestException("Source was reversed"))
		const result = await service.preview(2026, "actor")
		expect(result.schedule4).toEqual([])
		expect(result.autoFillIssues).toContain("Source was reversed")
	})
	it("0619-F sums five classified source postings once, including book provenance", async () => {
		queuedReads(journals.flatMap(j => [[j.entry], []]))
		const result = await new FinalWithholdingService().generate(
			{ monthOf: "2026-10", taxTypeCode: "WF", completenessConfirmed: true },
			"actor"
		)
		expect(result.wmf20Amount).toBe("500.00")
		expect(result.fwtSources).toHaveLength(5)
		expect(result.fwtBooks.coverage[5]?.liabilityCredit).toBe("500.00")
	})
	it("1601-FQ uses the same five postings without counting the ledger again", async () => {
		queuedReads([
			[{ registeredTaxTypes: [{ formType: "1601-FQ" }] }],
			reviews,
			...journals.flatMap(j => [[j.entry], []]),
			[],
		])
		const result = await new QuarterlyWithholdingService().generate(
			{ year: 2026, quarter: 4, completenessConfirmed: true },
			"actor"
		)
		expect(result.fqSources).toHaveLength(5)
		expect(result.fqBooks).toHaveLength(3)
		expect(result.fqSources.reduce((sum, e) => sum + Number(e.taxWithheld), 0)).toBe(500)
	})
	it("1604-F carries the same source tax and provenance into the annual schedules", async () => {
		const result = await annualService().generate({ year: 2026, afReview: annualReview }, "actor")
		expect(result.afIncome).toHaveLength(5)
		expect(result.schedule4[0]?.actualTaxWithheld).toBe("500.00")
		expect(result.afBooks.provenance).toHaveLength(5)
	})
	it.each(["0619-F", "1601-FQ", "1604-F"])(
		"%s refuses generation when a book is unreconciled",
		async form => {
			jest.spyOn(FinalWithholdingService.prototype, "state").mockImplementation(
				async month =>
					({
						...monthlyState(month),
						books: { ...books, issues: ["Unlinked purchase"] },
					}) as never
			)
			queuedReads([[{ registeredTaxTypes: [{ formType: "1601-FQ" }] }]])
			const result =
				form === "0619-F"
					? new FinalWithholdingService().generate(
							{ monthOf: "2026-10", taxTypeCode: "WF", completenessConfirmed: true },
							"actor"
						)
					: form === "1601-FQ"
						? new QuarterlyWithholdingService().generate(
								{ year: 2026, quarter: 4, completenessConfirmed: true },
								"actor"
							)
						: annualService(["Unlinked purchase"]).generate(
								{ year: 2026, afReview: annualReview },
								"actor"
							)
			await expect(result).rejects.toThrow("Books reconciliation required")
		}
	)
	it("monthly generation rejects a tax amount that no longer equals the posted credit", async () => {
		const state = monthlyState("2026-10")
		state.events = state.events.map((e, i) => (i === 0 ? { ...e, taxWithheld: "99.00" } : e))
		jest.spyOn(FinalWithholdingService.prototype, "state").mockResolvedValue(state as never)
		queuedReads([[journals[0]!.entry], []])
		await expect(
			new FinalWithholdingService().generate(
				{ monthOf: "2026-10", taxTypeCode: "WF", completenessConfirmed: true },
				"actor"
			)
		).rejects.toThrow("does not reconcile")
	})
})
