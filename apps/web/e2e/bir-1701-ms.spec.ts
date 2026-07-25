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
	await page.goto("/accounting/bir-forms/1701-ms")
	await page.getByRole("button", { name: "Create BIR Form 1701-MS", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1701-MS - Annual Income Tax Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a two-page Form 1701-MS editor with every printed section in order", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Taxpayer / Filer and Spouse Information",
		"Part II - Total Income Tax Payable",
		"Overpayment, Declaration and Signatory",
		"Part III - Details of Payment",
		"Part IV.A - Taxable Compensation Income",
		"Part IV.B1 - Graduated / Special / Preferential / Exempt Business Income",
		"Part IV.B2 - 8% Income Tax Rate",
		"Part V - Tax Credits / Payments",
		"Part VI - Tax Relief Availment",
	]
	const sections = await dialog.locator("[data-bir-1701-ms-section]").allTextContents()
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
		"For the Year - Month",
		"For the Year - Year",
		"Taxpayer Identification Number",
		"Spouse Taxpayer Identification Number",
		"Taxpayer's Name",
		"Spouse's Name",
		"Taxpayer Email Address",
		"Taxpayer ATC",
		"Taxpayer - Special / Preferential Income Tax Due",
		"Spouse - Tax Payable / Overpayment",
		"Printed Name and Signature of Taxpayer / Authorized Representative",
		"Cash / Bank Debit Advice - Drawee Bank / Agency",
		"Taxpayer - Gross Compensation Income",
		"Spouse - Cost of Sales / Services",
		"Taxpayer - Net Operating Loss Carry Over",
		"Spouse - Tax Due on Business Income at 8% Rate",
		"Taxpayer - Prior Year's Excess Credits",
		"Spouse - Other Tax Credits / Payments",
		"Taxpayer - Tax Relief Availment",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
})

test("prefills every printable editable Form 1701-MS control", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const controls = dialog
		.getByTestId("bir-1701-ms-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(95)
	for (let index = 0; index < (await controls.count()); index += 1) {
		expect(
			await controls.nth(index).inputValue(),
			`control ${index + 1} should be prefilled`
		).not.toBe("")
	}
})

test("uses a 40 percent form panel and at most two editor columns", async ({ page }) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openCreateModal(page)
	const formPanel = dialog.getByTestId("bir-1701-ms-form-panel")
	const previewPanel = dialog.getByTestId("bir-1701-ms-preview-panel")
	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1701-ms-fields-grid]")
	expect(await grids.count()).toBeGreaterThan(15)
	for (let index = 0; index < (await grids.count()); index += 1) {
		const columns = await grids
			.nth(index)
			.evaluate(element =>
				window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
			)
		expect(columns.length, `field grid ${index + 1}`).toBeLessThanOrEqual(2)
	}
})

test("keeps printed Form 1701-MS choices mutually exclusive", async ({ page }) => {
	const dialog = await openCreateModal(page)
	for (const [selected, alternative] of [
		["Amended Return - No", "Amended Return - Yes"],
		["Short Period Return - No", "Short Period Return - Yes"],
		["Filing Status - Jointly", "Filing Status - Separately"],
		["Taxpayer Source - Mixed Income", "Taxpayer Source - Business"],
		["Taxpayer Rate - Graduated", "Taxpayer Rate - 8%"],
		["Taxpayer Deduction - OSD", "Taxpayer Deduction - Itemized"],
		["Spouse Source - Mixed Income", "Spouse Source - Profession"],
		["Spouse Rate - Graduated", "Spouse Rate - Special / Preferential"],
		["Overpayment - Refund", "Overpayment - Carry Over"],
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

test("calculates regular, 8 percent, credits, penalties, and aggregate payable", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	await dialog.getByLabel("Taxpayer - Gross Compensation Income").fill("900000")
	await dialog.getByLabel("Taxpayer - Non-Taxable / Exempt Compensation").fill("100000")
	await expect(dialog.getByLabel("Taxpayer - Taxable Compensation Income")).toHaveValue("800,000")

	await dialog.getByLabel("Taxpayer - Sales / Revenues / Fees", { exact: true }).fill("1500000")
	await dialog
		.getByLabel("Taxpayer - Sales Returns, Allowances and Discounts", { exact: true })
		.fill("100000")
	await expect(
		dialog.getByLabel("Taxpayer - Net Sales / Revenues / Fees", { exact: true })
	).toHaveValue("1,400,000")
	await expect(dialog.getByLabel("Taxpayer - Optional Standard Deduction")).toHaveValue("560,000")

	await dialog.getByRole("checkbox", { name: "Spouse Rate - 8%", exact: true }).click()
	await dialog.getByLabel("Spouse - Sales / Revenues / Fees at 8% Rate").fill("900000")
	await dialog.getByLabel("Spouse - Other Non-Operating Income at 8% Rate").fill("100000")
	await expect(dialog.getByLabel("Spouse - Tax Due on Business Income at 8% Rate")).toHaveValue(
		"80,000"
	)

	await dialog.getByLabel("Taxpayer - Prior Year's Excess Credits").fill("50000")
	await dialog.getByLabel("Taxpayer - Tax Payments for First Three Quarters").fill("25000")
	await dialog.getByLabel("Taxpayer - Surcharge").fill("1000")
	await dialog.getByLabel("Taxpayer - Interest").fill("500")
	await dialog.getByLabel("Taxpayer - Compromise").fill("250")
	await expect(dialog.getByLabel("Taxpayer - Total Penalties")).toHaveValue("1,750")
	await expect(dialog.getByLabel("Taxpayer - Total Tax Credits / Payments")).toHaveValue("221,000")
})

test("updates the live PDF preview after an editor value changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.getByTitle("BIR Form 1701-MS PDF preview")
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 20_000,
	})
	const before = await preview.getAttribute("src")
	await dialog.getByLabel("Taxpayer's Name").fill("FINAL LIVE PREVIEW TAXPAYER")
	await expect.poll(async () => preview.getAttribute("src"), { timeout: 20_000 }).not.toBe(before)
})

test("downloads a populated two-page PDF using the supplied Form 1701-MS template", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const filePath = await (await downloadPromise).path()
	expect(filePath).toBeTruthy()
	const artifactPath = process.env.BIR_1701_MS_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)

	const pdf = await PDFDocument.load(await readFile(filePath!))
	expect(pdf.getPageCount()).toBe(2)
	for (const pdfPage of pdf.getPages()) {
		expect(pdfPage.getSize()).toEqual({ width: 612, height: 936 })
	}

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	for (const expected of [
		"1701-MS",
		"JUAN QUANBY DELA CRUZ",
		"MARIA QUANBY DELA CRUZ",
		"ACCOUNTING@QUANBY.COM",
		"SOFTWARE CONSULTING SERVICES",
		"AUTHORIZED TAXPAYER",
		"FOREIGN-TAX-1701MS",
		"SPECIAL CREDIT INCENTIVE",
	]) {
		expect(stdout).toContain(expected)
	}
})
