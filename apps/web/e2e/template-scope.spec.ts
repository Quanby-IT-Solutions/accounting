/* eslint-disable no-restricted-properties */
import { expect, test } from "@playwright/test"

test.skip(
	!process.env.PLAYWRIGHT_BASE_URL || !process.env.SETUP_TEST_EMAIL,
	"Requires isolated QA workspace"
)
test("company scope controls invoice title and simplified form saves", async ({ page }) => {
	const base = new URL(test.info().project.use.baseURL!).origin
	const login = await page.request.post("/api/v1/auth/sign-in/email", {
		headers: { Origin: base },
		data: { email: process.env.SETUP_TEST_EMAIL, password: "password123" },
	})
	expect(login.ok()).toBeTruthy()
	const response = await page.request.get("/api/setup/module-records?module=company-profile")
	const original = (await response.json()).records[0]
	expect(original).toBeTruthy()
	const runId = Date.now()
	try {
		for (const [scope, title] of [
			["Goods", "Sales Invoice"],
			["Service", "Service Invoice"],
			["Goods and Services", "Sales Invoice"],
		]) {
			const saved = await page.request.post("/api/v1/setup/save-step", {
				data: { step: "company", draft: { ...original, issuingScope: scope } },
			})
			expect(saved.ok(), await saved.text()).toBeTruthy()
			await page.goto("/accounting/receipt-template", { waitUntil: "domcontentloaded" })
			await expect(page.locator("#receipt-brand")).not.toHaveValue("")
			const control = page.locator("#receipt-title")
			if (scope === "Goods and Services") {
				await expect(control).toHaveJSProperty("tagName", "SELECT")
				await expect(control.locator("option")).toHaveText(["Sales Invoice", "Service Invoice"])
				await control.selectOption("Service Invoice")
			} else {
				await expect(control).toHaveValue(title!)
				await expect(control).toHaveAttribute("readonly", "")
			}
			await expect(
				page.locator("#receipt-logo-url, #receipt-logo-alt, #receipt-footer")
			).toHaveCount(0)
			await expect(page.getByText("Display Options", { exact: true })).toHaveCount(0)
			await page.locator("#receipt-brand").fill(`Scope QA ${scope} ${runId}`)
			await page.getByRole("button", { name: "Save Template", exact: true }).click()
			await expect(page.getByText("Unsaved", { exact: true })).toHaveCount(0)
			await page.reload({ waitUntil: "domcontentloaded" })
			await expect(page.locator("#receipt-brand")).toHaveValue(`Scope QA ${scope} ${runId}`)
			await expect(control).toHaveValue(scope === "Goods and Services" ? "Service Invoice" : title!)
		}
	} finally {
		await page.request.post("/api/v1/setup/save-step", {
			data: { step: "company", draft: original },
		})
	}
})

test("template stays hidden during company loading and failed loads can retry", async ({
	page,
}) => {
	const base = new URL(test.info().project.use.baseURL!).origin
	await page.request.post("/api/v1/auth/sign-in/email", {
		headers: { Origin: base },
		data: { email: process.env.SETUP_TEST_EMAIL, password: "password123" },
	})
	let release!: () => void
	const pending = new Promise<void>(resolve => {
		release = resolve
	})
	let fail = true
	await page.route("**/api/setup/issuing-scope", async route => {
		await pending
		if (fail)
			await route.fulfill({
				status: 500,
				contentType: "application/json",
				body: JSON.stringify({ message: "Temporary failure" }),
			})
		else await route.continue()
	})
	await page.goto("/accounting/receipt-template", { waitUntil: "domcontentloaded" })
	await expect(page.getByRole("status", { name: "Loading setup page" })).toBeVisible()
	await expect(page.locator("#receipt-brand")).toHaveCount(0)
	await expect(page.getByText("Live Preview", { exact: true })).toHaveCount(0)
	release()
	await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeVisible()
	await expect(page.locator("#receipt-brand")).toHaveCount(0)
	fail = false
	await page.getByRole("button", { name: "Retry", exact: true }).click()
	await expect(page.locator("#receipt-brand")).not.toHaveValue("")
	await expect(page.getByText("Live Preview", { exact: true })).toBeVisible()
})
