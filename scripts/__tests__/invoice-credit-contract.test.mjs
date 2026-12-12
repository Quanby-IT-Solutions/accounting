import assert from "node:assert/strict"
import test from "node:test"

import { invoiceCreditsContract } from "../../packages/contracts/dist/modules/v1/invoice-credits/invoice-credits.contract.js"

const parse = (method, value) =>
	invoiceCreditsContract[method]["~orpc"].inputSchema.safeParse(value)
const requestId = "103afdad-6e38-46e6-8886-319879a26018"
const base = {
	salesInvoiceId: 1,
	salesInvoiceLineId: 2,
	returnReason: "Agreed credit",
	itemCondition: "good",
	returnAmount: 112,
	requestId,
}
test("credit memo register accepts cross-invoice filters and preserves invoice-specific reads", () => {
	assert.equal(parse("listCreditMemos", {}).success, true)
	assert.equal(
		parse("listCreditMemos", { search: "Cebu", postingStatus: "posted", branchId: 2 }).success,
		true
	)
	assert.equal(parse("listCreditMemos", { salesInvoiceId: 7 }).success, true)
	assert.equal(parse("listCreditMemos", { salesInvoiceId: 0 }).success, false)
})
test("amount reduction explicitly has no physical quantity or inventory", () => {
	assert.equal(
		parse("requestCreditMemo", {
			...base,
			memoKind: "price_reduction",
			quantityReturned: 0,
			restock: false,
		}).success,
		true
	)
	assert.equal(
		parse("requestCreditMemo", { ...base, memoKind: "price_reduction", quantityReturned: 1 })
			.success,
		false
	)
	assert.equal(
		parse("requestCreditMemo", {
			...base,
			memoKind: "price_reduction",
			quantityReturned: 0,
			restock: true,
		}).success,
		false
	)
	assert.equal(parse("requestCreditMemo", { ...base, quantityReturned: 0 }).success, false)
})
test("invoice credit creation requires a durable key and source line", () => {
	for (const changes of [
		{ requestId: undefined },
		{ salesInvoiceLineId: undefined },
		{ linkedRefundId: 2 },
	])
		assert.equal(
			parse("requestCreditMemo", { ...base, quantityReturned: 1, ...changes }).success,
			false
		)
})
test("recorded refund requires a linked credit and never reverses VAT twice", () => {
	const refund = {
		salesInvoiceId: 1,
		requestId,
		linkedReturnRef: "SR-1",
		refundReason: "Returned tender",
		refundMethod: "cash",
		refundAmount: 112,
	}
	assert.equal(parse("requestRefund", refund).success, true)
	for (const changes of [
		{ requestId: undefined },
		{ linkedReturnRef: "" },
		{ refundMethod: "credit" },
		{ outputVatAmount: 12 },
	])
		assert.equal(parse("requestRefund", { ...refund, ...changes }).success, false)
})
