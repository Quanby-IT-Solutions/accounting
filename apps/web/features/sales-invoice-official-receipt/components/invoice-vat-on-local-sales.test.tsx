import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { InvoiceLocalSalesSummary, InvoiceLocalSalesTreatment } from "./invoice-vat-on-local-sales"

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
	container = document.createElement("div")
	document.body.append(container)
	root = createRoot(container)
})

afterEach(() => {
	act(() => root.unmount())
	container.remove()
	vi.unstubAllGlobals()
})

it("defaults to ordinary sales and distinguishes each applicable local sales remittance route", () => {
	const onChange = vi.fn()
	act(() => root.render(<InvoiceLocalSalesTreatment value={null} onChange={onChange} />))
	const select = container.querySelector("select")!
	expect(select.selectedOptions[0]?.textContent).toBe("Ordinary sales")
	expect(Array.from(select.options).map(option => option.textContent)).toEqual([
		"Ordinary sales",
		"Business buyer · goods from an ecozone or freeport",
		"Business buyer · services or BOI purchase",
		"Consumer · seller remits VAT",
	])
	act(() => {
		select.value = "buyer_goods_ecozone"
		select.dispatchEvent(new Event("change", { bubbles: true }))
	})
	expect(onChange).toHaveBeenCalledWith("buyer_goods_ecozone")
})

it("shows the server amounts and the applicable buyer remittance note", () => {
	act(() =>
		root.render(
			<InvoiceLocalSalesSummary
				totals={{
					remittance: "buyer_goods_ecozone",
					taxableSales: "1000.00",
					vatAmount: "120.00",
					grossTransactionValue: "1120.00",
					amountDueToSeller: "980.00",
				}}
				exempt="0.00"
				zeroRated="0.00"
			/>
		)
	)
	expect(container.textContent).toMatch(/VAT on Local Sales.*₱120\.00/)
	expect(container.textContent).toMatch(/Gross transaction value.*₱1,120\.00/)
	expect(container.textContent).toMatch(/Amount due to seller.*₱980\.00/)
	expect(container.textContent).toContain("BIR Form 0605")
})
