import { expect, test, type Page } from "@playwright/test"

import {
	birFormFilingPeriod,
	hasInvalidDraftFields,
} from "../features/bir-compliance/lib/form-draft"
import { loginToBirWorkspace } from "./fixtures/bir-form-editor"
import samples from "./fixtures/bir-form-samples.json" with { type: "json" }

test.setTimeout(60_000)

const manualForms = [
	"1601-c",
	"1604-c",
	"0619-e",
	"1601-eq",
	"1604-e",
	"0619-f",
	"1601-fq",
	"1604-f",
] as const
type SavedForm = Record<string, unknown> & { id: number; formData: Record<string, unknown> }

async function mockFormStorage(page: Page, initial: SavedForm[] = []) {
	const records = initial
	const writes: Record<string, unknown>[] = []
	let failSave = false
	let failLoad = false
	let saveBarrier: Promise<void> | undefined
	await page.route("**/api/v1/bir-forms**", async route => {
		const request = route.request()
		const url = new URL(request.url())
		if (url.pathname.endsWith("/prefill")) {
			await route.fulfill({
				json: {
					supported: false,
					reason: "Manual entry",
					reportRun: null,
					formData: {
						taxpayerTin: "12345678900000",
						taxpayerName: "COMPANY FROM PROFILE",
						registeredAddress: "MAKATI CITY",
						contactNumber: "09171234567",
						emailAddress: "test@example.com",
						rdoCode: "045",
					},
				},
			})
			return
		}
		if (request.method() === "GET") {
			await route.fulfill(
				failLoad
					? { status: 500, json: { message: "Read unavailable" } }
					: { json: records.filter(record => record.formType === url.searchParams.get("formType")) }
			)
			return
		}
		if (request.method() === "POST") {
			const input = request.postDataJSON() as Record<string, unknown>
			writes.push(input)
			await saveBarrier
			if (failSave) {
				await route.fulfill({ status: 500, json: { message: "Save unavailable" } })
				return
			}
			const id = typeof input.id === "number" ? input.id : 870000 + records.length
			const saved = {
				companyId: "test-company",
				branchId: null,
				reportRunId: null,
				taxpayerTin: null,
				taxpayerName: null,
				periodStart: null,
				periodEnd: null,
				outputPath: null,
				createdById: null,
				updatedById: null,
				filedAt: null,
				createdAt: "2026-10-17T00:00:00.000Z",
				updatedAt: "2026-10-17T00:00:00.000Z",
				...input,
				id,
			} as SavedForm
			const index = records.findIndex(record => record.id === id)
			if (index < 0) records.unshift(saved)
			else records[index] = saved
			await route.fulfill({ json: saved })
			return
		}
		await route.continue()
	})
	return {
		records,
		writes,
		failNextSave: () => {
			failSave = true
		},
		failReads: () => {
			failLoad = true
		},
		holdSaves: () => {
			let release!: () => void
			saveBarrier = new Promise<void>(resolve => {
				release = resolve
			})
			return release
		},
	}
}

test("draft validation permits incomplete fields and rejects malformed populated values", () => {
	expect(hasInvalidDraftFields({ tin: "" }, { tin: "TIN is required" })).toBe(false)
	expect(hasInvalidDraftFields({ tin: "123" }, { tin: "Invalid TIN" })).toBe(true)
	expect(
		hasInvalidDraftFields({ periodFrom: "2025-06-30", periodTo: "2025-01-01" }, {
			returnPeriod: "Period is inverted",
		} as Record<string, string>)
	).toBe(true)
	expect(birFormFilingPeriod({ month: "2024-02" })).toEqual({
		filingYear: 2024,
		periodStart: "2024-02-01",
		periodEnd: "2024-02-29",
	})
	expect(birFormFilingPeriod({ monthOf: "2025-12" })).toEqual({
		filingYear: 2025,
		periodStart: "2025-12-01",
		periodEnd: "2025-12-31",
	})
	expect(birFormFilingPeriod({ year: "2025", quarter: "4" })).toEqual({
		filingYear: 2025,
		periodStart: "2025-10-01",
		periodEnd: "2025-12-31",
	})
	expect(birFormFilingPeriod({ year: "2025" })).toEqual({
		filingYear: 2025,
		periodStart: "2025-01-01",
		periodEnd: "2025-12-31",
	})
	expect(
		birFormFilingPeriod({
			periodType: "fiscal",
			yearEndedYear: "2026",
			yearEndedMonth: "06",
			quarter: "first",
		})
	).toEqual({ filingYear: 2026, periodStart: "2025-07-01", periodEnd: "2025-09-30" })
	expect(
		birFormFilingPeriod({
			periodType: "fiscal",
			yearEndedYear: "2026",
			yearEndedMonth: "06",
			quarter: "fourth",
		})
	).toEqual({ filingYear: 2026, periodStart: "2026-04-01", periodEnd: "2026-06-30" })
})

for (const slug of manualForms) {
	test(`${slug} creates, reloads and updates one persisted record with its database ID`, async ({
		page,
	}) => {
		await loginToBirWorkspace(page)
		const storage = await mockFormStorage(page)
		await page.goto(`/accounting/bir-forms/${slug}`, { waitUntil: "domcontentloaded" })
		await expect(page.getByText("No saved forms yet. Create a form to get started.")).toBeVisible()
		await page
			.getByRole("button", { name: `Create BIR Form ${slug.toUpperCase()}`, exact: true })
			.click()
		const dialog = page.getByRole("dialog")
		const name = dialog.getByLabel("Withholding Agent's Name", { exact: true })
		await expect(name).toHaveValue("COMPANY FROM PROFILE")
		await name.fill(`SAVED ${slug.toUpperCase()} RETURN`)
		if (slug === "1601-c") await dialog.getByLabel("For the Month", { exact: true }).fill("2024-02")
		await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
		await expect(dialog).not.toBeVisible()
		expect(storage.records).toHaveLength(1)
		expect(storage.writes[0]?.id).toBeUndefined()
		const saved = storage.records[0]!
		if (slug === "1601-c") {
			expect(saved.filingYear).toBe(2024)
			expect(saved.periodEnd).toBe("2024-02-29")
		}
		await page.reload({ waitUntil: "domcontentloaded" })
		const row = page.getByRole("row").filter({ hasText: `SAVED ${slug.toUpperCase()} RETURN` })
		await expect(row).toBeVisible()
		await row.getByRole("button", { name: "Open Form", exact: true }).click()
		await expect(name).toHaveValue(`SAVED ${slug.toUpperCase()} RETURN`)
		await name.fill(`UPDATED ${slug.toUpperCase()} RETURN`)
		await dialog.getByRole("button", { name: /^(?:Save|Update) Draft$/ }).click()
		await expect(dialog).not.toBeVisible()
		expect(storage.records).toHaveLength(1)
		expect(storage.writes[1]?.id).toBe(saved.id)
		expect(storage.writes[1]?.formNumber).toBe(saved.formNumber)
		await page.reload({ waitUntil: "domcontentloaded" })
		await expect(
			page.getByRole("row").filter({ hasText: `UPDATED ${slug.toUpperCase()} RETURN` })
		).toBeVisible()
	})
}

test("a failed save keeps the editor and its entered data without reporting success", async ({
	page,
}) => {
	await loginToBirWorkspace(page)
	const storage = await mockFormStorage(page)
	storage.failNextSave()
	await page.goto("/accounting/bir-forms/1601-c", { waitUntil: "domcontentloaded" })
	await page.getByRole("button", { name: "Create BIR Form 1601-C", exact: true }).click()
	const dialog = page.getByRole("dialog")
	const name = dialog.getByLabel("Withholding Agent's Name", { exact: true })
	await expect(name).toHaveValue("COMPANY FROM PROFILE")
	await name.fill("KEEP THIS UNSAVED RETURN")
	await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
	await expect.poll(() => storage.writes.length).toBe(1)
	await expect(dialog).toBeVisible()
	await expect(name).toHaveValue("KEEP THIS UNSAVED RETURN")
	expect(storage.records).toHaveLength(0)
	await expect(page.getByText("BIR Form 1601-C draft saved.", { exact: true })).not.toBeVisible()
})

test("editing a generated manual return retains its status and branch", async ({ page }) => {
	await loginToBirWorkspace(page)
	const storage = await mockFormStorage(page, [
		{
			id: 420,
			branchId: 12,
			reportRunId: null,
			formType: "1601-C",
			formNumber: "TEST-GENERATED-1601-C",
			status: "generated",
			formData: samples["1601-c"],
		},
	])
	await page.goto("/accounting/bir-forms/1601-c", { waitUntil: "domcontentloaded" })
	await page
		.getByRole("row")
		.filter({ hasText: "TEST-GENERATED-1601-C" })
		.getByRole("button", { name: "Open Form", exact: true })
		.click()
	const dialog = page.getByRole("dialog")
	await dialog
		.getByLabel("Withholding Agent's Name", { exact: true })
		.fill("UPDATED GENERATED RETURN")
	await dialog.getByRole("button", { name: /^(?:Save|Update) Draft$/ }).click()
	await expect(dialog).not.toBeVisible()
	expect(storage.writes[0]).toMatchObject({
		id: 420,
		branchId: 12,
		status: "generated",
	})
})

test("a finalized saved return is readable and its controls cannot be changed", async ({
	page,
}) => {
	await loginToBirWorkspace(page)
	const storage = await mockFormStorage(page, [
		{
			id: 421,
			formType: "1601-C",
			formNumber: "TEST-FINALIZED-1601-C",
			status: "finalized",
			formData: samples["1601-c"],
		},
	])
	await page.goto("/accounting/bir-forms/1601-c", { waitUntil: "domcontentloaded" })
	await page
		.getByRole("row")
		.filter({ hasText: "TEST-FINALIZED-1601-C" })
		.getByRole("button", { name: "Open Form", exact: true })
		.click()
	const dialog = page.getByRole("dialog")
	await expect(dialog.getByText("This saved return is read-only.")).toBeVisible()
	await expect(dialog.getByLabel("Withholding Agent's Name", { exact: true })).toBeDisabled()
	await expect(dialog.getByRole("button", { name: /^(?:Save|Update) Draft$/ })).toBeDisabled()
	expect(storage.writes).toHaveLength(0)
})

test("Escape and the dialog close control keep a pending save open", async ({ page }) => {
	await loginToBirWorkspace(page)
	const storage = await mockFormStorage(page)
	const release = storage.holdSaves()
	await page.goto("/accounting/bir-forms/1601-c", { waitUntil: "domcontentloaded" })
	await page.getByRole("button", { name: "Create BIR Form 1601-C", exact: true }).click()
	const dialog = page.getByRole("dialog")
	await expect(dialog.getByLabel("Withholding Agent's Name", { exact: true })).toHaveValue(
		"COMPANY FROM PROFILE"
	)
	await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
	await expect(dialog.getByRole("button", { name: "Saving…", exact: true })).toBeDisabled()
	await page.keyboard.press("Escape")
	await expect(dialog).toBeVisible()
	await dialog.getByRole("button", { name: "Close", exact: true }).click()
	await expect(dialog).toBeVisible()
	release()
	await expect(dialog).not.toBeVisible()
	expect(storage.records).toHaveLength(1)
})

for (const slug of ["2550q", "2551q"] as const) {
	test(`${slug} reloads a saved edit and retains entered data after a later save fails`, async ({
		page,
	}) => {
		await loginToBirWorkspace(page)
		if (slug === "2551q")
			await page.route("**/api/setup/module-records?module=company-profile", route =>
				route.fulfill({ json: { records: [{ businessTaxRegime: "non_vat" }] } })
			)
		const formData = {
			...samples[slug],
			...(slug === "2551q"
				? { periodType: "fiscal", yearEndedYear: "2026", yearEndedMonth: "06", quarter: "first" }
				: {}),
		}
		const storage = await mockFormStorage(page, [
			{
				id: 430,
				branchId: 12,
				reportRunId: null,
				formType: slug.toUpperCase(),
				formNumber: `TEST-${slug.toUpperCase()}`,
				status: "draft",
				formData,
			},
		])
		await page.goto(`/accounting/bir-forms/${slug}`, { waitUntil: "domcontentloaded" })
		await page
			.getByRole("row")
			.filter({ hasText: `TEST-${slug.toUpperCase()}` })
			.getByRole("button", { name: "Open", exact: true })
			.click()
		const dialog = page.getByRole("dialog")
		await dialog
			.getByLabel("Taxpayer's Name", { exact: true })
			.fill(`SAVED ${slug.toUpperCase()} RETURN`)
		await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
		await expect(dialog).not.toBeVisible()
		expect(storage.writes[0]).toMatchObject({ id: 430, branchId: 12, status: "draft" })
		if (slug === "2551q")
			expect(storage.writes[0]).toMatchObject({
				filingYear: 2026,
				periodStart: "2025-07-01",
				periodEnd: "2025-09-30",
			})
		await page.reload({ waitUntil: "domcontentloaded" })
		await page
			.getByRole("row")
			.filter({ hasText: `SAVED ${slug.toUpperCase()} RETURN` })
			.getByRole("button", { name: "Open", exact: true })
			.click()
		await expect(dialog.getByLabel("Taxpayer's Name", { exact: true })).toHaveValue(
			`SAVED ${slug.toUpperCase()} RETURN`
		)
		storage.failNextSave()
		await dialog
			.getByLabel("Taxpayer's Name", { exact: true })
			.fill(`KEEP ${slug.toUpperCase()} CHANGES`)
		await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
		await expect.poll(() => storage.writes.length).toBe(2)
		await expect(dialog).toBeVisible()
		await expect(dialog.getByLabel("Taxpayer's Name", { exact: true })).toHaveValue(
			`KEEP ${slug.toUpperCase()} CHANGES`
		)
		expect(storage.records).toHaveLength(1)
		expect(storage.records[0]?.formData.taxpayerName).toBe(`SAVED ${slug.toUpperCase()} RETURN`)
	})
}

test("a late 2551Q preparation cannot overwrite a saved record opened while it was pending", async ({
	page,
}) => {
	await loginToBirWorkspace(page)
	await page.route("**/api/setup/module-records?module=company-profile", route =>
		route.fulfill({ json: { records: [{ businessTaxRegime: "non_vat" }] } })
	)
	await mockFormStorage(page, [
		{
			id: 440,
			formType: "2551Q",
			formNumber: "TEST-EXISTING-2551Q",
			status: "draft",
			reportRunId: null,
			formData: { ...samples["2551q"], taxpayerName: "EXISTING SAVED RETURN" },
		},
	])
	let release!: () => void
	const gate = new Promise<void>(resolve => {
		release = resolve
	})
	await page.route("**/api/v1/bir-forms/prefill", async route => {
		await gate
		await route.fulfill({
			json: {
				supported: true,
				reason: null,
				reportRun: { id: 441 },
				formData: { ...samples["2551q"], taxpayerName: "LATE GENERATED RETURN" },
			},
		})
	})
	await page.goto("/accounting/bir-forms/2551q", { waitUntil: "domcontentloaded" })
	await page.getByRole("button", { name: "Create BIR Form 2551Q", exact: true }).click()
	await expect(page.getByRole("button", { name: "Preparing 2551Q…", exact: true })).toBeDisabled()
	await expect(page.getByRole("dialog")).not.toBeVisible()
	await page
		.getByRole("row")
		.filter({ hasText: "TEST-EXISTING-2551Q" })
		.getByRole("button", { name: "Open", exact: true })
		.click()
	const name = page.getByRole("dialog").getByLabel("Taxpayer's Name", { exact: true })
	await expect(name).toHaveValue("EXISTING SAVED RETURN")
	const response = page.waitForResponse("**/api/v1/bir-forms/prefill")
	release()
	await response
	await expect(name).toHaveValue("EXISTING SAVED RETURN")
	await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click()
	await expect(
		page.getByRole("button", { name: "Create BIR Form 2551Q", exact: true })
	).toBeEnabled()
})

test("a late VAT generation cannot overwrite a saved return opened while it was pending", async ({
	page,
}) => {
	await loginToBirWorkspace(page)
	const storage = await mockFormStorage(page, [
		{
			id: 450,
			formType: "2550Q",
			formNumber: "TEST-EXISTING-2550Q",
			status: "draft",
			reportRunId: null,
			formData: { ...samples["2550q"], taxpayerName: "EXISTING VAT RETURN" },
		},
	])
	await page.route("**/api/v1/bir-reports/2550q-preview?**", route =>
		route.fulfill({
			json: {
				sourceCount: 1,
				summary: {
					vatableSales: "0",
					exemptSales: "0",
					zeroRatedSales: "0",
					outputVat: "0",
					vatablePurchases: "0",
					exemptPurchases: "0",
					zeroRatedPurchases: "0",
					inputVat: "0",
					vatAdjustments: "0",
					vatPayable: "0",
				},
			},
		})
	)
	let release!: () => void
	const gate = new Promise<void>(resolve => {
		release = resolve
	})
	await page.route("**/api/v1/bir-forms/prefill", async route => {
		await gate
		await route.fulfill({
			json: {
				supported: true,
				reason: null,
				reportRun: { id: 451, summary: { sourceCount: 1 } },
				formData: { ...samples["2550q"], taxpayerName: "LATE GENERATED VAT RETURN" },
			},
		})
	})
	await page.goto("/accounting/bir-forms/2550q", { waitUntil: "domcontentloaded" })
	await page.getByRole("button", { name: "Generate from posted books", exact: true }).click()
	await expect(page.getByRole("button", { name: "Generating 2550Q…", exact: true })).toBeDisabled()
	await page
		.getByRole("row")
		.filter({ hasText: "TEST-EXISTING-2550Q" })
		.getByRole("button", { name: "Open", exact: true })
		.click()
	const name = page.getByRole("dialog").getByLabel("Taxpayer's Name", { exact: true })
	await expect(name).toHaveValue("EXISTING VAT RETURN")
	const response = page.waitForResponse("**/api/v1/bir-forms/prefill")
	release()
	await response
	await expect(name).toHaveValue("EXISTING VAT RETURN")
	await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click()
	await expect(
		page.getByRole("button", { name: "Generate from posted books", exact: true })
	).toBeEnabled()
	expect(storage.writes).toHaveLength(0)
})

for (const [slug, label] of [
	["1702-ex", "Registered Name"],
	["1702-mx", "Registered Name"],
	["1702-rt", "Registered Name"],
	["2000-dst", "Taxpayer's Name"],
] as const) {
	test(`${slug} persists a blank draft, reloads it and preserves changes when the server rejects an update`, async ({
		page,
	}) => {
		await loginToBirWorkspace(page)
		const storage = await mockFormStorage(page)
		await page.goto(`/accounting/bir-forms/${slug}`, { waitUntil: "domcontentloaded" })
		await expect(page.getByRole("row").filter({ hasText: "QUANBY" })).toHaveCount(0)
		await page
			.getByRole("button", { name: `Create BIR Form ${slug.toUpperCase()}`, exact: true })
			.click()
		const dialog = page.getByRole("dialog")
		const name = dialog.getByLabel(label, { exact: true })
		await expect(name).toHaveValue("")
		await name.fill(`PERSISTED ${slug.toUpperCase()}`)
		await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
		await expect(dialog).not.toBeVisible()
		expect(storage.records).toHaveLength(1)
		await page.reload({ waitUntil: "domcontentloaded" })
		await page
			.getByRole("row")
			.filter({ hasText: `PERSISTED ${slug.toUpperCase()}` })
			.getByRole("button", { name: /^(Edit|Open Form|Open)$/ })
			.click()
		await expect(name).toHaveValue(`PERSISTED ${slug.toUpperCase()}`)
		storage.failNextSave()
		await name.fill("KEEP MY UNSAVED CHANGES")
		await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
		await expect.poll(() => storage.writes.length).toBe(2)
		await expect(dialog).toBeVisible()
		await expect(name).toHaveValue("KEEP MY UNSAVED CHANGES")
		expect(storage.writes[1]?.id).toBe(storage.records[0]?.id)
	})
}

test("corporate finalized returns lock all fields and disable save", async ({ page }) => {
	await loginToBirWorkspace(page)
	const storage = await mockFormStorage(page, [
		{
			id: 499,
			formType: "1702-RT",
			formNumber: "TEST-FINALIZED-CORPORATE",
			status: "finalized",
			formData: { ...samples["1702-rt"], mcitApplicable: "no" },
		},
	])
	await page.goto("/accounting/bir-forms/1702-rt", { waitUntil: "domcontentloaded" })
	await page
		.getByRole("row")
		.filter({ hasText: "TEST-FINALIZED-CORPORATE" })
		.getByRole("button", { name: "Open Form", exact: true })
		.click()
	const dialog = page.getByRole("dialog")
	await expect(dialog.getByLabel("Registered Name", { exact: true })).toBeDisabled()
	await expect(dialog.getByRole("button", { name: "Save Draft", exact: true })).toBeDisabled()
	expect(storage.writes).toHaveLength(0)
})

test("filing metadata rejects invalid dates, mismatched years and malformed quarters", () => {
	for (const data of [
		{ year: "2026garbage" },
		{ month: "2026-13" },
		{ monthOf: "2026-02-30" },
		{ year: "2026", month: "2025-12" },
		{ year: "2026", quarter: "5" },
		{ periodFrom: "2026-02-30", periodTo: "2026-03-31" },
		{ periodFrom: "2026-04-01", periodTo: "2026-03-31" },
		{ year: "2025", periodFrom: "2026-01-01", periodTo: "2026-03-31" },
		{ yearEndedYear: "1900", yearEndedMonth: "06", fiscal: true },
	])
		expect(() => birFormFilingPeriod(data)).toThrow()
	expect(birFormFilingPeriod({ monthOf: "2024-02-29" })).toEqual({
		filingYear: 2024,
		periodStart: "2024-02-01",
		periodEnd: "2024-02-29",
	})
	expect(
		birFormFilingPeriod({
			periodType: "fiscal",
			yearEndedYear: "2026",
			yearEndedMonth: "06",
			quarter: "first",
			periodFrom: "2025-07-01",
			periodTo: "2025-09-30",
		})
	).toEqual({ filingYear: 2026, periodStart: "2025-07-01", periodEnd: "2025-09-30" })
	expect(birFormFilingPeriod({ periodFrom: "2024-01-01", periodTo: "2024-03-31" })).toMatchObject({
		filingYear: 2024,
	})
})
