import assert from "node:assert/strict"
import test from "node:test"
import vm from "node:vm"

import {
	CreateSalesInvoiceSchema,
	SalesInvoiceReceiptPreviewSchema,
	SalesInvoiceSchema,
	UpdateSalesInvoiceSchema,
} from "../dist/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema.js"
import { formatOfflineInvoiceReference } from "../dist/offline-invoice.js"

const id = "e4f156d2-657c-4b01-80a9-b49a8d0a1320"
const createdAt = "2026-11-28T07:30:45.123Z"
const reference = "OFF-20261128-153045123-E4F156D2657C4B0180A9B49A8D0A1320"

test("offline reference uses the creation instant in Philippine time, milliseconds and the full operation UUID", () => {
	assert.equal(formatOfflineInvoiceReference(createdAt, id), reference)
	assert.equal(reference.length, 55)
	assert.equal(formatOfflineInvoiceReference(createdAt, id.toUpperCase()), reference)
	assert.equal(
		formatOfflineInvoiceReference("2026-12-31T16:00:00.001Z", id),
		"OFF-20270101-000000001-E4F156D2657C4B0180A9B49A8D0A1320"
	)
})

test("same-millisecond records on different devices have distinct references, and retries stay stable", () => {
	assert.notEqual(
		formatOfflineInvoiceReference(createdAt, id),
		formatOfflineInvoiceReference(createdAt, "1feeb95b-45d1-49a8-9d1c-e15a5093e5fb")
	)
	assert.equal(
		formatOfflineInvoiceReference(createdAt, id),
		formatOfflineInvoiceReference(createdAt, id)
	)
	assert.notEqual(
		formatOfflineInvoiceReference(createdAt, id),
		formatOfflineInvoiceReference("2026-11-28T07:30:45.124Z", id)
	)
})

test("reference rejects ambiguous, malformed or normalized-away capture dates and invalid operation IDs", () => {
	for (const timestamp of [
		"2026-11-28",
		"2026-11-28T07:30:45Z",
		"2026-11-28T15:30:45.123+08:00",
		"2026-02-30T00:00:00.000Z",
		"0000-01-01T00:00:00.000Z",
		"9999-12-31T23:59:59.999Z",
		"NaN",
	])
		assert.throws(() => formatOfflineInvoiceReference(timestamp, id))
	for (const value of [
		"",
		"same-device",
		"e4f156d2657c4b0180a9b49a8d0a1320",
		"e4f156d2-657c-4b01-00a9-b49a8d0a1320",
	])
		assert.throws(() => formatOfflineInvoiceReference(createdAt, value))
})

test("the helper can run inside the isolated offline shell without module imports", () => {
	const shellFormat = vm.runInNewContext(`(${formatOfflineInvoiceReference.toString()})`)
	assert.equal(shellFormat(createdAt, id), reference)
})

test("saved invoice/preview outputs retain capture provenance while normal invoice writes cannot forge it", () => {
	for (const output of [SalesInvoiceSchema, SalesInvoiceReceiptPreviewSchema]) {
		assert.equal(output.shape.offlineReference.parse(reference), reference)
		assert.equal(output.shape.offlineCreatedAt.parse(createdAt), createdAt)
		assert.equal(output.shape.offlineReference.parse(null), null)
		assert.equal(output.shape.offlineCreatedAt.parse(undefined), undefined)
	}
	const invoice = {
		companyId: "synthetic-company",
		transactionDate: "2026-11-28",
		offlineReference: reference,
		offlineCreatedAt: createdAt,
		lineItems: [{ description: "Synthetic offline item", quantity: "1", unitPrice: "112.00" }],
	}
	for (const result of [
		CreateSalesInvoiceSchema.parse(invoice),
		UpdateSalesInvoiceSchema.parse({ ...invoice, id: 1 }),
	]) {
		assert.equal(result.offlineReference, undefined)
		assert.equal(result.offlineCreatedAt, undefined)
	}
})
