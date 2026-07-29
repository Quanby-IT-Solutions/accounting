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
	expect(compact).toContain("QUARTERLYPERCENTAGE")
	expect(compact).toContain("CREDIT2500.00")
	for (const expected of ["PT 010", "PT 040", "51Q001"]) {
		expect(compact).toContain(expected.replaceAll(" ", ""))
	}
})

test("uses the same Helvetica overlay face as the validated 0605 form", async ({ page }) => {
	const dialog = await openModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const download = await downloadPromise
	const filePath = await download.path()
	expect(filePath).toBeTruthy()

	const { stdout } = await execFileAsync("pdffonts", [filePath!])
	expect(stdout).toMatch(/\bHelvetica\b/)
	expect(stdout).not.toMatch(/NotoSans/)
})

test("keeps local 2551Q overlays on their intended bottom baselines", async ({ page }) => {
	const dialog = await openModal(page)
	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const download = await downloadPromise
	const filePath = await download.path()
	expect(filePath).toBeTruthy()

	const { stdout } = await execFileAsync("pdftotext", ["-bbox", filePath!, "-"])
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
		{ label: "TIN", text: "1", xMin: 225, xMax: 226, fieldBottom: 177.86 },
		{ label: "Tax relief detail", text: "CREATE", xMin: 364, xMax: 366, fieldBottom: 303.05 },
		{ label: "Total tax credit", text: "2", xMin: 481, xMax: 482, fieldBottom: 464.35 },
	] as const) {
		const word = words.find(
			item => item.text === target.text && item.xMin >= target.xMin && item.xMin <= target.xMax
		)
		expect(word, `${target.label} overlay should be present`).toBeTruthy()
		expect(
			Math.abs(target.fieldBottom - word!.yMax - 2.5),
			`${target.label} overlay should share the 0605 bottom baseline`
		).toBeLessThan(0.1)
	}

	const yearEndedCells = [
		[136.578125, 150.378906],
		[150.621094, 164.421875],
		[165.019531, 178.820312],
		[178.941406, 192.980469],
		[193.21875, 207.164062],
		[207.410156, 221.210938],
	] as const
	for (const [index, [left, right]] of yearEndedCells.entries()) {
		const character = "122027"[index]!
		const word = words.find(
			item =>
				item.text === character &&
				item.xMin >= left &&
				item.xMax <= right &&
				item.yMax > 137 &&
				item.yMax < 144.62
		)
		expect(word, `Year Ended digit ${index + 1} should be inside its measured cell`).toBeTruthy()
		expect(
			Math.abs((word!.xMin + word!.xMax) / 2 - (left + right) / 2),
			`Year Ended digit ${index + 1} should be centered in its measured cell`
		).toBeLessThan(0.05)
		expect(
			word!.yMax - word!.yMin,
			`Year Ended digit ${index + 1} should match 0605's readable character height`
		).toBeGreaterThan(7.2)
	}

	for (const target of [
		{
			label: "Year Ended month",
			text: "1",
			left: 136.578125,
			right: 150.378906,
			fieldBottom: 144.621094,
			bottomGap: 0.8,
		},
		{
			label: "Number of sheets",
			text: "0",
			left: 505.3,
			right: 519.34,
			fieldBottom: 144.62,
			bottomGap: 2.5,
		},
		{
			label: "TIN",
			text: "1",
			left: 220.61,
			right: 234.93,
			fieldBottom: 177.86,
			bottomGap: 2.5,
		},
		{
			label: "RDO code",
			text: "0",
			left: 547.18,
			right: 561.26,
			fieldBottom: 177.86,
			bottomGap: 2.5,
		},
		{
			label: "Taxpayer name",
			text: "Q",
			left: 23.18,
			right: 37.35,
			fieldBottom: 207.5,
			bottomGap: 2.5,
		},
		{
			label: "Registered address",
			text: "1",
			left: 23.18,
			right: 37.35,
			fieldBottom: 236.2,
			bottomGap: 2.5,
		},
		{
			label: "ZIP code",
			text: "1",
			left: 532.9,
			right: 547.03,
			fieldBottom: 254.42,
			bottomGap: 2.5,
		},
		{
			label: "Contact number",
			text: "0",
			left: 23.76,
			right: 37.79,
			fieldBottom: 284.21,
			bottomGap: 2.5,
		},
		{
			label: "Email address",
			text: "P",
			left: 192.62,
			right: 206.79,
			fieldBottom: 284.21,
			bottomGap: 2.5,
		},
	] as const) {
		const word = words.find(
			item =>
				item.text === target.text &&
				item.xMin >= target.left &&
				item.xMax <= target.right &&
				item.yMax > target.fieldBottom - 12 &&
				item.yMax < target.fieldBottom
		)
		expect(word, `${target.label} overlay should be present in its printed cell`).toBeTruthy()
		expect(
			Math.abs((word!.xMin + word!.xMax) / 2 - (target.left + target.right) / 2),
			`${target.label} overlay should be centered in its printed cell`
		).toBeLessThan(0.1)
		expect(
			Math.abs(target.fieldBottom - word!.yMax - target.bottomGap),
			`${target.label} overlay should use its intended bottom gap`
		).toBeLessThan(0.1)
	}
})
