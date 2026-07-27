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
	await page.goto("/accounting/bir-forms/1601-eq")
	await page.getByRole("button", { name: "Create BIR Form 1601-EQ", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1601-EQ - Quarterly Remittance Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a dedicated 1601-EQ editor with every printable field in PDF order", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Background Information",
		"Part II - Computation of Tax",
		"Over-remittance Disposition",
		"Signatory Information",
		"Part III - Details of Payment",
	]
	const sections = await dialog.locator("[data-bir-1601-eq-section]").allTextContents()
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
		"Withholding Row 1 - ATC",
		"Withholding Row 1 - Tax Base",
		"Withholding Row 1 - Tax Rate",
		"Withholding Row 1 - Tax Withheld",
		"Withholding Row 6 - ATC",
		"Withholding Row 6 - Tax Base",
		"Withholding Row 6 - Tax Rate",
		"Withholding Row 6 - Tax Withheld",
		"Total Taxes Withheld for the Quarter",
		"First Month Remittance",
		"Second Month Remittance",
		"Previously Filed Return Remittance",
		"Previous Quarter Over-remittance",
		"Other Payments Made",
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
		"To be refunded",
		"To be issued Tax Credit Certificate",
		"Carry over to next quarter",
	]) {
		await expect(dialog.getByRole("checkbox", { name: label, exact: true })).toBeVisible()
	}
})

test("opens with test data in every printable text, date, and amount control", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const controls = dialog
		.getByTestId("bir-1601-eq-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(65)
	for (let index = 0; index < (await controls.count()); index += 1) {
		expect(
			await controls.nth(index).inputValue(),
			`control ${index + 1} should be prefilled`
		).not.toBe("")
	}
})

test("uses a 40 percent form panel and no more than two field columns", async ({ page }) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openCreateModal(page)
	const formPanel = dialog.getByTestId("bir-1601-eq-form-panel")
	const previewPanel = dialog.getByTestId("bir-1601-eq-preview-panel")
	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	expect(formBox).toBeTruthy()
	expect(previewBox).toBeTruthy()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1601-eq-fields-grid]")
	expect(await grids.count()).toBeGreaterThan(5)
	for (let index = 0; index < (await grids.count()); index += 1) {
		const columns = await grids
			.nth(index)
			.evaluate(element =>
				window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
			)
		expect(columns.length, `field grid ${index + 1}`).toBeLessThanOrEqual(2)
	}
})

test("keeps quarter, yes/no, category, and over-remittance choices mutually exclusive", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	for (const [selected, alternative] of [
		["4th Quarter", "1st Quarter"],
		["Amended Return - No", "Amended Return - Yes"],
		["Any Taxes Withheld - Yes", "Any Taxes Withheld - No"],
		["Private", "Government"],
		["Carry over to next quarter", "To be refunded"],
	] as const) {
		const selectedControl = dialog.getByRole("checkbox", { name: selected, exact: true })
		const alternativeControl = dialog.getByRole("checkbox", {
			name: alternative,
			exact: true,
		})
		await expect(selectedControl).toBeChecked()
		await alternativeControl.click()
		await expect(alternativeControl).toBeChecked()
		await expect(selectedControl).not.toBeChecked()
	}
})

test("calculates withholding, remittance, penalty, and amount-due totals", async ({ page }) => {
	const dialog = await openCreateModal(page)
	await dialog.getByLabel("Withholding Row 1 - Tax Withheld").fill("10000")
	for (let row = 2; row <= 6; row += 1) {
		await dialog.getByLabel(`Withholding Row ${row} - Tax Withheld`).fill("0")
	}
	for (const [label, value] of [
		["First Month Remittance", "5000"],
		["Second Month Remittance", "2000"],
		["Previously Filed Return Remittance", "1000"],
		["Previous Quarter Over-remittance", "500"],
		["Other Payments Made", "250"],
		["Surcharge", "250"],
		["Interest", "125"],
		["Compromise", "75"],
	] as const) {
		await dialog.getByLabel(label, { exact: true }).fill(value)
	}

	await expect(dialog.getByLabel("Total Taxes Withheld for the Quarter")).toHaveValue("10,000.00")
	await expect(dialog.getByLabel("Total Remittances Made")).toHaveValue("8,750.00")
	await expect(dialog.getByLabel("Tax Still Due / Over-remittance")).toHaveValue("1,250.00")
	await expect(dialog.getByLabel("Total Penalties")).toHaveValue("450.00")
	await expect(dialog.getByLabel("Total Amount Still Due / Over-remittance")).toHaveValue(
		"1,700.00"
	)
})

test("downloads a populated two-page PDF using the supplied 1601-EQ template", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const filePath = await (await downloadPromise).path()
	expect(filePath).toBeTruthy()

	const pdf = await PDFDocument.load(await readFile(filePath!))
	expect(pdf.getPageCount()).toBe(2)
	expect(pdf.getPage(0).getSize()).toEqual({ width: 612, height: 936 })
	expect(pdf.getPage(1).getSize()).toEqual({ width: 612, height: 936 })

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of [
		"1601-EQ",
		"WI010",
		"WC160",
		"JUAN DELA CRUZ",
		"MARIA SANTOS",
		"TEST BANK",
		"CHK1601EQ",
		"TDM1601EQ",
		"TXN1601EQ",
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
		return x >= 391 && x <= 594 && yMin >= 300 && yMax <= 680
	})
	expect(amountDigits.length).toBeGreaterThan(40)

	const artifactPath = process.env.BIR_1601_EQ_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)
})

test("regenerates the live preview when a field changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 1601-EQ PDF preview"]')
	await expect(preview).toBeVisible()
	const initialSource = await preview.getAttribute("src")
	await dialog.getByLabel("Withholding Agent's Name").fill("VALIDATION TEST 1601-EQ")
	await expect.poll(() => preview.getAttribute("src"), { timeout: 10_000 }).not.toBe(initialSource)
})
