export type AdjustmentTaxSplit = {
	vatable: string
	vat: string
	exempt: string
	zeroRated: string
	total: string
}

function money(value: number) {
	return (Number.isFinite(value) ? value : 0).toFixed(2)
}

/**
 * Place the adjustment amount in the tax class of the line being adjusted.
 * VATable is the amount net of VAT. Exempt and zero-rated amounts are the
 * full adjustment, with VAT only when that line actually charged it.
 */
export function taxSplitForReturnedLine(input: {
	taxType: string | null | undefined
	lineOutputVat?: string | number | null
	returnAmount: string | number
	outputVat: string | number
}): AdjustmentTaxSplit {
	const total = Math.abs(Number(input.returnAmount) || 0)
	const vat = Math.min(Math.abs(Number(input.outputVat) || 0), total)
	const net = Math.max(total - vat, 0)
	const taxType =
		input.taxType ?? (Number(input.lineOutputVat ?? 0) > 0 ? "vatable" : "vat_exempt")
	if (taxType === "vatable") {
		return {
			vatable: money(net),
			vat: money(vat),
			exempt: money(0),
			zeroRated: money(0),
			total: money(total),
		}
	}
	if (taxType === "zero_rated") {
		return {
			vatable: money(0),
			vat: money(0),
			exempt: money(0),
			zeroRated: money(total),
			total: money(total),
		}
	}
	return {
		vatable: money(0),
		vat: money(0),
		exempt: money(total),
		zeroRated: money(0),
		total: money(total),
	}
}

export function returnBookTaxTreatment(taxType: string | null | undefined) {
	if (taxType === "vatable") return "vatable" as const
	if (taxType === "zero_rated") return "zero_rated" as const
	return "tax_exempt" as const
}

export function returnJournalClass(taxType: string | null | undefined) {
	if (taxType === "vatable") return "VATable"
	if (taxType === "zero_rated") return "zero-rated"
	if (taxType === "non_vat") return "non-VAT"
	return "VAT-exempt"
}
