import { fwtCents, fwtMoney, fwtTax } from "./bir-0619f.js"

export function fqPeriod(year: unknown, quarter: unknown) {
	const y = String(year),
		q = String(quarter)
	if (!/^(19|[2-9]\d)\d{2}$/.test(y) || !/^[1-4]$/.test(q))
		throw new Error("Choose a valid year and calendar quarter.")
	const months = [0, 1, 2].map(i => `${y}-${String((Number(q) - 1) * 3 + i + 1).padStart(2, "0")}`)
	return {
		year: y,
		quarter: q,
		months,
		start: `${months[0]}-01`,
		end: `${months[2]}-${new Date(Date.UTC(Number(y), Number(q) * 3, 0)).getUTCDate()}`,
	}
}

export type FqSource = {
	eventId: number
	taxBase: string
	taxWithheld: string
	atc: string
	rate: string
	treatment: "regular" | "treaty"
	country?: string
	incomeNature: string
	reliefBasis?: string
}
export function fqSchedules(sources: FqSource[]) {
	const seen = new Set<number>()
	const groups = new Map<string, FqSource & { ids: number[] }>()
	for (const source of sources) {
		if (seen.has(source.eventId)) throw new Error("Duplicate withholding event.")
		seen.add(source.eventId)
		if (!/^W[IC]\d{3}$/.test(source.atc))
			throw new Error("Use a reviewed income ATC (WI/WC), not a monthly remittance ATC.")
		if (fwtCents(fwtTax(source.taxBase, source.rate)) !== fwtCents(source.taxWithheld))
			throw new Error("Withholding must equal the reviewed base multiplied by its rate.")
		if (source.treatment === "treaty" && (!source.country || !source.reliefBasis))
			throw new Error("Treaty country and reviewed legal basis are required.")
		const key = JSON.stringify([
			source.treatment,
			source.atc,
			source.rate,
			source.country ?? "",
			source.incomeNature,
			source.reliefBasis ?? "",
		])
		const prior = groups.get(key)
		if (prior) {
			prior.taxBase = fwtMoney(fwtCents(prior.taxBase) + fwtCents(source.taxBase))
			prior.taxWithheld = fwtMoney(fwtCents(prior.taxWithheld) + fwtCents(source.taxWithheld))
			prior.ids.push(source.eventId)
		} else groups.set(key, { ...source, ids: [source.eventId] })
	}
	// Preserve original rows if consolidation would change event-level cent rounding.
	const rows = [...groups.values()].flatMap(group =>
		fwtTax(group.taxBase, group.rate) === group.taxWithheld
			? [group]
			: sources
					.filter(source => group.ids.includes(source.eventId))
					.map(source => ({ ...source, ids: [source.eventId] }))
	)
	const regularTaxRows = rows
		.filter(r => r.treatment === "regular")
		.map(r => ({ atc: r.atc, taxBase: r.taxBase, taxRate: r.rate, taxWithheld: r.taxWithheld }))
	const treatyScheduleRows = rows
		.filter(r => r.treatment === "treaty")
		.map(r => ({
			treatyCodeCountry: r.country!,
			atc: r.atc,
			natureOfIncome: r.incomeNature,
			incomePayment: r.taxBase,
			taxRate: r.rate,
		}))
	if (regularTaxRows.length > 6 || treatyScheduleRows.length > 5)
		throw new Error(
			"This return exceeds the official PDF capacity (6 regular / 5 treaty rows). Resolve the schedule with your tax reviewer; no rows have been dropped."
		)
	return { regularTaxRows, treatyScheduleRows }
}
export function fqTotals(data: Record<string, unknown>) {
	const regular = (data.regularTaxRows ?? []) as { taxWithheld: string }[]
	const treaty = (data.treatyScheduleRows ?? []) as { incomePayment: string; taxRate: string }[]
	const regularTax = regular.reduce((sum, row) => sum + fwtCents(row.taxWithheld), 0n)
	const treatyTax = treaty.reduce(
		(sum, row) =>
			sum +
			(row.incomePayment === "" && row.taxRate === ""
				? 0n
				: fwtCents(fwtTax(row.incomePayment, row.taxRate))),
		0n
	)
	const remittances =
		fwtCents(data.firstMonthRemittance) +
		fwtCents(data.secondMonthRemittance) +
		fwtCents(data.previouslyFiledRemittance)
	const penalties = fwtCents(data.surcharge) + fwtCents(data.interest) + fwtCents(data.compromise)
	return {
		regular: fwtMoney(regularTax),
		treaty: fwtMoney(treatyTax),
		withheld: fwtMoney(regularTax + treatyTax),
		remittances: fwtMoney(remittances),
		due: fwtMoney(regularTax + treatyTax - remittances),
		penalties: fwtMoney(penalties),
		total: fwtMoney(regularTax + treatyTax - remittances + penalties),
	}
}
export function assertFqReady(data: Record<string, unknown>) {
	fqPeriod(data.year, data.quarter)
	fqTotals(data)
	if (data.fqVersion !== 1 || !data.fqSourceHash || data.completenessConfirmed !== true)
		throw new Error("Generate this return from reviewed quarterly withholding sources first.")
	if (data.filingDetailsConfirmed !== true)
		throw new Error(
			"Confirm filing details, relief, attachments and penalties before review or PDF export."
		)
	for (const field of [
		"tin",
		"rdoCode",
		"withholdingAgentName",
		"registeredAddress",
		"zipCode",
		"contactNumber",
		"emailAddress",
		"category",
		"sheetsAttached",
	])
		if (!String(data[field] ?? "").trim()) throw new Error(`Complete ${field} before review.`)
	if (
		!/^\d{14}$/.test(String(data.tin)) ||
		!/^\d{3}$/.test(String(data.rdoCode)) ||
		!/^\d{4}$/.test(String(data.zipCode))
	)
		throw new Error("Verify the 14-digit TIN/branch, RDO and ZIP code.")
	if (!["private", "government"].includes(String(data.category)))
		throw new Error("Confirm the withholding-agent category.")
	const individual = Boolean(String(data.individualSignatoryName ?? "").trim())
	const corporate = Boolean(String(data.nonIndividualSignatoryName ?? "").trim())
	if (!individual && !corporate)
		throw new Error("Enter the authorized signatory for taxpayer confirmation.")
	if (individual && corporate)
		throw new Error(
			"Use the declaration for the applicable individual or non-individual withholding agent, not both."
		)
	if (individual && !String(data.pageTwoLastName ?? "").trim())
		throw new Error("Confirm the withholding agent's individual last name for page 2.")
}
