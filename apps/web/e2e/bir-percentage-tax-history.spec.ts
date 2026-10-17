import { expect, test } from "@playwright/test"

import { loginToBirWorkspace } from "./fixtures/bir-form-editor"
import samples from "./fixtures/bir-form-samples.json" with { type: "json" }

test("VAT registration preserves saved percentage-tax history without permitting automatic preparation", async ({
	page,
}) => {
	await loginToBirWorkspace(page)
	let automaticRequests = 0
	await page.route("**/api/setup/module-records?module=company-profile", route =>
		route.fulfill({ json: { records: [{ businessTaxRegime: "VAT registered" }] } })
	)
	await page.route("**/api/v1/bir-forms**", async route => {
		if (route.request().method() === "POST") {
			automaticRequests += 1
			await route.fulfill({ status: 403, json: { message: "Preparation is unavailable." } })
			return
		}
		await route.fulfill({
			json: [
				{
					id: 97531,
					companyId: "test-company",
					branchId: null,
					reportRunId: null,
					formType: "2551Q",
					formVersion: "current",
					formNumber: "DEMO-2551Q-HISTORY",
					filingYear: 2027,
					status: "draft",
					formData: { ...samples["2551q"], demonstrationOnly: true },
					templatePath: "/bir-forms/2551Q-Jan-2018-ENCS-final-rev-3.pdf",
					createdAt: "2026-10-17T00:00:00.000Z",
					updatedAt: "2026-10-17T00:00:00.000Z",
				},
			],
		})
	})
	await page.goto("/accounting/bir-forms/2551q", { waitUntil: "domcontentloaded" })
	await expect(
		page.getByText("2551Q is unavailable for this company.", { exact: true })
	).toBeVisible()
	await expect(
		page.getByRole("button", { name: "Create BIR Form 2551Q", exact: true })
	).toBeDisabled()
	await expect(page.getByRole("combobox", { name: "2551Q return period" })).toBeDisabled()
	const row = page.getByRole("row").filter({ hasText: "DEMO-2551Q-HISTORY" })
	await expect(row).toBeVisible()
	await row.getByRole("button", { name: "Open", exact: true }).click()
	const dialog = page.getByRole("dialog")
	await expect(dialog.getByRole("button", { name: "Save Draft", exact: true })).toBeDisabled()
	await dialog.getByRole("button", { name: "Cancel", exact: true }).click()
	await page.reload({ waitUntil: "domcontentloaded" })
	await expect(row).toBeVisible()
	expect(automaticRequests).toBe(0)
})
