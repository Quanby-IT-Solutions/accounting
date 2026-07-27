import { execFile } from "node:child_process"
import { copyFile, readFile } from "node:fs/promises"
import { promisify } from "node:util"
import { expect, test, type Page } from "@playwright/test"
import { PDFDocument } from "pdf-lib"

const execFileAsync = promisify(execFile)

async function login(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /complete demo|Super Administrator/i }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

async function openModal(page: Page) {
	await page.goto("/accounting/bir-forms/1702-mx")
	await page.getByRole("button", { name: "Create BIR Form 1702-MX", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1702-MX - Annual Income Tax Return",
	})
}

test.beforeEach(async ({ page }) => login(page))

test("covers every 1702-MX schedule with prefilled fields and the approved modal layout", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openModal(page)
	for (const section of [
		"Return Details",
		"Part I - Background Information",
		"Part II - Total Tax Payable",
		"Declaration and Signatories",
		"Part III - Details of Payment",
		"Schedule 1 - Basis of Tax Relief",
		"Schedule 2 - Computation of Income Tax per Tax Regime",
		"Schedule 3 - Tax Credits and Payments",
		"Schedule 4 - Tax Relief Availment",
		"Schedule 5 - Ordinary Allowable Itemized Deductions",
		"Schedule 6 - Special Allowable Itemized Deductions",
		"Schedule 7 - Regular Rate NOLCO",
		"Schedule 8 - Special Rate NOLCO",
		"Schedule 9 - Minimum Corporate Income Tax",
		"Schedule 10 - Reconciliation of Net Income",
	]) {
		await expect(dialog.locator(`[data-bir-1702-mx-section="${section}"]`)).toBeVisible()
	}

	const controls = dialog
		.getByTestId("bir-1702-mx-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")
	expect(await controls.count()).toBeGreaterThanOrEqual(190)
	for (let index = 0; index < (await controls.count()); index += 1) {
		expect(await controls.nth(index).inputValue(), `control ${index + 1}`).not.toBe("")
	}

	const formBox = await dialog.getByTestId("bir-1702-mx-form-panel").boundingBox()
	const previewBox = await dialog.getByTestId("bir-1702-mx-preview-panel").boundingBox()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)
	for (const grid of await dialog.locator("[data-bir-1702-mx-fields-grid]").all()) {
		const columns = await grid.evaluate(element =>
			window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
		)
		expect(columns.length).toBeLessThanOrEqual(2)
	}
})

test("updates the live preview and downloads a populated four-page static 1702-MX PDF", async ({
	page,
}) => {
	const dialog = await openModal(page)
	const preview = dialog.getByTitle("BIR Form 1702-MX PDF preview")
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 20_000,
	})
	const before = await preview.getAttribute("src")
	await dialog.getByLabel("Registered Name").fill("FINAL LIVE PREVIEW MIXED CORPORATION")
	await expect.poll(async () => preview.getAttribute("src"), { timeout: 20_000 }).not.toBe(before)

	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const path = await (await downloadPromise).path()
	expect(path).toBeTruthy()
	if (process.env.BIR_1702_MX_ARTIFACT_PATH) {
		await copyFile(path!, process.env.BIR_1702_MX_ARTIFACT_PATH)
	}
	const pdf = await PDFDocument.load(await readFile(path!))
	expect(pdf.getPageCount()).toBe(4)
	expect(pdf.getForm().getFields()).toHaveLength(0)

	const { stdout } = await execFileAsync("pdftotext", ["-layout", path!, "-"])
	const normalized = stdout.replace(/\s+/g, " ")
	for (const expected of [
		"BOARD OF INVESTMENTS",
		"REGISTERED SOFTWARE EXPORT",
		"REGULAR NOLCO",
		"SPECIAL NOLCO",
		"NON-DEDUCTIBLE REPRESENTATION EXPENSE",
	]) {
		expect(normalized).toContain(expected)
	}
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of ["FINALLIVEPREVIEWMIXEDCORPORATION", "ACCOUNTING@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}
})
