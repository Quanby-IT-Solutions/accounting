export type SalesControlPostingLine = {
	accountCode: string
	debit: number
	credit: number
	memo: string
}

type PaymentTender = {
	method: string
	amount: string | number
	status: string
}

type RefundTender = {
	method: string
	amount: string | number
	posted: boolean
}

type RefundCloseState = {
	reason: string
	refundedAt: Date
}

type VoidCloseState = {
	reason: string
	reversalJournalEntryId: number | null
}

function money(value: string | number) {
	const parsed = Number(value)
	if (!Number.isFinite(parsed)) return 0
	return Math.round((parsed + Number.EPSILON) * 100) / 100
}

function splitSaleAmount(amount: string | number, outputVat: string | number) {
	const total = Math.abs(money(amount))
	const vat = Math.min(Math.abs(money(outputVat)), total)
	return { total, vat, base: money(total - vat) }
}

export function buildDiscountPostingLines(input: {
	amount: string | number
	vatImpact: string | number
}): SalesControlPostingLine[] {
	const { total, vat, base } = splitSaleAmount(input.amount, input.vatImpact)
	if (money(input.amount) >= 0) {
		return [
			{ accountCode: "4030", debit: base, credit: 0, memo: "Sales discount" },
			...(vat > 0
				? [
						{
							accountCode: "2100",
							debit: vat,
							credit: 0,
							memo: "Output VAT adjustment",
						},
					]
				: []),
			{ accountCode: "1100", debit: 0, credit: total, memo: "Reduce accounts receivable" },
		]
	}

	return [
		{ accountCode: "1100", debit: total, credit: 0, memo: "Restore accounts receivable" },
		...(vat > 0
			? [
					{
						accountCode: "2100",
						debit: 0,
						credit: vat,
						memo: "Restore output VAT",
					},
				]
			: []),
		{ accountCode: "4030", debit: 0, credit: base, memo: "Reverse sales discount" },
	]
}

export function buildRefundPostingLines(input: {
	amount: string | number
	outputVat: string | number
	method: string
}): SalesControlPostingLine[] {
	const { total, vat, base } = splitSaleAmount(input.amount, input.outputVat)
	const settlementAccount = input.method === "cash" || input.method === "credit" ? "1010" : "1020"
	return [
		{ accountCode: "4020", debit: base, credit: 0, memo: "Refunded sale" },
		...(vat > 0
			? [
					{
						accountCode: "2100",
						debit: vat,
						credit: 0,
						memo: "Output VAT reversal",
					},
				]
			: []),
		{
			accountCode: settlementAccount,
			debit: 0,
			credit: total,
			memo: input.method === "cash" ? "Cash refund" : "Bank/tender refund",
		},
	]
}

export function buildSalesReturnPostingLines(input: {
	amount: string | number
	outputVat: string | number
	restockCost: string | number
	classification?: string
}): SalesControlPostingLine[] {
	const { total, vat, base } = splitSaleAmount(input.amount, input.outputVat)
	const restockCost = Math.abs(money(input.restockCost))
	return [
		{
			accountCode: "4020",
			debit: base,
			credit: 0,
			memo: input.classification ? `Sales return (${input.classification})` : "Sales return",
		},
		...(vat > 0
			? [
					{
						accountCode: "2100",
						debit: vat,
						credit: 0,
						memo: "Output VAT reversal",
					},
				]
			: []),
		{
			accountCode: "1100",
			debit: 0,
			credit: total,
			memo: "Customer credit / AR reduction",
		},
		...(restockCost > 0
			? [
					{ accountCode: "1300", debit: restockCost, credit: 0, memo: "Restore inventory" },
					{ accountCode: "5000", debit: 0, credit: restockCost, memo: "Reverse cost of sales" },
				]
			: []),
	]
}

export function buildTenderBreakdown(
	payments: PaymentTender[],
	refunds: RefundTender[]
): Record<string, number> {
	const totals: Record<string, number> = {}
	for (const payment of payments) {
		if (payment.status !== "posted") continue
		totals[payment.method] = money((totals[payment.method] ?? 0) + money(payment.amount))
	}
	for (const refund of refunds) {
		if (!refund.posted) continue
		totals[refund.method] = money((totals[refund.method] ?? 0) - money(refund.amount))
	}
	return totals
}

export function isPendingRefundForClose(refund: RefundCloseState) {
	if (refund.refundedAt.getTime() > 0) return false
	return !refund.reason.trim().toUpperCase().startsWith("[REJECTED]")
}

export function isPendingVoidForClose(voidRequest: VoidCloseState) {
	if (voidRequest.reversalJournalEntryId !== null) return false
	return !voidRequest.reason.trim().toUpperCase().startsWith("[REJECTED]")
}
