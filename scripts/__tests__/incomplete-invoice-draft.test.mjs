import assert from "node:assert/strict"
import test from "node:test"

import { incompleteDraftFields } from "../../apps/web/features/sales-invoice-official-receipt/lib/incomplete-invoice-draft.ts"

const line = {
	productServiceId: null,
	description: "Installation",
	quantity: "1.0000",
	unitPrice: "250.00",
	taxConfigId: 12,
	taxType: "vatable",
	vatAmount: "0.00",
}
const draft = {
	id: 7,
	status: "draft",
	postingStatus: "not_posted",
	recordOrigin: "system_issued",
	companyId: "company-a",
	branchId: 3,
	customerId: 5,
	transactionDate: "2026-12-09",
	lineItems: [line],
}

test("identifies an unconfigured tax treatment on an ordinary saved custom line", () => {
	const missingTax = { ...line, taxConfigId: null, taxType: null }
	assert.deepEqual(incompleteDraftFields({ ...draft, lineItems: [missingTax] }), ["Tax treatment"])
	assert.deepEqual(incompleteDraftFields(draft), [])
})

test("accepts a catalog line and a zero-tax legacy line when their treatment may be restored", () => {
	const inherited = {
		...line,
		productServiceId: 42,
		taxConfigId: null,
		taxType: null,
		description: "",
	}
	const recordedZero = { ...line, taxConfigId: null, taxType: "zero_rated" }
	assert.deepEqual(incompleteDraftFields({ ...draft, lineItems: [inherited, recordedZero] }), [])
	assert.deepEqual(
		incompleteDraftFields({
			...draft,
			sellerVatRegistrationType: "vat",
			netAmount: "250.00",
			vatExemptAmount: "250.00",
			vatableAmount: "0.00",
			zeroRatedAmount: "0.00",
			outputVatAmount: "0.00",
			lineItems: [{ ...line, taxConfigId: null, taxType: null }],
		}),
		[]
	)
})

test("identifies invalid calendar dates and invalid saved monetary or quantity values", () => {
	assert.deepEqual(
		incompleteDraftFields({
			...draft,
			transactionDate: "2026-02-30",
			lineItems: [{ ...line, quantity: "0x01", unitPrice: "1e2" }],
		}),
		["Invoice date", "Positive quantity", "Unit price"]
	)
	assert.deepEqual(
		incompleteDraftFields({ ...draft, lineItems: [{ ...line, unitPrice: "0.00" }] }),
		[]
	)
	assert.deepEqual(
		incompleteDraftFields({ ...draft, lineItems: [{ ...line, quantity: "10000000000.0000" }] }),
		["Positive quantity"]
	)
})

test("lists missing saved draft fields after offline draft sync, excluding already issued records", () => {
	const missing = { ...draft, customerId: null, lineItems: [] }
	assert.deepEqual(incompleteDraftFields({ ...missing, offlineReference: "OFF-existing-draft" }), [
		"Customer",
		"Line items",
	])
	for (const nonEditable of [
		{ recordOrigin: "historical" },
		{ postingStatus: "posted" },
		{ postedAt: "2026-12-08T16:00:00.000Z" },
		{ canonicalJournalEntryId: 123 },
		{ manualSerial: "PAPER-7" },
		{ pendingSync: true },
		{ offlineProvisionalNumber: "3" },
		{ finalNumber: "000000000007" },
	])
		assert.deepEqual(incompleteDraftFields({ ...missing, ...nonEditable }), [])
})

test("a cash draft without a customer is complete; a charge draft is not", () => {
	const noCustomer = { ...draft, customerId: null }
	assert.deepEqual(incompleteDraftFields({ ...noCustomer, salesType: "cash" }), [])
	assert.deepEqual(incompleteDraftFields({ ...noCustomer, salesType: "credit" }), ["Customer"])
})
