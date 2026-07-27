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
	await page.goto("/accounting/bir-forms/1702-rt")
	await page.getByRole("button", { name: "Create BIR Form 1702-RT", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1702-RT - Annual Income Tax Return",
	})
}

test.beforeEach(async ({ page }) => login(page))

test("renders every 1702-RT page section with prefilled fields and 40/60 layout", async ({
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
		"Part IV - Computation of Tax",
		"Part V - Tax Relief Availment",
		"Part VI - Schedule I - Ordinary Allowable Itemized Deductions",
		"Part VI - Schedule II - Special Allowable Itemized Deductions",
		"Part VI - Schedule III - Net Operating Loss Carry Over",
		"Part VI - Schedule IV - Minimum Corporate Income Tax",
		"Part VI - Schedule V - Reconciliation of Net Income",
	]) {
		await expect(dialog.locator(`[data-bir-1702-rt-section="${section}"]`)).toBeVisible()
	}

	const controls = dialog
		.getByTestId("bir-1702-rt-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")
	expect(await controls.count()).toBeGreaterThanOrEqual(100)
	for (let index = 0; index < (await controls.count()); index += 1) {
		expect(await controls.nth(index).inputValue(), `control ${index + 1}`).not.toBe("")
	}

	const formBox = await dialog.getByTestId("bir-1702-rt-form-panel").boundingBox()
	const previewBox = await dialog.getByTestId("bir-1702-rt-preview-panel").boundingBox()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)
	for (const grid of await dialog.locator("[data-bir-1702-rt-fields-grid]").all()) {
		const columns = await grid.evaluate(element =>
			window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
		)
		expect(columns.length).toBeLessThanOrEqual(2)
	}
})

test("updates the live preview and downloads a populated four-page static PDF", async ({
	page,
}) => {
	const dialog = await openModal(page)
	const preview = dialog.getByTitle("BIR Form 1702-RT PDF preview")
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 20_000,
	})
	const before = await preview.getAttribute("src")
	await dialog.getByLabel("Registered Name").fill("FINAL LIVE PREVIEW REGULAR CORPORATION")
	await expect.poll(async () => preview.getAttribute("src"), { timeout: 20_000 }).not.toBe(before)

	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const path = await (await downloadPromise).path()
	expect(path).toBeTruthy()
	if (process.env.BIR_1702_RT_ARTIFACT_PATH) {
		await copyFile(path!, process.env.BIR_1702_RT_ARTIFACT_PATH)
	}
	const pdf = await PDFDocument.load(await readFile(path!))
	expect(pdf.getPageCount()).toBe(4)
	expect(pdf.getForm().getFields()).toHaveLength(0)

	const { stdout } = await execFileAsync("pdftotext", ["-layout", path!, "-"])
	const normalized = stdout.replace(/\s+/g, " ")
	for (const expected of [
		"AUTHORIZED PRESIDENT",
		"SCHOLARSHIP PROGRAM EXPENSE",
		"NON-DEDUCTIBLE REPRESENTATION EXPENSE",
	]) {
		expect(normalized).toContain(expected)
	}
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of ["FINALLIVEPREVIEWREGULARCORPORATION", "ACCOUNTING@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}

	const { stdout: bbox } = await execFileAsync("pdftotext", [
		"-f",
		"1",
		"-l",
		"1",
		"-bbox",
		path!,
		"-",
	])
	const emailCharacters = [
		...bbox.matchAll(
			/<word xMin="([^"]+)" yMin="([^"]+)" xMax="([^"]+)" yMax="([^"]+)">([^<])<\/word>/g
		),
	]
		.filter(match => Number(match[2]) > 365 && Number(match[4]) < 380)
		.sort((a, b) => Number(a[1]) - Number(b[1]))
	expect(
		emailCharacters.map(match => match[5]).join(""),
		"the email overlay should occupy individual cells inside item 12"
	).toContain("ACCOUNTING@QUANBY.COM")
})
