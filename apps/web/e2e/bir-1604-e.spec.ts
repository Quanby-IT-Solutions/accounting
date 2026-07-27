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
	await page.goto("/accounting/bir-forms/1604-e")
	await page.getByRole("button", { name: "Create BIR Form 1604-E", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1604-E - Annual Information Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a dedicated 1604-E editor with every printable section in PDF order", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Background Information",
		"Part II - Schedule 1 - BIR Form No. 1601-EQ",
		"Part II - Schedule 2 - BIR Form No. 1606",
		"Signatory Information",
		"Part III - Schedule 3 - Expanded Withholding Tax Payees",
		"Part III - Schedule 4 - Other Payees Exempt from Withholding Tax",
	]
	const sections = await dialog.locator("[data-bir-1604-e-section]").allTextContents()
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
		"Schedule 1 - 1st Quarter - Date of Remittance",
		"Schedule 1 - 1st Quarter - Drawee Bank / Bank Code / Agency",
		"Schedule 1 - 1st Quarter - TRA / eROR / eAR Number",
		"Schedule 1 - 1st Quarter - Taxes Withheld",
		"Schedule 1 - 1st Quarter - Penalties",
		"Schedule 1 - 1st Quarter - Total Amount Remitted",
		"Schedule 2 - January - Date of Remittance",
		"Schedule 2 - January - Drawee Bank / Bank Code / Agency",
		"Schedule 2 - January - TRA / eROR / eAR Number",
		"Schedule 2 - January - Taxes Withheld",
		"Schedule 2 - January - Penalties",
		"Schedule 2 - January - Total Amount Remitted",
		"Schedule 2 - December - Date of Remittance",
		"Individual Signatory Name",
		"Non-Individual Signatory Name",
		"Schedule 3 - Row 1 - Payee Name",
		"Schedule 3 - Row 3 - Amount of Tax Withheld",
		"Schedule 4 - Row 1 - Payee Name",
		"Schedule 4 - Row 4 - Amount of Income Payment",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
})

test("opens with data in every printable editable control", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const controls = dialog
		.getByTestId("bir-1604-e-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(140)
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
	const formPanel = dialog.getByTestId("bir-1604-e-form-panel")
	const previewPanel = dialog.getByTestId("bir-1604-e-preview-panel")
	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	expect(formBox).toBeTruthy()
	expect(previewBox).toBeTruthy()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1604-e-fields-grid]")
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

test("calculates quarterly, monthly, and expanded withholding totals", async ({ page }) => {
	const dialog = await openCreateModal(page)
	for (const quarter of ["1st", "2nd", "3rd", "4th"]) {
		const prefix = `Schedule 1 - ${quarter} Quarter`
		await dialog.getByLabel(`${prefix} - Taxes Withheld`).fill(quarter === "1st" ? "10000" : "0")
		await dialog.getByLabel(`${prefix} - Penalties`).fill(quarter === "1st" ? "250" : "0")
	}
	await expect(dialog.getByLabel("Schedule 1 - Total Taxes Withheld")).toHaveValue("10,000.00")
	await expect(dialog.getByLabel("Schedule 1 - Total Penalties")).toHaveValue("250.00")
	await expect(dialog.getByLabel("Schedule 1 - Total Amount Remitted")).toHaveValue("10,250.00")

	for (const month of [
		"January",
		"February",
		"March",
		"April",
		"May",
		"June",
		"July",
		"August",
		"September",
		"October",
		"November",
		"December",
	]) {
		const prefix = `Schedule 2 - ${month}`
		await dialog.getByLabel(`${prefix} - Taxes Withheld`).fill(month === "January" ? "5000" : "0")
		await dialog.getByLabel(`${prefix} - Penalties`).fill(month === "January" ? "125" : "0")
	}
	await expect(dialog.getByLabel("Schedule 2 - Total Taxes Withheld")).toHaveValue("5,000.00")
	await expect(dialog.getByLabel("Schedule 2 - Total Penalties")).toHaveValue("125.00")
	await expect(dialog.getByLabel("Schedule 2 - Total Amount Remitted")).toHaveValue("5,125.00")

	await dialog.getByLabel("Schedule 3 - Row 1 - Amount of Income Payment").fill("10000")
	await dialog.getByLabel("Schedule 3 - Row 1 - Tax Rate").fill("10")
	await expect(dialog.getByLabel("Schedule 3 - Row 1 - Amount of Tax Withheld")).toHaveValue(
		"1,000.00"
	)
})

test("downloads a populated two-page PDF using the supplied 1604-E template", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const filePath = await (await downloadPromise).path()
	expect(filePath).toBeTruthy()

	const pdf = await PDFDocument.load(await readFile(filePath!))
	expect(pdf.getPageCount()).toBe(2)
	for (const pdfPage of pdf.getPages()) {
		expect(pdfPage.getSize()).toEqual({ width: 612, height: 936 })
	}

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of [
		"1604-E",
		"S1-Q1-1604E",
		"S2-DEC-1604E",
		"EXPANDED PAYEE ONE",
		"EXEMPT PAYEE ONE",
		"JUAN DELA CRUZ",
		"MARIA SANTOS",
		"BIR-ACC-1604E-001",
	]) {
		expect(stdout).toContain(expected)
	}
	for (const expected of ["QUANBYTECHNOLOGIESINC.", "ACCOUNTING@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}

	const { stdout: bboxOutput } = await execFileAsync("pdftotext", ["-bbox-layout", filePath!, "-"])
	const firstQuarterReference = bboxOutput.match(
		/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>S1-Q1-1604E<\/word>/
	)
	expect(firstQuarterReference).toBeTruthy()

	const firstSchedule3Payee = [
		...bboxOutput.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>EXPANDED<\/word>/g),
	].find(match => Number(match[2]) > 220 && Number(match[2]) < 235)
	expect(firstSchedule3Payee).toBeTruthy()

	const artifactPath = process.env.BIR_1604_E_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)
})

test("regenerates the live preview when a field changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 1604-E PDF preview"]')
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 15_000,
	})
	const initialSource = await preview.getAttribute("src")
	await dialog.getByLabel("Withholding Agent's Name").fill("UPDATED 1604-E COMPANY")
	await expect.poll(() => preview.getAttribute("src"), { timeout: 15_000 }).not.toBe(initialSource)
})
