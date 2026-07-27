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
	await page.goto("/accounting/bir-forms/1700")
	await page.getByRole("button", { name: "Create BIR Form 1700", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1700 - Annual Income Tax Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a dedicated BIR 1700 editor with every printed section in PDF order", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Background Information on Taxpayer / Filer",
		"Part II - Background Information on Spouse",
		"Part III - Total Tax Payable",
		"Signatory and Attachments",
		"Part IV - Details of Payment",
		"Part V.A - Subject to Graduated Rates",
		"Part V.B - Subject to 25% Flat Rate for NRANETB",
		"Part V.C - Tax Credits / Payments",
		"Part VI - Schedule 1 - Gross Compensation Income and Tax Withheld",
	]
	const sections = await dialog.locator("[data-bir-1700-section]").allTextContents()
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
		"Alphanumeric Tax Code",
		"Taxpayer Identification Number",
		"Taxpayer RDO Code",
		"Taxpayer's Name",
		"Registered Address",
		"ZIP Code",
		"Date of Birth",
		"Taxpayer Email Address",
		"Taxpayer Citizenship",
		"Taxpayer Foreign Tax Number",
		"Taxpayer Contact Number",
		"Spouse TIN",
		"Spouse RDO Code",
		"Spouse's Name",
		"Spouse Foreign Tax Number",
		"Taxpayer - Second Installment",
		"Spouse - Compromise",
		"Printed Name of Taxpayer / Authorized Representative",
		"Number of Attachments",
		"Cash / Bank Debit Memo - Drawee Bank / Agency",
		"Check - Number",
		"Tax Debit Memo - Amount",
		"Others - Particulars",
		"Other Taxable Non-Business Income Description",
		"Taxpayer - Non-Taxable / Exempt Compensation at Regular Rates",
		"Spouse - Other Taxable Income at 25% Flat Rate",
		"Other Tax Credits / Payments Description",
		"Employer 1 - Name of Employer",
		"Employer 1 - Employer TIN",
		"Employer 1 - Compensation Subject to Regular Rates",
		"Employer 1 - Compensation Subject to 25% Flat Rate",
		"Employer 1 - Tax Withheld",
		"Employer 4 - Name of Employer",
		"Schedule 1 - Taxpayer Total Tax Withheld",
		"Schedule 1 - Spouse Total Tax Withheld",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
})

test("opens with data in every printable editable control", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const controls = dialog
		.getByTestId("bir-1700-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(75)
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
	const formPanel = dialog.getByTestId("bir-1700-form-panel")
	const previewPanel = dialog.getByTestId("bir-1700-preview-panel")
	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	expect(formBox).toBeTruthy()
	expect(previewBox).toBeTruthy()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1700-fields-grid]")
	expect(await grids.count()).toBeGreaterThan(10)
	for (let index = 0; index < (await grids.count()); index += 1) {
		const columns = await grids
			.nth(index)
			.evaluate(element =>
				window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
			)
		expect(columns.length, `field grid ${index + 1}`).toBeLessThanOrEqual(2)
	}
})

test("keeps every printed exclusive choice mutually exclusive", async ({ page }) => {
	const dialog = await openCreateModal(page)
	for (const [selected, alternative] of [
		["Amended Return - No", "Amended Return - Yes"],
		["Taxpayer Type - Employee", "Taxpayer Type - NRANETB"],
		["Taxpayer Foreign Tax Credits - No", "Taxpayer Foreign Tax Credits - Yes"],
		["Civil Status - Married", "Civil Status - Single"],
		["Spouse Has Income - Yes", "Spouse Has Income - No"],
		["Filing Status - Joint", "Filing Status - Separate"],
		["Spouse Type - Employee", "Spouse Type - NRANETB"],
		["Spouse Foreign Tax Credits - No", "Spouse Foreign Tax Credits - Yes"],
		["Employer 1 - Taxpayer", "Employer 1 - Spouse"],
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

test("calculates the employer schedule, graduated tax, credits, and aggregate payable", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)

	for (const row of [1, 2, 3, 4]) {
		await dialog
			.getByLabel(`Employer ${row} - Compensation Subject to Regular Rates`)
			.fill(row === 1 ? "600000" : "0")
		await dialog.getByLabel(`Employer ${row} - Compensation Subject to 25% Flat Rate`).fill("0")
		await dialog.getByLabel(`Employer ${row} - Tax Withheld`).fill(row === 1 ? "70000" : "0")
		if (row > 1) {
			const taxpayer = dialog.getByRole("checkbox", {
				name: `Employer ${row} - Taxpayer`,
				exact: true,
			})
			if (!(await taxpayer.isChecked())) await taxpayer.click()
		}
	}
	await expect(
		dialog.getByLabel("Schedule 1 - Taxpayer Gross Compensation at Regular Rates")
	).toHaveValue("600,000")
	await expect(dialog.getByLabel("Schedule 1 - Taxpayer Total Tax Withheld")).toHaveValue("70,000")

	await dialog
		.getByLabel("Taxpayer - Non-Taxable / Exempt Compensation at Regular Rates")
		.fill("100000")
	await dialog.getByLabel("Taxpayer - Other Taxable Income at Regular Rates").fill("50000")
	await expect(dialog.getByLabel("Taxpayer - Total Taxable Income at Regular Rates")).toHaveValue(
		"550,000"
	)
	await expect(dialog.getByLabel("Taxpayer - Tax Due at Regular Rates")).toHaveValue("52,500")

	await dialog.getByLabel("Taxpayer - Tax Paid in Previously Filed Return").fill("5000")
	await dialog.getByLabel("Taxpayer - Foreign Tax Credits").fill("2500")
	await dialog.getByLabel("Taxpayer - Other Tax Credits / Payments").fill("2500")
	await expect(dialog.getByLabel("Taxpayer - Total Tax Credits / Payments")).toHaveValue("80,000")
	await expect(
		dialog.getByLabel("Taxpayer - Net Tax Payable / Overpayment", { exact: true })
	).toHaveValue("-27,500")
})

test("downloads a populated two-page PDF using the supplied BIR 1700 template", async ({
	page,
}) => {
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
	for (const expected of ["1700", "AUTHORIZED TAXPAYER", "OTHER EMPLOYER BONUS"]) {
		expect(stdout).toContain(expected)
	}
	for (const expected of ["JUANQUANBYDELACRUZ", "MARIAQUANBYDELACRUZ", "ACCOUNTING@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}

	const { stdout: bboxOutput } = await execFileAsync("pdftotext", ["-bbox-layout", filePath!, "-"])
	const taxpayerNameCharacters = [
		...bboxOutput.matchAll(
			/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)"[^>]*>([^<])<\/word>/g
		),
	].map(match => ({
		center: (Number(match[1]) + Number(match[3])) / 2,
		text: match[4],
		y: Number(match[2]),
	}))

	for (const [label, text, left, right, columns, minY, maxY] of [
		["spouse contact number", "09179876543", 98.54, 256.61, 11, 427, 440],
		["spouse citizenship", "FILIPINO", 328.27, 595.8, 18, 427, 440],
		["spouse foreign tax number", "FTN-PH-1700-002", 343.63, 596.4, 17, 449, 462],
	] as const) {
		const cellWidth = (right - left) / columns
		for (const [index, character] of [...text].entries()) {
			if (character === " ") continue
			const expectedCenter = left + cellWidth * (index + 0.5)
			expect(
				taxpayerNameCharacters.some(
					word =>
						word.text === character &&
						word.y > minY &&
						word.y < maxY &&
						Math.abs(word.center - expectedCenter) < 0.35
				),
				`${label} character ${index + 1} should be centered in its printed cell`
			).toBe(true)
		}
	}

	const taxpayerNameCellWidth = (596.38 - 13.58) / 40
	for (const [index, character] of [..."JUAN QUANBY DELA CRUZ"].entries()) {
		if (character === " ") continue
		const expectedCenter = 13.58 + taxpayerNameCellWidth * (index + 0.5)
		expect(
			taxpayerNameCharacters.some(
				word =>
					word.text === character &&
					word.y > 185 &&
					word.y < 200 &&
					Math.abs(word.center - expectedCenter) < 0.15
			),
			`taxpayer-name character ${index + 1} should be centered in its printed cell`
		).toBe(true)
	}

	for (const [label, text, left, right, columns, minY, maxY] of [
		["ATC", "II011", 523.78, 595.8, 5, 111, 124],
		["cash bank", "CASH01", 112.82, 198.77, 6, 772, 786],
		["cash number", "1700CASH001", 199.25, 356.95, 11, 772, 786],
		["cash date", "04152027", 357.43, 477.34, 8, 772, 786],
		["employer name", "EMPLOYER ALPHA CORP", 84.98, 384.79, 21, 558, 572],
		["employer TIN", "11122233300000", 384.79, 596.4, 14, 576, 590],
	] as const) {
		const cellWidth = (right - left) / columns
		for (const [index, character] of [...text].entries()) {
			if (character === " ") continue
			const expectedCenter = left + cellWidth * (index + 0.5)
			expect(
				taxpayerNameCharacters.some(
					word =>
						word.text === character &&
						word.y > minY &&
						word.y < maxY &&
						Math.abs(word.center - expectedCenter) < 0.35
				),
				`${label} character ${index + 1} should be centered in its printed cell`
			).toBe(true)
		}
	}

	const artifactPath = process.env.BIR_1700_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)
})

test("regenerates the live preview when a field changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 1700 PDF preview"]')
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 15_000,
	})
	const initialSource = await preview.getAttribute("src")
	await dialog.getByLabel("Taxpayer's Name").fill("UPDATED BIR 1700 TAXPAYER")
	await expect.poll(() => preview.getAttribute("src"), { timeout: 15_000 }).not.toBe(initialSource)
})
