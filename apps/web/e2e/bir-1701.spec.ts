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
	await page.goto("/accounting/bir-forms/1701")
	await page.getByRole("button", { name: "Create BIR Form 1701", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1701 - Annual Income Tax Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a four-page BIR 1701 editor with every printed section in form order", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Background Information of Taxpayer / Filer",
		"Part II - Total Tax Payable",
		"Overpayment and Signatory",
		"Part III - Details of Payment",
		"Part IV - Background Information of Spouse",
		"Part V - Schedule 1 - Gross Compensation Income and Tax Withheld",
		"Part V - Schedule 2 - Taxable Compensation Income",
		"Part V - Schedule 3.A - Graduated Income Tax Rates",
		"Part V - Schedule 3.B - 8% Flat Income Tax Rate",
		"Part V - Schedule 4 - Ordinary Allowable Itemized Deductions",
		"Part V - Schedule 5 - Special Allowable Itemized Deductions",
		"Part V - Schedule 6 - Net Operating Loss Carry Over",
		"Part VI - Summary of Income Tax Due",
		"Part VII - Tax Credits / Payments",
		"Part VIII - Tax Relief Availment",
		"Part IX - Reconciliation of Net Income per Books",
	]
	const sections = await dialog.locator("[data-bir-1701-section]").allTextContents()
	let previousIndex = -1
	for (const section of expectedSections) {
		const index = sections.findIndex(
			(text, candidate) => candidate > previousIndex && text.includes(section)
		)
		expect(index, `${section} should follow the previous printed section`).toBeGreaterThan(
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
		"Taxpayer Email Address",
		"Taxpayer Foreign Tax Number",
		"Taxpayer - Second Installment",
		"Spouse - Compromise",
		"Printed Name of Taxpayer / Authorized Representative",
		"Cash / Bank Debit Memo - Drawee Bank / Agency",
		"Spouse TIN",
		"Spouse RDO Code",
		"Spouse's Name",
		"Employer 1 - Name",
		"Employer 2 - TIN",
		"Taxpayer - Non-Taxable / Exempt Compensation",
		"Taxpayer - Sales / Revenues / Receipts / Fees at Graduated Rates",
		"Taxpayer - Cost of Sales / Services",
		"Taxpayer - Other Non-Operating Income 1 Description",
		"Spouse - Sales / Revenues / Receipts / Fees at 8% Rate",
		"Taxpayer - Amortizations",
		"Spouse - Professional Fees",
		"Taxpayer Special Deduction 1 - Description",
		"Spouse Special Deduction 2 - Legal Basis",
		"Taxpayer NOLCO Row 1 - Year Incurred",
		"Spouse NOLCO Row 4 - Applied Current Year",
		"Taxpayer - Special Rate Income Tax Due",
		"Taxpayer - Prior Year's Excess Credits",
		"Spouse - Special Tax Credit",
		"Taxpayer - Net Income / Loss per Books",
		"Spouse - Non-Taxable Income 2 Amount",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
})

test("prefills every printable editable Form 1701 control", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const controls = dialog
		.getByTestId("bir-1701-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(150)
	for (let index = 0; index < (await controls.count()); index += 1) {
		expect(
			await controls.nth(index).inputValue(),
			`control ${index + 1} should be prefilled`
		).not.toBe("")
	}
})

test("uses a full-width 40 percent form panel and at most two field columns", async ({ page }) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openCreateModal(page)
	const dialogBox = await dialog.boundingBox()
	const formPanel = dialog.getByTestId("bir-1701-form-panel")
	const previewPanel = dialog.getByTestId("bir-1701-preview-panel")
	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	expect(dialogBox!.width).toBeGreaterThan(1400)
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1701-fields-grid]")
	expect(await grids.count()).toBeGreaterThan(20)
	for (let index = 0; index < (await grids.count()); index += 1) {
		const columns = await grids
			.nth(index)
			.evaluate(element =>
				window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
			)
		expect(columns.length, `field grid ${index + 1}`).toBeLessThanOrEqual(2)
	}
})

test("keeps printed Form 1701 choices mutually exclusive", async ({ page }) => {
	const dialog = await openCreateModal(page)
	for (const [selected, alternative] of [
		["Amended Return - No", "Amended Return - Yes"],
		["Short Period Return - No", "Short Period Return - Yes"],
		["Taxpayer Type - Single Proprietor", "Taxpayer Type - Estate"],
		["Taxpayer ATC - II012", "Taxpayer ATC - II016"],
		["Taxpayer Foreign Tax Credits - No", "Taxpayer Foreign Tax Credits - Yes"],
		["Taxpayer Exempt Income - No", "Taxpayer Exempt Income - Yes"],
		["Taxpayer Special Rate Income - No", "Taxpayer Special Rate Income - Yes"],
		["Taxpayer Tax Rate - Graduated", "Taxpayer Tax Rate - 8%"],
		["Taxpayer Deduction - OSD", "Taxpayer Deduction - Itemized"],
		["Overpayment - Refund", "Overpayment - Tax Credit Certificate"],
		["Spouse Type - Professional", "Spouse Type - Compensation Earner"],
		["Spouse ATC - II014", "Spouse ATC - II017"],
		["Spouse Tax Rate - Graduated", "Spouse Tax Rate - 8%"],
		["Spouse Deduction - OSD", "Spouse Deduction - Itemized"],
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

test("calculates compensation, graduated business, 8 percent business, and credits", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await dialog.getByLabel("Employer 1 - Compensation Income").fill("700000")
	await dialog.getByLabel("Employer 1 - Tax Withheld").fill("70000")
	await dialog.getByLabel("Employer 2 - Compensation Income").fill("500000")
	await dialog.getByLabel("Employer 2 - Tax Withheld").fill("50000")
	await dialog.getByLabel("Taxpayer - Non-Taxable / Exempt Compensation").fill("100000")
	await dialog.getByLabel("Spouse - Non-Taxable / Exempt Compensation").fill("50000")
	await expect(dialog.getByLabel("Taxpayer - Taxable Compensation Income")).toHaveValue("600,000")
	await expect(dialog.getByLabel("Taxpayer - Tax Due on Compensation")).toHaveValue("62,500")

	await dialog
		.getByLabel("Taxpayer - Sales / Revenues / Receipts / Fees at Graduated Rates")
		.fill("1200000")
	await dialog
		.getByLabel("Taxpayer - Sales Returns, Allowances and Discounts at Graduated Rates")
		.fill("100000")
	await dialog.getByLabel("Taxpayer - Cost of Sales / Services").fill("200000")
	await expect(dialog.getByLabel("Taxpayer - Optional Standard Deduction")).toHaveValue("440,000")
	await expect(
		dialog.getByLabel("Taxpayer - Total Taxable Income - Compensation & Business")
	).toHaveValue("1,370,000")
	await expect(dialog.getByLabel("Taxpayer - Total Tax Due at Graduated Rates")).toHaveValue(
		"245,000"
	)

	await dialog.getByRole("checkbox", { name: "Spouse Tax Rate - 8%", exact: true }).click()
	await dialog.getByLabel("Spouse - Sales / Revenues / Receipts / Fees at 8% Rate").fill("900000")
	await dialog.getByLabel("Spouse - Other Non-Operating Income Amount at 8% Rate").fill("50000")
	await expect(dialog.getByLabel("Spouse - Allowable Reduction at 8% Rate")).toHaveValue("0")
	await expect(dialog.getByLabel("Spouse - Tax Due on Business Income at 8% Rate")).toHaveValue(
		"76,000"
	)
	await expect(
		dialog.getByLabel("Spouse - Total Tax Due - Compensation & Business at 8% Rate")
	).toHaveValue("108,500")

	for (const [label, value] of [
		["Taxpayer - Prior Year's Excess Credits", "10000"],
		["Taxpayer - First Three Quarters Tax Payments", "20000"],
		["Taxpayer - First Three Quarters Creditable Tax Withheld", "30000"],
		["Taxpayer - Fourth Quarter Creditable Tax Withheld", "40000"],
		["Taxpayer - Tax Paid in Previously Filed Return", "5000"],
		["Taxpayer - Foreign Tax Credits", "2500"],
		["Taxpayer - Special Tax Credit", "1500"],
		["Taxpayer - Other Tax Credits / Payments", "1000"],
	] as const) {
		await dialog.getByLabel(label, { exact: true }).fill(value)
	}
	await expect(
		dialog.getByLabel("Taxpayer - Total Tax Credits / Payments", { exact: true })
	).toHaveValue("180,000")
	await expect(
		dialog.getByLabel("Taxpayer - Tax Payable / Overpayment", { exact: true })
	).toHaveValue("65,000")
})

test("downloads a populated four-page PDF using the supplied BIR 1701 template", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const filePath = await (await downloadPromise).path()
	expect(filePath).toBeTruthy()
	const artifactPath = process.env.BIR_1701_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)

	const pdf = await PDFDocument.load(await readFile(filePath!))
	expect(pdf.getPageCount()).toBe(4)
	for (const pdfPage of pdf.getPages()) {
		expect(pdfPage.getSize()).toEqual({ width: 612, height: 936 })
	}

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of [
		"1701",
		"AUTHORIZED TAXPAYER",
		"EMPLOYER ALPHA CORPORATION",
		"CONSULTING RETAINER",
		"OTHER PROFESSIONAL FEES",
		"JANITORIAL SERVICES",
		"INVESTMENT INCENTIVE",
		"CREDITABLE TAX CERTIFICATE",
		"NON-DEDUCTIBLE REPRESENTATION",
		"PAY-1701-CASH",
	]) {
		expect(stdout).toContain(expected)
	}
	for (const expected of ["JUANQUANBYDELACRUZ", "MARIAQUANBYDELACRUZ", "ACCOUNTING@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}

	const { stdout: bboxOutput } = await execFileAsync("pdftotext", ["-bbox-layout", filePath!, "-"])
	for (const [pageNumber, expectedName, expectedY] of [
		[1, "JUAN QUANBY DELA CRUZ", 217.65],
		[2, "MARIA QUANBY DELA CRUZ", 182.01],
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
		const cellWidth = (598.2 - 14.88) / 40
		for (const [index, character] of [...expectedName].entries()) {
			if (character === " ") continue
			const expectedCenter = 14.88 + cellWidth * (index + 0.5)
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

test("regenerates the four-page live preview when a Form 1701 field changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 1701 PDF preview"]')
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 15_000,
	})
	const initialSource = await preview.getAttribute("src")
	await dialog.getByLabel("Taxpayer's Name").fill("UPDATED BIR 1701 TAXPAYER")
	await expect.poll(() => preview.getAttribute("src"), { timeout: 15_000 }).not.toBe(initialSource)
})
