import { expect, test, type Page } from "@playwright/test"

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
	const generatedRow = page.getByRole("row", { name: /Posted books/ }).first()
	await expect(generatedRow).toBeVisible()
	await generatedRow.getByRole("button", { name: "Open", exact: true }).click()
	return page.getByRole("dialog", {
		name: "Review system-generated BIR Form No. 2550Q - Quarterly Value-Added Tax Return",
	})
}

test.beforeEach(async ({ page }) => {
	await login(page)
	// Exercise an editable snapshot without modifying any saved return.
	await page.route("**/api/v1/bir-forms?**", async route => {
		const response = await route.fetch()
		const records = await response.json()
		await route.fulfill({
			json: records.map((record: Record<string, unknown>) => ({ ...record, status: "generated" })),
		})
	})
})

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

	await expect(
		dialog.getByText(/Book totals are filled from the saved Sales and Purchases Book snapshot/)
	).toBeVisible()
	await expect(dialog.getByLabel("31A VATable Sales")).toHaveAttribute("readonly", "")
	await expect(dialog.getByLabel("44B Domestic Purchases Input Tax")).toHaveAttribute(
		"readonly",
		""
	)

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

test("updates the preview for a system-generated 2550Q draft", async ({ page }) => {
	const dialog = await openModal(page)
	const preview = dialog.getByTitle("BIR Form 2550Q PDF preview")
	await expect(preview).toHaveAttribute("src", /^blob:/, {
		timeout: 20_000,
	})
	const before = await preview.getAttribute("src")
	await dialog.getByLabel("Taxpayer's Name").fill("FINAL LIVE PREVIEW VAT TAXPAYER")
	await expect
		.poll(async () => ((await preview.count()) ? await preview.getAttribute("src") : before), {
			timeout: 20_000,
		})
		.not.toBe(before)

	await expect(dialog.getByLabel("31A VATable Sales")).toHaveAttribute("readonly", "")
})
