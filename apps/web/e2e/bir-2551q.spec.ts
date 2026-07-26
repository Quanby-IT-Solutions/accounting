import { execFile } from "node:child_process"
import { readFile } from "node:fs/promises"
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
	await page.goto("/accounting/bir-forms/2551q")
	await page.getByRole("button", { name: "Create BIR Form 2551Q", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Create BIR Form No. 2551Q - Quarterly Percentage Tax Return",
	})
}

test.beforeEach(async ({ page }) => login(page))

test("covers every 2551Q section with prefilled fields and the approved modal layout", async ({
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
		"Schedule 1 - Computation of Tax",
	]) {
		await expect(dialog.locator(`[data-bir-2551q-section="${section}"]`)).toBeVisible()
	}

	const controls = dialog
		.getByTestId("bir-2551q-form-panel")
		.locator("input:not([type=checkbox]):not([readonly]), select, textarea")
	expect(await controls.count()).toBeGreaterThanOrEqual(70)
	for (let index = 0; index < (await controls.count()); index += 1) {
		expect(await controls.nth(index).inputValue(), `control ${index + 1}`).not.toBe("")
	}

	const formBox = await dialog.getByTestId("bir-2551q-form-panel").boundingBox()
	const previewBox = await dialog.getByTestId("bir-2551q-preview-panel").boundingBox()
	const share = formBox!.width / (formBox!.width + previewBox!.width)
	expect(share).toBeGreaterThan(0.38)
	expect(share).toBeLessThan(0.42)
	for (const grid of await dialog.locator("[data-bir-2551q-fields-grid]").all()) {
		const columns = await grid.evaluate(element =>
			window.getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
		)
		expect(columns.length).toBeLessThanOrEqual(2)
	}
})

test("updates the preview and downloads a populated two-page static 2551Q PDF", async ({
	page,
}) => {
	const dialog = await openModal(page)
	const preview = dialog.getByTitle("BIR Form 2551Q PDF preview")
	await expect(preview).toHaveAttribute("src", /^data:application\/pdf;base64,/, {
		timeout: 20_000,
	})
	const before = await preview.getAttribute("src")
	await dialog.getByLabel("Taxpayer's Name").fill("FINAL LIVE PREVIEW PERCENTAGE TAXPAYER")
	await expect.poll(async () => preview.getAttribute("src"), { timeout: 20_000 }).not.toBe(before)

	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const download = await downloadPromise
	let path = await download.path()
	if (process.env.BIR_2551Q_ARTIFACT_PATH) {
		await download.saveAs(process.env.BIR_2551Q_ARTIFACT_PATH)
		path = process.env.BIR_2551Q_ARTIFACT_PATH
	}
	expect(path).toBeTruthy()

	const pdf = await PDFDocument.load(await readFile(path!))
	expect(pdf.getPageCount()).toBe(2)
	expect(pdf.getForm().getFields()).toHaveLength(0)

	const { stdout } = await execFileAsync("pdftotext", ["-layout", path!, "-"])
	const compact = stdout.replace(/\s+/g, "")
	expect(compact).toContain("FINALLIVEPREVIEWPERCENTAGETAXPAYER")
	expect(compact).toContain("PERCENTAGE-TAX@QUANBY.COM")
	expect(compact).toContain("QUARTERLYPERCENTAGETAX")
	expect(compact).toContain("CREDIT2500.00")
	for (const expected of ["PT 010", "PT 040", "BDA-2551Q-001"]) {
		expect(compact).toContain(expected.replaceAll(" ", ""))
	}
})
