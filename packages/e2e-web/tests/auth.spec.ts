import { expect, test } from "@playwright/test"

import { SESSION_COOKIE } from "../constants"
import { NORTH_ADMIN, signInAs } from "../fixtures"

test("the North client administrator signs in and reaches the dashboard workspace", async ({ page }) => {
	const account = await signInAs(page, NORTH_ADMIN)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	await page.goto("/dashboard")
	await expect(page).toHaveURL(/\/dashboard/)

	// The shell shows the active branch workspace and the signed-in account.
	// It doesn't print the company name; the account belongs to one company.
	const branch = page.getByRole("combobox", { name: "Branch workspace" })
	await expect(branch).toBeVisible()
	await expect(branch.locator("option:checked")).toHaveText(/Head Office/)
	await expect(page.getByText(account.name)).toBeVisible()

	const session = (await page.context().cookies()).find(c => SESSION_COOKIE.test(c.name))
	expect(session, "session cookie").toBeDefined()
	expect(session!.httpOnly, "session cookie is HttpOnly").toBe(true)
})

test("a signed-out visitor is sent to sign in", async ({ page }) => {
	await page.goto("/dashboard")
	await expect(page).toHaveURL(/\/login/)
})
