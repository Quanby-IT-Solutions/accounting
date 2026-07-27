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
	await page.goto("/accounting/bir-forms/1604-c")
	await page.getByRole("button", { name: "Create BIR Form 1604-C", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1604-C - Annual Information Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a dedicated 1604-C editor with every printable field in PDF order", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Background Information",
		"Year-end Adjustment Information",
		"Part II - Summary of Remittances per BIR Form No. 1601-C",
		"Continuation of Part II",
		"Signatory Information",
	]
	const sections = await dialog.locator("[data-bir-1604-c-section]").allTextContents()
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
		"Date of Refund",
		"Total Amount of Over-remittance",
		"Month of First Crediting of Over-remittance",
		"January - Date of Remittance",
		"January - Drawee Bank / Bank Code / Agency",
		"January - TRA / eROR / eAR Number",
		"January - Taxes Withheld",
		"December - Date of Remittance",
		"December - Drawee Bank / Bank Code / Agency",
		"December - TRA / eROR / eAR Number",
		"December - Taxes Withheld",
		"Total Taxes Withheld",
		"January - Adjustment",
		"January - Penalties",
		"January - Total Amount Remitted",
		"December - Adjustment",
		"December - Penalties",
		"December - Total Amount Remitted",
		"Total Adjustment",
		"Total Penalties",
		"Total Amount Remitted",
		"Individual Signatory Name",
		"Individual Title / Designation",
		"Individual TIN",
		"Non-Individual Signatory Name",
		"Non-Individual Title / Designation",
		"Non-Individual TIN",
		"Tax Agent Accreditation No. / Attorney's Roll No.",
		"Accreditation Date of Issue",
		"Accreditation Date of Expiry",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}

	for (const label of [
		"Amended Return - Yes",
		"Amended Return - No",
		"Private",
		"Government",
		"Top Withholding Agent - Yes",
		"Top Withholding Agent - No",
		"Released Refunds - Yes",
		"Released Refunds - No",
	]) {
		await expect(dialog.getByRole("checkbox", { name: label, exact: true })).toBeVisible()
	}
})

test("opens with test data in every printable text, date, month, and amount control", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	const controls = dialog
		.getByTestId("bir-1604-c-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(90)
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
	const formPanel = dialog.getByTestId("bir-1604-c-form-panel")
	const previewPanel = dialog.getByTestId("bir-1604-c-preview-panel")
	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	expect(formBox).toBeTruthy()
	expect(previewBox).toBeTruthy()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1604-c-fields-grid]")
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
		["Private", "Government"],
		["Top Withholding Agent - Yes", "Top Withholding Agent - No"],
		["Released Refunds - Yes", "Released Refunds - No"],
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

test("calculates annual taxes, adjustments, penalties, and remittance totals", async ({ page }) => {
	const dialog = await openCreateModal(page)
	for (let month = 0; month < 12; month += 1) {
		const monthName = [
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
		][month]!
		await dialog.getByLabel(`${monthName} - Taxes Withheld`).fill(month === 0 ? "10000" : "0")
		await dialog.getByLabel(`${monthName} - Adjustment`).fill(month === 0 ? "500" : "0")
		await dialog.getByLabel(`${monthName} - Penalties`).fill(month === 0 ? "250" : "0")
	}

	await expect(dialog.getByLabel("Total Taxes Withheld")).toHaveValue("10,000.00")
	await expect(dialog.getByLabel("January - Total Amount Remitted")).toHaveValue("10,750.00")
	await expect(dialog.getByLabel("Total Adjustment")).toHaveValue("500.00")
	await expect(dialog.getByLabel("Total Penalties")).toHaveValue("250.00")
	await expect(dialog.getByLabel("Total Amount Remitted", { exact: true })).toHaveValue("10,750.00")
})

test("downloads a populated one-page PDF using the supplied 1604-C template", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const filePath = await (await downloadPromise).path()
	expect(filePath).toBeTruthy()

	const pdf = await PDFDocument.load(await readFile(filePath!))
	expect(pdf.getPageCount()).toBe(1)
	expect(pdf.getPage(0).getSize()).toEqual({ width: 612, height: 936 })

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of [
		"1604-C",
		"JAN-TRA-1604C",
		"DEC-TRA-1604C",
		"186,000.00",
		"7,800.00",
		"3,900.00",
		"197,700.00",
		"JUAN DELA CRUZ",
		"MARIA SANTOS",
		"BIR-ACC-1604C-001",
	]) {
		expect(stdout).toContain(expected)
	}
	for (const expected of ["QUANBYTECHNOLOGIESINC.", "ACCOUNTING@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}

	const { stdout: bboxOutput } = await execFileAsync("pdftotext", ["-bbox-layout", filePath!, "-"])
	const refundDateDigits = [
		...bboxOutput.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>(\d)<\/word>/g),
	].filter(match => {
		const x = Number(match[1])
		const y = Number(match[2])
		return x >= 476 && x <= 592 && y >= 315 && y <= 325
	})
	expect(refundDateDigits).toHaveLength(8)

	const artifactPath = process.env.BIR_1604_C_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)
})

test("regenerates the live preview when a field changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 1604-C PDF preview"]')
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 15_000,
	})
	const initialSource = await preview.getAttribute("src")
	await dialog.getByLabel("Withholding Agent's Name").fill("UPDATED 1604-C COMPANY")
	await expect.poll(() => preview.getAttribute("src"), { timeout: 15_000 }).not.toBe(initialSource)
})
