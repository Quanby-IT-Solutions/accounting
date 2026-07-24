import { execFile } from "node:child_process"
import { readFile } from "node:fs/promises"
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
	await page.goto("/accounting/bir-forms")
	await page.getByRole("button", { name: "Create BIR Form", exact: true }).click()
	return page.getByRole("dialog", { name: "Create BIR Form No. 0605 - Payment Form" })
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("uses separate Year Ended month and year controls", async ({ page }) => {
	const dialog = await openCreateModal(page)

	await expect(dialog.getByLabel("Year Ended Month")).toBeVisible()
	await expect(dialog.getByLabel("Year Ended Year")).toBeVisible()
	await expect(dialog.getByLabel("Year Ended Month")).toHaveValue("12")
	await expect(dialog.getByLabel("Year Ended Year")).toHaveValue("2027")
	await expect(dialog.getByLabel("Year Ended (MM/YYYY)")).toHaveCount(0)
})

test("opens with test data in every printable input field", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const formPanel = dialog.getByTestId("bir-0605-form-panel")

	await expect(formPanel).toBeVisible()
	const controls = formPanel.locator("input:not([type=checkbox]), select, textarea")
	expect(await controls.count()).toBeGreaterThanOrEqual(40)

	for (let index = 0; index < (await controls.count()); index += 1) {
		const control = controls.nth(index)
		expect(await control.inputValue(), `control ${index + 1} should be prefilled`).not.toBe("")
	}
})

test("uses a 40 percent form panel and no more than two field columns", async ({ page }) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openCreateModal(page)
	const formPanel = dialog.getByTestId("bir-0605-form-panel")
	const previewPanel = dialog.getByTestId("bir-0605-preview-panel")

	const formBox = await formPanel.boundingBox()
	const previewBox = await previewPanel.boundingBox()
	expect(formBox).toBeTruthy()
	expect(previewBox).toBeTruthy()

	const formShare = formBox!.width / (formBox!.width + previewBox!.width)
	expect(formShare).toBeGreaterThan(0.38)
	expect(formShare).toBeLessThan(0.42)

	const fieldGrids = formPanel.locator("[data-bir-0605-fields-grid]")
	expect(await fieldGrids.count()).toBeGreaterThan(5)
	for (let index = 0; index < (await fieldGrids.count()); index += 1) {
		const columnCount = await fieldGrids.nth(index).evaluate(element => {
			const template = window.getComputedStyle(element).gridTemplateColumns
			return template.split(" ").filter(Boolean).length
		})
		expect(
			columnCount,
			`field grid ${index + 1} should have at most two columns`
		).toBeLessThanOrEqual(2)
	}
})

test("uses a larger readable font for populated PDF overlays", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const download = await downloadPromise
	const filePath = await download.path()
	expect(filePath).toBeTruthy()

	const { stdout } = await execFileAsync("pdftotext", [
		"-f",
		"1",
		"-l",
		"1",
		"-bbox",
		filePath!,
		"-",
	])
	const dlnWord = stdout.match(
		/<word xMin="[^"]+" yMin="([^"]+)" xMax="[^"]+" yMax="([^"]+)">DLN-0605-DEMO<\/word>/
	)
	expect(dlnWord, "the prefilled DLN should be present in the generated PDF").toBeTruthy()
	expect(Number(dlnWord![2]) - Number(dlnWord![1])).toBeGreaterThan(8)
})

test("keeps overlay baselines close to the bottom border of their PDF fields", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const download = await downloadPromise
	const filePath = await download.path()
	expect(filePath).toBeTruthy()

	const { stdout } = await execFileAsync("pdftotext", [
		"-f",
		"1",
		"-l",
		"1",
		"-bbox",
		filePath!,
		"-",
	])
	const words = [
		...stdout.matchAll(
			/<word xMin="([^"]+)" yMin="([^"]+)" xMax="([^"]+)" yMax="([^"]+)">([^<]+)<\/word>/g
		),
	].map(match => ({
		xMin: Number(match[1]),
		yMin: Number(match[2]),
		xMax: Number(match[3]),
		yMax: Number(match[4]),
		text: match[5],
	}))

	for (const target of [
		{ label: "Year Ended", text: "1", xMin: 85, xMax: 87, fieldBottom: 168.48 },
		{ label: "Return Period", text: "1", xMin: 43, xMax: 45, fieldBottom: 205.56 },
		{ label: "ATC", text: "MC200", xMin: 520, xMax: 526, fieldBottom: 168.48 },
		{
			label: "BCS No. / Item No.",
			text: "BCS-0605-DEMO",
			xMin: 325,
			xMax: 332,
			fieldBottom: 204.84,
		},
		{
			label: "Taxpayer's Name",
			text: "QUANBY",
			xMin: 95,
			xMax: 101,
			fieldBottom: 291.24,
		},
		{
			label: "Registered Address",
			text: "123",
			xMin: 88,
			xMax: 94,
			fieldBottom: 328.08,
		},
		{ label: "Basic Tax", text: "1,000.00", xMin: 520, xMax: 530, fieldBottom: 475.32 },
		{ label: "Check Bank", text: "TEST", xMin: 78, xMax: 84, fieldBottom: 746.28 },
	] as const) {
		const word = words.find(
			item => item.text === target.text && item.xMin >= target.xMin && item.xMin <= target.xMax
		)
		expect(word, `${target.label} overlay should be present`).toBeTruthy()
		const bottomGap = target.fieldBottom - word!.yMax
		expect(bottomGap, `${target.label} overlay should sit near its bottom border`).toBeGreaterThan(
			1.5
		)
		expect(bottomGap, `${target.label} overlay should sit near its bottom border`).toBeLessThan(3.5)
	}
})

test("exposes every printable field in PDF section order", async ({ page }) => {
	const dialog = await openCreateModal(page)

	const sectionNames = [
		"Official Use",
		"Return Details",
		"Part I - Background Information",
		"Part I - Manner and Type of Payment",
		"Part II - Computation of Tax",
		"Signatory Information",
		"Part III - Details of Payment",
	]
	const renderedSections = await dialog.locator("[data-bir-0605-section]").allTextContents()
	let lastIndex = -1
	for (const name of sectionNames) {
		const nextIndex = renderedSections.findIndex(
			(text, index) => index > lastIndex && text.includes(name)
		)
		expect(nextIndex, `${name} should follow the previous PDF section`).toBeGreaterThan(lastIndex)
		lastIndex = nextIndex
	}

	const checkboxLabels = new Set([
		"Calendar",
		"Fiscal",
		"1st Quarter",
		"2nd Quarter",
		"3rd Quarter",
		"4th Quarter",
		"Individual",
		"Non-Individual",
		"Self-Assessment",
		"Penalties",
		"Tax Deposit / Advance Payment",
		"Income Tax Second Installment (Individual)",
		"Other Voluntary Payment",
		"Preliminary / Final Assessment / Deficiency Tax",
		"Accounts Receivable / Delinquent Account",
		"Installment",
		"Partial Payment",
		"Full Payment",
	])
	const fieldLabels = [
		"DLN",
		"PSIC",
		"PSOC",
		"Calendar",
		"Fiscal",
		"Year Ended Month",
		"Year Ended Year",
		"1st Quarter",
		"2nd Quarter",
		"3rd Quarter",
		"4th Quarter",
		"Due Date",
		"No. of Sheets Attached",
		"ATC",
		"Return Period",
		"Tax Type Code",
		"BCS No. / Item No.",
		"Taxpayer Identification No.",
		"RDO Code",
		"Individual",
		"Non-Individual",
		"Line of Business / Occupation",
		"Taxpayer's Name",
		"Telephone Number",
		"Registered Address",
		"ZIP Code",
		"Self-Assessment",
		"Penalties",
		"Tax Deposit / Advance Payment",
		"Income Tax Second Installment (Individual)",
		"Other Voluntary Payment",
		"Others (Specify)",
		"Preliminary / Final Assessment / Deficiency Tax",
		"Accounts Receivable / Delinquent Account",
		"Installment",
		"No. of Installment",
		"Partial Payment",
		"Full Payment",
		"Basic Tax / Deposit / Advance Payment",
		"Surcharge",
		"Interest",
		"Compromise",
		"Taxpayer / Authorized Representative",
		"Title / Position of Signatory",
		"Head of Office",
		"Cash Amount",
		"Check Drawee Bank / Agency",
		"Check Number",
		"Check Date",
		"Check Amount",
		"Tax Debit Memo Number",
		"Tax Debit Memo Date",
		"Tax Debit Memo Amount",
		"Others Bank / Agency or Supporting Detail",
		"Others Number",
		"Others Date",
		"Others Amount",
		"Machine Validation / Revenue Official Receipt Details",
	]

	for (const label of fieldLabels) {
		const locator = checkboxLabels.has(label)
			? dialog.getByRole("checkbox", { name: label, exact: true })
			: dialog.getByLabel(label, { exact: true })
		await expect(locator).toBeVisible()
	}
})

test("preserves alphanumeric segmented values in the two-page filled PDF", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 0605 PDF preview"]')

	await dialog.getByLabel("DLN", { exact: true }).fill("DLNTEST0605")
	await dialog.getByLabel("Tax Type Code", { exact: true }).fill("Q7Z")
	await dialog.getByLabel("Taxpayer's Name", { exact: true }).fill("JUAN TEST")
	await dialog
		.getByLabel("Machine Validation / Revenue Official Receipt Details", { exact: true })
		.fill("VALIDATION TEST 0605")

	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 10_000,
	})

	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const download = await downloadPromise
	const filePath = await download.path()
	expect(filePath).toBeTruthy()

	const bytes = await readFile(filePath!)
	const pdf = await PDFDocument.load(bytes)
	expect(pdf.getPageCount()).toBe(2)

	const { stdout } = await execFileAsync("pdftotext", ["-f", "1", "-l", "1", filePath!, "-"])
	expect(stdout).toContain("DLNTEST0605")
	expect(stdout).toMatch(/Q\s*7\s*Z/)
	expect(stdout).toContain("JUAN TEST")
	expect(stdout).toContain("VALIDATION TEST 0605")
})

test("enforces printed limits, exclusive choices, and calculated totals", async ({ page }) => {
	const dialog = await openCreateModal(page)

	await dialog.getByLabel("Year Ended Year").fill("20A278")
	await expect(dialog.getByLabel("Year Ended Year")).toHaveValue("2027")

	await dialog.getByRole("checkbox", { name: "Fiscal", exact: true }).click()
	await expect(dialog.getByRole("checkbox", { name: "Fiscal", exact: true })).toBeChecked()
	await expect(dialog.getByRole("checkbox", { name: "Calendar", exact: true })).not.toBeChecked()

	await dialog.getByRole("checkbox", { name: "Partial Payment", exact: true }).click()
	await expect(dialog.getByRole("checkbox", { name: "Partial Payment", exact: true })).toBeChecked()
	await expect(
		dialog.getByRole("checkbox", { name: "Full Payment", exact: true })
	).not.toBeChecked()

	await dialog.getByLabel("Taxpayer Identification No.").fill("123-456-789-000-999")
	await expect(dialog.getByLabel("Taxpayer Identification No.")).toHaveValue("123456789000")

	await dialog.getByLabel("Basic Tax / Deposit / Advance Payment").fill("1250")
	await dialog.getByLabel("Surcharge").fill("250")
	await dialog.getByLabel("Interest").fill("125")
	await dialog.getByLabel("Compromise").fill("75")
	await expect(dialog.getByText("PHP 450.00", { exact: true })).toBeVisible()
	await expect(dialog.getByText("PHP 1,700.00", { exact: true })).toBeVisible()
})

test("keeps all Part III payment rows available simultaneously", async ({ page }) => {
	const dialog = await openCreateModal(page)

	await dialog.getByLabel("Cash Amount").fill("100")
	await dialog.getByLabel("Check Amount").fill("200")
	await dialog.getByLabel("Tax Debit Memo Amount").fill("300")
	await dialog.getByLabel("Others Amount").fill("400")

	await expect(dialog.getByLabel("Cash Amount")).toHaveValue("100")
	await expect(dialog.getByLabel("Check Amount")).toHaveValue("200")
	await expect(dialog.getByLabel("Tax Debit Memo Amount")).toHaveValue("300")
	await expect(dialog.getByLabel("Others Amount")).toHaveValue("400")
})

test("generates a fully populated calibration PDF", async ({ page }) => {
	const dialog = await openCreateModal(page)

	await dialog.getByLabel("Year Ended Month").selectOption("12")
	for (const [label, value] of [
		["DLN", "DLN-0605-TEST"],
		["PSIC", "123456"],
		["PSOC", "654321"],
		["Year Ended Year", "2027"],
		["Due Date", "2027-12-31"],
		["No. of Sheets Attached", "02"],
		["ATC", "MC200"],
		["Return Period", "2027-12-01"],
		["Tax Type Code", "IT"],
		["BCS No. / Item No.", "BCS-0605"],
		["Taxpayer Identification No.", "123456789000"],
		["RDO Code", "045"],
		["Line of Business / Occupation", "SOFTWARE"],
		["Taxpayer's Name", "QUANBY TEST CORPORATION"],
		["Telephone Number", "09171234567"],
		["Registered Address", "123 TEST STREET, MANILA"],
		["ZIP Code", "1000"],
		["Others (Specify)", "OTHER VOLUNTARY"],
		["No. of Installment", "2"],
		["Basic Tax / Deposit / Advance Payment", "1000"],
		["Surcharge", "250"],
		["Interest", "125"],
		["Compromise", "75"],
		["Taxpayer / Authorized Representative", "JUAN DELA CRUZ"],
		["Title / Position of Signatory", "TREASURER"],
		["Head of Office", "MARIA SANTOS"],
		["Cash Amount", "100"],
		["Check Drawee Bank / Agency", "TEST BANK"],
		["Check Number", "CHK001"],
		["Check Date", "2027-12-15"],
		["Check Amount", "200"],
		["Tax Debit Memo Number", "TDM001"],
		["Tax Debit Memo Date", "2027-12-16"],
		["Tax Debit Memo Amount", "300"],
		["Others Bank / Agency or Supporting Detail", "OTHER BANK"],
		["Others Number", "OTH001"],
		["Others Date", "2027-12-17"],
		["Others Amount", "400"],
		[
			"Machine Validation / Revenue Official Receipt Details",
			"TEST BANK BRANCH 001 2027-12-18 PHP 1450.00 TXN0605",
		],
	] as const) {
		await dialog.getByLabel(label, { exact: true }).fill(value)
	}

	for (const label of [
		"Fiscal",
		"2nd Quarter",
		"Non-Individual",
		"Penalties",
		"Tax Deposit / Advance Payment",
		"Income Tax Second Installment (Individual)",
		"Other Voluntary Payment",
		"Preliminary / Final Assessment / Deficiency Tax",
		"Accounts Receivable / Delinquent Account",
		"Installment",
		"Partial Payment",
	]) {
		const checkbox = dialog.getByRole("checkbox", { name: label, exact: true })
		if (!(await checkbox.isChecked())) await checkbox.click()
	}

	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const download = await downloadPromise
	const artifactPath = process.env.BIR_0605_ARTIFACT_PATH
	if (artifactPath) await download.saveAs(artifactPath)

	const filePath = artifactPath ?? (await download.path())
	expect(filePath).toBeTruthy()
	const pdf = await PDFDocument.load(await readFile(filePath!))
	expect(pdf.getPageCount()).toBe(2)
})
