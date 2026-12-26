import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import AuditTrailPage from "@/app/(site)/(workspace)/accounting/audit-trail/page"

const { readPage, exportCsv } = vi.hoisted(() => ({
	readPage: vi.fn(),
	exportCsv: vi.fn(),
}))

vi.mock("next/navigation", () => ({
	useSearchParams: () => new URLSearchParams(),
}))

vi.mock("@/features/accounting-audit/api/use-accounting-audit", () => ({
	useAccountingAuditQuery: readPage,
	useAccountingAuditEventQuery: () => ({}),
	useAccountingAuditExportMutation: () => ({ mutateAsync: exportCsv }),
	useRecordAccountingAuditOutputMutation: () => ({}),
	readAccountingAuditPage: vi.fn(),
}))

describe("Audit Trail search", () => {
	let container: HTMLDivElement
	let root: Root

	beforeEach(() => {
		vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
		container = document.createElement("div")
		document.body.append(container)
		root = createRoot(container)
		readPage.mockReturnValue({ isSuccess: true })
		exportCsv.mockReset()
	})

	afterEach(() => {
		act(() => root.unmount())
		container.remove()
		vi.unstubAllGlobals()
	})

	it("applies one literal search and date range to the results and export", async () => {
		act(() => root.render(<AuditTrailPage />))

		expect(container.querySelectorAll('input[type="search"]')).toHaveLength(1)
		const search = container.querySelector<HTMLInputElement>('input[type="search"]')!
		const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
		act(() => {
			setValue.call(search, "  123-456-789  ")
			search.dispatchEvent(new Event("input", { bubbles: true }))
		})
		expect(readPage.mock.lastCall?.[0]).not.toHaveProperty("query")
		const exportButton = Array.from(container.querySelectorAll("button")).find(
			button => button.textContent?.trim() === "Export CSV"
		)!
		expect(exportButton).toBeDisabled()

		act(() => search.form!.requestSubmit())
		expect(readPage.mock.lastCall?.[0]).toMatchObject({ query: "123-456-789", offset: 0 })

		const datePreset = Array.from(container.querySelectorAll("button")).find(
			button => button.textContent?.trim() === "Today"
		)!
		act(() => datePreset.click())
		expect(datePreset).toHaveAttribute("aria-pressed", "true")
		expect(readPage.mock.lastCall?.[0]).toMatchObject({
			query: "123-456-789",
			dateFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
			dateTo: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
		})
		exportCsv.mockResolvedValue({
			content: "Date,Invoice",
			mimeType: "text/csv",
			fileName: "test.csv",
		})
		vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:example")
		const clickDownload = vi
			.spyOn(HTMLAnchorElement.prototype, "click")
			.mockImplementation(() => {})
		try {
			await act(async () => exportButton.click())
			expect(exportCsv).toHaveBeenCalledWith({
				query: readPage.mock.lastCall?.[0].query,
				dateFrom: readPage.mock.lastCall?.[0].dateFrom,
				dateTo: readPage.mock.lastCall?.[0].dateTo,
				limit: 2_000,
			})
			expect(clickDownload).toHaveBeenCalledOnce()
		} finally {
			vi.restoreAllMocks()
		}

		const reset = Array.from(container.querySelectorAll("button")).find(
			button => button.textContent?.trim() === "Reset filters"
		)!
		act(() => reset.click())
		expect(search).toHaveValue("")
		expect(readPage.mock.lastCall?.[0]).not.toHaveProperty("query")
		expect(readPage.mock.lastCall?.[0]).not.toHaveProperty("dateFrom")
	})

	it("shows linked invoice and buyer data alongside the audit event", () => {
		readPage.mockReturnValue({
			isSuccess: true,
			data: {
				rows: [
					{
						id: 21,
						createdAt: "2026-12-19T06:00:00Z",
						module: "invoices",
						action: "post",
						entityName: "sales_invoice",
						activity: "Posted a sales invoice",
						origin: "record",
						invoiceNo: "SI-00021",
						buyerName: "Sample Buyer",
						buyerTin: "••••••",
					},
				],
				total: 1,
				truncated: false,
			},
		})
		act(() => root.render(<AuditTrailPage />))

		const row = container.querySelector("tbody tr")
		expect(row).toHaveTextContent("SI-00021")
		expect(row).toHaveTextContent("Sample Buyer")
		expect(row).toHaveTextContent("TIN ••••••")
		expect(row).toHaveTextContent("Posted a sales invoice")
	})
})
