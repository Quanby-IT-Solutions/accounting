import { expect, type Page } from "@playwright/test"

/** Sign in through the public form using a seeded review account. */
export async function loginWithEmail(
	page: Page,
	email = "admin@quanby.com",
	password = "password123"
) {
	await page.goto("/login", { waitUntil: "domcontentloaded" })
	await page.getByLabel("Email Address", { exact: true }).fill(email)
	await page.getByLabel("Password", { exact: true }).fill(password)
	await page.getByRole("button", { name: "Sign in with email", exact: true }).click()
	await expect(page).not.toHaveURL(/\/login(?:\?.*)?$/, { timeout: 30_000 })
}
