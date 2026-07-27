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
	await page.goto("/accounting/bir-forms/1604-f")
	await page.getByRole("button", { name: "Create BIR Form 1604-F", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1604-F - Annual Information Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a dedicated 1604-F editor with every printable section in PDF order", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Background Information",
		"Part II - Schedule 1 - BIR Form No. 1601-FQ",
		"Part II - Schedule 2 - BIR Form No. 1602Q",
		"Part II - Schedule 3 - BIR Form No. 1603Q",
		"Signatory Information",
		"Part III - Schedule 4 - Final Withholding Tax Payees",
		"Part III - Schedule 5 - Employees Given Fringe Benefits",
		"Part III - Schedule 6 - Other Payees Exempt from Withholding Tax",
	]
	const sections = await dialog.locator("[data-bir-1604-f-section]").allTextContents()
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
		"Number of Sheet/s Attached",
		"Taxpayer Identification Number",
		"RDO Code",
		"Withholding Agent's Name",
		"Registered Address",
		"ZIP Code",
		"Contact Number",
		"Email Address",
		"Tax Relief Details",
		"Schedule 1 - 1st Quarter - Date of Remittance",
		"Schedule 1 - 1st Quarter - TRA / eROR / eAR Number",
		"Schedule 1 - 1st Quarter - Taxes Withheld",
		"Schedule 1 - 1st Quarter - Penalties",
		"Schedule 1 - 1st Quarter - Total Amount Remitted",
		"Schedule 3 - 4th Quarter - Date of Remittance",
		"Schedule 3 - 4th Quarter - TRA / eROR / eAR Number",
		"Schedule 3 - 4th Quarter - Taxes Withheld",
		"Schedule 3 - 4th Quarter - Penalties",
		"Schedule 3 - 4th Quarter - Total Amount Remitted",
		"Individual Signatory Name",
		"Non-Individual Signatory Name",
		"Schedule 4 - Row 1 - Payee Name",
		"Schedule 4 - Row 3 - Amount of Tax Withheld",
		"Schedule 5 - Row 1 - Employee Name",
		"Schedule 5 - Row 3 - Amount of Tax Withheld",
		"Schedule 6 - Row 1 - Payee Name",
		"Schedule 6 - Row 3 - Amount of Income Payment",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
})

test("opens with data in every printable editable control", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const controls = dialog
		.getByTestId("bir-1604-f-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(130)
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
	const formPanel = dialog.getByTestId("bir-1604-f-form-panel")
	const previewPanel = dialog.getByTestId("bir-1604-f-preview-panel")
	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	expect(formBox).toBeTruthy()
	expect(previewBox).toBeTruthy()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1604-f-fields-grid]")
	expect(await grids.count()).toBeGreaterThan(8)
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
		["Private", "Government"],
		["Top Withholding Agent - Yes", "Top Withholding Agent - No"],
		["Tax Relief - Yes", "Tax Relief - No"],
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

test("calculates the three remittance schedules and Part III totals", async ({ page }) => {
	const dialog = await openCreateModal(page)
	for (const schedule of [1, 2, 3]) {
		for (const quarter of ["1st", "2nd", "3rd", "4th"]) {
			const prefix = `Schedule ${schedule} - ${quarter} Quarter`
			await dialog.getByLabel(`${prefix} - Taxes Withheld`).fill(quarter === "1st" ? "10000" : "0")
			await dialog.getByLabel(`${prefix} - Penalties`).fill(quarter === "1st" ? "250" : "0")
		}
		await expect(dialog.getByLabel(`Schedule ${schedule} - Total Taxes Withheld`)).toHaveValue(
			"10,000.00"
		)
		await expect(dialog.getByLabel(`Schedule ${schedule} - Total Penalties`)).toHaveValue("250.00")
		await expect(dialog.getByLabel(`Schedule ${schedule} - Total Amount Remitted`)).toHaveValue(
			"10,250.00"
		)
	}

	await dialog.getByLabel("Schedule 4 - Row 1 - Amount of Income Payment").fill("10000")
	await dialog.getByLabel("Schedule 4 - Row 1 - Tax Rate").fill("10")
	await expect(dialog.getByLabel("Schedule 4 - Row 1 - Amount of Tax Withheld")).toHaveValue(
		"1,000.00"
	)
	await dialog.getByLabel("Schedule 5 - Row 1 - Amount of Fringe Benefit").fill("5000")
	await dialog.getByLabel("Schedule 5 - Row 1 - Tax Rate").fill("35")
	await expect(dialog.getByLabel("Schedule 5 - Row 1 - Amount of Tax Withheld")).toHaveValue(
		"1,750.00"
	)
})

test("downloads a populated two-page PDF using the supplied 1604-F template", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const filePath = await (await downloadPromise).path()
	expect(filePath).toBeTruthy()

	const pdf = await PDFDocument.load(await readFile(filePath!))
	expect(pdf.getPageCount()).toBe(2)
	for (const page of pdf.getPages()) {
		expect(page.getSize()).toEqual({ width: 612, height: 936 })
	}

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of [
		"1604-F",
		"S1-Q1-1604F",
		"S3-Q4-1604F",
		"ALPHA PAYEE ONE",
		"FRINGE EMPLOYEE ONE",
		"EXEMPT PAYEE ONE",
		"JUAN DELA CRUZ",
		"MARIA SANTOS",
		"BIR-ACC-1604F-001",
	]) {
		expect(stdout).toContain(expected)
	}
	for (const expected of ["QUANBYTECHNOLOGIESINC.", "ACCOUNTING@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}

	const { stdout: bboxOutput } = await execFileAsync("pdftotext", ["-bbox-layout", filePath!, "-"])
	const firstQuarterReference = bboxOutput.match(
		/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>S1-Q1-1604F<\/word>/
	)
	expect(firstQuarterReference).toBeTruthy()
	expect(Number(firstQuarterReference![1])).toBeGreaterThanOrEqual(186.74)
	expect(Number(firstQuarterReference![1])).toBeLessThan(287.21)
	expect(Number(firstQuarterReference![2])).toBeGreaterThan(359.93)
	expect(Number(firstQuarterReference![2])).toBeLessThan(384.53)

	const firstSchedule4Payee = [
		...bboxOutput.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>ALPHA<\/word>/g),
	].find(match => Number(match[2]) >= 188.18 && Number(match[2]) < 199.1)
	expect(firstSchedule4Payee).toBeTruthy()
	expect(Number(firstSchedule4Payee![1])).toBeGreaterThanOrEqual(110.78)
	expect(Number(firstSchedule4Payee![1])).toBeLessThan(207.53)

	const artifactPath = process.env.BIR_1604_F_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)
})

test("regenerates the live preview when a field changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 1604-F PDF preview"]')
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 15_000,
	})
	const initialSource = await preview.getAttribute("src")
	await dialog.getByLabel("Withholding Agent's Name").fill("UPDATED 1604-F COMPANY")
	await expect.poll(() => preview.getAttribute("src"), { timeout: 15_000 }).not.toBe(initialSource)
})
