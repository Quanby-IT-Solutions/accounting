import { expect, test, type Page } from "@playwright/test"

import samples from "./bir-form-samples.json" with { type: "json" }

export async function loginToBirWorkspace(page: Page) {
	const response = await page.request.post("/api/v1/auth/sign-in/email", {
		headers: { Origin: new URL(test.info().project.use.baseURL ?? "http://localhost:3001").origin },
		data: { email: "admin@quanby.com", password: "password123" },
	})
	expect(response.ok(), await response.text()).toBeTruthy()
	await page.goto("/accounting", { waitUntil: "domcontentloaded" })
	await expect(page.locator('[data-slot="sidebar-inset"]')).toBeVisible()
}

// Sample values belong to test records, never the application's new-return defaults.
export async function openSampleBirForm(page: Page, slug: keyof typeof samples) {
	const formType = slug.toUpperCase()
	const formNumber = `TEST-${formType}-001`
	if (slug === "2551q") {
		await page.route("**/api/setup/module-records?module=company-profile", route =>
			route.fulfill({ json: { records: [{ businessTaxRegime: "non_vat" }] } })
		)
	}
	await page.route("**/api/v1/bir-forms?**", async route => {
		await route.fulfill({
			json: [
				{
					id: 987654,
					formType,
					formNumber,
					formVersion: "current",
					filingYear: 2027,
					status: "draft",
					reportRunId: null,
					formData: samples[slug],
					templatePath: "",
					createdAt: "2027-01-01T00:00:00.000Z",
					updatedAt: "2027-01-01T00:00:00.000Z",
				},
			],
		})
	})
	await page.goto(`/accounting/bir-forms/${slug}`, { waitUntil: "domcontentloaded" })
	const row = page.getByRole("row").filter({ hasText: formNumber })
	await expect(row).toBeVisible()
	await row.getByRole("button", { name: /^(?:Edit|Open Form|Open)$/ }).click()
	return page.getByRole("dialog")
}
