export type PurchaseVatTreatment = "vatable" | "exempt" | "zero_rated"

export function roundPurchaseMoney(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100
}

/** VAT extracted from a VAT-inclusive amount: amount ÷ 1.12 × 0.12. */
export function vatFromInclusive(inclusive: number) {
	return roundPurchaseMoney((inclusive / 1.12) * 0.12)
}

export function purchaseLineAmounts(
	quantity: number,
	unitCost: number,
	vatAmount: number,
	treatment: PurchaseVatTreatment
) {
	const inclusive = roundPurchaseMoney(quantity * unitCost)
	const tax =
		treatment === "vatable" ? roundPurchaseMoney(Math.min(Math.max(vatAmount, 0), inclusive)) : 0
	const net = roundPurchaseMoney(inclusive - tax)
	return {
		inclusive,
		tax,
		net,
		total: roundPurchaseMoney(net + tax),
		unitCost: quantity > 0 ? net / quantity : 0,
	}
}

export function suggestedVat(quantity: number, unitCost: number, treatment: PurchaseVatTreatment) {
	if (treatment !== "vatable") return 0
	return vatFromInclusive(roundPurchaseMoney(quantity * unitCost))
}
