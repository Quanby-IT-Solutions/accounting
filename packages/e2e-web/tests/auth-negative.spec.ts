import { expect, test } from "@playwright/test"

import { SESSION_COOKIE } from "../constants"
import { demoAccount, NORTH_ADMIN, submitSignIn } from "../fixtures"

test("wrong credentials show the generic error and set no session cookie", async ({ page }) => {
	const { email } = demoAccount(NORTH_ADMIN)
	const response = await submitSignIn(page, email, "not-the-password-1A!")
	expect(response.status()).toBeGreaterThanOrEqual(400)

	// Next.js adds an empty route-announcer alert; match the form's alert by text.
	await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText("Invalid username and/or password")
	await expect(page).toHaveURL(/\/login/)
	const cookies = await page.context().cookies()
	expect(cookies.some(c => SESSION_COOKIE.test(c.name))).toBe(false)
})
