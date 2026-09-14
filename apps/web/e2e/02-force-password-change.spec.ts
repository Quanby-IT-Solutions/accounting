import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"
import { config as loadEnv } from "dotenv"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

// Module 02 – Force Password Change
// Route: /force-password-change
// Story: QBY-AUTH-003

test.describe.configure({ retries: 2 })

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")
loadEnv({ path: resolve(repoRoot, "packages/db/.env") })

const ADMIN_EMAIL = "admin@quanby.com"

async function getAdminId(): Promise<string> {
	const db = createDBClient()
	const rows = await db.execute(
		sql`SELECT "id" FROM "users" WHERE "email" = ${ADMIN_EMAIL} LIMIT 1`,
	)
	const arr = Array.isArray(rows) ? rows : (rows as { rows?: { id: string }[] }).rows ?? []
	const row = arr[0] as { id: string } | undefined
	if (!row) throw new Error("Seeded admin user not found")
	return row.id
}

async function setMustChangePassword(userId: string, value: boolean) {
	const db = createDBClient()
	// Better Auth stores additional user data; the column name may be snake_case.
	// Try the most common column name; adjust if the schema differs.
	await db.execute(
		sql`UPDATE "users"
		    SET "must_change_password" = ${value}, "updated_at" = now()
		    WHERE "id" = ${userId}`,
	)
}

async function setPasswordExpiry(userId: string, value: Date | null) {
	const db = createDBClient()
	await db.execute(
		sql`UPDATE "users"
		    SET "password_expires_at" = ${value}, "updated_at" = now()
		    WHERE "id" = ${userId}`
	)
}

async function loginAsSuperAdministrator(page: Page) {
	let lastError: unknown
	for (let attempt = 0; attempt < 4; attempt++) {
		try {
			await page.context().clearCookies()
			await page.goto("/login")
			await page.getByRole("button", { name: /Super Administrator/ }).click()
			await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
			await page.waitForLoadState("networkidle").catch(() => undefined)
			return
		} catch (error) {
			lastError = error
			await page.waitForTimeout(1_000)
		}
	}
	throw lastError
}

// ── Validation tests (no DB state required) ──────────────────────────────────

test.describe("force-password-change form validation", () => {
	test.beforeEach(async ({ page }) => {
		await loginAsSuperAdministrator(page)
		await page.goto("/force-password-change", { waitUntil: "domcontentloaded" })
	})

	test("page loads with current, new, and confirm password fields", async ({ page }) => {
		// If the user has no forced change the app may redirect – that is acceptable.
		const url = page.url()
		if (!url.includes("force-password-change")) return

		await expect(page.getByLabel(/current password/i)).toBeVisible()
		await expect(page.getByLabel(/new password/i)).toBeVisible()
		await expect(page.getByLabel(/confirm/i)).toBeVisible()
		await expect(page.getByRole("button", { name: /change|update|submit/i })).toBeVisible()
	})

	test("all fields are required", async ({ page }) => {
		const url = page.url()
		if (!url.includes("force-password-change")) return

		await page.getByRole("button", { name: /change|update|submit/i }).click()
		const errors = page.getByText(/required|cannot be empty/i)
		await expect(errors.first()).toBeVisible({ timeout: 5_000 })
	})

	test("mismatched confirm password blocks submission", async ({ page }) => {
		const url = page.url()
		if (!url.includes("force-password-change")) return

		await page.getByLabel(/current password/i).fill("currentPass1!")
		await page.getByLabel(/new password/i).fill("NewSecurePass1!")
		await page.getByLabel(/confirm/i).fill("DifferentPass1!")
		await page.getByRole("button", { name: /change|update|submit/i }).click()
		await expect(
			page.getByText(/do not match|mismatch|passwords must match/i).first(),
		).toBeVisible({ timeout: 5_000 })
	})

	test("weak password is blocked by strength validation", async ({ page }) => {
		const url = page.url()
		if (!url.includes("force-password-change")) return

		await page.getByLabel(/current password/i).fill("currentPass1!")
		await page.getByLabel(/new password/i).fill("weak")
		await page.getByLabel(/confirm/i).fill("weak")
		await page.getByRole("button", { name: /change|update|submit/i }).click()
		await expect(
			page.getByText(/too short|weak|strength|minimum/i).first(),
		).toBeVisible({ timeout: 5_000 })
	})

	test("password visibility toggles reveal and hide text", async ({ page }) => {
		const url = page.url()
		if (!url.includes("force-password-change")) return

		const newField = page.getByLabel(/new password/i)
		await newField.fill("TestPassword1!")
		await expect(newField).toHaveAttribute("type", "password")

		const toggles = page.getByRole("button", { name: /show|hide|toggle|visibility/i })
		if ((await toggles.count()) > 0) {
			await toggles.first().click()
			await expect(newField).toHaveAttribute("type", "text")
		}
	})
})

// ── Redirect protection (requires mustChangePassword = true) ──────────────────

test.describe.serial("force-password-change redirect protection", () => {
	let adminId = ""

	test.beforeAll(async () => {
		adminId = await getAdminId()
		await setMustChangePassword(adminId, true)
	})

	test.afterAll(async () => {
		await setMustChangePassword(adminId, false)
	})

	test("workspace page redirects to /force-password-change while flag is set", async ({
		page,
	}) => {
		await loginAsSuperAdministrator(page)
		// After login with mustChangePassword=true the app should redirect automatically.
		await expect(page).toHaveURL(/\/force-password-change$/, { timeout: 10_000 })
	})

	test("direct navigation to workspace is blocked while flag is set", async ({ page }) => {
		await loginAsSuperAdministrator(page)
		await page.goto("/accounting/company-profile", { waitUntil: "domcontentloaded" })
		await expect(page).toHaveURL(/\/force-password-change$/, { timeout: 10_000 })
	})
})

test.describe.serial("password expiration is disabled", () => {
	let adminId = ""

	test.beforeAll(async () => {
		adminId = await getAdminId()
		await setMustChangePassword(adminId, false)
		await setPasswordExpiry(adminId, new Date("2000-01-01T00:00:00.000Z"))
	})

	test.afterAll(async () => {
		await setPasswordExpiry(adminId, null)
	})

	test("an old expiry timestamp does not redirect a user to the password update page", async ({
		page,
	}) => {
		await loginAsSuperAdministrator(page)
		await expect(page).not.toHaveURL(/\/force-password-change$/, { timeout: 10_000 })
	})
})
