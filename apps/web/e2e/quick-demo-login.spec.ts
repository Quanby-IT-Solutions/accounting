/* eslint-disable no-restricted-properties */
import { expect, test } from "@playwright/test"

test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Use a seeded demo server")
for (const name of ["Complete demo", "Setup demo", "Chrisma setup"]) {
	test(`quick login: ${name}`, async ({ page }) => {
		await page.goto("/login")
		await page.getByRole("button", { name: "Open demo accounts" }).click()
		const response = page.waitForResponse(res => res.url().includes("/auth/sign-in/email"))
		await page.getByRole("button", { name: new RegExp(name) }).click()
		expect((await response).status()).toBe(200)
		await expect(page).toHaveURL(/\/(dashboard|accounting\/company-profile)(?:\?.*)?$/)
		await expect(page.getByText("Checking your profile", { exact: false })).toHaveCount(0)
	})
}
