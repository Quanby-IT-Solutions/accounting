import { readFileSync } from "node:fs"
import { inflateSync } from "node:zlib"
import { resolve } from "node:path"

import {
	buildAdjustmentSummaryCsv,
	buildAdjustmentSummaryPdfBase64,
	type AdjustmentSummary,
} from "./adjustment-summary.document"

const summary: AdjustmentSummary = {
	header: {
		taxpayerName: "Quanby Trading",
		tin: "123-456-789-00000",
		address: "Pasig City",
		period: "2026-11-01 to 2026-11-30",
		generatedAt: "30 Nov 2026, 09:00",
		user: "Anton",
	},
	branches: [{ id: 1, code: "00001", name: "Branch" }],
	rows: [
		{
			adjustmentSn: "CM-000004",
			date: "28 Nov 2026",
			type: "Credit memo",
			referenceInvoiceNo: "000128",
			invoiceDate: "01 Nov 2026",
			customer: "Test buyer",
			tin: "000-000-000",
			reason: "Returned goods",
			vatable: "100.00",
			vat: "12.00",
			exempt: "0.00",
			zeroRated: "0.00",
			totalAmount: "112.00",
			reversalJournal: "JE-9",
			preparedBy: "Anton",
		},
	],
	totals: {
		vatable: "100.00",
		vat: "12.00",
		exempt: "0.00",
		zeroRated: "0.00",
		totalAmount: "112.00",
	},
}

describe("summary of adjustments export", () => {
	it("includes the BIR header, the invoice reference, and a totals row", () => {
		const csv = buildAdjustmentSummaryCsv(summary)
		expect(csv).toContain("Quanby Trading")
		expect(csv).toContain("123-456-789-00000")
		expect(csv).toContain("Pasig City")
		expect(csv).toContain("2026-11-01 to 2026-11-30")
		expect(csv).toContain("Anton")
		expect(csv).toContain("CM-000004")
		expect(csv).toContain("000128")
		expect(csv).toContain("Totals")
		expect(csv).toContain("112.00")
	})

	it("exports an empty period with the header and a zero totals row", () => {
		const csv = buildAdjustmentSummaryCsv({ ...summary, rows: [], totals: { vatable: "0.00", vat: "0.00", exempt: "0.00", zeroRated: "0.00", totalAmount: "0.00" } })
		expect(csv).toContain("Taxpayer")
		expect(csv).toContain("Totals")
		expect(csv).not.toContain("CM-000004")
		expect(csv.endsWith("0.00,,")).toBe(true)
	})

	it("builds a PDF whose header names the taxpayer and the period", async () => {
		const encoded = await buildAdjustmentSummaryPdfBase64(summary)
		const pdf = Buffer.from(encoded, "base64")
		expect(pdf.subarray(0, 5).toString()).toBe("%PDF-")
		const text = pdf.toString("latin1")
		expect(text).toContain("Quanby Trading")
		expect(text).toContain("Summary of Adjustments")
		const streams = [...text.matchAll(/stream\r?\n([\s\S]*?)endstream/g)].map(match => {
			try {
				return inflateSync(Buffer.from(match[1] ?? "", "latin1")).toString("latin1")
			} catch {
				return ""
			}
		})
		const body = streams
			.join("\n")
			.replace(/<([0-9A-Fa-f]+)>/g, (_match, hex: string) => Buffer.from(hex, "hex").toString("latin1"))
			.replace(/\s-?\d+(?:\.\d+)?\s/g, "")
		expect(body).toContain("Reference Invoice No.")
		expect(body).toContain("adjustment document")
		expect(body).toContain("CM-000004")
		expect(body).toContain("TIN 123-456-789-00000")
		expect(body).toContain("Quanby Trading")
	})

	it("keeps the report on company page access instead of the platform-only X/Z guard", () => {
		const source = readFileSync(
			resolve(__dirname, "adjustment-summary.controller.ts"),
			"utf8"
		)
		expect(source).toContain('@RequireAnyPage("/accounting/adjustment-summary")')
		expect(source).not.toContain("PlatformAdministration")
	})
})
