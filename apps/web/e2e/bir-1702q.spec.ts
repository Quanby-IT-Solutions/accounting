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
	await page.goto("/accounting/bir-forms/1702q")
	await page.getByRole("button", { name: "Create BIR Form 1702Q", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 1702Q - Quarterly Income Tax Return",
	})
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("opens Form 1702Q with every printed editor section in order", async ({ page }) => {
	const dialog = await openCreateModal(page)
	await expect(dialog).toBeVisible()

	const expectedSections = [
		"Return Details",
		"Part I - Background Information",
		"Part II - Total Tax Payable",
		"Declaration and Signatories",
		"Part III - Details of Payment",
		"Part IV - Schedule 1 - Exempt and Special Rate",
		"Part IV - Schedule 2 - Regular / Normal Rate",
		"Part IV - Schedule 3 - Minimum Corporate Income Tax",
		"Part IV - Schedule 4 - Tax Credits / Payments",
	]
	const sections = await dialog.locator("[data-bir-1702q-section]").allTextContents()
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
		"Year Ended Month",
		"Year Ended Year",
		"Alphanumeric Tax Code",
		"Taxpayer Identification Number",
		"RDO Code",
		"Registered Name",
		"Registered Address",
		"ZIP Code",
		"Contact Number",
		"Email Address",
		"Tax Relief / Treaty Basis",
		"Income Tax Due - Regular / Normal Rate",
		"Total Amount Payable / Overpayment",
		"President / Principal Officer Printed Name",
		"Treasurer / Assistant Treasurer Printed Name",
		"Cash / Bank Debit Memo - Drawee Bank / Agency",
		"Exempt - Sales / Receipts / Revenues / Fees",
		"Special - Applicable Income Tax Rate",
		"Regular - Total Taxable Income to Date",
		"Minimum Corporate Income Tax",
		"Prior Year's Excess Credits",
		"Other Tax Credit A Description",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
})

test("prefills every printable editable Form 1702Q control", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const controls = dialog
		.getByTestId("bir-1702q-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")

	expect(await controls.count()).toBeGreaterThanOrEqual(65)
	for (let index = 0; index < (await controls.count()); index += 1) {
		expect(
			await controls.nth(index).inputValue(),
			`control ${index + 1} should be prefilled`
		).not.toBe("")
	}
})

test("uses a 40 percent editor and at most two input columns", async ({ page }) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openCreateModal(page)
	const formPanel = dialog.getByTestId("bir-1702q-form-panel")
	const previewPanel = dialog.getByTestId("bir-1702q-preview-panel")
	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)

	const grids = formPanel.locator("[data-bir-1702q-fields-grid]")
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

test("keeps printed Form 1702Q choices mutually exclusive", async ({ page }) => {
	const dialog = await openCreateModal(page)
	for (const [selected, alternative] of [
		["Period Type - Fiscal", "Period Type - Calendar"],
		["Quarter - Third", "Quarter - First"],
		["Amended Return - No", "Amended Return - Yes"],
		["Method of Deduction - OSD", "Method of Deduction - Itemized"],
		["Tax Relief / Treaty - Yes", "Tax Relief / Treaty - No"],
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

test("calculates all four schedules and Part II using literal expected amounts", async ({
	page,
}) => {
	const dialog = await openCreateModal(page)

	await expect(dialog.getByLabel("Exempt - Total Taxable Income to Date")).toHaveValue("170,000")
	await expect(dialog.getByLabel("Special - Total Taxable Income to Date")).toHaveValue("600,000")
	await expect(dialog.getByLabel("Special - Income Tax Due")).toHaveValue("30,000")
	await expect(dialog.getByLabel("Special - Net Income Tax Due")).toHaveValue("25,000")

	await expect(dialog.getByLabel("Regular - Optional Standard Deduction")).toHaveValue("960,000")
	await expect(dialog.getByLabel("Regular - Total Taxable Income to Date")).toHaveValue("1,940,000")
	await expect(dialog.getByLabel("Regular - Income Tax Due Other than MCIT")).toHaveValue("582,000")
	await expect(dialog.getByLabel("Minimum Corporate Income Tax")).toHaveValue("102,000")
	await expect(dialog.getByLabel("Regular - Income Tax Due", { exact: true })).toHaveValue(
		"582,000"
	)

	await expect(dialog.getByLabel("Total Tax Credits / Payments", { exact: true })).toHaveValue(
		"400,000"
	)
	await expect(dialog.getByLabel("Aggregate Income Tax Due")).toHaveValue("577,000")
	await expect(dialog.getByLabel("Net Tax Payable / Overpayment")).toHaveValue("177,000")
	await expect(dialog.getByLabel("Total Penalties")).toHaveValue("17,500")
	await expect(dialog.getByLabel("Total Amount Payable / Overpayment")).toHaveValue("194,500")
})

test("updates the live 1702Q PDF when a field changes", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.getByTitle("BIR Form 1702Q PDF preview")
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 20_000,
	})
	const before = await preview.getAttribute("src")
	await dialog.getByLabel("Registered Name").fill("FINAL LIVE PREVIEW 1702Q CORPORATION")
	await expect.poll(async () => preview.getAttribute("src"), { timeout: 20_000 }).not.toBe(before)
})

test("downloads a populated static three-page Form 1702Q PDF", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const filePath = await (await downloadPromise).path()
	expect(filePath).toBeTruthy()
	const artifactPath = process.env.BIR_1702Q_ARTIFACT_PATH
	if (artifactPath) await copyFile(filePath!, artifactPath)

	const pdf = await PDFDocument.load(await readFile(filePath!))
	expect(pdf.getPageCount()).toBe(3)
	expect(pdf.getForm().getFields()).toHaveLength(0)
	for (const pdfPage of pdf.getPages()) {
		expect(pdfPage.getSize()).toEqual({ width: 612, height: 936 })
	}

	const { stdout } = await execFileAsync("pdftotext", ["-layout", filePath!, "-"])
	const compactText = stdout.replace(/\s+/g, "")
	for (const expected of [
		"1702Q",
		"CREATE LAW INCENTIVE",
		"AUTHORIZED PRESIDENT",
		"AUTHORIZED TREASURER",
		"QUANBY TEST BANK",
		"INDUSTRY CREDIT",
	]) {
		expect(stdout).toContain(expected)
	}
	for (const expected of ["QUANBYTECHNOLOGIESINC.", "ACCOUNTING@QUANBY.COM"]) {
		expect(compactText).toContain(expected)
	}

	const { stdout: bbox } = await execFileAsync("pdftotext", [
		"-f",
		"1",
		"-l",
		"1",
		"-bbox",
		filePath!,
		"-",
	])
	const words = [
		...bbox.matchAll(
			/<word xMin="([^"]+)" yMin="([^"]+)" xMax="([^"]+)" yMax="([^"]+)">([^<]+)<\/word>/g
		),
	].map(match => ({
		xMin: Number(match[1]),
		yMin: Number(match[2]),
		xMax: Number(match[3]),
		text: match[5],
	}))
	const registeredNameCharacters = words
		.filter(
			word =>
				word.text.length === 1 &&
				word.xMin >= 23.4 &&
				word.xMax <= 588.8 &&
				word.yMin >= 235 &&
				word.yMin <= 243
		)
		.sort((a, b) => a.xMin - b.xMin)
	const expectedName = "QUANBY TECHNOLOGIES INC."
	const expectedCharacters = [...expectedName]
		.map((character, index) => ({ character, index }))
		.filter(item => item.character !== " ")
	expect(registeredNameCharacters).toHaveLength(expectedCharacters.length)

	const cellWidth = (588.8 - 23.4) / 38
	for (const [position, word] of registeredNameCharacters.entries()) {
		const expected = expectedCharacters[position]!
		expect(word.text).toBe(expected.character)
		const expectedCenter = 23.4 + cellWidth * (expected.index + 0.5)
		const actualCenter = (word.xMin + word.xMax) / 2
		expect(
			Math.abs(actualCenter - expectedCenter),
			`registered-name character ${position + 1} should be centered in its printed cell`
		).toBeLessThan(0.15)
	}
})
