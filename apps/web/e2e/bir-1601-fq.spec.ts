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
	return openSampleBirForm(page, "1601-fq")
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a dedicated 1601-FQ editor with every printable field in PDF order", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Background Information",
		"Part II - Computation of Tax",
		"Signatory Information",
		"Part III - Details of Payment",
		"Part IV - Schedule 1",
	]
	const sections = await dialog.locator("[data-bir-1601-fq-section]").allTextContents()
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
		"For the Year",
		"No. of Sheet/s Attached",
		"Taxpayer Identification Number",
		"RDO Code",
		"Withholding Agent's Name",
		"Registered Address",
		"ZIP Code",
		"Contact Number",
		"Email Address",
		"Tax Relief Specification",
		"Regular Row 1 - ATC",
		"Regular Row 1 - Tax Base",
		"Regular Row 1 - Tax Rate",
		"Regular Row 1 - Tax Withheld",
		"Regular Row 6 - ATC",
		"Taxes Withheld at Regular Rates",
		"Taxes Withheld at Tax Treaty Rates",
		"Total Taxes Withheld for the Quarter",
		"First Month Remittance",
		"Second Month Remittance",
		"Previously Filed Return Remittance",
		"Total Remittances Made",
		"Tax Still Due / Over-remittance",
		"Surcharge",
		"Interest",
		"Compromise",
		"Total Penalties",
		"Total Amount Still Due / Over-remittance",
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
		"Schedule Row 1 - Treaty Code / Country",
		"Schedule Row 1 - ATC",
		"Schedule Row 1 - Nature of Income Payment",
		"Schedule Row 1 - Amount of Income Payment",
		"Schedule Row 1 - Tax Rate",
		"Schedule Row 1 - Amount of Tax Withheld",
		"Schedule Row 5 - Treaty Code / Country",
		"Total Tax Treaty Withholding",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
	for (const label of [
		"1st Quarter",
		"2nd Quarter",
		"3rd Quarter",
		"4th Quarter",
		"Amended Return - Yes",
		"Amended Return - No",
		"Any Taxes Withheld - Yes",
		"Any Taxes Withheld - No",
		"Private",
		"Government",
		"Tax Treaty Payees - Yes",
		"Tax Treaty Payees - No",
	]) {
		await expect(dialog.getByRole("checkbox", { name: label, exact: true })).toBeVisible()
	}
})

test("restores saved test data in every printable text, date, and amount control", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	const formPanel = dialog.getByTestId("bir-1601-fq-form-panel")
	const controls = formPanel.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(70)
	for (let index = 0; index < (await controls.count()); index += 1) {
		const control = controls.nth(index)
		expect(await control.inputValue(), `control ${index + 1} should be prefilled`).not.toBe("")
	}
})

test("uses a 40 percent form panel and no more than two field columns", async ({ page }) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openCreateModal(page)
	const formPanel = dialog.getByTestId("bir-1601-fq-form-panel")
	const previewPanel = dialog.getByTestId("bir-1601-fq-preview-panel")

	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	expect(formBox).toBeTruthy()
	expect(previewBox).toBeTruthy()

	const formShare = formBox!.width / (formBox!.width + previewBox!.width)
	expect(formShare).toBeGreaterThan(0.38)
	expect(formShare).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1601-fq-fields-grid]")
	expect(await grids.count()).toBeGreaterThan(5)
	for (let index = 0; index < (await grids.count()); index += 1) {
		const columns = await grids
			.nth(index)
			.evaluate(element =>
				window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
			)
		expect(columns.length, `field grid ${index + 1}`).toBeLessThanOrEqual(2)
	}

	const screenshotPath = process.env.BIR_1601_FQ_SCREENSHOT_PATH
	if (screenshotPath) {
		await page.waitForTimeout(4_000)
		await page.screenshot({ path: screenshotPath })
	}
})

test("keeps quarter, yes/no, category, and tax-treaty choices mutually exclusive", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)

	const firstQuarter = dialog.getByRole("checkbox", { name: "1st Quarter", exact: true })
	const fourthQuarter = dialog.getByRole("checkbox", { name: "4th Quarter", exact: true })
	if (!(await fourthQuarter.isChecked())) await fourthQuarter.click()
	await expect(fourthQuarter).toBeChecked()
	await expect(firstQuarter).not.toBeChecked()
	await firstQuarter.click()
	await expect(firstQuarter).toBeChecked()
	await expect(fourthQuarter).not.toBeChecked()

	const amendedYes = dialog.getByRole("checkbox", { name: "Amended Return - Yes", exact: true })
	const amendedNo = dialog.getByRole("checkbox", { name: "Amended Return - No", exact: true })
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

	const treatyYes = dialog.getByRole("checkbox", { name: "Tax Treaty Payees - Yes" })
	const treatyNo = dialog.getByRole("checkbox", { name: "Tax Treaty Payees - No" })
	if (!(await treatyYes.isChecked())) await treatyYes.click()
	await expect(treatyYes).toBeChecked()
	await expect(treatyNo).not.toBeChecked()
	await treatyNo.click()
	await expect(treatyNo).toBeChecked()
	await expect(treatyYes).not.toBeChecked()
})

test("calculates regular, treaty, remittance, penalty, and amount-due totals", async ({ page }) => {
	const dialog = await openCreateModal(page)

	await dialog.getByLabel("Regular Row 1 - Tax Withheld", { exact: true }).fill("10000")
	for (let row = 2; row <= 6; row += 1) {
		await dialog.getByLabel(`Regular Row ${row} - Tax Withheld`, { exact: true }).fill("0")
	}
	await dialog.getByLabel("Schedule Row 1 - Amount of Income Payment").fill("20000")
	await dialog.getByLabel("Schedule Row 1 - Tax Rate").fill("10")
	for (let row = 2; row <= 5; row += 1) {
		await dialog.getByLabel(`Schedule Row ${row} - Amount of Income Payment`).fill("0")
	}
	await dialog.getByLabel("First Month Remittance", { exact: true }).fill("5000")
	await dialog.getByLabel("Second Month Remittance", { exact: true }).fill("2000")
	await dialog.getByLabel("Previously Filed Return Remittance", { exact: true }).fill("1000")
	await dialog.getByLabel("Surcharge", { exact: true }).fill("250")
	await dialog.getByLabel("Interest", { exact: true }).fill("125")
	await dialog.getByLabel("Compromise", { exact: true }).fill("75")

	await expect(dialog.getByLabel("Taxes Withheld at Regular Rates")).toHaveValue("10,000.00")
	await expect(dialog.getByLabel("Taxes Withheld at Tax Treaty Rates")).toHaveValue("2,000.00")
	await expect(dialog.getByLabel("Total Taxes Withheld for the Quarter")).toHaveValue("12,000.00")
	await expect(dialog.getByLabel("Total Remittances Made")).toHaveValue("8,000.00")
	await expect(dialog.getByLabel("Tax Still Due / Over-remittance")).toHaveValue("4,000.00")
	await expect(dialog.getByLabel("Total Penalties", { exact: true })).toHaveValue("450.00")
	await expect(
		dialog.getByLabel("Total Amount Still Due / Over-remittance", { exact: true })
	).toHaveValue("4,450.00")
	await expect(dialog.getByLabel("Schedule Row 1 - Amount of Tax Withheld")).toHaveValue("2,000.00")
})

test("downloads a populated two-page PDF using the supplied 1601-FQ template", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const download = await downloadPromise
	const filePath = await download.path()
	expect(filePath).toBeTruthy()

	const bytes = await PDFDocument.load(await readFile(filePath!))
	expect(bytes.getPageCount()).toBe(2)
	expect(bytes.getPage(0).getSize()).toEqual({ width: 612, height: 936 })
	expect(bytes.getPage(1).getSize()).toEqual({ width: 612, height: 936 })

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of [
		"1601-FQ",
		"WMF10",
		"WC212",
		"US / UNITED",
		"STATES",
		"INTEREST INCOME",
		"JUAN DELA CRUZ",
		"MARIA SANTOS",
		"TEST BANK",
		"CHK1601FQ",
		"TDM1601FQ",
		"TXN1601FQ",
	]) {
		expect(stdout).toContain(expected)
	}
	for (const expected of ["QUANBYTECHNOLOGIESINC.", "ACCOUNTING@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}
	const { stdout: bboxOutput } = await execFileAsync("pdftotext", ["-bbox", filePath!, "-"])
	const amountDigits = [
		...bboxOutput.matchAll(
			/<word xMin="([^"]+)" yMin="([^"]+)" xMax="[^"]+" yMax="([^"]+)">(\d)<\/word>/g
		),
	].filter(match => {
		const x = Number(match[1])
		const yMin = Number(match[2])
		const yMax = Number(match[3])
		return x >= 391 && x <= 594 && yMin >= 315 && yMax <= 682
	})
	expect(amountDigits.length).toBeGreaterThan(40)

	const artifactPath = process.env.BIR_1601_FQ_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)
})

test("regenerates the live preview when a field changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 1601-FQ PDF preview"]')
	await expect(preview).toBeVisible()
	const initialSource = await preview.getAttribute("src")

	await dialog
		.getByLabel("Withholding Agent's Name", { exact: true })
		.fill("VALIDATION TEST 1601-FQ")

	await expect.poll(() => preview.getAttribute("src"), { timeout: 10_000 }).not.toBe(initialSource)
})
