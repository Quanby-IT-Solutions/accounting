import assert from "node:assert/strict"
import test from "node:test"

import {
	DOWNTIME_INVOICE_REPORT_NAME,
	downtimeInvoiceCsv,
	downtimeInvoiceTotals,
	downtimePaperTotal,
	filterDowntimeInvoices,
} from "../src/downtime-invoice-report.ts"

const rows = [
	{
		id: "off-1",
		source: "offline",
		provisionalNumber: "101",
		finalNumber: "102",
		offlineCreatedAt: "2026-11-30T02:00:00.000Z",
		syncedAt: "2026-11-30T03:00:00.000Z",
		deviceId: "device-a",
		issuedBy: "Anton",
		userId: "user-anton",
		customerName: "North Shop",
		customerTin: "123-456-789-000",
		vatable: "100.00",
		vat: "12.00",
		exempt: "0.00",
		zeroRated: "0.00",
		total: "112.00",
		status: "draft",
		noticeNumber: "OSAN-000001",
	},
	{
		id: "paper-1",
		source: "paper",
		provisionalNumber: "OR-44",
		finalNumber: null,
		offlineCreatedAt: "2026-11-29T16:00:00.000Z",
		syncedAt: "2026-11-30T04:00:00.000Z",
		deviceId: "booklet",
		issuedBy: "Mina",
		userId: "user-mina",
		customerName: "Walk-in",
		customerTin: null,
		vatable: "0.00",
		vat: "0.00",
		exempt: "50.00",
		zeroRated: "0.00",
		total: "50.00",
		status: "recorded",
		noticeNumber: null,
	},
	{
		id: "off-old",
		source: "offline",
		provisionalNumber: "90",
		finalNumber: "90",
		offlineCreatedAt: "2026-11-01T02:00:00.000Z",
		syncedAt: "2026-11-01T03:00:00.000Z",
		deviceId: "device-a",
		issuedBy: "Anton",
		userId: "user-anton",
		customerName: "Old",
		customerTin: null,
		vatable: "1.00",
		vat: "0.12",
		exempt: "0.00",
		zeroRated: "0.00",
		total: "1.12",
		status: "posted",
		noticeNumber: null,
	},
]

test("the downtime report keeps offline and paper rows in the date range and can filter by device or user", () => {
	const period = filterDowntimeInvoices(rows, { from: "2026-11-29", to: "2026-11-30" })
	assert.deepEqual(
		period.map(row => row.id),
		["paper-1", "off-1"]
	)
	assert.deepEqual(
		filterDowntimeInvoices(rows, { from: "2026-11-29", to: "2026-11-30", deviceOrUser: "device-a" }).map(
			row => row.id
		),
		["off-1"]
	)
	assert.deepEqual(
		filterDowntimeInvoices(rows, { from: "2026-11-01", to: "2026-11-30", deviceOrUser: "Mina" }).map(
			row => row.id
		),
		["paper-1"]
	)
})

test("totals add VATable, VAT, exempt, zero-rated and total, and the CSV carries a BIR header", () => {
	const selected = filterDowntimeInvoices(rows, { from: "2026-11-29", to: "2026-11-30" })
	assert.deepEqual(downtimeInvoiceTotals(selected), {
		count: 2,
		vatable: "100.00",
		vat: "12.00",
		exempt: "50.00",
		zeroRated: "0.00",
		total: "162.00",
	})
	const csv = downtimeInvoiceCsv(
		{
			companyName: "Quanby Trading",
			tin: "000-111-222-000",
			address: "Manila",
			from: "2026-11-29",
			to: "2026-11-30",
			deviceOrUser: "",
			generatedAt: "2026-11-30T08:00:00.000Z",
		},
		selected
	)
	assert.ok(csv.includes(DOWNTIME_INVOICE_REPORT_NAME))
	assert.match(csv, /TIN: 000-111-222-000/)
	assert.match(csv, /Quanby Trading/)
	assert.match(csv, /OSAN-000001/)
	assert.match(csv, /OR-44/)
	assert.match(csv, /TOTALS/)
	assert.match(csv, /162\.00/)
	assert.equal(downtimePaperTotal({ vatable: "100", vat: "12", exempt: "5", zeroRated: "1" }), "118.00")
})
