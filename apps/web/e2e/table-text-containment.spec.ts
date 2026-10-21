import { expect, test, type Locator, type Page } from "@playwright/test"

import type { FinancialStatementRun } from "../features/financial-statements/api/use-financial-statements"
import type { LooseleafBookPayload } from "../features/looseleaf-books/api/use-looseleaf-books"
import { loginToBirWorkspace } from "./fixtures/bir-form-editor"

test.setTimeout(120_000)

const LONG_ID = `CONTAINMENT-${"ABCDEFGHIJ0123456789".repeat(9)}`
const LONG_NAME =
	"Northern Luzon Regional Trading, Distribution and Professional Services Corporation — Main Business Account"
const LONG_ADDRESS =
	`Unit 1508, Fifteenth Floor, Regional Business and Distribution Center, ` +
	`Ortigas Avenue Extension, Pasig City, Metro Manila, Philippines ${"BUILDINGWING".repeat(10)}`
const LARGE_AMOUNT = "12345678901.23"
const AMOUNT_DIGITS = "12,345,678,901.23"
const BOOKS = [
	{ path: "sales-book-journal", kind: "sales_book", documentType: "sale" },
	{ path: "cash-receipts-journal", kind: "cash_receipts", documentType: "sale" },
	{ path: "purchases-book-journal", kind: "purchases_book", documentType: "purchase" },
	{ path: "cash-disbursements-journal", kind: "cash_disbursements", documentType: "purchase" },
] as const

// Check rendered glyphs, rather than cell boxes alone: an overflowing text node can
// paint into the next column even when the table's own geometry looks correct.
async function expectCellContentsContained(table: Locator) {
	await expect(table).toBeVisible()
	const violations = await table.evaluate(element => {
		const failures: string[] = []
		const tolerance = 1.5
		const floatingSelectors = [
			'[role="menu"]',
			'[role="listbox"]',
			'[role="dialog"]',
			'[role="tooltip"]',
			'[data-slot$="-portal"]',
			'[data-slot="dropdown-menu-content"]',
			'[data-slot="popover-content"]',
			'[data-slot="tooltip-content"]',
		].join(", ")
		const visible = (target: Element) => {
			// Popups have their own layout boundary; portaled DOM is normally outside
			// the table, but an inline popup must not be measured as column content.
			const floating = target.closest(floatingSelectors)
			if (floating && element.contains(floating)) return false
			for (let current: Element | null = target; current; current = current.parentElement) {
				if (
					current.matches(
						".sr-only, .visually-hidden, [data-radix-visually-hidden], [data-slot='visually-hidden']"
					)
				) {
					return false
				}
				const style = getComputedStyle(current)
				if (
					style.display === "none" ||
					["hidden", "collapse"].includes(style.visibility) ||
					style.contentVisibility === "hidden"
				) {
					return false
				}
				const rect = current.getBoundingClientRect()
				const clippedAssistiveText =
					["absolute", "fixed"].includes(style.position) &&
					rect.width <= tolerance &&
					rect.height <= tolerance &&
					["hidden", "clip"].includes(style.overflowX) &&
					(style.clip !== "auto" || style.clipPath !== "none")
				if (clippedAssistiveText) return false
				if (current === element) break
			}
			return true
		}
		for (const [index, cell] of Array.from(element.querySelectorAll("th, td")).entries()) {
			if (!visible(cell)) continue
			const bounds = cell.getBoundingClientRect()
			if (!bounds.width || !bounds.height) continue
			const describe = (reason: string, value: string) =>
				failures.push(`Cell ${index}: ${reason}: ${value.trim().slice(0, 100)}`)
			const inBounds = (rect: DOMRect) =>
				rect.left >= bounds.left - tolerance &&
				rect.right <= bounds.right + tolerance &&
				rect.top >= bounds.top - tolerance &&
				rect.bottom <= bounds.bottom + tolerance
			const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
			let node: Node | null
			while ((node = walker.nextNode())) {
				if (
					!node.textContent?.trim() ||
					!node.parentElement ||
					node.parentElement.closest("th, td") !== cell ||
					!visible(node.parentElement)
				) {
					continue
				}
				const range = document.createRange()
				range.selectNodeContents(node)
				if (Array.from(range.getClientRects()).some(rect => rect.width > 0 && !inBounds(rect))) {
					describe("text crosses its column or row", node.textContent)
				}
				range.detach()
			}
			for (const child of Array.from(cell.querySelectorAll<HTMLElement>("*"))) {
				if (child.closest("th, td") !== cell || !visible(child)) continue
				const rect = child.getBoundingClientRect()
				if (!rect.width || !rect.height) continue
				if (!inBounds(rect)) {
					describe("descendant crosses its cell", child.textContent ?? child.tagName)
				}
				const style = getComputedStyle(child)
				if (
					["hidden", "clip"].includes(style.overflowX) &&
					child.scrollWidth > child.clientWidth + tolerance
				) {
					describe("content is horizontally clipped", child.textContent ?? child.tagName)
				}
			}
		}
		return failures
	})
	expect(violations, violations.join("\n")).toEqual([])
}

async function expectContainedScrollableTable(page: Page, table: Locator) {
	await expectCellContentsContained(table)
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
		true
	)
	const viewport = table.locator("xpath=ancestor::*[@data-record-table-viewport][1]")
	await expect(viewport).toHaveCount(1)
	const scroll = await viewport.evaluate(element => ({
		width: element.clientWidth,
		contentWidth: element.scrollWidth,
		overflow: getComputedStyle(element).overflowX,
		tabIndex: (element as HTMLElement).tabIndex,
	}))
	if (scroll.contentWidth > scroll.width + 1) {
		expect(["auto", "scroll"]).toContain(scroll.overflow)
		expect(scroll.tabIndex).toBeGreaterThanOrEqual(0)
		await viewport.evaluate(element => {
			element.scrollLeft = element.scrollWidth
		})
		await expect.poll(() => viewport.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
		// Scrolling must expose the final controls instead of leaving clipped data.
		const action = table.locator("tbody > tr").first().getByRole("button").last()
		await action.scrollIntoViewIfNeeded()
		await expect(action).toBeInViewport()
		await expectCellContentsContained(table)
	}
}

async function expectReadableAmount(table: Locator) {
	const amount = table
		.locator("tbody > tr")
		.first()
		.getByRole("cell")
		.filter({ hasText: AMOUNT_DIGITS })
	await expect(amount.first()).toContainText(AMOUNT_DIGITS)
	const wrapped = await amount.first().evaluate(element => {
		const tops: number[] = []
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
		let node: Node | null
		while ((node = walker.nextNode())) {
			if (!node.textContent?.trim()) continue
			const range = document.createRange()
			range.selectNodeContents(node)
			for (const rect of Array.from(range.getClientRects())) {
				if (rect.width > 0 && rect.height > 0) tops.push(rect.top)
			}
			range.detach()
		}
		return tops.length > 1 && Math.max(...tops) - Math.min(...tops) > 3
	})
	expect(wrapped, "A monetary amount should remain readable on one line").toBe(false)
}

async function mockLooseleafBooks(page: Page) {
	await page.route("**/api/v1/looseleaf-books/source-documents**", route => {
		const requested = new URL(route.request().url()).searchParams.get("journalKind")
		const book = BOOKS.find(item => item.kind === requested) ?? BOOKS[0]
		const payload: LooseleafBookPayload = {
			company: {
				id: "read-only-containment-fixture",
				legalName: "Table Containment Test Company",
				tin: "000-000-000-000",
				businessAddress: LONG_ADDRESS,
			},
			records: Array.from({ length: 12 }, (_, index) => ({
				id: 730000 + index,
				companyId: "read-only-containment-fixture",
				branchId: null,
				documentType: book.documentType,
				journalKind: book.kind,
				documentDate: "2027-01-15",
				partyTin: "123-456-789-000",
				partyName: `${LONG_NAME} ${index + 1}`,
				partyAddress: LONG_ADDRESS,
				invoiceNo: `INV-${LONG_ID}-${index + 1}`,
				referenceNo: `${LONG_ID}-${index + 1}`,
				sourceModule: "layout-fixture",
				sourceRecordId: String(730000 + index),
				postingStatus: "posted",
				canonicalJournalEntryId: null,
				reversalOfId: null,
				description: `Annual business support, supplies and professional services. ${LONG_ID}`,
				taxTreatment: "vatable",
				grossAmount: LARGE_AMOUNT,
				vatRate: "0.12",
				vatExclusiveAmount: LARGE_AMOUNT,
				vatAmount: "100.00",
				vatableAmount: LARGE_AMOUNT,
				taxExemptAmount: "0.00",
				zeroRatedAmount: "0.00",
				createdById: null,
				createdAt: "2027-01-15T00:00:00.000Z",
				updatedAt: "2027-01-15T00:00:00.000Z",
			})),
		}
		return route.fulfill({ json: payload })
	})
}

async function mockCatalog(page: Page) {
	await page.route("**/api/v1/products-services", route =>
		route.fulfill({
			json: {
				records: Array.from({ length: 12 }, (_, index) => ({
					id: String(740000 + index),
					referenceNo: `${LONG_ID}-${index + 1}`,
					sku: `SKU-${LONG_ID}-${index + 1}`,
					name: `${LONG_NAME} — enterprise support package ${index + 1}`,
					type: "Product",
					unit: "package",
					unitPrice: LARGE_AMOUNT,
					cost: "0.00",
					status: "Active",
					description: "Read-only containment fixture",
					salesAccount: "4000 - Sales",
				})),
				accounts: ["4000 - Sales"],
				issuingScope: "goods_and_services",
				allowedItemTypes: ["Product", "Service"],
			},
		})
	)
}

async function mockStatementRuns(page: Page) {
	const run: FinancialStatementRun = {
		id: 750001,
		runNo: `FS-${LONG_ID}`,
		companyId: "read-only-containment-fixture",
		statementType: "retained_earnings",
		periodId: null,
		fiscalYear: "2027",
		periodLabel: `Full financial reporting period for ${LONG_NAME} ${LONG_ID}`,
		periodStart: "2027-01-01",
		periodEnd: "2027-12-31",
		isComparative: false,
		comparativePeriodId: null,
		comparativeFiscalYear: null,
		comparativePeriodLabel: null,
		status: "draft",
		trialBalanceRunId: null,
		trialBalanceVariance: "0.00",
		isTrialBalanceBalanced: true,
		netAmount: LARGE_AMOUNT,
		comparativeNetAmount: "0.00",
		sourceEntryCount: 12,
		sourceLineCount: 24,
		outputPath: null,
		exportFormat: null,
		notes: null,
		reopenReason: null,
		amendReason: null,
		generatedById: null,
		generatedAt: "2027-01-15T00:00:00.000Z",
		reviewedById: null,
		reviewedAt: null,
		approvedById: null,
		approvedAt: null,
		exportedById: null,
		exportedAt: null,
		archivedById: null,
		archivedAt: null,
	}
	await page.route("**/api/v1/general-ledger/periods**", route => route.fulfill({ json: [] }))
	await page.route("**/api/v1/financial-statements/runs**", route => route.fulfill({ json: [run] }))
}

for (const viewport of [
	{ name: "desktop", width: 1280, height: 1000 },
	{ name: "mobile", width: 390, height: 844 },
]) {
	test(`${viewport.name}: looseleaf books contain long text, IDs, amounts and row actions`, async ({
		page,
	}) => {
		await page.setViewportSize(viewport)
		await mockLooseleafBooks(page)
		await loginToBirWorkspace(page)
		for (const book of BOOKS) {
			await page.goto(`/accounting/${book.path}`, { waitUntil: "domcontentloaded" })
			const table = page.locator('[data-slot="sidebar-inset"] table').first()
			await expect(table.locator("tbody > tr")).toHaveCount(10)
			await expect(table.getByText(`${LONG_NAME} 1`, { exact: true })).toBeVisible()
			await expect(table.getByText(`${LONG_ID}-1`, { exact: true })).toBeVisible()
			await expectContainedScrollableTable(page, table)
			await expectReadableAmount(table)
			await expect(table.locator("tbody > tr").first().getByRole("button")).toHaveCount(3)
		}
	})

	test(`${viewport.name}: raw catalog table keeps unbroken codes and names inside columns`, async ({
		page,
	}) => {
		await page.setViewportSize(viewport)
		await mockCatalog(page)
		await loginToBirWorkspace(page)
		await page.goto("/accounting/products-services", { waitUntil: "domcontentloaded" })
		const table = page.locator('[data-slot="sidebar-inset"] table').first()
		await expect(table.locator("tbody > tr")).toHaveCount(10)
		await expect(table.getByText(`SKU-${LONG_ID}-1`, { exact: true })).toBeVisible()
		await expectContainedScrollableTable(page, table)
		await expectReadableAmount(table)
	})

	test(`${viewport.name}: shared financial table contains long run and period labels`, async ({
		page,
	}) => {
		await page.setViewportSize(viewport)
		await mockStatementRuns(page)
		await loginToBirWorkspace(page)
		await page.goto("/accounting/financial-statements", { waitUntil: "domcontentloaded" })
		const table = page.locator('[data-slot="sidebar-inset"] table').first()
		await expect(table.getByText(`FS-${LONG_ID}`, { exact: true })).toBeVisible()
		await expect(table.getByText("Statement of Retained Earnings", { exact: true })).toBeVisible()
		await expectContainedScrollableTable(page, table)
		await expectReadableAmount(table)
	})
}
