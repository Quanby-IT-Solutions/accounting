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
	await page.goto("/accounting/bir-forms/2000-dst")
	await page.getByRole("button", { name: "Create BIR Form 2000-DST", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 2000 - Monthly Documentary Stamp Tax Declaration/Return",
	})
}

test.beforeEach(async ({ page }) => login(page))

test("covers every 2000-DST section with prefilled fields and the approved modal layout", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 })
	const dialog = await openModal(page)
	for (const section of [
		"Return Details",
		"Part I - Background Information",
		"Other Party and Mode of Affixture",
		"Part II - Computation of Payable",
		"Declaration and Signatories",
		"Part III - Details of Payment",
		"Schedule 1 - Taxes Due for the Month",
		"Schedule 2 - Constructive Affixture",
		"Schedule 3 - DST Payments and Purchases",
		"Schedule 4 - Loose Documentary Stamps",
	]) {
		await expect(dialog.locator(`[data-bir-2000-dst-section="${section}"]`)).toBeVisible()
	}

	const controls = dialog
		.getByTestId("bir-2000-dst-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")
	expect(await controls.count()).toBeGreaterThanOrEqual(60)
	for (let index = 0; index < (await controls.count()); index += 1) {
		expect(await controls.nth(index).inputValue(), `control ${index + 1}`).not.toBe("")
	}

	const formBox = await dialog.getByTestId("bir-2000-dst-form-panel").boundingBox()
	const previewBox = await dialog.getByTestId("bir-2000-dst-preview-panel").boundingBox()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)
	for (const grid of await dialog.locator("[data-bir-2000-dst-fields-grid]").all()) {
		const columns = await grid.evaluate(element =>
			window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
		)
		expect(columns.length).toBeLessThanOrEqual(2)
	}
})

test("updates the preview and downloads a populated two-page static 2000-DST PDF", async ({
	page,
}) => {
	const dialog = await openModal(page)
	const preview = dialog.getByTitle("BIR Form 2000-DST PDF preview")
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 20_000,
	})
	const before = await preview.getAttribute("src")
	await dialog.getByLabel("Taxpayer's Name").fill("FINAL LIVE PREVIEW DOCUMENTARY TAXPAYER")
	await expect.poll(async () => preview.getAttribute("src"), { timeout: 20_000 }).not.toBe(before)

	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const path = await (await downloadPromise).path()
	expect(path).toBeTruthy()
	if (process.env.BIR_2000_DST_ARTIFACT_PATH) {
		await copyFile(path!, process.env.BIR_2000_DST_ARTIFACT_PATH)
	}

	const pdf = await PDFDocument.load(await readFile(path!))
	expect(pdf.getPageCount()).toBe(2)
	expect(pdf.getForm().getFields()).toHaveLength(0)

	const { stdout } = await execFileAsync("pdftotext", ["-layout", path!, "-"])
	const normalized = stdout.replace(/\s+/g, " ")
	const compact = stdout.replace(/\s+/g, "")
	expect(compact).toContain("FINALLIVEPREVIEWDOCUMENTARYTAXPAYER")
	expect(compact).toContain("ACCOUNTING@QUANBY.COM")
	for (const expected of ["DS 102", "DST-CONSTRUCTIVE-001", "DST-EFPS-001", "RCO-045"]) {
		expect(normalized).toContain(expected)
	}
})
