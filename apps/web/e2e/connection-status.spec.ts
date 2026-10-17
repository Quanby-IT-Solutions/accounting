import { expect, test, type Page } from "@playwright/test"

import { loginToBirWorkspace } from "./fixtures/bir-form-editor"

test.setTimeout(60_000)

const catalogPath = "/accounting/products-services"

function connectionStatus(page: Page) {
	return page.getByRole("status", { name: "Connection status", exact: true })
}

async function openCatalog(page: Page) {
	await loginToBirWorkspace(page)
	await page.goto(catalogPath, { waitUntil: "domcontentloaded" })
	await expect(
		page.getByRole("heading", { name: "Products and Services", exact: true })
	).toBeVisible()
	await expect(page.getByRole("button", { name: "Add Item", exact: true })).toBeVisible()
}

test("header reflects browser disconnection and reconnection and survives workspace navigation", async ({
	page,
	context,
}, testInfo) => {
	await openCatalog(page)
	const status = connectionStatus(page)
	await expect(status).toHaveText("Online")
	await expect(page.locator("header").filter({ has: status })).toBeVisible()
	await expect(status).toHaveAttribute("aria-live", "polite")
	await page.screenshot({ path: testInfo.outputPath("connection-online-desktop.png") })

	try {
		await context.setOffline(true)
		await expect(status).toHaveText("Offline")
	} finally {
		await context.setOffline(false)
	}
	await expect(status).toHaveText("Online")

	await page
		.getByRole("navigation", { name: "Catalog and inventory" })
		.getByRole("link", { name: "Inventory Listing", exact: true })
		.click()
	await expect(page).toHaveURL(/\/accounting\/inventory-listing$/)
	await expect(connectionStatus(page)).toHaveText("Online")
	await page.reload({ waitUntil: "domcontentloaded" })
	await expect(connectionStatus(page)).toHaveText("Online")
})

test("hydration reads the browser's initial offline state", async ({ page }) => {
	await loginToBirWorkspace(page)
	// Keep network access available to load the page while exercising an initial offline snapshot.
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "onLine", { configurable: true, value: false })
	})
	await page.goto(catalogPath, { waitUntil: "domcontentloaded" })
	const status = connectionStatus(page)
	await expect(status).toHaveText("Offline")
	await page.evaluate(() => {
		Object.defineProperty(navigator, "onLine", { configurable: true, value: true })
		window.dispatchEvent(new Event("online"))
	})
	await expect(status).toHaveText("Online")
})

for (const theme of ["light", "dark"] as const) {
	test(`${theme} header keeps readable connection text within a narrow viewport`, async ({
		page,
		context,
	}, testInfo) => {
		await page.setViewportSize({ width: 390, height: 844 })
		await page.emulateMedia({ colorScheme: theme })
		await page.addInitScript(value => localStorage.setItem("theme", value), theme)
		await openCatalog(page)
		await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`))
		const status = connectionStatus(page)
		await expect(status).toHaveText("Online")
		const assertFits = async () => {
			const bounds = await status.boundingBox()
			expect(bounds).not.toBeNull()
			expect(bounds!.x).toBeGreaterThanOrEqual(0)
			expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390)
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
			).toBe(true)
		}
		await assertFits()
		try {
			await context.setOffline(true)
			await expect(status).toHaveText("Offline")
			await assertFits()
			await page.screenshot({ path: testInfo.outputPath(`connection-offline-${theme}.png`) })
		} finally {
			await context.setOffline(false)
		}
		await expect(status).toHaveText("Online")
	})
}
