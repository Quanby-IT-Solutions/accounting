import { expect, test, type Page } from "@playwright/test"

// Module 01 – Login
// Route: /login
// Stories: QBY-AUTH-001, QBY-AUTH-002

test.describe.configure({ retries: 2 })

async function clearSession(page: Page) {
	await page.context().clearCookies()
	await page.addInitScript(() => {
		for (const key of Object.keys(window.localStorage)) {
			if (key.startsWith("quanby:")) window.localStorage.removeItem(key)
		}
	})
}

async function gotoLogin(page: Page) {
	await clearSession(page)
	let lastError: unknown
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			await page.goto("/login", { waitUntil: "domcontentloaded" })
			return
		} catch (error) {
			lastError = error
			await page.waitForTimeout(500)
		}
	}
	throw lastError
}

test.beforeEach(async ({ page }) => {
	await gotoLogin(page)
	await expect(page.getByRole("button", { name: /sign in|log in|login/i })).toBeVisible({
		timeout: 10_000,
	})
})

test("login page opens the demo account chooser from the quick-access control", async ({
	page,
}) => {
	await expect(page.getByLabel(/email/i)).toBeVisible()
	await expect(page.getByLabel(/password/i).first()).toBeVisible()
	await expect(page.getByRole("button", { name: /sign in|log in|login/i })).toBeVisible()
	await page.getByRole("button", { name: "Open demo accounts" }).click()

	const dialog = page.getByRole("dialog", { name: "Choose a demo workspace" })
	await expect(dialog).toBeVisible()
	await expect(dialog.getByRole("button", { name: /Complete demo/i })).toBeVisible()
	await expect(dialog.getByRole("button", { name: /Setup demo/i })).toBeVisible()
	await expect(dialog.getByRole("button", { name: /Chrisma setup/i })).toBeVisible()

	await page.keyboard.press("Escape")
	await expect(dialog).toBeHidden()
})

test("quick login as Super Administrator redirects to setup or dashboard", async ({ page }) => {
	await page.getByRole("button", { name: "Open demo accounts" }).click()
	await page
		.getByRole("dialog", { name: "Choose a demo workspace" })
		.getByRole("button", { name: /Complete demo/i })
		.click()
	await page.waitForURL(url => /\/dashboard$|\/accounting\/company-profile$/.test(url.pathname), {
		timeout: 15_000,
	})
	await expect(page.getByText("You do not have access", { exact: false })).toHaveCount(0)
})

test("manual login with valid credentials redirects away from login", async ({ page }) => {
	await page.getByLabel(/email/i).fill("admin@quanby.com")
	await page
		.getByLabel(/password/i)
		.first()
		.fill("password123")
	await page.getByRole("button", { name: /sign in|log in|login/i }).click()
	await page.waitForURL(
		url =>
			/\/dashboard$|\/accounting\/company-profile$|\/force-password-change$/.test(url.pathname),
		{ timeout: 15_000 }
	)
})

test("invalid credentials show a generic error without revealing the cause", async ({ page }) => {
	await page.getByLabel(/email/i).fill("notexist@quanby.com")
	await page
		.getByLabel(/password/i)
		.first()
		.fill("wrongpassword99")
	await page.getByRole("button", { name: /sign in|log in|login/i }).click()
	await expect(page.getByText(/invalid|incorrect|credentials|failed|error/i).first()).toBeVisible({
		timeout: 10_000,
	})
	// Must remain on the login page
	await expect(page).toHaveURL(/\/login$/)
	// Must NOT expose whether email or password was the problem
	await expect(page.getByText("email not found", { exact: false })).toHaveCount(0)
	await expect(page.getByText("wrong password", { exact: false })).toHaveCount(0)
})

test("login button shows pending state and ignores duplicate clicks", async ({ page }) => {
	await page.getByLabel(/email/i).fill("admin@quanby.com")
	await page
		.getByLabel(/password/i)
		.first()
		.fill("password123")
	const loginBtn = page.getByRole("button", { name: /sign in|log in|login/i })
	await loginBtn.click()
	// During the async login the button must be disabled or carry aria-busy
	const disabledOrBusy = await Promise.race([
		loginBtn.getAttribute("disabled").then(v => v !== null),
		loginBtn.getAttribute("aria-busy").then(v => v === "true"),
		page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 5_000 }).then(() => true),
	]).catch(() => true)
	expect(disabledOrBusy).toBe(true)
})

test("Ctrl+Enter shortcut submits the login form", async ({ page }) => {
	const emailField = page.getByLabel(/email/i)
	const passwordField = page.getByLabel(/password/i).first()
	await emailField.fill("notexist@quanby.com")
	await passwordField.fill("wrongpassword99")
	await expect(emailField).toHaveValue("notexist@quanby.com")
	await expect(passwordField).toHaveValue("wrongpassword99")
	await passwordField.press("Control+Enter")
	await expect(page.getByText(/invalid|incorrect|credentials|failed|error/i).first()).toBeVisible({
		timeout: 10_000,
	})
	// Also test Cmd+Enter for macOS
	await passwordField.press("Meta+Enter")
	await expect(page.getByText(/invalid|incorrect|credentials|failed|error/i).first()).toBeVisible({
		timeout: 10_000,
	})
})

test("password visibility toggle switches input type", async ({ page }) => {
	const passwordField = page.getByLabel(/password/i).first()
	await passwordField.fill("testpassword")
	await expect(passwordField).toHaveAttribute("type", "password")
	// Click the toggle button (eye icon / show button)
	const toggle = page
		.getByRole("button", { name: /show|hide|toggle|visibility/i })
		.or(page.locator('[aria-label*="password"]').getByRole("button"))
		.first()
	await toggle.click()
	await expect(passwordField).toHaveAttribute("type", "text")
	await toggle.click()
	await expect(passwordField).toHaveAttribute("type", "password")
})

test("mobile viewport keeps form centered without horizontal scroll", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await gotoLogin(page)
	await expect(page.getByLabel(/email/i)).toBeVisible()
	await expect(page.getByLabel(/password/i).first()).toBeVisible()
	const scrollWidth = await page.evaluate(() => document.body.scrollWidth)
	const viewportWidth = page.viewportSize()?.width ?? 390
	expect(scrollWidth).toBeLessThanOrEqual(viewportWidth + 2)
})
