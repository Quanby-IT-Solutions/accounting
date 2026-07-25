import { expect, test, type Page } from "@playwright/test"

import { BIR_FORM_CATALOG, birFormPath } from "../features/accounting-fmis/bir-form-catalog"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /complete demo|Super Administrator/i }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("lists every implemented form as a dedicated page", async ({ page }) => {
	await page.goto("/accounting/bir-forms")
	await expect(page.getByRole("heading", { name: "BIR Forms", exact: true })).toBeVisible()

	for (const form of BIR_FORM_CATALOG) {
		const row = page.getByRole("row").filter({
			has: page.getByRole("cell", { name: form.formNo, exact: true }),
		})
		await expect(row).toContainText(form.shortTitle)
		await expect(row.getByRole("link", { name: "Open Form" })).toHaveAttribute(
			"href",
			birFormPath(form.slug)
		)
	}
})

test("opens each form on its own sales-invoice-style records workspace", async ({ page }) => {
	for (const form of BIR_FORM_CATALOG) {
		await page.goto(birFormPath(form.slug))
		await expect(page.getByRole("heading", { name: form.title, exact: true })).toBeVisible()
		await expect(
			page.getByRole("button", {
				name: `Create BIR Form ${form.formNo}`,
				exact: true,
			})
		).toBeVisible()
		await expect(page.getByText("Total Records", { exact: true })).toBeVisible()
		await expect(page.getByText("Ready for Filing", { exact: true })).toBeVisible()
		await expect(page.getByText("Drafts", { exact: true })).toBeVisible()
		await expect(page.getByText("Template Revision", { exact: true })).toBeVisible()
		await expect(
			page.locator(".psms-module-surface").locator('[data-slot="card"]:visible')
		).toHaveCount(1)
	}
})
