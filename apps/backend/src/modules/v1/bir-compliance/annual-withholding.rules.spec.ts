import {
	AF_STREAMS,
	afAlphalist,
	afAttachmentSheets,
	afPeriod,
	afQuarter,
	AfReviewSchema,
	afSchedules,
	assertAfReady,
	type AfIdentity,
	type AfIncome,
	type AfPayment,
	type AfReview,
} from "@repo/contracts/bir-1604f"

const identity: AfIdentity = {
	tin: "123456789",
	branchCode: "00000",
	status: "A",
	registeredName: "",
	lastName: "DELA CRUZ",
	firstName: "ANA",
	middleName: "",
	address: "Test address",
	evidenceReference: "Verified identity",
}
const income = (key = "event:1", changes: Partial<AfIncome> = {}): AfIncome => ({
	key,
	stream: "1601-FQ",
	date: "2026-10-10",
	payee: identity,
	atc: "WI250",
	nature: "Synthetic royalty",
	base: "10000.00",
	rate: "20",
	tax: "2000.00",
	treatment: "regular",
	legalBasis: "Fixture reviewed rule",
	reliefEvidence: "",
	certificateReference: "2306 test",
	benefitAmount: "0.00",
	grossedUpValue: "0.00",
	valuationEvidence: "",
	evidenceReference: "Source document",
	sourceHash: "a".repeat(64),
	...changes,
})
const payment = (changes: Partial<AfPayment> = {}): AfPayment => ({
	key: "payment:10",
	journalLineId: 10,
	stream: "1601-FQ",
	quarter: 4,
	date: "2027-01-15",
	reference: "TEST-RECEIPT",
	evidenceReference: "Synthetic proof",
	basic: "2000.00",
	penalties: "50.00",
	sourceHash: "a".repeat(64),
	...changes,
})
function reviewFor(rows: AfIncome[], payments: AfPayment[] = []): AfReview {
	return {
		payees: [],
		events: [],
		externalIncome: [],
		payments: [],
		debitExclusions: [],
		additionalSheets: 0,
		completenessConfirmed: true,
		remittancePresentationConfirmed: true,
		quarters: AF_STREAMS.flatMap(stream =>
			[1, 2, 3, 4].map(quarter => {
				const included = rows.filter(r => r.stream === stream && afQuarter(r.date) === quarter)
				return {
					stream,
					quarter,
					status:
						included.length || payments.some(p => p.stream === stream && p.quarter === quarter)
							? ("complete" as const)
							: ("nil" as const),
					evidenceReference: "Quarter reviewed",
					returnReference: "TEST-CONTROL",
					returnTax: included.reduce((s, r) => s + Number(r.tax), 0).toFixed(2),
					differenceExplanation: "Unremitted synthetic liability",
					penaltiesConfirmed: true as const,
				}
			})
		),
	}
}
describe("1604-F annual source calculations", () => {
	it("uses calendar-year coverage and rejects malformed periods", () => {
		expect(afPeriod(2026)).toEqual({ year: "2026", start: "2026-01-01", end: "2026-12-31" })
		expect(() => afPeriod("26")).toThrow()
	})
	it("keeps January settlement in Q4 and separates penalties from payee tax", () => {
		const row = income(),
			paid = payment(),
			data = afSchedules(2026, [row], [paid], reviewFor([row]))
		expect(data.schedule1[3]).toEqual({
			dateOfRemittance: "2027-01-15",
			referenceNumber: "TEST-RECEIPT",
			taxesWithheld: "2000.00",
			penalties: "50.00",
		})
		expect(data.schedule4[0]?.actualTaxWithheld).toBe("2000.00")
		expect(
			data.afReconciliation.find(r => r.stream === "1601-FQ" && r.quarter === 4)?.difference
		).toBe("0.00")
	})
	it("does not double count monthly deposits and a quarterly balance payment", () => {
		const row = income(),
			paid = [
				payment({ basic: "1200.00", penalties: "0.00" }),
				payment({
					key: "payment:11",
					journalLineId: 11,
					basic: "800.00",
					penalties: "0.00",
					reference: "QUARTER-SETTLEMENT",
				}),
			]
		const data = afSchedules(2026, [row], paid, reviewFor([row]))
		expect(data.schedule1[3]).toMatchObject({
			taxesWithheld: "2000.00",
			referenceNumber: "SEE PAYMENT DETAIL",
			dateOfRemittance: "",
		})
		expect(() => afSchedules(2026, [row], [...paid, paid[0]!], reviewFor([row]))).toThrow(
			"Duplicate"
		)
	})
	it("cannot count a basic-tax journal line again as a penalty", () => {
		const row = income()
		expect(() =>
			afSchedules(2026, [row], [payment({ penaltyJournalLineId: 10 })], reviewFor([row]))
		).toThrow("Duplicate")
	})
	it("retains actual tax when yearly grouping changes cent rounding", () => {
		const rows = [
			income("event:1", { base: "0.03", rate: "20", tax: "0.01" }),
			income("event:2", { base: "0.03", rate: "20", tax: "0.01" }),
		]
		const data = afSchedules(2026, rows, [], reviewFor(rows))
		expect(data.schedule4).toHaveLength(1)
		expect(data.schedule4[0]).toMatchObject({
			amountOfIncomePayment: "0.06",
			actualTaxWithheld: "0.02",
		})
	})
	it("separates deposit interest, fringe benefits and eligible withholding-exempt income", () => {
		const rows = [
			income(),
			income("deposit", { stream: "1602Q", atc: "WI010" }),
			income("fringe", {
				stream: "1603Q",
				atc: "WF360",
				base: "20000.00",
				rate: "35",
				tax: "7000.00",
				benefitAmount: "13000.00",
				grossedUpValue: "20000.00",
				valuationEvidence: "Approved non-rank-and-file benefit",
				nonRankAndFileConfirmed: true,
			}),
			income("exempt", {
				stream: "exempt",
				base: "50000.00",
				rate: "0",
				tax: "0.00",
				treatment: "special_law",
				reliefEvidence: "Specific withholding exemption; income remains taxable",
				subjectToIncomeTaxConfirmed: true,
			}),
		]
		const result = afSchedules(2026, rows, [], reviewFor(rows))
		expect(result.schedule4).toHaveLength(2)
		expect(result.schedule5[0]).toMatchObject({
			amountOfFringeBenefit: "13000.00",
			grossedUpMonetaryValue: "20000.00",
			actualTaxWithheld: "7000.00",
		})
		expect(result.schedule6[0]?.amountOfIncomePayment).toBe("50000.00")
		expect(result.hasTaxRelief).toBe("yes")
	})
	it("rejects missing exemption proof and unsupported fringe valuation", () => {
		const row = income("exempt", { stream: "exempt", tax: "0.00", rate: "0" })
		expect(() => afSchedules(2026, [row], [], reviewFor([row]))).toThrow("exemption evidence")
		const fringe = income("fringe", {
			stream: "1603Q",
			atc: "WF360",
			base: "10000.00",
			rate: "35",
			tax: "3500.00",
			benefitAmount: "10000.00",
			grossedUpValue: "10000.00",
			valuationEvidence: "Reviewed",
			nonRankAndFileConfirmed: true,
		})
		expect(() => afSchedules(2026, [fringe], [], reviewFor([fringe]))).toThrow("gross-up")
	})
	it("blocks nil claims over existing activity and missing quarter coverage", () => {
		const row = income(),
			review = reviewFor([row])
		review.quarters[3]!.status = "nil"
		expect(() => afSchedules(2026, [row], [], review)).toThrow("cannot be marked nil")
		review.quarters = review.quarters.slice(1)
		expect(AfReviewSchema.safeParse(review).success).toBe(false)
	})
	it("requires an explanation for unpaid or over-remitted tax", () => {
		const row = income(),
			review = reviewFor([row])
		review.quarters[3]!.differenceExplanation = ""
		expect(() => afSchedules(2026, [row], [], review)).toThrow("explain")
	})
	it("rejects duplicate events and mismatched return control totals", () => {
		const row = income()
		expect(() => afSchedules(2026, [row, row], [], reviewFor([row]))).toThrow("Duplicate")
		const review = reviewFor([row])
		review.quarters[3]!.returnTax = "1999.99"
		expect(() => afSchedules(2026, [row], [], review)).toThrow("control tax")
	})
	it("preserves every payee beyond the paper template capacity", () => {
		const rows = Array.from({ length: 5 }, (_, i) =>
			income(`event:${i}`, {
				payee: { ...identity, tin: `12345678${i}`, lastName: `PAYEE ${5 - i}` },
			})
		)
		const data = afSchedules(2026, rows, [], reviewFor(rows))
		expect(data.schedule4).toHaveLength(5)
		expect(data.schedule4[0]?.name).toBe("PAYEE 1 ANA")
		expect(afAttachmentSheets(data)).toBe(3)
		const file = afAlphalist({ ...data, year: "2026", tin: "98765432100000" })
		expect(file.fileName).toBe("9876543210000123120261604F.DAT")
		expect(file.content.split("\r\n").filter(r => r.startsWith("D4,"))).toHaveLength(5)
		expect(file.content).toContain("C4,1604F,987654321,0000,12/2026,50000.00,10000.00")
	})
	it("rejects a branch that the published four-digit alphalist field cannot represent", () => {
		expect(() => afAlphalist({ year: "2026", tin: "98765432110000" })).toThrow(
			"cannot be represented"
		)
	})
	it("does not imply actual BIR filing or a signature from generated values", () => {
		expect(() => assertAfReady({ afVersion: 1 })).toThrow("Confirm")
		const ready = {
			afVersion: 1,
			filingDetailsConfirmed: true,
			tin: "98765432100000",
			rdoCode: "039",
			withholdingAgentName: "TEST",
			registeredAddress: "TEST",
			zipCode: "1000",
			agentKind: "entity",
			nonIndividualSignatoryName: "Authorized person",
			nonIndividualTitle: "Officer",
			nonIndividualTin: "123456789",
			afIncome: [income()],
		}
		expect(() => assertAfReady(ready)).not.toThrow()
		expect(() => assertAfReady(ready, true)).toThrow("successful validation")
	})
})
