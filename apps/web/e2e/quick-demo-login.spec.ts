import { expect, test } from "@playwright/test"

test("login requires credentials and exposes no demo shortcuts", async ({ page }) => {
	await page.goto("/login")
	await expect(page.getByLabel("Email Address", { exact: true })).toHaveValue("")
	await expect(page.getByLabel("Password", { exact: true })).toHaveValue("")
	await expect(page.getByRole("button", { name: /demo|quick login/i })).toHaveCount(0)
	await expect(page.getByText(/Choose a demo workspace|Demo access|password123/i)).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Sign in with email", exact: true })).toBeEnabled()
	await expect(page.getByRole("button", { name: "Forgot password?", exact: true })).toBeVisible()
})

test("the standard email and password form submits the entered credentials", async ({ page }) => {
	let submitted: unknown
	await page.route("**/auth/sign-in/email", async route => {
		submitted = route.request().postDataJSON()
		await route.fulfill({
			status: 401,
			json: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" },
		})
	})
	await page.goto("/login")
	await page.getByLabel("Email Address", { exact: true }).fill("reviewer@example.invalid")
	await page.getByLabel("Password", { exact: true }).fill("entered-review-password")
	await page.getByRole("button", { name: "Sign in with email", exact: true }).click()
	await expect(
		page.getByRole("alert").filter({ hasText: "Invalid username and/or password" })
	).toContainText("Invalid username and/or password")
	expect(submitted).toMatchObject({
		email: "reviewer@example.invalid",
		password: "entered-review-password",
	})
	await expect(page).toHaveURL(/\/login$/)
})
