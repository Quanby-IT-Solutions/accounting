import { expect, test } from "@playwright/test"

import { createSystemGeneratedBir2550QForm } from "../app/(site)/(workspace)/accounting/bir-forms/2550q-model"
import { createBlankBir2551QForm } from "../app/(site)/(workspace)/accounting/bir-forms/2551q-model"
import { loginToBirWorkspace } from "./fixtures/bir-form-editor"

for (const slug of ["2550q", "2551q"] as const) {
	test(`${slug} opens invalid company details for correction and retains the validated source when saving`, async ({
		page,
	}) => {
		const writes: Record<string, unknown>[] = []
		const records: Record<string, unknown>[] = []
		await loginToBirWorkspace(page)
		await page.route("**/api/v1/bir-reports/99001", route =>
			route.fulfill({
				json: {
					id: 99001,
					reportType: slug.toUpperCase(),
					status: "generated",
					branchId: null,
					summary: { sourceCount: 1, calculationVersion: "exact-cent-v2" },
				},
			})
		)
		await page.route("**/api/setup/module-records?module=company-profile", route =>
			route.fulfill({
				json: { records: [{ businessTaxRegime: slug === "2551q" ? "non_vat" : "vat" }] },
			})
		)
		await page.route("**/api/v1/bir-reports/2550q-preview?**", route =>
			route.fulfill({
				json: {
					sourceCount: 1,
					summary: {
						vatableSales: "100",
						outputVat: "12",
						zeroRatedSales: "0",
						exemptSales: "0",
						vatablePurchases: "0",
						inputVat: "0",
						exemptPurchases: "0",
						zeroRatedPurchases: "0",
						vatAdjustments: "0",
						vatPayable: "12",
					},
				},
			})
		)
		await page.route("**/api/v1/bir-forms**", async route => {
			const request = route.request()
			if (new URL(request.url()).pathname.endsWith("/prefill")) {
				const input = request.postDataJSON() as Record<string, unknown>
				const start = String(input.periodStart)
				const end = String(input.periodEnd)
				const formData = {
					...(slug === "2550q" ? createSystemGeneratedBir2550QForm() : createBlankBir2551QForm()),
					taxpayerTin: "123456789",
					taxpayerName: "TEST PROFILE REQUIRING BRANCH CODE",
					registeredAddress: "MAKATI CITY",
					rdoCode: "045",
					zipCode: "1200",
					contactNumber: "09171234567",
					emailAddress: "test@example.com",
					periodType: "calendar",
					yearEndedMonth: "12",
					yearEndedYear: end.slice(0, 4),
					quarter: ["first", "second", "third", "fourth"][
						Math.floor((Number(start.slice(5, 7)) - 1) / 3)
					],
					...(slug === "2550q"
						? {
								periodFrom: start,
								periodTo: end,
								vatableSales: "100",
								vatableOutputTax: "12",
								totalSalesForAllocation: "100",
							}
						: {
								scheduleRows: [{ atc: "PT010", taxableAmount: "100", taxRate: "3", taxDue: "3" }],
							}),
				}
				await route.fulfill({
					json: {
						supported: true,
						reason: null,
						formData,
						reportRun: { id: 99001, summary: { sourceCount: 1 } },
					},
				})
			} else if (request.method() === "GET") await route.fulfill({ json: records })
			else if (request.method() === "POST") {
				const input = request.postDataJSON() as Record<string, unknown>
				writes.push(input)
				const saved = {
					...input,
					id: 99002,
					branchId: null,
					createdAt: "2026-10-17T00:00:00Z",
					updatedAt: "2026-10-17T00:00:00Z",
				}
				records.push(saved)
				await route.fulfill({ json: saved })
			} else await route.fulfill({ status: 405 })
		})
		await page.goto(`/accounting/bir-forms/${slug}`, { waitUntil: "domcontentloaded" })
		await page
			.getByRole("button", {
				name: slug === "2550q" ? "Generate from posted books" : "Create BIR Form 2551Q",
				exact: true,
			})
			.click()
		const dialog = page.getByRole("dialog")
		await expect(dialog).toBeVisible()
		const tin = dialog.getByLabel(
			slug === "2550q" ? "Taxpayer Identification Number" : "Taxpayer Identification Number (TIN)",
			{ exact: true }
		)
		await expect(tin).toHaveValue("123456789")
		await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
		expect(writes).toHaveLength(0)
		await tin.fill("12345678900123")
		await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
		await expect(dialog).not.toBeVisible()
		expect(writes).toHaveLength(1)
		expect(writes[0]?.reportRunId).toBe(99001)
		expect((writes[0]?.formData as Record<string, unknown>).taxpayerTin).toBe("12345678900123")
	})
}
