import {
	cwtCents,
	cwtMoney,
	type CwtBookAllocation,
	type CwtBookLine,
	type CwtDirection,
	type CwtSource,
} from "@repo/contracts/bir-2307"
import { findWithholdingAtc } from "@repo/contracts/expanding-withholding-tax"

export type CwtSourceTaxMapping = {
	sourceId: number
	atc: string | null
	taxBase: string
	incomePayment: string
}

function withholdingSection(line: CwtBookLine): "income" | "business" | undefined {
	// 1150 Creditable Withholding Tax is intentionally not in this control list.
	// Its sales debit is the creditable withholding line loadBookLines returns.
	if (
		[
			"1010",
			"1020",
			"1100",
			"1300",
			"1310",
			"1170",
			"2000",
			"2010",
			"2110",
			"2100",
			"2210",
		].includes(line.accountCode.replace(/[ ._-]/g, ""))
	)
		return undefined
	const name = `${line.accountCode} ${line.accountName}`.toLowerCase().replace(/[^a-z0-9]+/g, " ")
	if (
		/\b(final|fwt|cash|bank|inventory)\b|\baccounts?\s+(receivable|payable)\b|\b(input|output)\s+(vat|tax)\b/.test(
			name
		)
	)
		return undefined
	const dedicated =
		/\b(creditable|expanded)\b.*\bwithhold(?:ing|n)\b/.test(name) ||
		/\bwithhold(?:ing|n)\b.*\b(creditable|expanded)\b/.test(name) ||
		/\b(cwt|ewt)\b/.test(name)
	if (!dedicated) return undefined
	return /\bvat\b|\bvalue added\b|\bbusiness tax\b/.test(name) ? "business" : "income"
}

function atcDefinition(atc: string) {
	if (["WV010", "WV020"].includes(atc))
		return {
			section: "business" as const,
			description:
				atc === "WV010"
					? "Creditable VAT withheld on goods"
					: "Creditable VAT withheld on services",
		}
	if (!/^(WI|WC)\d{3}$/.test(atc)) return undefined
	const catalog = findWithholdingAtc(atc)
	// RMO 46-2025 additions are newer than the legacy printed form/catalog.
	if (!catalog && !/^(WI|WC)(840|850)$/.test(atc)) return undefined
	return { section: "income" as const, description: catalog?.natureOfPayment }
}

/** One recorded ATC/base must match one linked actual EWT posting per section. No rate-derived tax. */
export function automaticCwtAllocations(
	sources: readonly CwtSource[],
	lines: readonly CwtBookLine[],
	mappings: readonly CwtSourceTaxMapping[],
	direction: CwtDirection
) {
	const allocations: CwtBookAllocation[] = []
	const missingFacts: string[] = []
	for (const source of sources) {
		const label = source.reference || `Invoice #${source.id}`
		const facts = mappings.filter(mapping => mapping.sourceId === source.id)
		const classified = facts.map(fact => ({
			...fact,
			atc: fact.atc?.trim().toUpperCase() || "",
			definition: atcDefinition(fact.atc?.trim().toUpperCase() || ""),
		}))
		if (!facts.length || classified.some(fact => !fact.definition)) {
			missingFacts.push(
				`${label}: verified creditable-withholding ATCs are not recorded on all source lines. Correct the source tax facts; VAT and taxpayer registration do not determine these ATCs.`
			)
			continue
		}
		try {
			if (
				["income", "business"].some(section => {
					const relevant = classified.filter(fact => fact.definition!.section === section)
					const base = relevant.reduce((sum, fact) => sum + cwtCents(fact.taxBase), 0n)
					return relevant.length > 0 && (base <= 0n || base > cwtCents(source.incomeAmount))
				})
			) {
				missingFacts.push(
					`${label}: recorded ATC income bases do not reconcile to the posted pre-VAT income.`
				)
				continue
			}
		} catch {
			missingFacts.push(`${label}: the recorded source income base is invalid.`)
			continue
		}
		for (const section of ["income", "business"] as const) {
			const sectionFacts = classified.filter(fact => fact.definition!.section === section)
			const taxLines = lines.filter(
				line => line.sourceId === source.id && withholdingSection(line) === section
			)
			if (!sectionFacts.length && !taxLines.length) continue
			const atcs = new Set(sectionFacts.map(fact => fact.atc))
			if (atcs.size !== 1) {
				missingFacts.push(
					`${label}: ${section} withholding has no single recorded ATC-to-posting allocation. Reconcile the source allocation before preparing this certificate.`
				)
				continue
			}
			if (taxLines.length !== 1) {
				missingFacts.push(
					`${label}: ${taxLines.length ? "multiple" : "no"} actual posted ${section} creditable-withholding line is unambiguously linked to this invoice. Reconcile its withholding posting; invoice VAT or a rate estimate cannot replace tax actually withheld.`
				)
				continue
			}
			const line = taxLines[0]!
			const base = sectionFacts.reduce((sum, fact) => sum + cwtCents(fact.taxBase), 0n)
			try {
				const tax = cwtCents(direction === "sales" ? line.debitAmount : line.creditAmount)
				const opposite = cwtCents(direction === "sales" ? line.creditAmount : line.debitAmount)
				if (tax <= 0n || opposite !== 0n || tax > base) {
					missingFacts.push(
						`${label}: the linked ${section} withholding posting has an invalid tax side or amount.`
					)
					continue
				}
				if (
					direction === "sales" &&
					section === "income" &&
					source.withholdingAmount !== null &&
					cwtCents(source.withholdingAmount) > 0n &&
					cwtCents(source.withholdingAmount) !== tax
				) {
					missingFacts.push(
						`${label}: the recorded invoice withholding does not reconcile to its actual posted tax credit.`
					)
					continue
				}
			} catch {
				missingFacts.push(`${label}: the linked withholding amount is invalid.`)
				continue
			}
			const first = sectionFacts[0]!
			const description =
				first.definition!.description ||
				sectionFacts
					.map(fact => fact.incomePayment.trim())
					.filter(Boolean)
					.join("; ")
			if (!description) {
				missingFacts.push(`${label}: the recorded income description is missing.`)
				continue
			}
			allocations.push({
				sourceId: source.id,
				journalLineId: line.id,
				section,
				atc: first.atc,
				incomePayment: description.slice(0, 100),
				taxBase: cwtMoney(base),
				recognitionDate: line.date,
				confirmed: true,
			})
		}
	}
	return { allocations, missingFacts }
}

/** Draft-only invoice facts. A recorded header amount requires one unambiguous ATC; missing tax stays blank. */
export function knownCwtSourceRows(
	sources: readonly CwtSource[],
	mappings: readonly CwtSourceTaxMapping[],
	quarter: number
) {
	const groups = new Map<
		string,
		{
			section: "income" | "business"
			atc: string
			description: string
			months: bigint[]
			recordedTax: bigint
			taxKnown: boolean
		}
	>()
	for (const source of sources) {
		let facts = mappings.filter(mapping => mapping.sourceId === source.id)
		try {
			if (
				!facts.length ||
				facts.some(fact => cwtCents(fact.taxBase) > cwtCents(source.incomeAmount))
			)
				facts = [
					{
						sourceId: source.id,
						atc: null,
						taxBase: source.incomeAmount,
						incomePayment: "Recorded invoice income",
					},
				]
			const month = Number(source.date.slice(5, 7)) - ((quarter - 1) * 3 + 1)
			if (!Number.isInteger(month) || month < 0 || month > 2) continue
			const atcs = new Set(facts.map(fact => fact.atc?.trim().toUpperCase() || ""))
			const singleAtc = atcs.size === 1 && Boolean(atcDefinition([...atcs][0]!))
			const knownTax =
				singleAtc && source.withholdingAmount !== null && cwtCents(source.withholdingAmount) > 0n
					? cwtCents(source.withholdingAmount)
					: undefined
			let recordedTaxAssigned = false
			for (const fact of facts) {
				const atc = fact.atc?.trim().toUpperCase() || ""
				const definition = atcDefinition(atc)
				const section = definition?.section ?? "income"
				const key = JSON.stringify([section, atc])
				const group = groups.get(key) ?? {
					section,
					atc: atc.slice(0, 5),
					description:
						definition?.description || fact.incomePayment.trim() || "Recorded invoice income",
					months: [0n, 0n, 0n],
					recordedTax: 0n,
					taxKnown: true,
				}
				group.months[month] = group.months[month]! + cwtCents(fact.taxBase)
				const description =
					definition?.description || fact.incomePayment.trim() || "Recorded invoice income"
				if (!group.description.split("; ").includes(description))
					group.description += `; ${description}`
				if (knownTax === undefined) group.taxKnown = false
				else if (!recordedTaxAssigned) {
					group.recordedTax += knownTax
					recordedTaxAssigned = true
				}
				groups.set(key, group)
			}
		} catch {
			/* Invalid amounts remain visible in sourceSnapshots and readiness issues. */
		}
	}
	const result: {
		incomeRows: Array<{
			incomePayment: string
			atc: string
			firstMonth: string
			secondMonth: string
			thirdMonth: string
			taxWithheld: string
		}>
		businessRows: Array<{
			incomePayment: string
			atc: string
			firstMonth: string
			secondMonth: string
			thirdMonth: string
			taxWithheld: string
		}>
	} = { incomeRows: [], businessRows: [] }
	for (const group of [...groups.values()].sort((a, b) => a.atc.localeCompare(b.atc))) {
		const rows = group.section === "income" ? result.incomeRows : result.businessRows
		rows.push({
			incomePayment: group.description.slice(0, 100),
			atc: group.atc,
			firstMonth: cwtMoney(group.months[0]!),
			secondMonth: cwtMoney(group.months[1]!),
			thirdMonth: cwtMoney(group.months[2]!),
			taxWithheld: group.taxKnown ? cwtMoney(group.recordedTax) : "",
		})
	}
	return result
}
