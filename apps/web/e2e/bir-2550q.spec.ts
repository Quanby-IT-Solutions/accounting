import { execFile } from "node:child_process"
import { copyFile, readFile } from "node:fs/promises"
import { promisify } from "node:util"
import { expect, test, type Page } from "@playwright/test"
import { PDFDocument } from "pdf-lib"

const execFileAsync = promisify(execFile)

async function login(page: Page) {
	await page.goto("/login")
	const apiUrl = new URL(page.url())
	apiUrl.port = String(Number(apiUrl.port) - 1)
	apiUrl.pathname = "/api/v1/auth/sign-in/email"
	const response = await page.request.post(apiUrl.toString(), {
		data: { email: "admin@quanby.com", password: "password123" },
	})
	expect(response.ok()).toBeTruthy()
	await page.goto("/dashboard")
}

async function openModal(page: Page) {
	await page.goto("/accounting/bir-forms/2550q")
	await page.getByRole("button", { name: "Create BIR Form 2550Q", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 2550Q - Quarterly Value-Added Tax Return",
	})
}

test.beforeEach(async ({ page }) => login(page))

test("covers every 2550Q section with prefilled fields and the approved modal layout", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openModal(page)
	for (const section of [
		"Return Details",
		"Part I - Background Information",
		"Part II - Total Tax Payable",
		"Declaration and Signatories",
		"Part III - Details of Payment",
		"Part IV - Sales and Output Tax",
		"Part IV - Allowable Input Tax",
		"Part IV - Current Transactions",
		"Part IV - Input Tax Adjustments",
		"Part V - Schedule 1 Capital Goods",
		"Part V - Schedule 2 VAT Exempt Sales",
		"Part V - Schedule 3 Creditable VAT Withheld",
		"Part V - Schedule 4 Advance VAT Payments",
	]) {
		await expect(dialog.locator(`[data-bir-2550q-section="${section}"]`)).toBeVisible()
	}

	const controls = dialog
		.getByTestId("bir-2550q-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")
	expect(await controls.count()).toBeGreaterThanOrEqual(90)
	for (let index = 0; index < (await controls.count()); index += 1) {
		expect(await controls.nth(index).inputValue(), `control ${index + 1}`).not.toBe("")
	}

	const formBox = await dialog.getByTestId("bir-2550q-form-panel").boundingBox()
	const previewBox = await dialog.getByTestId("bir-2550q-preview-panel").boundingBox()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)
	for (const grid of await dialog.locator("[data-bir-2550q-fields-grid]").all()) {
		const columns = await grid.evaluate(element =>
			window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
		)
		expect(columns.length).toBeLessThanOrEqual(2)
	}
})

test("updates the preview and downloads a populated two-page static 2550Q PDF", async ({
	page,
}) => {
	test.setTimeout(120_000)
	const dialog = await openModal(page)
	const preview = dialog.getByTitle("BIR Form 2550Q PDF preview")
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 20_000,
	})
	const before = await preview.getAttribute("src")
	await dialog.getByLabel("Taxpayer's Name").fill("FINAL LIVE PREVIEW VAT TAXPAYER")
	await expect.poll(async () => preview.getAttribute("src"), { timeout: 20_000 }).not.toBe(before)

	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const path = await (await downloadPromise).path()
	expect(path).toBeTruthy()
	if (process.env.BIR_2550Q_ARTIFACT_PATH) {
		await copyFile(path!, process.env.BIR_2550Q_ARTIFACT_PATH)
	}

	const pdf = await PDFDocument.load(await readFile(path!))
	expect(pdf.getPageCount()).toBe(2)
	expect(pdf.getForm().getFields()).toHaveLength(0)

	const { stdout } = await execFileAsync("pdftotext", ["-layout", path!, "-"])
	const normalized = stdout.replace(/\s+/g, " ")
	const compact = stdout.replace(/\s+/g, "")
	expect(compact).toContain("FINALLIVEPREVIEWVATTAXPAYER")
	expect(compact).toContain("ADMIN@QUANBY.COM")
	for (const expected of [
		"CAPITAL SERVER",
		"QUANBY RETAIL HOLDINGS",
		"QUANBY MILLING CORPORATION",
		"VAT-WH-2027-Q1",
	]) {
		expect(normalized).toContain(expected)
	}
})
