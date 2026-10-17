import { expect, test } from "@playwright/test"

import { loginToBirWorkspace } from "./fixtures/bir-form-editor"
import samples from "./fixtures/bir-form-samples.json" with { type: "json" }

const representatives = ["1601-c", "1702-rt", "2550q"] as const

for (const theme of ["light", "dark"] as const) {
	test(`${theme} BIR pages keep records, filters and form actions without dashboard chrome`, async ({
		page,
	}, testInfo) => {
		test.setTimeout(120_000)
		await page.addInitScript(value => localStorage.setItem("theme", value), theme)
		await page.emulateMedia({ colorScheme: theme })
		await loginToBirWorkspace(page)
		await page.route("**/api/v1/bir-reports/2550q-preview?**", route =>
			route.fulfill({
				json: {
					periodStart: "2026-07-01",
					periodEnd: "2026-09-30",
					sourceCount: 1,
					summary: {
						vatableSales: "100000.00",
						exemptSales: "0.00",
						zeroRatedSales: "0.00",
						outputVat: "12000.00",
						vatablePurchases: "25000.00",
						exemptPurchases: "0.00",
						zeroRatedPurchases: "0.00",
						inputVat: "3000.00",
						vatAdjustments: "0.00",
						vatPayable: "9000.00",
					},
				},
			})
		)
		await page.route("**/api/v1/bir-forms**", async route => {
			if (route.request().method() !== "GET") {
				await route.fulfill({
					status: 400,
					json: { message: "No business writes are allowed in this presentation check." },
				})
				return
			}
			const formType = new URL(route.request().url()).searchParams.get("formType") ?? ""
			const slug = formType.toLowerCase() as keyof typeof samples
			await route.fulfill({
				json: samples[slug]
					? [
							{
								id: 987654,
								companyId: "presentation-test",
								branchId: null,
								reportRunId: null,
								formType,
								formVersion: "current",
								formNumber: `TEST-CLEAN-${formType}`,
								filingYear: 2027,
								status: "draft",
								formData: samples[slug],
								templatePath: "",
								createdAt: "2026-10-17T00:00:00Z",
								updatedAt: "2026-10-17T00:00:00Z",
							},
						]
					: [],
			})
		})
		for (const width of [1440, 390]) {
			await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
			await page.goto("/accounting/bir-forms", { waitUntil: "domcontentloaded" })
			const main = page.locator('[data-slot="sidebar-inset"]')
			await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`))
			await expect(main.getByRole("link", { name: "Open Form", exact: true })).toHaveCount(21)
			await expect(main.locator('[data-slot="card"]')).toHaveCount(0)
			await expect(main.getByText("Fixed PDF templates", { exact: true })).not.toBeVisible()
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
				true
			)
			await page.screenshot({ path: testInfo.outputPath(`directory-${theme}-${width}.png`) })
			for (const slug of representatives) {
				await page.goto(`/accounting/bir-forms/${slug}`, { waitUntil: "domcontentloaded" })
				const row = main.getByRole("row").filter({ hasText: `TEST-CLEAN-${slug.toUpperCase()}` })
				await expect(row).toBeVisible()
				await expect(main.getByText("Total Records", { exact: true })).not.toBeVisible()
				await expect(main.getByText("Template Revision", { exact: true })).not.toBeVisible()
				await expect(main.getByLabel("Search", { exact: true })).toBeVisible()
				await expect(main.locator('[data-slot="card"]:visible')).toHaveCount(1)
				expect((await row.boundingBox())!.y).toBeLessThan(width === 390 ? 700 : 520)
				expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
					true
				)
				await page.screenshot({ path: testInfo.outputPath(`${slug}-${theme}-${width}.png`) })
				await row.getByRole("button", { name: /^(?:Open|Open Form)$/ }).click()
				const dialog = page.getByRole("dialog")
				await expect(dialog.getByRole("button", { name: "Save Draft", exact: true })).toBeVisible()
				await expect(dialog.getByRole("button", { name: /Download/ }).first()).toBeVisible()
				expect(await dialog.locator("input").count()).toBeGreaterThan(20)
				await dialog.getByRole("button", { name: "Cancel", exact: true }).click()
			}
		}
	})
}
