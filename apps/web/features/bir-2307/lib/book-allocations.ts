import { bir2307AmountCents } from "@/app/(site)/(workspace)/accounting/bir-forms/2307-model"

import type {
	Bir2307BookAllocation,
	Bir2307BookLine,
	Bir2307Direction,
	Bir2307Source,
} from "../api/use-bir-2307"
import { canonicalCertificateTin } from "./certificate-state"

export type BookAllocationDraft = Omit<Bir2307BookAllocation, "confirmed"> & {
	confirmed: boolean
	reviewedLineSignature?: string
}
export const blankBookAllocation = (sourceId = 0): BookAllocationDraft => ({
	sourceId,
	journalLineId: 0,
	section: "income",
	atc: "",
	incomePayment: "",
	taxBase: "",
	recognitionDate: "",
	confirmed: false,
})
export function bookLineMatchesSource(
	line: Bir2307BookLine,
	source: Bir2307Source,
	direction: Bir2307Direction
) {
	if (line.sourceId !== null && line.sourceId !== source.id) return false
	const partyId = direction === "sales" ? line.customerId : line.supplierId
	if (partyId !== null && partyId !== source.partyId) return false
	const bookTin = canonicalCertificateTin(line.partyTin),
		sourceTin = canonicalCertificateTin(source.partyTin)
	return !bookTin || !sourceTin || bookTin === sourceTin
}
export function reviewedBookAllocations(
	drafts: BookAllocationDraft[],
	sources: Bir2307Source[],
	lines: Bir2307BookLine[],
	direction: Bir2307Direction
): Bir2307BookAllocation[] {
	if (!drafts.length)
		throw new Error(
			"Add a reviewed allocation linking an actual posted withholding line to an invoice."
		)
	if (drafts.length > 100) throw new Error("Use at most 100 reviewed book allocations.")
	const seen = new Set<number>()
	if (sources.some(source => !drafts.some(draft => draft.sourceId === source.id)))
		throw new Error(
			"Add reviewed withholding allocations for every selected invoice, or deselect invoices outside this certificate. No missing amount is assumed to be zero."
		)
	return drafts.map((draft, index) => {
		const label = `Book allocation ${index + 1}`
		const source = sources.find(row => row.id === draft.sourceId)
		const line = lines.find(row => row.id === draft.journalLineId)
		if (!source || !line)
			throw new Error(`${label}: select an eligible invoice and posted withholding journal line.`)
		if (!bookLineMatchesSource(line, source, direction))
			throw new Error(`${label}: the book line belongs to a different source or counterparty.`)
		if (seen.has(line.id))
			throw new Error(
				`${label}: each posted withholding line can be used only once; a whole book line cannot be split.`
			)
		seen.add(line.id)
		if (!/^[A-Z]{2}\d{3}$/.test(draft.atc.trim().toUpperCase()))
			throw new Error(`${label}: enter the verified creditable withholding ATC.`)
		if (!draft.incomePayment.trim() || draft.incomePayment.trim().length > 100)
			throw new Error(`${label}: describe the actual income payment in at most 100 characters.`)
		let base: bigint
		try {
			base = bir2307AmountCents(draft.taxBase)
		} catch {
			throw new Error(
				`${label}: enter a valid actual withholding base with at most two decimal places.`
			)
		}
		if (base <= 0n)
			throw new Error(
				`${label}: enter the reviewed positive withholding base; invoice totals are not substituted.`
			)
		if (draft.recognitionDate !== line.date)
			throw new Error(
				`${label}: recognition must use the selected journal line’s posted business date.`
			)
		if (!draft.confirmed || draft.reviewedLineSignature !== bookFactsSignature(line))
			throw new Error(
				`${label}: confirm the current posted line is creditable withholding for this invoice. Changed book facts require confirmation again.`
			)
		const { reviewedLineSignature: _reviewedLine, ...allocation } = draft
		return {
			...allocation,
			atc: draft.atc.trim().toUpperCase(),
			incomePayment: draft.incomePayment.trim(),
			taxBase: draft.taxBase.trim(),
			confirmed: true as const,
		}
	})
}

export function bookFactsSignature(line: Bir2307BookLine) {
	return JSON.stringify(Object.entries(line).sort(([left], [right]) => left.localeCompare(right)))
}
export function draftBookAllocations(
	allocations: Bir2307BookAllocation[],
	lines: Bir2307BookLine[]
): BookAllocationDraft[] {
	return allocations.map(row => ({
		...row,
		reviewedLineSignature: lines.find(line => line.id === row.journalLineId)
			? bookFactsSignature(lines.find(line => line.id === row.journalLineId)!)
			: undefined,
	}))
}
export function bookAllocationSignature(rows: BookAllocationDraft[]) {
	return JSON.stringify(
		rows.map(row => [
			row.sourceId,
			row.journalLineId,
			row.section,
			row.atc,
			row.incomePayment,
			row.taxBase,
			row.recognitionDate,
			row.confirmed,
		])
	)
}
