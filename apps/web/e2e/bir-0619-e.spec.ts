import { execFile } from "node:child_process"
import { copyFile, readFile } from "node:fs/promises"
import { promisify } from "node:util"
import { expect, test, type Page } from "@playwright/test"
import { PDFDocument } from "pdf-lib"

import { loginToBirWorkspace, openSampleBirForm } from "./fixtures/bir-form-editor"

const execFileAsync = promisify(execFile)

async function loginAsSuperAdministrator(page: Page) {
	await loginToBirWorkspace(page)
}

async function openCreateModal(page: Page) {
	return openSampleBirForm(page, "0619-e")
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a dedicated 0619-E editor with every printable field in PDF order", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Background Information",
		"Part II - Tax Remittance",
		"Signatory Information",
		"Part III - Details of Payment",
	]
	const sections = await dialog.locator("[data-bir-0619-e-section]").allTextContents()
	let previousIndex = -1
	for (const section of expectedSections) {
		const index = sections.findIndex(
			(text, candidateIndex) => candidateIndex > previousIndex && text.includes(section)
		)
		expect(index, `${section} should follow the previous PDF section`).toBeGreaterThan(
			previousIndex
		)
		previousIndex = index
	}

	for (const label of [
		"For the Month of",
		"Due Date",
		"ATC",
		"Tax Type Code",
		"Taxpayer Identification Number",
		"RDO Code",
		"Withholding Agent's Name",
		"Registered Address",
		"ZIP Code",
		"Contact Number",
		"Email Address",
		"Amount of Remittance",
		"Amount Remitted from Previously Filed Form",
		"Net Amount of Remittance",
		"Surcharge",
		"Interest",
		"Compromise",
		"Total Penalties",
		"Total Amount of Remittance",
		"Individual Signatory Name",
		"Individual Title / Designation",
		"Individual TIN",
		"Non-Individual Signatory Name",
		"Non-Individual Title / Designation",
		"Non-Individual TIN",
		"Tax Agent Accreditation No. / Attorney's Roll No.",
		"Accreditation Date of Issue",
		"Accreditation Date of Expiry",
		"Cash / Bank Debit Memo - Drawee Bank / Agency",
		"Cash / Bank Debit Memo - Number",
		"Cash / Bank Debit Memo - Date",
		"Cash / Bank Debit Memo - Amount",
		"Check - Drawee Bank / Agency",
		"Check - Number",
		"Check - Date",
		"Check - Amount",
		"Tax Debit Memo - Drawee Bank / Agency",
		"Tax Debit Memo - Number",
		"Tax Debit Memo - Date",
		"Tax Debit Memo - Amount",
		"Others - Particulars",
		"Others - Drawee Bank / Agency",
		"Others - Number",
		"Others - Date",
		"Others - Amount",
		"Machine Validation / Revenue Official Receipt Details",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
	for (const label of [
		"Amended Form - Yes",
		"Amended Form - No",
		"Any Taxes Withheld - Yes",
		"Any Taxes Withheld - No",
		"Private",
		"Government",
	]) {
		await expect(dialog.getByRole("checkbox", { name: label, exact: true })).toBeVisible()
	}
})

test("restores saved test data in every printable text, date, and amount control", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	const formPanel = dialog.getByTestId("bir-0619-e-form-panel")
	const controls = formPanel.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(35)
	for (let index = 0; index < (await controls.count()); index += 1) {
		const control = controls.nth(index)
		expect(await control.inputValue(), `control ${index + 1} should be prefilled`).not.toBe("")
	}
})

test("uses a 40 percent form panel and no more than two field columns", async ({ page }) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openCreateModal(page)
	const formPanel = dialog.getByTestId("bir-0619-e-form-panel")
	const previewPanel = dialog.getByTestId("bir-0619-e-preview-panel")

	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	expect(formBox).toBeTruthy()
	expect(previewBox).toBeTruthy()

	const formShare = formBox!.width / (formBox!.width + previewBox!.width)
	expect(formShare).toBeGreaterThan(0.38)
	expect(formShare).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-0619-e-fields-grid]")
	expect(await grids.count()).toBeGreaterThan(5)
	for (let index = 0; index < (await grids.count()); index += 1) {
		const columns = await grids
			.nth(index)
			.evaluate(element =>
				window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
			)
		expect(columns.length, `field grid ${index + 1}`).toBeLessThanOrEqual(2)
	}

	const screenshotPath = process.env.BIR_0619_E_SCREENSHOT_PATH
	if (screenshotPath) {
		await page.waitForTimeout(4_000)
		await page.screenshot({ path: screenshotPath })
	}
})

test("keeps printed yes/no and category choices mutually exclusive", async ({ page }) => {
	const dialog = await openCreateModal(page)

	const amendedYes = dialog.getByRole("checkbox", { name: "Amended Form - Yes", exact: true })
	const amendedNo = dialog.getByRole("checkbox", { name: "Amended Form - No", exact: true })
	if (!(await amendedNo.isChecked())) await amendedNo.click()
	await expect(amendedNo).toBeChecked()
	await expect(amendedYes).not.toBeChecked()
	await amendedYes.click()
	await expect(amendedYes).toBeChecked()
	await expect(amendedNo).not.toBeChecked()

	const taxesYes = dialog.getByRole("checkbox", {
		name: "Any Taxes Withheld - Yes",
		exact: true,
	})
	const taxesNo = dialog.getByRole("checkbox", {
		name: "Any Taxes Withheld - No",
		exact: true,
	})
	if (!(await taxesYes.isChecked())) await taxesYes.click()
	await expect(taxesYes).toBeChecked()
	await expect(taxesNo).not.toBeChecked()
	await taxesNo.click()
	await expect(taxesNo).toBeChecked()
	await expect(taxesYes).not.toBeChecked()

	const privateCategory = dialog.getByRole("checkbox", { name: "Private", exact: true })
	const governmentCategory = dialog.getByRole("checkbox", {
		name: "Government",
		exact: true,
	})
	if (!(await privateCategory.isChecked())) await privateCategory.click()
	await expect(privateCategory).toBeChecked()
	await expect(governmentCategory).not.toBeChecked()
	await governmentCategory.click()
	await expect(governmentCategory).toBeChecked()
	await expect(privateCategory).not.toBeChecked()
})

test("calculates net remittance, total penalties, and total remittance", async ({ page }) => {
	const dialog = await openCreateModal(page)

	await dialog.getByLabel("Amount of Remittance", { exact: true }).fill("10000")
	await dialog
		.getByLabel("Amount Remitted from Previously Filed Form", { exact: true })
		.fill("1000")
	await dialog.getByLabel("Surcharge", { exact: true }).fill("250")
	await dialog.getByLabel("Interest", { exact: true }).fill("125")
	await dialog.getByLabel("Compromise", { exact: true }).fill("75")

	await expect(dialog.getByLabel("Net Amount of Remittance", { exact: true })).toHaveValue(
		"9,000.00"
	)
	await expect(dialog.getByLabel("Total Penalties", { exact: true })).toHaveValue("450.00")
	await expect(dialog.getByLabel("Total Amount of Remittance", { exact: true })).toHaveValue(
		"9,450.00"
	)
})

test("downloads a populated one-page PDF using the supplied 0619-E template", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const download = await downloadPromise
	const filePath = await download.path()
	expect(filePath).toBeTruthy()

	const bytes = await PDFDocument.load(await readFile(filePath!))
	expect(bytes.getPageCount()).toBe(1)
	expect(bytes.getPage(0).getSize()).toEqual({ width: 612, height: 792 })

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of [
		"WME10",
		"WE",
		"JUAN DELA CRUZ",
		"MARIA SANTOS",
		"TEST BANK",
		"CHK0619E",
		"TDM0619E",
		"TXN0619E",
	]) {
		expect(stdout).toContain(expected)
	}
	for (const expected of ["QUANBYTECHNOLOGIESINC.", "ACCOUNTING@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}

	const { stdout: bbox } = await execFileAsync("pdftotext", ["-bbox", filePath!, "-"])
	const words = [
		...bbox.matchAll(
			/<word xMin="([^"]+)" yMin="([^"]+)" xMax="([^"]+)" yMax="([^"]+)">([^<]+)<\/word>/g
		),
	].map(match => ({
		xMin: Number(match[1]),
		yMin: Number(match[2]),
		xMax: Number(match[3]),
		yMax: Number(match[4]),
		text: match[5]!,
	}))
	const remittanceDigits = words
		.filter(
			word =>
				word.yMin >= 329 &&
				word.yMax <= 341 &&
				word.xMin >= 392 &&
				word.xMax <= 595 &&
				/^\d$/.test(word.text)
		)
		.sort((left, right) => left.xMin - right.xMin)
	expect(remittanceDigits.map(word => word.text)).toEqual(["1", "0", "0", "0", "0", "0", "0"])
	for (const [index, expectedCenter] of [
		485.87, 500.3, 514.72, 529.15, 543.57, 572.15, 587.04,
	].entries()) {
		const word = remittanceDigits[index]!
		expect(
			(word.xMin + word.xMax) / 2,
			`remittance digit ${index + 1} should be centered in its printed amount cell`
		).toBeCloseTo(expectedCenter, 0)
	}
	const nameCharacters = words
		.filter(
			word =>
				word.yMin >= 200 &&
				word.yMax <= 212 &&
				word.xMin >= 17 &&
				word.xMax <= 594 &&
				word.text.length === 1
		)
		.sort((left, right) => left.xMin - right.xMin)
	expect(nameCharacters.slice(0, 6).map(word => word.text)).toEqual(["Q", "U", "A", "N", "B", "Y"])
	for (const [index, expectedCenter] of [25, 39.4, 53.8, 68.2, 82.6, 97].entries()) {
		const word = nameCharacters[index]!
		expect(
			(word.xMin + word.xMax) / 2,
			`Withholding Agent's Name character ${index + 1} should be centered in its printed cell`
		).toBeCloseTo(expectedCenter, 0)
	}

	const artifactPath = process.env.BIR_0619_E_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)
})

test("regenerates the live preview when a field changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 0619-E PDF preview"]')
	await expect(preview).toBeVisible()
	const initialSource = await preview.getAttribute("src")

	await dialog
		.getByLabel("Withholding Agent's Name", { exact: true })
		.fill("VALIDATION TEST 0619-E")

	await expect.poll(() => preview.getAttribute("src"), { timeout: 10_000 }).not.toBe(initialSource)
})
