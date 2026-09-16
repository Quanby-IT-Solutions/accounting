/* eslint-disable no-restricted-properties */
import { expect, test } from "@playwright/test"

// Requires an isolated QA server and an account with Company Profile already saved.
test.skip(
	!process.env.PLAYWRIGHT_BASE_URL || !process.env.SETUP_TEST_EMAIL,
	"Requires an isolated setup workspace."
)

for (const module of ["accounts", "tax"] as const) {
	test(`${module}: modal create and edit persist, deletion survives save and Previous`, async ({
		page,
	}) => {
		const request = page.request
		const base = new URL(test.info().project.use.baseURL!).origin
		const login = await request.post("/api/v1/auth/sign-in/email", {
			headers: { Origin: base },
			data: { email: process.env.SETUP_TEST_EMAIL, password: "password123" },
		})
		expect(login.ok()).toBeTruthy()
		const account = module === "accounts"
		const path = account ? "chart-of-accounts" : "tax-configuration"
		const short = account ? "Account" : "Tax Code"
		const codeKey = account ? "accountCode" : "code"
		const nameKey = account ? "accountName" : "name"
		const code = `QA-DELETE-${Date.now()}`
		await page.goto(`/accounting/${path}`)
		await page.getByRole("button", { name: `Add ${short}`, exact: true }).click()
		await page.locator(`[id="${short}-${codeKey}"]`).fill(code)
		await page.locator(`[id="${short}-${nameKey}"]`).fill("Delete navigation test")
		const notesKey = account ? "accountNotes" : "taxNotes"
		await page.locator(`[id="${short}-${notesKey}"]`).fill("Saved modal notes")
		await page
			.getByRole("dialog")
			.getByRole("button", { name: `Add ${short}`, exact: true })
			.click()
		await expect(page.getByRole("dialog")).toHaveCount(0)
		await expect(page.getByRole("button", { name: `Delete ${code}`, exact: true })).toBeVisible()
		await expect(page.getByRole("dialog")).toHaveCount(0)
		await page.getByRole("button", { name: `Edit ${code}`, exact: true }).click()
		await expect(page.getByRole("dialog")).toBeVisible()
		await expect(page.locator(`[id="${short}-${notesKey}"]`)).toHaveValue("Saved modal notes")
		await page.locator(`[id="${short}-${nameKey}"]`).fill("Edited navigation test")
		await page.getByRole("button", { name: "Save Changes", exact: true }).click()
		await expect(page.getByRole("dialog")).toHaveCount(0)
		await page.reload()
		await expect(page.getByRole("row").filter({ hasText: code })).toContainText(
			"Edited navigation test"
		)
		await page.getByRole("button", { name: `Add ${short}`, exact: true }).click()
		await expect(page.getByRole("dialog")).toBeVisible()
		await page.locator(`[id="${short}-${codeKey}"]`).fill(code)
		await page.getByRole("button", { name: "Cancel", exact: true }).click()
		await page.getByRole("button", { name: `Delete ${code}`, exact: true }).click()
		await expect(page.getByRole("button", { name: `Delete ${code}`, exact: true })).toHaveCount(0)
		await expect(page.getByRole("dialog")).toHaveCount(0)
		await page.getByRole("button", { name: "Save and Continue", exact: true }).click()
		await page.waitForURL(
			account ? "**/accounting/tax-configuration" : "**/accounting/receipt-template"
		)
		await page.getByRole("button", { name: "Previous", exact: true }).click()
		await page.waitForURL(`**/accounting/${path}`)
		await expect(
			page.getByRole("heading", { name: `Current ${short} Records`, exact: true })
		).toBeVisible()
		const response = await request.get(`/api/setup/module-records?module=${path}`)
		expect(
			(await response.json()).records.some((row: Record<string, string>) => row[codeKey] === code)
		).toBe(false)
		await expect(page.getByRole("button", { name: `Delete ${code}`, exact: true })).toHaveCount(0)
		await page.reload()
		await expect(
			page.getByRole("heading", { name: `Current ${short} Records`, exact: true })
		).toBeVisible()
		await expect(page.getByRole("button", { name: `Delete ${code}`, exact: true })).toHaveCount(0)
	})
}
