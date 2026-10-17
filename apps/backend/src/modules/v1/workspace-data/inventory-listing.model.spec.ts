import {
	buildInventoryListing,
	centsToNumber,
	inventoryValueCents,
	manilaToday,
	parseInventoryCount,
	validInventoryDate,
	type InventoryAccountRow,
	type InventorySourceRow,
} from "./inventory-listing.model"

const company = { id: "company-a", name: "Company A", tin: "123" }
const asOf = "2026-10-16"
function item(overrides: Partial<InventorySourceRow> = {}): InventorySourceRow {
	return {
		id: 1,
		sku: "ITEM-001",
		barcode: "123",
		name: "Inventory item",
		description: "A product",
		unit: "each",
		status: "active",
		quantity: "2.0000",
		unitCost: "25.25",
		catalogUnitCost: "99.00",
		countedOn: asOf,
		location: "Warehouse",
		notes: "Counted",
		inventoryAccountCode: "1300",
		inventoryAccountName: "Inventory",
		cogsAccountCode: "5000",
		...overrides,
	}
}
function account(overrides: Partial<InventoryAccountRow> = {}): InventoryAccountRow {
	return {
		accountId: 5,
		accountCode: "1300",
		accountName: "Inventory",
		ledgerAvailable: true,
		openingBalance: "20.00",
		periodDebits: "40.50",
		periodCredits: "10.00",
		ledgerBalance: "50.50",
		reversedOriginalCount: 0,
		...overrides,
	}
}

describe("physical inventory valuation and reconciliation", () => {
	it("rounds fractional quantities once per product using decimal arithmetic", () => {
		expect(inventoryValueCents("1.0050", "1.00")).toBe(101n)
		expect(inventoryValueCents("0.1000", "0.20")).toBe(2n)
		expect(inventoryValueCents("0.3333", "0.05")).toBe(2n)
	})
	it("uses captured cost, and aggregates products once per account without multiplying GL balances", () => {
		const report = buildInventoryListing(
			company,
			asOf,
			[item(), item({ id: 2 })],
			[account({ ledgerBalance: "101.00" })]
		)
		expect(report.summary.inventoryValue).toBe(101)
		expect(report.summary.ledgerBalance).toBe(101)
		expect(report.summary.variance).toBe(0)
		expect(report.reconciliation).toHaveLength(1)
		expect(report.reconciliation[0]?.status).toBe("reconciled")
		expect(report.items[0]?.unitCost).toBe(25.25)
	})
	it("does not turn an absent count into zero or a falsely balanced report", () => {
		const report = buildInventoryListing(
			company,
			asOf,
			[item({ quantity: null, unitCost: null, countedOn: null })],
			[account({ ledgerBalance: "0.00" })]
		)
		expect(report.items[0]?.inventoryValue).toBeNull()
		expect(report.summary.inventoryValue).toBeNull()
		expect(report.summary.knownInventoryValue).toBe(0)
		expect(report.summary.variance).toBeNull()
		expect(report.reconciliation[0]).toMatchObject({
			status: "incomplete",
			inventoryValue: null,
			variance: null,
		})
	})
	it("treats an explicit zero count as complete", () => {
		const report = buildInventoryListing(
			company,
			asOf,
			[item({ quantity: "0.0000", unitCost: "0.00" })],
			[account({ ledgerBalance: "0.00" })]
		)
		expect(report.summary.inventoryValue).toBe(0)
		expect(report.summary.incompleteValuationCount).toBe(0)
		expect(report.reconciliation[0]?.status).toBe("reconciled")
	})
	it("shows the previous count's value while blocking current-date reconciliation", () => {
		const report = buildInventoryListing(
			company,
			asOf,
			[item({ countedOn: "2026-10-15" })],
			[account()]
		)
		expect(report.items[0]?.inventoryValue).toBe(50.5)
		expect(report.summary).toMatchObject({
			inventoryValue: null,
			knownInventoryValue: 50.5,
			variance: null,
			staleCount: 1,
		})
		expect(report.reconciliation[0]?.status).toBe("incomplete")
	})
	it("includes GL inventory without catalog products and reveals its variance", () => {
		const report = buildInventoryListing(company, asOf, [], [account({ ledgerBalance: "85.00" })])
		expect(report.summary.variance).toBeNull()
		expect(report.reconciliation[0]).toMatchObject({
			status: "variance",
			inventoryValue: 0,
			ledgerBalance: 85,
			variance: -85,
		})
	})
	it("does not label an empty uncounted inventory as reconciled", () => {
		const report = buildInventoryListing(company, asOf, [], [account({ ledgerBalance: "0" })])
		expect(report.summary.variance).toBeNull()
		expect(report.reconciliation[0]).toMatchObject({ status: "incomplete", variance: null })
	})
	it("preserves historical stock after a product is changed to a service and flags mapping changes", () => {
		const report = buildInventoryListing(
			company,
			asOf,
			[item({ itemType: "service", currentInventoryAccountCode: "1310" })],
			[account()]
		)
		expect(report.items[0]?.inventoryValue).toBe(50.5)
		expect(report.items[0]?.inventoryAccountCode).toBe("1300")
		expect(report.items[0]?.issues.join(" ")).toContain("catalog inventory account has changed")
		expect(report.summary.variance).toBeNull()
		expect(report.reconciliation[0]?.status).toBe("incomplete")
	})
	it("exposes unmapped products and unavailable ledgers without claiming reconciliation", () => {
		const report = buildInventoryListing(
			company,
			asOf,
			[item({ inventoryAccountCode: null, inventoryAccountName: null })],
			[account()]
		)
		expect(report.summary.unmappedProductCount).toBe(1)
		expect(report.summary.variance).toBeNull()
		expect(report.reconciliation.find(row => row.accountCode === "UNMAPPED")).toMatchObject({
			status: "unmapped",
			ledgerBalance: null,
			variance: null,
		})
	})
	it("keeps archived inventory and explains reversal history", () => {
		const report = buildInventoryListing(
			company,
			asOf,
			[item({ status: "archived" })],
			[account({ reversedOriginalCount: 1 })]
		)
		expect(report.items[0]?.status).toBe("Archived")
		expect(report.reconciliation[0]?.issues.join(" ")).toContain("dated reversal entries")
	})
	it("rejects unsafe monetary overflow instead of rounding an inaccurate JS number", () => {
		expect(() => centsToNumber(9_007_199_254_740_992n)).toThrow("reporting range")
		expect(() =>
			parseInventoryCount(
				{
					productServiceId: 1,
					countedOn: asOf,
					quantity: "99999999999999",
					unitCost: "99999999999999",
					expectedUnit: "each",
					expectedInventoryAccountId: 5,
				},
				asOf
			)
		).toThrow("reporting range")
		expect(() => inventoryValueCents("99999999999999.9999", "0")).toThrow("reporting range")
		expect(() => inventoryValueCents("0", "99999999999999.99")).toThrow("reporting range")
		expect(() => inventoryValueCents("900719925474.0982", "0")).toThrow("reporting range")
		expect(() => centsToNumber(9_007_199_254_740_982n)).toThrow("reporting range")
	})
})

describe("inventory count input validation", () => {
	const input = {
		productServiceId: 1,
		countedOn: asOf,
		quantity: "0",
		unitCost: "0",
		expectedUnit: "each",
		expectedInventoryAccountId: 5,
	}
	it("accepts zero quantities/costs and trims optional text", () => {
		expect(
			parseInventoryCount({ ...input, location: " Main ", notes: " Count complete " }, asOf)
		).toEqual({ ...input, location: "Main", notes: "Count complete" })
		expect(
			parseInventoryCount({ ...input, expectedInventoryAccountId: null }, asOf)
				.expectedInventoryAccountId
		).toBeNull()
	})
	it.each([
		{ quantity: "-1" },
		{ quantity: "NaN" },
		{ quantity: "1e2" },
		{ quantity: "" },
		{ quantity: "1.00001" },
		{ unitCost: "Infinity" },
		{ unitCost: "1.001" },
		{ unitCost: 1 },
		{ productServiceId: "1" },
		{ productServiceId: 0 },
		{ countedOn: "2026-02-30" },
		{ countedOn: "2026-10-17" },
		{ countedOn: "2026-1-1" },
		{ location: {} },
		{ notes: "x".repeat(2001) },
		{ expectedUnit: undefined },
		{ expectedUnit: "" },
		{ expectedInventoryAccountId: undefined },
		{ expectedInventoryAccountId: "5" },
		{ expectedInventoryAccountId: 0 },
	])("rejects invalid count fields %j", overrides => {
		expect(() => parseInventoryCount({ ...input, ...overrides }, asOf)).toThrow()
	})
	it("validates dates using Manila's day boundary", () => {
		expect(manilaToday(new Date("2026-10-16T16:00:00Z"))).toBe("2026-10-17")
		expect(validInventoryDate("2024-02-29", asOf)).toBe(true)
		expect(validInventoryDate("2025-02-29", asOf)).toBe(false)
	})
})
