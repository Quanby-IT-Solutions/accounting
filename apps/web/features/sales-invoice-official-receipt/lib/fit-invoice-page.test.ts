import { describe, expect, it } from "vitest"

import { fitInvoicePage, INVOICE_PAGE } from "./fit-invoice-page"

const paper = {
	width: INVOICE_PAGE.width + INVOICE_PAGE.margin * 2,
	height: INVOICE_PAGE.height + INVOICE_PAGE.margin * 2,
}

describe("fitInvoicePage", () => {
	it.each([
		{ width: 343, height: 560 },
		{ width: 800, height: 280 },
		{ width: 1280, height: 640 },
	])("shows the whole page inside $width x $height", space => {
		const { scale, singlePage } = fitInvoicePage(space, INVOICE_PAGE.height)
		expect(singlePage).toBe(true)
		expect(paper.width * scale).toBeLessThanOrEqual(space.width + 0.01)
		expect(paper.height * scale).toBeLessThanOrEqual(space.height + 0.01)
	})

	it("never enlarges the invoice", () => {
		expect(fitInvoicePage({ width: 4000, height: 4000 }, INVOICE_PAGE.height).scale).toBe(1)
	})

	it("keeps a long invoice at the size of one page", () => {
		const space = { width: 343, height: 560 }
		const long = fitInvoicePage(space, INVOICE_PAGE.height * 3)
		expect(long.singlePage).toBe(false)
		expect(long.scale).toBe(fitInvoicePage(space, INVOICE_PAGE.height).scale)
	})
})
