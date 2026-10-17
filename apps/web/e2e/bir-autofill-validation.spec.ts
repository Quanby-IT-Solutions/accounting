import { expect, test, type Page } from "@playwright/test"

import { createBlankBir2551QForm } from "../app/(site)/(workspace)/accounting/bir-forms/2551q-model"
import { loginToBirWorkspace } from "./fixtures/bir-form-editor"

test.setTimeout(60_000)

type StoredReturn = Record<string, unknown> & {
	id: number
	formType: string
	formData: Record<string, unknown>
}

const profile = {
	taxpayerTin: "12345678900000",
	taxpayerName: "REGRESSION TEST COMPANY",
	registeredAddress: "123 MAKATI CITY",
	rdoCode: "045",
	zipCode: "1200",
	contactNumber: "09171234567",
	emailAddress: "test@example.com",
}

async function mockBirStorage(page: Page) {
	const records: StoredReturn[] = []
	const writes: Record<string, unknown>[] = []
	const prefillCalls: Record<string, unknown>[] = []
	await page.route("**/api/setup/module-records?module=company-profile", route =>
		route.fulfill({ json: { records: [{ businessTaxRegime: "non_vat" }] } })
	)
	await page.route("**/api/v1/bir-forms**", async route => {
		const request = route.request()
		const url = new URL(request.url())
		if (url.pathname.endsWith("/prefill")) {
			const input = request.postDataJSON() as Record<string, unknown>
			prefillCalls.push(input)
			if (input.formType === "2551Q") {
				const start = String(input.periodStart)
				const end = String(input.periodEnd)
				const data = {
					...createBlankBir2551QForm(),
					...profile,
					yearEndedYear: end.slice(0, 4),
					yearEndedMonth: "12",
					periodType: "calendar",
					quarter: (["first", "second", "third", "fourth"] as const)[
						Math.floor((Number(start.slice(5, 7)) - 1) / 3)
					]!,
					scheduleRows: [
						{ atc: "PT010", taxableAmount: "0.00", taxRate: "3.0000", taxDue: "0.00" },
						...createBlankBir2551QForm().scheduleRows.slice(1),
					],
				}
				await route.fulfill({
					json: {
						supported: true,
						reason: null,
						formData: data,
						reportRun: {
							id: 900401,
							reportType: "percentage_tax",
							periodStart: start,
							periodEnd: end,
							summary: { sourceCount: 0 },
						},
					},
				})
			} else
				await route.fulfill({
					json: {
						supported: false,
						reason: "Manual return: profile only.",
						reportRun: null,
						formData: profile,
					},
				})
			return
		}
		if (request.method() === "GET") {
			await route.fulfill({
				json: records.filter(record => record.formType === url.searchParams.get("formType")),
			})
			return
		}
		if (request.method() === "POST") {
			const input = request.postDataJSON() as Record<string, unknown>
			writes.push(input)
			const saved = {
				...input,
				id: Number(input.id ?? 900500 + records.length),
				formType: String(input.formType),
				formData: input.formData as Record<string, unknown>,
				companyId: "test-company",
				branchId: null,
				reportRunId: input.reportRunId ?? null,
				createdAt: "2026-10-17T00:00:00.000Z",
				updatedAt: "2026-10-17T00:00:00.000Z",
			} as StoredReturn
			const index = records.findIndex(record => record.id === saved.id)
			if (index < 0) records.unshift(saved)
			else records[index] = saved
			await route.fulfill({ json: saved })
			return
		}
		await route.fulfill({
			status: 405,
			json: { message: "Unexpected mutation blocked in regression test." },
		})
	})
	return { records, writes, prefillCalls }
}

async function openCreate(page: Page, slug: string, formNo: string) {
	await page.goto(`/accounting/bir-forms/${slug}`, { waitUntil: "domcontentloaded" })
	const button = page.getByRole("button", { name: `Create BIR Form ${formNo}`, exact: true })
	await expect(button).toBeEnabled()
	await button.click()
	const dialog = page.getByRole("dialog")
	await expect(dialog).toBeVisible()
	return dialog
}

test("fractional tax rates survive editing in withholding and whole-peso corporate returns", async ({
	page,
}) => {
	const storage = await mockBirStorage(page)
	await loginToBirWorkspace(page)
	let dialog = await openCreate(page, "1601-eq", "1601-EQ")
	const withholdingRate = dialog.getByLabel("Withholding Row 1 - Tax Rate", { exact: true })
	await withholdingRate.fill("1.2345")
	await expect(withholdingRate).toHaveValue("1.2345")
	dialog = await openCreate(page, "1702-rt", "1702-RT")
	const corporateRate = dialog.getByLabel("40 Applicable Income Tax Rate (%)", { exact: true })
	await corporateRate.fill("1.5")
	await expect(corporateRate).toHaveValue("1.5")
	expect(storage.writes).toHaveLength(0)
})

test("a nested withholding calculation error is visible and blocks saving and PDF downloads", async ({
	page,
}) => {
	const storage = await mockBirStorage(page)
	await loginToBirWorkspace(page)
	const dialog = await openCreate(page, "1601-eq", "1601-EQ")
	await dialog.getByRole("checkbox", { name: "Any Taxes Withheld - Yes", exact: true }).click()
	await dialog.getByLabel("Withholding Row 1 - ATC", { exact: true }).fill("WI010")
	await dialog.getByLabel("Withholding Row 1 - Tax Base", { exact: true }).fill("1000")
	await dialog.getByLabel("Withholding Row 1 - Tax Rate", { exact: true }).fill("1.5")
	await dialog.getByLabel("Withholding Row 1 - Tax Withheld", { exact: true }).fill("999")
	await expect(
		dialog.getByRole("alert").filter({ hasText: "Tax withheld must equal" })
	).toBeVisible()
	const downloads: string[] = []
	page.on("download", download => downloads.push(download.suggestedFilename()))
	await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
	await expect(
		page.getByText("Correct the highlighted 1601-EQ fields before saving.", { exact: true })
	).toBeVisible()
	await expect(dialog).toBeVisible()
	await dialog.getByRole("button", { name: "Fill & Download PDF", exact: true }).click()
	await expect(
		page.getByText(/Correct the highlighted.*before (?:downloading|generating)/)
	).toBeVisible()
	expect(storage.writes).toHaveLength(0)
	expect(downloads).toHaveLength(0)
})

test("generated percentage-tax periods and schedules are locked and zero-source results require review", async ({
	page,
}) => {
	const storage = await mockBirStorage(page)
	await loginToBirWorkspace(page)
	const dialog = await openCreate(page, "2551q", "2551Q")
	await expect(
		page.getByText(
			"No posted source records were found for this quarter. Verify your books and any nil-filing obligation before completing this return.",
			{ exact: true }
		)
	).toBeVisible()
	await expect(dialog.getByLabel("Year Ended Year", { exact: true })).toBeDisabled()
	await expect(dialog.getByLabel("Year Ended Month", { exact: true })).toBeDisabled()
	for (const name of ["ATC Row 1", "Taxable Amount Row 1", "Tax Rate Row 1", "Tax Due Row 1"])
		await expect(dialog.getByLabel(name, { exact: true })).toBeDisabled()
	await expect(
		dialog.getByLabel("15 Creditable Percentage Tax Withheld", { exact: true })
	).toBeEditable()
	expect(storage.prefillCalls).toHaveLength(1)
	expect(storage.writes).toHaveLength(0)
})

test("creating an already saved generated quarter reopens its manual credits without regeneration", async ({
	page,
}) => {
	const storage = await mockBirStorage(page)
	await loginToBirWorkspace(page)
	let dialog = await openCreate(page, "2551q", "2551Q")
	const credits = dialog.getByLabel("17 Other Tax Credit / Payment Amount", { exact: true })
	await credits.fill("125.50")
	await dialog
		.getByLabel("17 Other Tax Credit / Payment Description", { exact: true })
		.fill("Verified manual credit")
	await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
	await expect(dialog).not.toBeVisible()
	expect(storage.writes).toHaveLength(1)
	expect(storage.records[0]?.formData.otherTaxCreditAmount).toBe("125.50")
	await page.getByRole("button", { name: "Create BIR Form 2551Q", exact: true }).click()
	dialog = page.getByRole("dialog")
	await expect(dialog).toBeVisible()
	await expect(
		dialog.getByLabel("17 Other Tax Credit / Payment Amount", { exact: true })
	).toHaveValue("125.50")
	await expect(
		dialog.getByLabel("17 Other Tax Credit / Payment Description", { exact: true })
	).toHaveValue("Verified manual credit")
	expect(storage.prefillCalls).toHaveLength(1)
	expect(storage.writes).toHaveLength(1)
})
