import { expect, test } from "@playwright/test"

test("a stored session opens the dashboard without signing in again", async ({ page }) => {
	await page.goto("/dashboard")
	await expect(page).toHaveURL(/\/dashboard/)
	await expect(page.getByRole("button", { name: "Sign in with email" })).toHaveCount(0)
})
