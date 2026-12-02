import { BadRequestException } from "@nestjs/common"

import { invoiceMoney, parseInvoiceMoneyCents } from "@repo/contracts/invoice-calculation"

import type { InvoiceMemoKind } from "./invoice-credit-metadata"

export function creditMoney(value: string | number) {
	try {
		const amount = parseInvoiceMoneyCents(String(value))
		if (amount === null) throw new Error("Invalid amount")
		return amount
	} catch {
		throw new BadRequestException(
			"Credit amounts must be valid amounts with at most two decimal places."
		)
	}
}
function quantity(value: string | number) {
	const parsed = Number(value),
		scaled = Math.round(parsed * 10_000)
	if (
		!Number.isFinite(parsed) ||
		!Number.isSafeInteger(scaled) ||
		parsed < 0 ||
		Math.abs(parsed - scaled / 10_000) > 0.00000001
	)
		throw new BadRequestException(
			"Credit quantity must be nonnegative with at most four decimal places."
		)
	return BigInt(scaled)
}
function ratio(amount: bigint, numerator: bigint, denominator: bigint) {
	return denominator > 0n ? (amount * numerator + denominator / 2n) / denominator : 0n
}
export function invoiceLineGross(line: {
	netAmount: string
	outputVatAmount: string | null
	vatInclusive?: boolean | null
}) {
	return (
		creditMoney(line.netAmount) +
		(line.vatInclusive === false ? creditMoney(line.outputVatAmount || "0") : 0n)
	)
}
export function assertCreditMode(
	kind: InvoiceMemoKind,
	returned: string | number,
	restock: boolean
) {
	const q = quantity(returned)
	if (kind === "price_reduction" && (q !== 0n || restock))
		throw new BadRequestException(
			"A price reduction must have zero returned quantity and cannot restock inventory."
		)
	if (kind === "quantity_return" && q <= 0n)
		throw new BadRequestException("A quantity return requires a positive returned quantity.")
}
export function creditAllocation(input: {
	kind: InvoiceMemoKind
	quantitySold: string | number
	quantityReturned: string | number
	originalGross: bigint
	originalVat: bigint
	reservedQuantity: string | number
	reservedGross: bigint
	reservedVat: bigint
	invoiceRemainingGross: bigint
	invoiceRemainingVat: bigint
	amount: string | number
	vat?: string | number
}) {
	const sold = quantity(input.quantitySold),
		reserved = quantity(input.reservedQuantity),
		returned = quantity(input.quantityReturned)
	assertCreditMode(input.kind, input.quantityReturned, false)
	const gross = input.originalGross - input.reservedGross,
		vat = input.originalVat - input.reservedVat,
		remainingQuantity = sold - reserved
	const amount = creditMoney(input.amount)
	if (gross <= 0n || sold <= 0n || vat < 0n || amount <= 0n)
		throw new BadRequestException("The original line has no remaining verifiable credit value.")
	if (returned > remainingQuantity)
		throw new BadRequestException("Returned quantity exceeds remaining eligible physical quantity.")
	const quantityCap =
		input.kind === "price_reduction" ? gross : ratio(gross, returned, remainingQuantity)
	if (amount > gross || amount > quantityCap || amount > input.invoiceRemainingGross)
		throw new BadRequestException(
			"Credit amount exceeds the original invoice or selected line's remaining value for this quantity."
		)
	const expectedVat = ratio(vat, amount, gross)
	if (expectedVat > input.invoiceRemainingVat || expectedVat > amount)
		throw new BadRequestException(
			"Credit VAT exceeds the original invoice's remaining recorded VAT."
		)
	if (input.vat !== undefined && creditMoney(input.vat) !== expectedVat)
		throw new BadRequestException(
			"Credit VAT must match the selected line's remaining saved VAT allocation."
		)
	return {
		amount: invoiceMoney(amount),
		outputVatAmount: invoiceMoney(expectedVat),
		remainingGross: invoiceMoney(gross),
		remainingQuantity: Number(remainingQuantity) / 10_000,
	}
}
