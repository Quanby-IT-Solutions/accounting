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
	await page.goto("/accounting/bir-forms/1701q")
	await page.getByRole("button", { name: "Create BIR Form 1701Q", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1701Q - Quarterly Income Tax Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens a two-page Form 1701Q editor with every printed section in order", async ({ page }) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Background Information on Taxpayer / Filer",
		"Part II - Background Information on Spouse",
		"Part III - Total Tax Payable",
		"Part IV - Details of Payment",
		"Part V.A - Graduated Income Tax Rate",
		"Part V.B - 8% Income Tax Rate",
		"Part V.C - Tax Credits / Payments",
		"Part V.D - Penalties",
	]
	const sections = await dialog.locator("[data-bir-1701q-section]").allTextContents()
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
		"Taxpayer Date of Birth",
		"Taxpayer Email Address",
		"Taxpayer Citizenship",
		"Taxpayer Foreign Tax Number",
		"Spouse TIN",
		"Spouse RDO Code",
		"Spouse's Name",
		"Taxpayer - Total Amount Payable / Overpayment",
		"Spouse - Total Amount Payable / Overpayment",
		"Printed Name of Taxpayer / Authorized Representative",
		"Cash / Bank Debit Memo - Drawee Bank / Agency",
		"Taxpayer - Sales / Revenues / Receipts / Fees at Graduated Rates",
		"Spouse - Tax Due at 8% Rate",
		"Taxpayer - Prior Year's Excess Credits",
		"Spouse - Compromise",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
})

test("prefills every printable editable Form 1701Q control", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const controls = dialog
		.getByTestId("bir-1701q-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(65)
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
	const formPanel = dialog.getByTestId("bir-1701q-form-panel")
	const previewPanel = dialog.getByTestId("bir-1701q-preview-panel")
	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1701q-fields-grid]")
	expect(await grids.count()).toBeGreaterThan(12)
	for (let index = 0; index < (await grids.count()); index += 1) {
		const columns = await grids
			.nth(index)
			.evaluate(element =>
				window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
			)
		expect(columns.length, `field grid ${index + 1}`).toBeLessThanOrEqual(2)
	}
})

test("keeps printed Form 1701Q choices mutually exclusive", async ({ page }) => {
	const dialog = await openCreateModal(page)
	for (const [selected, alternative] of [
		["Quarter - Second", "Quarter - First"],
		["Amended Return - No", "Amended Return - Yes"],
		["Taxpayer Type - Single Proprietor", "Taxpayer Type - Estate"],
		["Taxpayer ATC - II012", "Taxpayer ATC - II015"],
		["Taxpayer Foreign Tax Credits - Yes", "Taxpayer Foreign Tax Credits - No"],
		["Taxpayer Tax Rate - Graduated", "Taxpayer Tax Rate - 8%"],
		["Taxpayer Deduction - OSD", "Taxpayer Deduction - Itemized"],
		["Spouse Type - Professional", "Spouse Type - Compensation Earner"],
		["Spouse ATC - II017", "Spouse ATC - II014"],
		["Spouse Tax Rate - 8%", "Spouse Tax Rate - Graduated"],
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

test("calculates graduated, 8 percent, credits, penalties, and aggregate payable", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)

	await expect(dialog.getByLabel("Taxpayer - Gross Income / Loss from Operations")).toHaveValue(
		"1,250,000"
	)
	await expect(dialog.getByLabel("Taxpayer - Optional Standard Deduction")).toHaveValue("600,000")
	await expect(dialog.getByLabel("Taxpayer - Total Taxable Income / Loss to Date")).toHaveValue(
		"1,075,000"
	)
	await expect(dialog.getByLabel("Taxpayer - Tax Due at Graduated Rates")).toHaveValue("171,250")
	await expect(dialog.getByLabel("Taxpayer - Total Tax Credits / Payments")).toHaveValue("160,000")
	await expect(dialog.getByLabel("Taxpayer - Total Penalties")).toHaveValue("1,750")
	await expect(dialog.getByLabel("Taxpayer - Total Amount Payable / Overpayment")).toHaveValue(
		"13,000"
	)

	await expect(dialog.getByLabel("Spouse - Cumulative Taxable Income")).toHaveValue("1,200,000")
	await expect(dialog.getByLabel("Spouse - Taxable Income at 8% Rate")).toHaveValue("950,000")
	await expect(dialog.getByLabel("Spouse - Tax Due at 8% Rate")).toHaveValue("76,000")
	await expect(dialog.getByLabel("Aggregate Amount Payable / Overpayment")).toHaveValue("9,875")
})

test("updates the live PDF preview after an editor value changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.getByTitle("BIR Form 1701Q PDF preview")
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 20_000,
	})
	const before = await preview.getAttribute("src")
	await dialog.getByLabel("Taxpayer's Name").fill("FINAL LIVE PREVIEW 1701Q TAXPAYER")
	await expect.poll(async () => preview.getAttribute("src"), { timeout: 20_000 }).not.toBe(before)
})

test("downloads a populated static two-page PDF using the supplied Form 1701Q template", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const filePath = await (await downloadPromise).path()
	expect(filePath).toBeTruthy()
	const artifactPath = process.env.BIR_1701Q_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)

	const pdf = await PDFDocument.load(await readFile(filePath!))
	expect(pdf.getPageCount()).toBe(2)
	expect(pdf.getForm().getFields()).toHaveLength(0)
	for (const pdfPage of pdf.getPages()) {
		expect(pdfPage.getSize()).toEqual({ width: 612, height: 936 })
	}

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of [
		"1701Q",
		"AUTHORIZED TAXPAYER",
		"QUANBY TEST BANK",
		"SPECIAL QUARTERLY CREDIT",
	]) {
		expect(stdout).toContain(expected)
	}
	for (const expected of [
		"JUANQUANBYDELACRUZ",
		"MARIAQUANBYDELACRUZ",
		"TAX@QUANBY.COM",
		"FTAX-1701Q",
		"SFTAX-1701Q",
	]) {
		expect(compactText).toContain(expected)
	}
})
