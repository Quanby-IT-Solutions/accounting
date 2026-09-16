/* eslint-disable no-restricted-properties */
import { expect, test } from "@playwright/test"

test.skip(
	!process.env.PLAYWRIGHT_BASE_URL || !process.env.OPENING_TEST_EMAIL,
	"Requires an isolated new company fixture"
)
test("company accounts, modal balances, persistence and setup completion", async ({ page }) => {
	const base = new URL(test.info().project.use.baseURL!).origin
	const login = await page.request.post("/api/v1/auth/sign-in/email", {
		headers: { Origin: base },
		data: { email: process.env.OPENING_TEST_EMAIL, password: "password123" },
	})
	expect(login.ok()).toBeTruthy()
	const accountResponse = await page.request.get(
		"/api/setup/module-records?module=chart-of-accounts"
	)
	const payable = (await accountResponse.json()).records.find((row: { accountCode: string }) =>
		["2000", "20011"].includes(row.accountCode)
	)
	expect(payable).toBeTruthy()
	const renamed = await page.request.patch(`/api/v1/setup/records/accounts/${payable.id}`, {
		data: { ...payable, accountCode: "20011" },
	})
	expect(renamed.ok()).toBeTruthy()

	await page.goto("/accounting/opening-trial-balance", { waitUntil: "domcontentloaded" })
	await expect(page.getByText("No opening balances yet.", { exact: false })).toBeVisible()
	await expect(page.locator("table input")).toHaveCount(0)
	for (const [code, side] of [
		["1010", "debit"],
		["3100", "credit"],
	]) {
		await page.getByRole("button", { name: "Add Opening Balance", exact: true }).click()
		await page.locator("#opening-account").selectOption(code!)
		await page.locator("#opening-" + side).fill("1250")
		await page.locator("#opening-notes").fill("Opening QA " + code)
		await page.getByRole("button", { name: "Add Balance", exact: true }).click()
		await expect(page.getByRole("dialog")).toHaveCount(0)
		await page.reload()
		await expect(page.getByRole("row").filter({ hasText: "Opening QA " + code })).toContainText(
			"1,250.00"
		)
	}
	await expect(
		page.getByRole("button", { name: "Save Opening Balances", exact: true })
	).toHaveCount(0)
	await page.reload()
	await expect(page.getByRole("row").filter({ hasText: "Opening QA 1010" })).toContainText(
		"1,250.00"
	)
	await expect(page.getByRole("row").filter({ hasText: "Opening QA 3100" })).toContainText(
		"1,250.00"
	)
	const persisted = await page.request.get("/api/accounting/opening-trial-balance")
	expect((await persisted.json()).rows).toHaveLength(2)
	await page.getByRole("button", { name: "Finish Setup", exact: true }).click()
	await page.waitForURL("**/dashboard")
	const state = await page.request.get("/api/v1/setup/state")
	expect((await state.json()).isComplete).toBe(true)
})
