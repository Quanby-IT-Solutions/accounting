import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /Super Administrator/ }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

test("Branch Setup route redirects to Company Profile", async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await page.goto("/accounting/branch-setup")
	await expect(page).toHaveURL(/\/accounting\/company-profile$/)
	await expect(page.getByRole("heading", { name: "Company Profile" })).toBeVisible()
})
