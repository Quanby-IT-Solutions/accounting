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
	await page.goto("/accounting/bir-forms/1701a")
	await page.getByRole("button", { name: "Create BIR Form 1701A", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1701A - Annual Income Tax Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a dedicated BIR 1701A editor with every printed section in PDF order", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Background Information on Taxpayer / Filer",
		"Part II - Total Tax Payable",
		"Overpayment and Signatory",
		"Part III - Details of Payment",
		"Part IV.A - Graduated Income Tax Rates",
		"Part IV.B - 8% Income Tax Rate",
		"Part IV.C - Tax Credits / Payments",
		"Part V - Background Information on Spouse",
	]
	const sections = await dialog.locator("[data-bir-1701a-section]").allTextContents()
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
		"Taxpayer - Second Installment",
		"Spouse - Compromise",
		"Printed Name of Taxpayer / Authorized Representative",
		"Number of Attachments",
		"Cash / Bank Debit Memo - Drawee Bank / Agency",
		"Check - Number",
		"Tax Debit Memo - Amount",
		"Others - Particulars",
		"Taxpayer - Sales / Revenues / Receipts / Fees at Graduated Rates",
		"Taxpayer - Sales Returns, Allowances and Discounts at Graduated Rates",
		"Taxpayer - Other Non-Operating Income 1 Description",
		"Taxpayer - Other Non-Operating Income 2 Amount",
		"Taxpayer - GPP Share",
		"Taxpayer - Sales / Revenues / Receipts / Fees at 8% Rate",
		"Taxpayer - Other Non-Operating Income 1 Amount at 8% Rate",
		"Taxpayer - Prior Year's Excess Credits",
		"Taxpayer - Other Tax Credits / Payments Description",
		"Spouse TIN",
		"Spouse RDO Code",
		"Spouse's Name",
		"Spouse Contact Number",
		"Spouse Citizenship",
		"Spouse Foreign Tax Number",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
})

test("opens with data in every printable editable control", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const controls = dialog
		.getByTestId("bir-1701a-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(80)
	for (let index = 0; index < (await controls.count()); index += 1) {
		expect(
			await controls.nth(index).inputValue(),
			`control ${index + 1} should be prefilled`
		).not.toBe("")
	}
})

test("uses a full-width 40 percent form panel and no more than two field columns", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openCreateModal(page)
	const dialogBox = await dialog.boundingBox()
	const formPanel = dialog.getByTestId("bir-1701a-form-panel")
	const previewPanel = dialog.getByTestId("bir-1701a-preview-panel")
	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	expect(dialogBox!.width).toBeGreaterThan(1400)
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1701a-fields-grid]")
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
		["Short Period Return - No", "Short Period Return - Yes"],
		["Taxpayer Type - Single Proprietor", "Taxpayer Type - Professional"],
		["Taxpayer ATC - II012", "Taxpayer ATC - II015"],
		["Taxpayer Foreign Tax Credits - No", "Taxpayer Foreign Tax Credits - Yes"],
		["Civil Status - Married", "Civil Status - Single"],
		["Spouse Has Income - Yes", "Spouse Has Income - No"],
		["Filing Status - Joint", "Filing Status - Separate"],
		["Taxpayer Tax Rate - Graduated", "Taxpayer Tax Rate - 8%"],
		["Overpayment - Refund", "Overpayment - Tax Credit Certificate"],
		["Spouse Type - Professional", "Spouse Type - Single Proprietor"],
		["Spouse ATC - II014", "Spouse ATC - II017"],
		["Spouse Foreign Tax Credits - No", "Spouse Foreign Tax Credits - Yes"],
		["Spouse Tax Rate - Graduated", "Spouse Tax Rate - 8%"],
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

test("calculates OSD, 8 percent tax, credits, and aggregate payable", async ({ page }) => {
	const dialog = await openCreateModal(page)

	await dialog
		.getByLabel("Taxpayer - Sales / Revenues / Receipts / Fees at Graduated Rates")
		.fill("1000000")
	await dialog
		.getByLabel("Taxpayer - Sales Returns, Allowances and Discounts at Graduated Rates")
		.fill("100000")
	await expect(dialog.getByLabel("Taxpayer - Net Sales at Graduated Rates")).toHaveValue("900,000")
	await expect(dialog.getByLabel("Taxpayer - Optional Standard Deduction")).toHaveValue("360,000")
	await dialog
		.getByLabel("Taxpayer - Other Non-Operating Income 1 Amount", { exact: true })
		.fill("50000")
	await dialog
		.getByLabel("Taxpayer - Other Non-Operating Income 2 Amount", { exact: true })
		.fill("25000")
	await dialog.getByLabel("Taxpayer - GPP Share").fill("35000")
	await expect(dialog.getByLabel("Taxpayer - Total Taxable Income at Graduated Rates")).toHaveValue(
		"650,000"
	)
	await expect(dialog.getByLabel("Taxpayer - Tax Due at Graduated Rates")).toHaveValue("72,500")

	await dialog.getByLabel("Spouse - Sales / Revenues / Receipts / Fees at 8% Rate").fill("900000")
	await dialog
		.getByLabel("Spouse - Sales Returns, Allowances and Discounts at 8% Rate")
		.fill("100000")
	await dialog.getByLabel("Spouse - Other Non-Operating Income 1 Amount at 8% Rate").fill("50000")
	await dialog.getByLabel("Spouse - Other Non-Operating Income 2 Amount at 8% Rate").fill("25000")
	await expect(dialog.getByLabel("Spouse - Taxable Income at 8% Rate")).toHaveValue("625,000")
	await expect(dialog.getByLabel("Spouse - Tax Due at 8% Rate")).toHaveValue("50,000")

	for (const [label, value] of [
		["Taxpayer - Prior Year's Excess Credits", "20000"],
		["Taxpayer - First Three Quarters Tax Payments", "30000"],
		["Taxpayer - First Three Quarters Creditable Tax Withheld", "40000"],
		["Taxpayer - Fourth Quarter Creditable Tax Withheld", "50000"],
		["Taxpayer - Tax Paid in Previously Filed Return", "10000"],
		["Taxpayer - Foreign Tax Credits", "5000"],
		["Taxpayer - Other Tax Credits / Payments", "5000"],
	] as const) {
		await dialog.getByLabel(label, { exact: true }).fill(value)
	}
	await expect(
		dialog.getByLabel("Taxpayer - Total Tax Credits / Payments", { exact: true })
	).toHaveValue("160,000")
	await expect(
		dialog.getByLabel("Taxpayer - Net Tax Payable / Overpayment", { exact: true })
	).toHaveValue("-87,500")
})

test("downloads a populated two-page PDF using the supplied BIR 1701A template", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const filePath = await (await downloadPromise).path()
	expect(filePath).toBeTruthy()
	const artifactPath = process.env.BIR_1701A_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)

	const pdf = await PDFDocument.load(await readFile(filePath!))
	expect(pdf.getPageCount()).toBe(2)
	for (const pdfPage of pdf.getPages()) {
		expect(pdfPage.getSize()).toEqual({ width: 612, height: 936 })
	}

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of [
		"1701A",
		"AUTHORIZED TAXPAYER",
		"CONSULTING RETAINER",
		"PROFESSIONAL SPEAKING FEE",
		"CREDITABLE TAX CERTIFICATE",
	]) {
		expect(stdout).toContain(expected)
	}
	for (const expected of [
		"JUANQUANBYDELACRUZ",
		"MARIAQUANBYDELACRUZ",
		"ACCOUNTING@QUANBY.COM",
		"1701ACASH001",
	]) {
		expect(compactText).toContain(expected)
	}

	for (const [pageNumber, expectedName, expectedY] of [
		[1, "JUAN QUANBY DELA CRUZ", 223.31],
		[2, "MARIA QUANBY DELA CRUZ", 790.71],
	] as const) {
		const { stdout: pageBbox } = await execFileAsync("pdftotext", [
			"-f",
			String(pageNumber),
			"-l",
			String(pageNumber),
			"-bbox",
			filePath!,
			"-",
		])
		const words = [
			...pageBbox.matchAll(
				/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)"[^>]*>([^<])<\/word>/g
			),
		].map(match => ({
			center: (Number(match[1]) + Number(match[3])) / 2,
			text: match[4],
			y: Number(match[2]),
		}))
		const cellWidth = (598.3 - 14.9) / 40
		for (const [index, character] of [...expectedName].entries()) {
			if (character === " ") continue
			const expectedCenter = 14.9 + cellWidth * (index + 0.5)
			expect(
				words.some(
					word =>
						word.text === character &&
						Math.abs(word.y - expectedY) < 0.2 &&
						Math.abs(word.center - expectedCenter) < 0.15
				),
				`${expectedName} character ${index + 1} should be centered in its printed cell`
			).toBe(true)
		}
	}
})

test("regenerates the live preview when a field changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 1701A PDF preview"]')
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 15_000,
	})
	const initialSource = await preview.getAttribute("src")
	await dialog.getByLabel("Taxpayer's Name").fill("UPDATED BIR 1701A TAXPAYER")
	await expect.poll(() => preview.getAttribute("src"), { timeout: 15_000 }).not.toBe(initialSource)
})
