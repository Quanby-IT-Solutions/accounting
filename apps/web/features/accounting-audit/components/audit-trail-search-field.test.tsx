import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import AuditTrailPage from "@/app/(site)/(workspace)/accounting/audit-trail/page"

const { pageQuery, readPage, exportCsv, recordOutput } = vi.hoisted(() => ({
	pageQuery: vi.fn(),
	readPage: vi.fn(),
	exportCsv: vi.fn(),
	recordOutput: vi.fn(),
}))

vi.mock("next/navigation", () => ({
	useSearchParams: () => new URLSearchParams(),
}))

vi.mock("@/features/accounting-audit/api/use-accounting-audit", () => ({
	useAccountingAuditQuery: pageQuery,
	useAccountingAuditEventQuery: () => ({}),
	useAccountingAuditExportMutation: () => ({ mutateAsync: exportCsv }),
	useRecordAccountingAuditOutputMutation: () => ({ mutateAsync: recordOutput }),
	readAccountingAuditPage: readPage,
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
	vi.clearAllMocks()
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
	container = document.createElement("div")
	document.body.append(container)
	root = createRoot(container)
	pageQuery.mockReturnValue({ isSuccess: true, data: { rows: [], total: 42, truncated: false } })
	readPage.mockResolvedValue({ rows: [], total: 0, truncated: false })
	recordOutput.mockResolvedValue({})
})

afterEach(() => {
	act(() => root.unmount())
	container.remove()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

function setSearch(value: string) {
	const input = container.querySelector<HTMLInputElement>('input[type="search"]')!
	const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
	act(() => {
		setValue.call(input, value)
		input.dispatchEvent(new Event("input", { bubbles: true }))
	})
	return input
}

function findButton(text: string) {
	return Array.from(container.querySelectorAll("button")).find(
		button => button.textContent?.trim() === text
	)!
}

async function chooseField(text: string) {
	const trigger = container.querySelector<HTMLButtonElement>("#audit-search-field")
	expect(trigger).toHaveAccessibleName("Search by")
	await act(async () => trigger!.click())
	const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
		element => element.textContent?.trim() === text
	)!
	await act(async () => option.click())
}

it("scopes the single search, keeps the text, and returns to the first page", async () => {
	act(() => root.render(<AuditTrailPage />))
	expect(container.querySelectorAll('input[type="search"]')).toHaveLength(1)
	const input = setSearch("  123-456-789  ")
	act(() => input.form!.requestSubmit())
	expect(pageQuery.mock.lastCall?.[0]).toMatchObject({ query: "123-456-789" })
	expect(pageQuery.mock.lastCall?.[0]).not.toHaveProperty("queryField")

	const next = container.querySelector<HTMLButtonElement>('button[aria-label="Next page"]')!
	act(() => next.click())
	expect(pageQuery.mock.lastCall?.[0]).toMatchObject({ offset: 20 })

	await chooseField("Buyer TIN")
	expect(input).toHaveValue("123-456-789")
	expect(input).toHaveAttribute("placeholder", "Enter buyer TIN")
	expect(pageQuery.mock.lastCall?.[0]).toMatchObject({
		query: "123-456-789",
		queryField: "tin",
		offset: 0,
	})
	expect(findButton("Export CSV")).toBeEnabled()

	await chooseField("All fields")
	expect(pageQuery.mock.lastCall?.[0]).toMatchObject({ query: "123-456-789" })
	expect(pageQuery.mock.lastCall?.[0]).not.toHaveProperty("queryField")

	await chooseField("Invoice number")
	act(() => findButton("Reset filters").click())
	expect(container.querySelector("#audit-search-field")).toHaveTextContent("All fields")
	expect(input).toHaveValue("")
	expect(pageQuery.mock.lastCall?.[0]).not.toHaveProperty("query")
	expect(pageQuery.mock.lastCall?.[0]).not.toHaveProperty("queryField")
})

it("uses the applied field for CSV, PDF, and the output audit", async () => {
	act(() => root.render(<AuditTrailPage />))
	await chooseField("Invoice number")
	expect(pageQuery.mock.lastCall?.[0]).not.toHaveProperty("queryField")

	const input = setSearch("  SI-00025  ")
	expect(findButton("Export CSV")).toBeDisabled()
	expect(findButton("Save PDF")).toBeDisabled()
	act(() => input.form!.requestSubmit())

	const filters = { query: "SI-00025", queryField: "invoiceNo" }
	expect(pageQuery.mock.lastCall?.[0]).toMatchObject(filters)

	// The mutation arguments are observable before initiating a browser download.
	exportCsv.mockResolvedValue({ content: "", mimeType: "text/csv", fileName: "test.csv" })
	vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:example")
	vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
	await act(async () => findButton("Export CSV").click())
	expect(exportCsv).toHaveBeenCalledWith({ ...filters, limit: 2_000 })

	const popup = {
		opener: window,
		document: { open: vi.fn(), write: vi.fn(), close: vi.fn() },
		close: vi.fn(),
		focus: vi.fn(),
		print: vi.fn(),
	}
	vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window)
	await act(async () => findButton("Save PDF").click())
	expect(readPage).toHaveBeenCalledWith({ ...filters, limit: 500 })
	expect(recordOutput).toHaveBeenCalledWith({
		filters: { ...filters, limit: 500 },
		format: "pdf",
		recordCount: 0,
	})
	expect(popup.print).toHaveBeenCalledOnce()
})
