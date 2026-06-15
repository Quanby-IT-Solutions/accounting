import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { config as loadEnv } from "dotenv"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

// Module 04 – First-Login Setup Entry
// Route: /accounting/company-profile (setup panel overlay)
// Stories: QBY-ONBOARD-001, QBY-ONBOARD-002

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")
loadEnv({ path: resolve(repoRoot, "packages/db/.env") })

type CompanySetupState = {
	id: string
	setupCompletedAt: Date | null
	setupCompletedById: string | null
}

type ChecklistState = {
	id: number
	companyId: string
	companyProfileCompleted: boolean
	chartOfAccountsCompleted: boolean
	taxConfigurationCompleted: boolean
	branchSetupCompleted: boolean
	posTerminalsCompleted: boolean
	productsServicesCompleted: boolean
	customersCompleted: boolean
	usersRolesCompleted: boolean
	status: "pending" | "complete"
	completedAt: Date | null
	completedById: string | null
}

type SetupSnapshot = {
	company: CompanySetupState
	checklist: ChecklistState | null
}

function unwrapRows<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	}
	return []
}

async function snapshotSetup(): Promise<SetupSnapshot> {
	const db = createDBClient()
	const companies = unwrapRows<CompanySetupState>(
		await db.execute(sql`
			SELECT
				"id",
				"setup_completed_at"  AS "setupCompletedAt",
				"setup_completed_by_id" AS "setupCompletedById"
			FROM "companies"
			WHERE "id" = COALESCE(
				(SELECT "company_id" FROM "users" WHERE "email" = 'admin@quanby.com'),
				'quanby-company-demo'
			)
			LIMIT 1
		`),
	)
	const company = companies[0]
	if (!company) throw new Error("Seeded company not found for setup e2e")

	const checklists = unwrapRows<ChecklistState>(
		await db.execute(sql`
			SELECT
				"id",
				"company_id"                   AS "companyId",
				"company_profile_completed"    AS "companyProfileCompleted",
				"chart_of_accounts_completed"  AS "chartOfAccountsCompleted",
				"tax_configuration_completed"  AS "taxConfigurationCompleted",
				"branch_setup_completed"       AS "branchSetupCompleted",
				"pos_terminals_completed"      AS "posTerminalsCompleted",
				"products_services_completed"  AS "productsServicesCompleted",
				"customers_completed"          AS "customersCompleted",
				"users_roles_completed"        AS "usersRolesCompleted",
				"status",
				"completed_at"                 AS "completedAt",
				"completed_by_id"              AS "completedById"
			FROM "setup_checklist"
			WHERE "company_id" = ${company.id}
			LIMIT 1
		`),
	)
	return { company, checklist: checklists[0] ?? null }
}

async function forceSetupIncomplete(snapshot: SetupSnapshot) {
	const db = createDBClient()
	await db.execute(sql`
		UPDATE "companies"
		SET
			"setup_completed_at"     = null,
			"setup_completed_by_id"  = null,
			"updated_at"             = now()
		WHERE "id" = ${snapshot.company.id}
	`)
	await db.execute(sql`
		UPDATE "setup_checklist"
		SET
			"status"          = 'pending',
			"completed_at"    = null,
			"completed_by_id" = null,
			"updated_at"      = now()
		WHERE "company_id" = ${snapshot.company.id}
	`)
}

async function restoreSetup(snapshot: SetupSnapshot) {
	const db = createDBClient()
	await db.execute(sql`
		UPDATE "companies"
		SET
			"setup_completed_at"     = ${snapshot.company.setupCompletedAt},
			"setup_completed_by_id"  = ${snapshot.company.setupCompletedById},
			"updated_at"             = now()
		WHERE "id" = ${snapshot.company.id}
	`)
	if (!snapshot.checklist) return
	await db.execute(sql`
		UPDATE "setup_checklist"
		SET
			"company_profile_completed"    = ${snapshot.checklist.companyProfileCompleted},
			"chart_of_accounts_completed"  = ${snapshot.checklist.chartOfAccountsCompleted},
			"tax_configuration_completed"  = ${snapshot.checklist.taxConfigurationCompleted},
			"branch_setup_completed"       = ${snapshot.checklist.branchSetupCompleted},
			"pos_terminals_completed"      = ${snapshot.checklist.posTerminalsCompleted},
			"products_services_completed"  = ${snapshot.checklist.productsServicesCompleted},
			"customers_completed"          = ${snapshot.checklist.customersCompleted},
			"users_roles_completed"        = ${snapshot.checklist.usersRolesCompleted},
			"status"                       = ${snapshot.checklist.status},
			"completed_at"                 = ${snapshot.checklist.completedAt},
			"completed_by_id"              = ${snapshot.checklist.completedById},
			"updated_at"                   = now()
		WHERE "id" = ${snapshot.checklist.id}
	`)
}

// ── Setup incomplete scenario ─────────────────────────────────────────────────

test.describe.serial("first-login setup panel – incomplete state", () => {
	let snapshot: SetupSnapshot | null = null

	test.beforeAll(async () => {
		snapshot = await snapshotSetup()
		await forceSetupIncomplete(snapshot)
	})

	test.afterAll(async () => {
		if (snapshot) await restoreSetup(snapshot)
	})

	test("fresh login shows setup panel with required steps", async ({ page }) => {
		await page.context().clearCookies()
		await page.goto("/login")
		await page.getByRole("button", { name: /Super Administrator/ }).click()
		await page.waitForURL("**/accounting/company-profile", { timeout: 15_000 })

		await expect(page.getByText(/setup|Step \d+ of \d+/i).first()).toBeVisible({
			timeout: 15_000,
		})
		// Setup steps must be visible
		await expect(page.getByRole("link", { name: /Company Profile/i })).toBeVisible()
		await expect(page.getByRole("link", { name: /Chart of Accounts/i })).toBeVisible()
		await expect(page.getByRole("link", { name: /Tax Configuration/i })).toBeVisible()
	})

	test("incomplete setup blocks /dashboard", async ({ page }) => {
		await page.context().clearCookies()
		await page.goto("/login")
		await page.getByRole("button", { name: /Super Administrator/ }).click()
		await page.waitForURL("**/accounting/company-profile", { timeout: 15_000 })

		await page.goto("/dashboard", { waitUntil: "domcontentloaded" })
		// Must redirect back to setup – never show the dashboard
		await expect(page).not.toHaveURL(/\/dashboard$/, { timeout: 10_000 })
	})

	test("setup panel has a Continue Setup action pointing to next step", async ({ page }) => {
		await page.context().clearCookies()
		await page.goto("/login")
		await page.getByRole("button", { name: /Super Administrator/ }).click()
		await page.waitForURL("**/accounting/company-profile", { timeout: 15_000 })

		const continueBtn = page
			.getByRole("button", { name: /continue setup/i })
			.or(page.getByRole("link", { name: /continue setup/i }))
		await expect(continueBtn).toBeVisible({ timeout: 10_000 })
	})

	test("mobile viewport keeps setup steps readable without overflow", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 })
		await page.context().clearCookies()
		await page.goto("/login")
		await page.getByRole("button", { name: /Super Administrator/ }).click()
		await page.waitForURL("**/accounting/company-profile", { timeout: 15_000 })

		await expect(page.getByText(/setup|Step \d+ of \d+/i).first()).toBeVisible({
			timeout: 15_000,
		})
		const scrollWidth = await page.evaluate(() => document.body.scrollWidth)
		expect(scrollWidth).toBeLessThanOrEqual(392)
	})

	test("step 1 Save and Continue navigates to Chart of Accounts", async ({ page }) => {
		await page.context().clearCookies()
		await page.goto("/login")
		await page.getByRole("button", { name: /Super Administrator/ }).click()
		await page.waitForURL("**/accounting/company-profile", { timeout: 15_000 })

		const saveBtn = page.getByRole("button", { name: /save and continue/i })
		await expect(saveBtn).toBeVisible({ timeout: 10_000 })
		await saveBtn.click()
		await expect(page).toHaveURL(/\/accounting\/chart-of-accounts$/, { timeout: 15_000 })
	})
})
