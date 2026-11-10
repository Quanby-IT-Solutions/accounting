import { z } from "zod"

import { FwtBooksReviewSchema, fwtCents, fwtMoney, fwtTax } from "./bir-0619f.js"

const text = z.string().trim().min(1).max(500)
const optionalText = z.string().trim().max(500).default("")
const money = z.string().regex(/^\d{1,11}(?:\.\d{1,2})?$/)
const rate = z.string().regex(/^\d{1,2}(?:\.\d{1,2})?$/)
const id = z.number().int().positive()
const date = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(
		v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
		"Invalid date"
	)
export const AfStreamSchema = z.enum(["1601-FQ", "1602Q", "1603Q", "exempt"])
export type AfStream = z.infer<typeof AfStreamSchema>
export const AF_STREAMS = AfStreamSchema.options

export const AfIdentitySchema = z
	.object({
		tin: z.string().regex(/^\d{9}$/),
		branchCode: z.string().regex(/^\d{5}$/),
		status: z.enum(["A", "B", "C", "D", "E", "F", "G"]),
		registeredName: z.string().trim().max(50).default(""),
		lastName: z.string().trim().max(30).default(""),
		firstName: z.string().trim().max(30).default(""),
		middleName: z.string().trim().max(30).default(""),
		address: text,
		evidenceReference: text,
	})
	.superRefine((v, ctx) => {
		if (
			"ABCD".includes(v.status)
				? !v.lastName || !v.firstName || !!v.registeredName
				: !v.registeredName || !!v.lastName || !!v.firstName || !!v.middleName
		)
			ctx.addIssue({
				code: "custom",
				message:
					"Provide individual name components for status A–D, or only the registered name for E–G.",
			})
	})
export type AfIdentity = z.infer<typeof AfIdentitySchema>
export const afName = (p: AfIdentity) =>
	p.registeredName || [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ")

const treatmentFields = {
	treatment: z.enum(["regular", "treaty", "special_law"]),
	legalBasis: text,
	reliefEvidence: optionalText,
	certificateReference: optionalText,
}
const benefitFields = {
	benefitAmount: money.default("0.00"),
	grossedUpValue: money.default("0.00"),
	valuationEvidence: optionalText,
	nonRankAndFileConfirmed: z.boolean().default(false),
}
export const AfEventReviewSchema = z.object({
	eventId: id,
	eventHash: z.string().regex(/^[a-f0-9]{64}$/),
	destination: z.enum(["1601-FQ", "1602Q", "1603Q"]),
	...treatmentFields,
	...benefitFields,
})
export const AfExternalIncomeSchema = z.object({
	key: text,
	stream: AfStreamSchema,
	date,
	payee: AfIdentitySchema,
	atc: z.string().regex(/^W[ICF]\d{3}$/),
	nature: text,
	base: money,
	rate,
	tax: money,
	...treatmentFields,
	...benefitFields,
	evidenceReference: text,
	ledgerReconciliation: text,
	subjectToIncomeTaxConfirmed: z.boolean().default(false),
	// An external packet supplements the native event register; it must not import its events again.
	externalOnlyConfirmed: z.literal(true),
})
export const AfQuarterReviewSchema = z.object({
	stream: AfStreamSchema,
	quarter: z.number().int().min(1).max(4),
	status: z.enum(["complete", "nil", "not_applicable"]),
	evidenceReference: text,
	returnId: id.optional(),
	returnReference: optionalText,
	returnTax: money,
	differenceExplanation: optionalText,
	penaltiesConfirmed: z.literal(true),
})
export const AfPaymentReviewSchema = z.object({
	journalLineId: id,
	penaltyJournalLineId: id.optional(),
	stream: z.enum(["1601-FQ", "1602Q", "1603Q"]),
	quarter: z.number().int().min(1).max(4),
	reference: text,
	evidenceReference: text,
})
export const AfDebitExclusionSchema = z.object({
	journalLineId: id,
	reason: z.enum(["other_year", "non_remittance"]),
	explanation: text,
	evidenceReference: text,
})
export const AfReviewSchema = z.object({
	payees: z.array(z.object({ supplierId: id, identity: AfIdentitySchema })).max(10000),
	events: z.array(AfEventReviewSchema).max(10000),
	externalIncome: z.array(AfExternalIncomeSchema).max(10000).default([]),
	quarters: z.array(AfQuarterReviewSchema).length(16),
	payments: z.array(AfPaymentReviewSchema).max(10000).default([]),
	debitExclusions: z.array(AfDebitExclusionSchema).max(10000).default([]),
	additionalSheets: z.number().int().min(0).max(999).default(0),
	completenessConfirmed: z.literal(true),
	remittancePresentationConfirmed: z.literal(true),
})
export type AfReview = z.infer<typeof AfReviewSchema>
export type AfEventReview = z.infer<typeof AfEventReviewSchema>
export const AfStateInputSchema = z.object({ year: z.number().int().min(1900).max(9999) })
export const AfStateSchema = z.object({
	books: FwtBooksReviewSchema,
	events: z.array(z.record(z.string(), z.unknown())),
	payees: z.array(z.record(z.string(), z.unknown())),
	quarterReviews: z.array(z.record(z.string(), z.unknown())),
	returns: z.array(z.record(z.string(), z.unknown())),
	remittances: z.array(z.record(z.string(), z.unknown())),
	lines: z.array(z.record(z.string(), z.unknown())),
})
export function afPeriod(value: unknown) {
	const year = String(value)
	if (!/^(19|[2-9]\d)\d{2}$/.test(year)) throw new Error("Select a valid calendar year.")
	return { year, start: `${year}-01-01`, end: `${year}-12-31` }
}
export const afQuarter = (value: string) => Math.floor((Number(value.slice(5, 7)) - 1) / 3) + 1
export function afCheck(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(message)
}
export type AfIncome = {
	key: string
	stream: AfStream
	date: string
	payee: AfIdentity
	atc: string
	nature: string
	base: string
	rate: string
	tax: string
	treatment: "regular" | "treaty" | "special_law"
	legalBasis: string
	reliefEvidence: string
	certificateReference: string
	benefitAmount: string
	grossedUpValue: string
	valuationEvidence: string
	nonRankAndFileConfirmed?: boolean
	subjectToIncomeTaxConfirmed?: boolean
	evidenceReference: string
	sourceHash: string
}
export type AfPayment = {
	key: string
	journalLineId: number
	penaltyJournalLineId?: number
	stream: Exclude<AfStream, "exempt">
	quarter: number
	date: string
	reference: string
	evidenceReference: string
	basic: string
	penalties: string
	sourceHash: string
}
export type AfPayeeRow = {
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
	identity: AfIdentity
	sourceKeys: string[]
}
export type AfFringeRow = AfPayeeRow & {
	natureOfFringeBenefit: string
	amountOfFringeBenefit: string
	grossedUpMonetaryValue: string
}
export type AfRemittanceRow = {
	dateOfRemittance: string
	referenceNumber: string
	taxesWithheld: string
	penalties: string
}
export function afAttachmentSheets(data: {
	schedule4: unknown[]
	schedule5: unknown[]
	schedule6: unknown[]
	afPayments?: unknown[]
	afReview?: { additionalSheets: number }
}) {
	return (
		[data.schedule4, data.schedule5, data.schedule6].reduce(
			(sum, rows) => sum + Math.ceil(rows.length / 2),
			0
		) +
		Math.ceil((data.afPayments?.length ?? 0) / 6) +
		(data.afReview?.additionalSheets ?? 0)
	)
}
const unique = (values: (string | number)[], what: string) =>
	afCheck(new Set(values).size === values.length, `Duplicate ${what}.`)

/** The annual list retains actual event tax; grouping must not alter rounding or classification. */
export function afSchedules(
	yearValue: unknown,
	income: AfIncome[],
	payments: AfPayment[],
	review: AfReview
) {
	const { year } = afPeriod(yearValue)
	unique(
		income.map(r => r.key),
		"annual income source"
	)
	unique(
		payments.map(r => r.journalLineId),
		"BIR payment line"
	)
	unique(
		payments.flatMap(r => (r.penaltyJournalLineId ? [r.penaltyJournalLineId] : [])),
		"penalty line"
	)
	unique(
		review.quarters.map(r => `${r.stream}/${r.quarter}`),
		"quarter coverage"
	)
	const usedPaymentLines = payments.flatMap(r => [
		r.journalLineId,
		...(r.penaltyJournalLineId ? [r.penaltyJournalLineId] : []),
	])
	unique(usedPaymentLines, "basic/penalty payment allocation")
	const groups = new Map<
		string,
		{ first: AfIncome; keys: string[]; base: bigint; tax: bigint; benefit: bigint; gross: bigint }
	>()
	for (const row of income) {
		afCheck(
			row.date.startsWith(`${year}-`),
			"Income recognition belongs to a different calendar year."
		)
		afCheck(fwtCents(row.base) > 0n, "Income base must be positive.")
		afCheck(
			row.treatment === "regular" || !!row.reliefEvidence,
			"Relief requires reviewed eligibility evidence."
		)
		if (row.stream === "exempt") {
			afCheck(
				fwtCents(row.tax) === 0n && Number(row.rate) === 0 && !!row.reliefEvidence,
				"Exempt income requires zero withholding and exemption evidence."
			)
			afCheck(
				row.subjectToIncomeTaxConfirmed === true,
				"Schedule 6 requires income that remains subject to income tax despite its withholding exemption."
			)
		} else {
			afCheck(
				fwtCents(row.tax) > 0n && fwtCents(fwtTax(row.base, row.rate)) === fwtCents(row.tax),
				"Actual withholding differs from the reviewed base and rate."
			)
		}
		if (row.stream === "1603Q") {
			afCheck("ABCD".includes(row.payee.status), "Fringe benefits require an individual employee.")
			afCheck(
				row.nonRankAndFileConfirmed === true,
				"Confirm that the fringe recipient is not a rank-and-file employee."
			)
			afCheck(
				row.valuationEvidence &&
					fwtCents(row.benefitAmount) > 0n &&
					fwtCents(row.grossedUpValue) === fwtCents(row.base),
				"Provide approved fringe valuation and grossed-up base."
			)
			afCheck(
				(row.atc === "WF360" && Number(row.rate) === 35 && row.payee.status !== "D") ||
					(row.atc === "WF330" && Number(row.rate) === 25 && row.payee.status === "D"),
				"Unsupported fringe ATC/rate/recipient combination; obtain a supported reviewed rule."
			)
			// Valuation is provided by the reviewer; verify the printed divisor without floating point.
			const divisor = row.atc === "WF360" ? 65n : 75n
			afCheck(
				(fwtCents(row.benefitAmount) * 100n + divisor / 2n) / divisor ===
					fwtCents(row.grossedUpValue),
				"Fringe gross-up does not reconcile to its monetary valuation."
			)
		} else {
			afCheck(/^W[IC]\d{3}$/.test(row.atc), "Use an income-level WI/WC ATC for non-fringe income.")
			afCheck(
				row.atc.startsWith("WI") === "ABCD".includes(row.payee.status),
				"The income ATC must match the reviewed individual/corporate payee status."
			)
		}
		const key = JSON.stringify([
			row.stream,
			row.payee,
			row.atc,
			row.nature,
			Number(row.rate).toFixed(2),
			row.treatment,
			row.legalBasis,
		])
		const group = groups.get(key) ?? {
			first: row,
			keys: [],
			base: 0n,
			tax: 0n,
			benefit: 0n,
			gross: 0n,
		}
		group.keys.push(row.key)
		group.base += fwtCents(row.base)
		group.tax += fwtCents(row.tax)
		group.benefit += fwtCents(row.benefitAmount)
		group.gross += fwtCents(row.grossedUpValue)
		groups.set(key, group)
	}
	const rows = [...groups.values()].sort(
		(a, b) =>
			afName(a.first.payee).localeCompare(afName(b.first.payee), "en") ||
			a.first.payee.tin.localeCompare(b.first.payee.tin) ||
			a.first.atc.localeCompare(b.first.atc) ||
			a.first.key.localeCompare(b.first.key)
	)
	const makeRow = (g: (typeof rows)[number], i: number): AfFringeRow => ({
		sequenceNumber: String(i + 1),
		tin: g.first.payee.tin + g.first.payee.branchCode,
		name: afName(g.first.payee),
		address: g.first.payee.address,
		status: g.first.payee.status,
		atc: g.first.atc,
		natureOfIncome: g.first.nature,
		amountOfIncomePayment: fwtMoney(g.base),
		taxRate: g.first.rate,
		actualTaxWithheld: fwtMoney(g.tax),
		identity: g.first.payee,
		sourceKeys: g.keys,
		natureOfFringeBenefit: g.first.nature,
		amountOfFringeBenefit: fwtMoney(g.benefit),
		grossedUpMonetaryValue: fwtMoney(g.gross),
	})
	const reconciliation = review.quarters.map(q => {
		const included = income.filter(r => r.stream === q.stream && afQuarter(r.date) === q.quarter)
		const paid = payments.filter(r => r.stream === q.stream && r.quarter === q.quarter)
		const tax = included.reduce((s, r) => s + fwtCents(r.tax), 0n)
		const basic = paid.reduce((s, r) => s + fwtCents(r.basic), 0n)
		const difference = tax - basic
		afCheck(
			q.status === "complete" || (!included.length && !paid.length),
			`${q.stream} Q${q.quarter} has activity and cannot be marked nil/not applicable.`
		)
		afCheck(
			q.status !== "complete" || included.length > 0 || paid.length > 0,
			`${q.stream} Q${q.quarter}: explicitly confirm nil activity.`
		)
		afCheck(
			fwtCents(q.returnTax) === tax,
			`${q.stream} Q${q.quarter}: quarterly control tax differs from annual source detail.`
		)
		afCheck(
			q.stream === "exempt" || !included.length || !!q.returnReference || !!q.returnId,
			`${q.stream} Q${q.quarter}: link the quarterly return/workpaper.`
		)
		afCheck(
			difference === 0n || !!q.differenceExplanation,
			`${q.stream} Q${q.quarter}: explain the tax/remittance difference.`
		)
		return {
			stream: q.stream,
			quarter: q.quarter,
			status: q.status,
			tax: fwtMoney(tax),
			basic: fwtMoney(basic),
			difference: fwtMoney(difference),
			explanation: q.differenceExplanation,
		}
	})
	for (const stream of AF_STREAMS)
		for (const quarter of [1, 2, 3, 4])
			afCheck(
				review.quarters.some(q => q.stream === stream && q.quarter === quarter),
				"Review all four quarters of every annual stream."
			)
	const remittance = (stream: AfStream): AfRemittanceRow[] =>
		[1, 2, 3, 4].map(quarter => {
			const rows = payments.filter(p => p.stream === stream && p.quarter === quarter)
			return {
				dateOfRemittance: rows.length === 1 ? rows[0]!.date : "",
				referenceNumber:
					rows.length === 1 ? rows[0]!.reference : rows.length ? "SEE PAYMENT DETAIL" : "",
				taxesWithheld: fwtMoney(rows.reduce((s, p) => s + fwtCents(p.basic), 0n)),
				penalties: fwtMoney(rows.reduce((s, p) => s + fwtCents(p.penalties), 0n)),
			}
		})
	return {
		schedule1: remittance("1601-FQ"),
		schedule2: remittance("1602Q"),
		schedule3: remittance("1603Q"),
		schedule4: rows.filter(g => ["1601-FQ", "1602Q"].includes(g.first.stream)).map(makeRow),
		schedule5: rows.filter(g => g.first.stream === "1603Q").map(makeRow),
		schedule6: rows.filter(g => g.first.stream === "exempt").map(makeRow),
		afReconciliation: reconciliation,
		hasTaxRelief: income.some(r => r.treatment !== "regular") ? "yes" : "no",
		taxReliefDetails: [
			...new Set(income.filter(r => r.treatment !== "regular").map(r => r.legalBasis)),
		].join("; "),
	}
}

export function assertAfReady(data: Record<string, unknown>, filed = false) {
	afCheck(
		data.afVersion === 1 && data.filingDetailsConfirmed === true,
		"Confirm the annual filing details and refresh generated sources."
	)
	for (const key of ["tin", "rdoCode", "withholdingAgentName", "registeredAddress", "zipCode"])
		afCheck(String(data[key] ?? "").trim(), `Complete ${key}.`)
	afCheck(
		data.agentKind === "individual" || data.agentKind === "entity",
		"Confirm individual/entity registration."
	)
	if (data.agentKind === "individual")
		afCheck(
			String(data.agentLastName ?? "").trim(),
			"Provide the individual withholding agent's surname."
		)
	const prefix = data.agentKind === "individual" ? "individual" : "nonIndividual"
	for (const key of [`${prefix}SignatoryName`, `${prefix}Title`, `${prefix}Tin`])
		afCheck(
			String(data[key] ?? "").trim(),
			"Provide the authorized signatory's name, title and TIN."
		)
	if (filed) {
		afCheck(
			String(data.alphalistValidationEvidence ?? "").trim(),
			"Record successful validation of this annual alphalist using the applicable BIR module."
		)
		afCheck(
			String(data.filingAcknowledgement ?? "").trim(),
			"Record the actual BIR filing and alphalist submission acknowledgement."
		)
		const sources = data.afIncome as AfIncome[]
		afCheck(
			sources.every(r => r.certificateReference),
			"Complete the supporting 2306/2304 certificate references before recording filing."
		)
	}
}

/** RMC 7-2021 Annex A annual structures; RMC 15-2025 Annex B naming.
 * This produces a validator input, never a claim of BIR acceptance. */
export function afAlphalist(data: Record<string, unknown>) {
	const { year } = afPeriod(data.year)
	const splitTin = (value: string) => {
		const digits = value.replace(/[- /]/g, "")
		afCheck(
			/^\d{14}$/.test(digits),
			"Use a verified nine-digit TIN plus five-digit branch for export."
		)
		const branch = digits.slice(9)
		afCheck(
			branch.startsWith("0"),
			"This five-digit branch cannot be represented in the four-digit alphalist format. Verify BIR format compatibility."
		)
		return [digits.slice(0, 9), branch.slice(1)] as const
	}
	const [tin, branch] = splitTin(String(data.tin ?? ""))
	const period = `12/31/${year}`
	const safe = (value: unknown) => {
		const s = String(value ?? "").toUpperCase()
		afCheck(
			!/[\r\n,\x00-\x1f]/.test(s),
			"Alphalist fields cannot contain commas or control characters. Correct the structured name before export."
		)
		return s
	}
	const records: unknown[][] = [["H1604F", tin, branch, period]]
	for (const schedule of [4, 5, 6] as const) {
		const rows = (data[`schedule${schedule}`] ?? []) as AfFringeRow[]
		let base = 0n,
			tax = 0n,
			benefit = 0n,
			gross = 0n
		for (const [index, row] of rows.entries()) {
			const p = AfIdentitySchema.parse(row.identity)
			const [payeeTin, payeeBranch] = splitTin(p.tin + p.branchCode)
			const common = [
				`D${schedule}`,
				"1604F",
				tin,
				branch,
				period,
				index + 1,
				payeeTin,
				payeeBranch,
			]
			if (schedule === 5)
				records.push([
					...common,
					p.lastName,
					p.firstName,
					p.middleName,
					row.atc,
					row.amountOfFringeBenefit,
					row.grossedUpMonetaryValue,
					row.actualTaxWithheld,
				])
			else
				records.push([
					...common,
					p.registeredName,
					p.lastName,
					p.firstName,
					p.middleName,
					p.status,
					row.atc,
					row.amountOfIncomePayment,
					...(schedule === 4 ? [Number(row.taxRate).toFixed(2), row.actualTaxWithheld] : []),
				])
			base += fwtCents(row.amountOfIncomePayment)
			tax += fwtCents(row.actualTaxWithheld)
			benefit += fwtCents(row.amountOfFringeBenefit)
			gross += fwtCents(row.grossedUpMonetaryValue)
		}
		const sums = schedule === 4 ? [base, tax] : schedule === 5 ? [benefit, gross, tax] : [base]
		records.push([`C${schedule}`, "1604F", tin, branch, `12/${year}`, ...sums.map(fwtMoney)])
	}
	return {
		fileName: `${tin}${branch}1231${year}1604F.DAT`,
		content: `${records.map(r => r.map(safe).join(",")).join("\r\n")}\r\n`,
		specification: "RMC 7-2021 annual / RMC 15-2025 filename; requires BIR validator confirmation",
	}
}
