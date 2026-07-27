import { execFile } from "node:child_process"
import { copyFile, readFile } from "node:fs/promises"
import { promisify } from "node:util"
import { expect, test, type Page } from "@playwright/test"
import { PDFDocument } from "pdf-lib"

const execFileAsync = promisify(execFile)

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /complete demo|Super Administrator/i }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

async function openCreateModal(page: Page) {
	await page.goto("/accounting/bir-forms/1702-ex")
	await page.getByRole("button", { name: "Create BIR Form 1702-EX", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1702-EX - Annual Income Tax Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens the dedicated 1702-EX records page and all printed sections", async ({ page }) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	for (const section of [
		"Return Details",
		"Part I - Background Information",
		"Part II - Total Tax Payable",
		"Declaration and Signatories",
		"Part III - Details of Payment",
		"Part IV - Computation of Tax",
		"Part V - Tax Relief Availment",
		"Part VI - Schedule 1 - Ordinary Allowable Itemized Deductions",
		"Part VI - Schedule 2 - Special Allowable Itemized Deductions",
		"Part VI - Schedule 3 - Reconciliation of Net Income",
	]) {
		await expect(dialog.locator(`[data-bir-1702-ex-section="${section}"]`)).toBeVisible()
	}
})

test("prefills every editable 1702-EX field for immediate overlay testing", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const controls = dialog
		.getByTestId("bir-1702-ex-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(95)
	for (let index = 0; index < (await controls.count()); index += 1) {
		expect(
			await controls.nth(index).inputValue(),
			`control ${index + 1} should be prefilled`
		).not.toBe("")
	}
})

test("uses a 40 percent editor and never exceeds two input columns", async ({ page }) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openCreateModal(page)
	const formBox = await dialog.getByTestId("bir-1702-ex-form-panel").boundingBox()
	const previewBox = await dialog.getByTestId("bir-1702-ex-preview-panel").boundingBox()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)

	const grids = dialog.locator("[data-bir-1702-ex-fields-grid]")
	for (let index = 0; index < (await grids.count()); index += 1) {
		const columns = await grids
			.nth(index)
			.evaluate(element =>
				window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
			)
		expect(columns.length, `field grid ${index + 1}`).toBeLessThanOrEqual(2)
	}
})

test("updates the live 1702-EX preview and saves a new draft record", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.getByTitle("BIR Form 1702-EX PDF preview")
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 20_000,
	})
	const before = await preview.getAttribute("src")
	await dialog.getByLabel("Registered Name").fill("FINAL LIVE PREVIEW EXEMPT CORPORATION")
	await expect.poll(async () => preview.getAttribute("src"), { timeout: 20_000 }).not.toBe(before)
	await dialog.getByRole("button", { name: "Save Draft" }).click()
	await expect(page.getByRole("cell", { name: "BIR-1702-EX-2027-0002" })).toBeVisible()
	await expect(
		page.getByRole("cell", { name: "FINAL LIVE PREVIEW EXEMPT CORPORATION" })
	).toBeVisible()
})

test("downloads a static three-page 1702-EX PDF with populated overlays", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const filePath = await (await downloadPromise).path()
	expect(filePath).toBeTruthy()
	const artifactPath = process.env.BIR_1702_EX_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)

	const pdf = await PDFDocument.load(await readFile(filePath!))
	expect(pdf.getPageCount()).toBe(3)
	expect(pdf.getForm().getFields()).toHaveLength(0)
	for (const pdfPage of pdf.getPages()) {
		expect(pdfPage.getSize()).toEqual({ width: 612, height: 936 })
	}

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	const normalized = stdout.replace(/\s+/g, " ")
	for (const expected of [
		"SCHOLARSHIP PROGRAM EXPENSE",
		"NON-DEDUCTIBLE REPRESENTATION EXPENSE",
		"MARIA SANTOS",
		"JUAN DELA CRUZ",
	]) {
		expect(normalized).toContain(expected)
	}
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of ["QUANBYCOMMUNITYFOUNDATIONINC.", "FOUNDATION@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}
})
