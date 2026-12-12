import assert from "node:assert/strict"
import test from "node:test"

import {
	InvoiceReportCsvSchema,
	InvoiceReportInputSchema,
	InvoiceReportOverviewSchema,
} from "../dist/modules/v1/invoice-reports/invoice-reports.schema.js"

const period = { from: "2024-01-01", to: "2024-12-31" }
test("report filters use real bounded civil dates and reject caller-authored tenant scope", () => {
	assert.equal(InvoiceReportInputSchema.safeParse(period).success, true)
	assert.equal(
		InvoiceReportInputSchema.safeParse({ ...period, ownBillingOnly: true }).success,
		true
	)
	for (const change of [
		{ from: "2024-02-30" },
		{ from: "0000-01-01", to: "0000-01-31" },
		{ to: "2025-01-01" },
		{ from: "2025-01-01" },
		{ companyId: "foreign" },
		{ actorId: "foreign" },
		{ branchId: 0 },
		{ status: "submitted" },
		{ deliveryStatus: "delivered" },
		{ ownBillingOnly: "true" },
		{ ownBillingAvailable: true },
	])
		assert.equal(InvoiceReportInputSchema.safeParse({ ...period, ...change }).success, false)
	assert.equal(
		InvoiceReportInputSchema.safeParse({
			...period,
			status: "refunded",
			deliveryStatus: "sent",
			branchId: 1,
			search: "Original invoice",
		}).success,
		true
	)
})
test("report output retains exact decimal strings and bounded preview/export counts", () => {
	const totals = {
		recordCount: 0,
		issuedCount: 0,
		draftCount: 0,
		voidedCount: 0,
		cancelledCount: 0,
		originalInvoiced: "99999999999999.99",
		credits: "0.00",
		netInvoiced: "99999999999999.99",
		outstanding: "0.00",
		tenderRefunds: "0.00",
	}
	const report = {
		generatedAt: "2026-12-02T00:00:00.000Z",
		totals,
		rows: [],
		rowLimit: 100,
		truncated: false,
	}
	assert.equal(
		InvoiceReportOverviewSchema.parse(report).totals.originalInvoiced,
		"99999999999999.99"
	)
	assert.equal(
		InvoiceReportOverviewSchema.parse({ ...report, ownBillingAvailable: true }).ownBillingAvailable,
		true
	)
	assert.equal(InvoiceReportOverviewSchema.safeParse({ ...report, rowLimit: 101 }).success, false)
	assert.equal(
		InvoiceReportOverviewSchema.safeParse({ ...report, totals: { ...totals, netInvoiced: 99.99 } })
			.success,
		false
	)
	assert.equal(
		InvoiceReportCsvSchema.safeParse({
			fileName: "report.csv",
			mimeType: "text/csv",
			bodyBase64: "",
			rowCount: 10001,
		}).success,
		false
	)
})
