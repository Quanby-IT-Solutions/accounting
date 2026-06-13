import { expect, test, type Page } from "@playwright/test"

test.describe.configure({ retries: 2 })

async function loginAsSuperAdministrator(page: Page) {
	let lastError: unknown
	for (let attempt = 0; attempt < 4; attempt++) {
		try {
			await page.goto("/login")
			await page.getByRole("button", { name: /Super Administrator/ }).click()
			await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
			await page.waitForLoadState("networkidle").catch(() => undefined)
			return
		} catch (error) {
			lastError = error
			await page.waitForTimeout(1_000)
		}
	}
	throw lastError
}

async function gotoAccountsReceivable(page: Page) {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			await page.goto("/accounting/accounts-receivable", { waitUntil: "domcontentloaded" })
			return
		} catch (error) {
			if (attempt === 2) throw error
			await page.waitForTimeout(500)
		}
	}
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await gotoAccountsReceivable(page)
	await expect(page.getByRole("heading", { name: "Accounts Receivable" })).toBeVisible()

	const draftTab = page.getByRole("button", { name: "Draft" })
	try {
		await expect(draftTab).toBeVisible({ timeout: 45_000 })
	} catch {
		await page.reload({ waitUntil: "domcontentloaded" })
		await expect(draftTab).toBeVisible({ timeout: 45_000 })
	}
})

test("direct route load shows metrics and AR tables", async ({ page }) => {
	await expect(page.getByText("Route: /accounting/accounts-receivable")).toBeVisible()
	await expect(page.getByText("Open Balance")).toBeVisible()
	await expect(page.getByText("Overdue Accounts")).toBeVisible()

	await expect(page.getByRole("columnheader", { name: "Invoice" }).first()).toBeVisible()
	await expect(page.getByRole("columnheader", { name: "Customer" }).first()).toBeVisible()
	await expect(page.getByRole("columnheader", { name: "Credit Memo" })).toBeVisible()
})

test("status tabs render and can switch", async ({ page }) => {
	await page.getByRole("button", { name: "Draft" }).click()
	await page.getByRole("button", { name: "Sent" }).click()
	await page.getByRole("button", { name: "Partially Paid" }).click()
	await page.getByRole("button", { name: "Overdue" }).click()

	await expect(page.getByRole("columnheader", { name: "Aging" })).toBeVisible()
})

test("invoice form enforces required customer validation", async ({ page }) => {
	await page.getByRole("button", { name: "Reset" }).click()
	await page.getByPlaceholder("Customer ID").fill("")
	await page.getByRole("button", { name: "Create Invoice" }).click()
	await expect(page.getByText("Customer is required.")).toBeVisible()
})

test("credit memo form enforces required fields", async ({ page }) => {
	await page.getByRole("button", { name: "Apply Credit Memo" }).click()
	await expect(page.getByText("Invoice is required.")).toBeVisible()

	await page.getByPlaceholder("Invoice ID").last().fill("1")
	await page.getByRole("button", { name: "Apply Credit Memo" }).click()
	await expect(page.getByText("Reason is required.")).toBeVisible()
})
