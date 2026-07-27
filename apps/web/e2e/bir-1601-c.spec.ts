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
	await page.goto("/accounting/bir-forms/1601-c")
	await page.getByRole("button", { name: "Create BIR Form 1601-C", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1601-C - Monthly Remittance Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a dedicated 1601-C editor with every printable field in PDF order", async ({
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
		"Part IV - Schedule I",
	]
	const sections = await dialog.locator("[data-bir-1601-c-section]").allTextContents()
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
		"For the Month",
		"Tax Type Code",
		"No. of Sheet/s Attached",
		"Taxpayer Identification Number",
		"RDO Code",
		"Withholding Agent's Name",
		"Registered Address",
		"ZIP Code",
		"Contact Number",
		"Email Address",
		"Tax Relief Specification",
		"Total Amount of Compensation",
		"Statutory Minimum Wage for MWEs",
		"Holiday, Overtime, Night Shift Differential and Hazard Pay",
		"13th Month Pay and Other Benefits",
		"De Minimis Benefits",
		"Mandatory Contributions and Union Dues",
		"Other Non-Taxable Compensation - Specification",
		"Other Non-Taxable Compensation - Amount",
		"Total Non-Taxable Compensation",
		"Total Taxable Compensation",
		"Taxable Compensation Not Subject to Withholding Tax",
		"Net Taxable Compensation",
		"Total Taxes Withheld",
		"Adjustment from Previous Months",
		"Taxes Withheld for Remittance",
		"Previously Filed Return Remittance",
		"Other Remittances - Specification",
		"Other Remittances - Amount",
		"Total Tax Remittances Made",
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
		"Schedule Row 1 - Previous Month",
		"Schedule Row 1 - Date Paid",
		"Schedule Row 1 - Drawee Bank / Bank Code / Agency",
		"Schedule Row 1 - Number",
		"Schedule Row 1 - Tax Paid",
		"Schedule Row 1 - Tax Due",
		"Schedule Row 1 - Adjustment",
		"Schedule Row 3 - Previous Month",
		"Total Adjustment",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
	for (const label of [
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

test("opens with test data in every printable text, date, month, and amount control", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	const formPanel = dialog.getByTestId("bir-1601-c-form-panel")
	const controls = formPanel.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(65)
	for (let index = 0; index < (await controls.count()); index += 1) {
		const control = controls.nth(index)
		expect(await control.inputValue(), `control ${index + 1} should be prefilled`).not.toBe("")
	}
})

test("uses a 40 percent form panel and no more than two field columns", async ({ page }) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openCreateModal(page)
	const formPanel = dialog.getByTestId("bir-1601-c-form-panel")
	const previewPanel = dialog.getByTestId("bir-1601-c-preview-panel")

	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	expect(formBox).toBeTruthy()
	expect(previewBox).toBeTruthy()
	const formShare = formBox!.width / (formBox!.width + previewBox!.width)
	expect(formShare).toBeGreaterThan(0.38)
	expect(formShare).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1601-c-fields-grid]")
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

test("keeps all printed yes/no and category choices mutually exclusive", async ({ page }) => {
	const dialog = await openCreateModal(page)
	for (const [selected, alternative] of [
		["Amended Return - No", "Amended Return - Yes"],
		["Any Taxes Withheld - Yes", "Any Taxes Withheld - No"],
		["Private", "Government"],
		["Tax Treaty Payees - Yes", "Tax Treaty Payees - No"],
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

test("calculates compensation, schedule, remittance, penalty, and amount-due totals", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await dialog.getByLabel("Total Amount of Compensation").fill("100000")
	for (const [label, value] of [
		["Statutory Minimum Wage for MWEs", "10000"],
		["Holiday, Overtime, Night Shift Differential and Hazard Pay", "5000"],
		["13th Month Pay and Other Benefits", "4000"],
		["De Minimis Benefits", "3000"],
		["Mandatory Contributions and Union Dues", "2000"],
		["Other Non-Taxable Compensation - Amount", "1000"],
		["Taxable Compensation Not Subject to Withholding Tax", "5000"],
		["Total Taxes Withheld", "12000"],
		["Previously Filed Return Remittance", "1000"],
		["Other Remittances - Amount", "500"],
		["Surcharge", "250"],
		["Interest", "125"],
		["Compromise", "75"],
	] as const) {
		await dialog.getByLabel(label, { exact: true }).fill(value)
	}
	await dialog.getByLabel("Schedule Row 1 - Tax Paid").fill("8000")
	await dialog.getByLabel("Schedule Row 1 - Tax Due").fill("8500")
	for (const row of [2, 3]) {
		await dialog.getByLabel(`Schedule Row ${row} - Tax Paid`).fill("0")
		await dialog.getByLabel(`Schedule Row ${row} - Tax Due`).fill("0")
	}

	await expect(dialog.getByLabel("Total Non-Taxable Compensation")).toHaveValue("25,000.00")
	await expect(dialog.getByLabel("Total Taxable Compensation")).toHaveValue("75,000.00")
	await expect(dialog.getByLabel("Net Taxable Compensation")).toHaveValue("70,000.00")
	await expect(dialog.getByLabel("Adjustment from Previous Months")).toHaveValue("500.00")
	await expect(dialog.getByLabel("Taxes Withheld for Remittance")).toHaveValue("12,500.00")
	await expect(dialog.getByLabel("Total Tax Remittances Made")).toHaveValue("1,500.00")
	await expect(dialog.getByLabel("Tax Still Due / Over-remittance")).toHaveValue("11,000.00")
	await expect(dialog.getByLabel("Total Penalties", { exact: true })).toHaveValue("450.00")
	await expect(
		dialog.getByLabel("Total Amount Still Due / Over-remittance", { exact: true })
	).toHaveValue("11,450.00")
	await expect(dialog.getByLabel("Schedule Row 1 - Adjustment")).toHaveValue("500.00")
	await expect(dialog.getByLabel("Total Adjustment")).toHaveValue("500.00")
})

test("downloads a populated two-page PDF using the supplied 1601-C template", async ({ page }) => {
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
		"1601-C",
		"PAYROLL",
		"RELIEF PROGRAM",
		"OTHER NON-TAXABLE BENEFIT",
		"TEST BANK",
		"CHK1601C",
		"TDM1601C",
		"TXN1601C",
		"ADJ1601C01",
	]) {
		expect(stdout).toContain(expected)
	}
	for (const expected of ["QUANBYTECHNOLOGIESINC.", "ACCOUNTING@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}
	const { stdout: bboxOutput } = await execFileAsync("pdftotext", ["-bbox", filePath!, "-"])
	const positionedWords = [
		...bboxOutput.matchAll(
			/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]+)<\/word>/g
		),
	].map(match => ({
		xMin: Number(match[1]),
		yMin: Number(match[2]),
		xMax: Number(match[3]),
		yMax: Number(match[4]),
		text: match[5],
	}))
	for (const [digit, expectedCenter] of [
		["0", (447.31 + 461.25) / 2],
		["2", (461.26 + 475.3) / 2],
	] as const) {
		const sheetDigit = positionedWords.find(
			word =>
				word.text === digit &&
				word.yMin > 117 &&
				word.yMax < 128 &&
				Math.abs((word.xMin + word.xMax) / 2 - expectedCenter) < 0.2
		)
		expect(sheetDigit, `sheet-count digit ${digit} should be centered in item 4`).toBeTruthy()
	}

	const overlaidAtc = positionedWords.find(
		word => word.text === "WW010" && word.yMin > 117 && word.yMax < 128
	)
	expect(overlaidAtc, "the editable ATC should be drawn once inside item 5").toBeTruthy()
	expect(overlaidAtc!.xMin).toBeGreaterThanOrEqual(538)
	expect(overlaidAtc!.xMax).toBeLessThanOrEqual(581)

	const amountDigits = [
		...bboxOutput.matchAll(
			/<word xMin="([^"]+)" yMin="([^"]+)" xMax="[^"]+" yMax="([^"]+)">(\d)<\/word>/g
		),
	].filter(match => {
		const x = Number(match[1])
		const yMin = Number(match[2])
		const yMax = Number(match[3])
		return x >= 391 && x <= 594 && yMin >= 295 && yMax <= 672
	})
	expect(amountDigits.length).toBeGreaterThan(50)
	expect(compactText).toContain("WW010")

	const artifactPath = process.env.BIR_1601_C_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)
})

test("regenerates the live preview when a field changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 1601-C PDF preview"]')
	await expect(preview).toBeVisible()
	const initialSource = await preview.getAttribute("src")
	await dialog.getByLabel("Withholding Agent's Name").fill("VALIDATION TEST 1601-C")
	await expect.poll(() => preview.getAttribute("src"), { timeout: 10_000 }).not.toBe(initialSource)
})
