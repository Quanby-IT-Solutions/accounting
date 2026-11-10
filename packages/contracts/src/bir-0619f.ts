import { z } from "zod"

export const FwtBooksReviewSchema = z.object({
	periodStart: z.string(),
	periodEnd: z.string(),
	coverage: z.array(
		z.object({
			book: z.string(),
			entries: z.number().int().nonnegative(),
			liabilityDebit: z.string(),
			liabilityCredit: z.string(),
		})
	),
	issues: z.array(z.string()),
	provenance: z.array(
		z.object({
			journalLineId: z.number().int().positive(),
			journalEntryId: z.number().int().positive(),
			book: z.string(),
			bookRecordId: z.number().int().positive().nullable(),
			reference: z.string(),
			date: z.string(),
			sourceModule: z.string().nullable(),
			sourceDocumentType: z.string().nullable(),
			sourceDocumentId: z.string().nullable(),
			bookReference: z.string().nullable(),
			bookSourceModule: z.string().nullable(),
			bookSourceRecordId: z.string().nullable(),
		})
	),
})
export type FwtBooksReview = z.infer<typeof FwtBooksReviewSchema>

/** 0619-F January 2018; category routing: RMC 73-2018. No default income-tax rate. */
export type FinalTaxCategory = "WB" | "WF"
export const FINAL_TAX_ATC = { WB: "WMF10", WF: "WMF20" } as const

export function fwtCents(value: unknown): bigint {
	const raw = String(value ?? "").trim() || "0"
	if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(raw))
		throw new Error("Enter a non-negative amount with at most two decimals.")
	const [whole, fraction = ""] = raw.split(".")
	return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))
}
export function fwtMoney(value: bigint): string {
	const sign = value < 0n ? "-" : ""
	const absolute = value < 0n ? -value : value
	return `${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`
}
export function fwtTax(base: string, rate: string): string {
	if (!/^\d{1,3}(?:\.\d{1,4})?$/.test(rate) || Number(rate) > 100)
		throw new Error("Invalid reviewed tax rate.")
	const [whole, fraction = ""] = rate.split(".")
	const units = BigInt(whole!) * 10000n + BigInt(fraction.padEnd(4, "0"))
	return fwtMoney((fwtCents(base) * units + 500000n) / 1000000n)
}
export function fwtPeriod(month: string) {
	if (!/^(19|[2-9]\d)\d{2}-(0[1-9]|1[0-2])$/.test(month))
		throw new Error("Choose a valid withholding month.")
	const year = Number(month.slice(0, 4)),
		number = Number(month.slice(5))
	if (number % 3 === 0)
		throw new Error(
			"0619-F covers only the first two months of a calendar quarter. Use the applicable quarterly return."
		)
	return {
		start: `${month}-01`,
		end: `${month}-${new Date(Date.UTC(year, number, 0)).getUTCDate()}`,
	}
}
export function fwtTotals(data: Record<string, unknown>) {
	const gross = fwtCents(data.wmf10Amount) + fwtCents(data.wmf20Amount)
	const previous = fwtCents(data.previouslyRemittedAmount)
	const penalties = fwtCents(data.surcharge) + fwtCents(data.interest) + fwtCents(data.compromise)
	return {
		gross: fwtMoney(gross),
		net: fwtMoney(gross - previous),
		penalties: fwtMoney(penalties),
		total: fwtMoney(gross - previous + penalties),
	}
}
export function fwtIssues(data: Record<string, unknown>): Record<string, string> {
	const issues: Record<string, string> = {}
	try {
		fwtPeriod(String(data.monthOf ?? ""))
	} catch (e) {
		issues.monthOf = (e as Error).message
	}
	if (!["WB", "WF"].includes(String(data.taxTypeCode))) issues.taxTypeCode = "Choose WB or WF."
	try {
		const wb = fwtCents(data.wmf10Amount),
			wf = fwtCents(data.wmf20Amount),
			previous = fwtCents(data.previouslyRemittedAmount)
		if (wb > 0n && wf > 0n) issues.wmf20Amount = "WB and WF require separate 0619-F forms."
		if ((data.taxTypeCode === "WB" && wf > 0n) || (data.taxTypeCode === "WF" && wb > 0n))
			issues.taxTypeCode = "The amount does not match the selected WB/WMF10 or WF/WMF20 category."
		if (data.taxesWithheld !== (wb + wf > 0n ? "yes" : "no"))
			issues.taxesWithheld = "Taxes withheld must agree with the monthly total."
		if (!["yes", "no"].includes(String(data.amendedForm)))
			issues.amendedForm = "Choose the amendment status."
		if (previous > 0n && data.amendedForm !== "yes")
			issues.previouslyRemittedAmount = "Previous remittance applies only to an amended return."
		if (previous > wb + wf)
			issues.previouslyRemittedAmount =
				"Previous remittance exceeds this return; resolve the over-remittance with your tax reviewer."
		fwtTotals(data)
	} catch (e) {
		issues.wmf10Amount = (e as Error).message
	}
	return issues
}
export function assertFwtReady(data: Record<string, unknown>) {
	const issues = fwtIssues(data)
	if (Object.keys(issues).length) throw new Error(Object.values(issues)[0])
	if (data.fwtVersion !== 1 || !data.fwtSourceHash)
		throw new Error("Generate this return from the reviewed final-withholding register first.")
	if (data.completenessConfirmed !== true || data.filingDetailsConfirmed !== true)
		throw new Error(
			"Confirm source completeness, due date, penalties and filing details before review or PDF export."
		)
	for (const key of [
		"tin",
		"rdoCode",
		"withholdingAgentName",
		"registeredAddress",
		"zipCode",
		"emailAddress",
		"dueDate",
	])
		if (!String(data[key] ?? "").trim()) throw new Error(`Complete ${key} before review.`)
	if (
		!/^(?:\d{9}|\d{12}|\d{14})$/.test(String(data.tin)) ||
		!/^\d{3}$/.test(String(data.rdoCode)) ||
		!/^\d{4}$/.test(String(data.zipCode))
	)
		throw new Error("Verify the company TIN, RDO and ZIP code.")
	if (!["private", "government"].includes(String(data.category)))
		throw new Error("Confirm the withholding-agent category.")
	if (
		!/^\d{4}-\d{2}-\d{2}$/.test(String(data.dueDate)) ||
		Number.isNaN(Date.parse(String(data.dueDate))) ||
		new Date(String(data.dueDate)).toISOString().slice(0, 10) !== data.dueDate
	)
		throw new Error("Enter a valid verified due date.")
	if (!data.individualSignatoryName && !data.nonIndividualSignatoryName)
		throw new Error("Enter the authorized signatory for taxpayer confirmation.")
}
