import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"
import { config as loadEnv } from "dotenv"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

// Module 04 – Setup Completion Gate Alignment
// Route: /api/setup/checklist, /api/setup/complete, route gate
// Stories: QBY-SETUP-GATE-001, QBY-SETUP-GATE-002, QBY-SETUP-GATE-003

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")
loadEnv({ path: resolve(repoRoot, "packages/db/.env") })

test.describe.configure({ retries: 2 })

const CHECKLIST_API = "/api/setup/checklist"
const COMPLETE_API = "/api/setup/complete"

const EXPECTED_STEP_IDS = [
	"company-profile",
	"chart-of-accounts",
	"tax-configuration",
	"document-series",
	"products-services",
	"customers",
	"users-roles",
] as const

type StepId = (typeof EXPECTED_STEP_IDS)[number]

type ChecklistStep = {
	id: StepId
	label: string
	description: string
	href: string
	complete: boolean
	isRequired: boolean
}

type ChecklistResponse = {
	steps: ChecklistStep[]
	isAllComplete: boolean
	requiredComplete: boolean
	nextHref: string | null
}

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
				"setup_completed_at"    AS "setupCompletedAt",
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
	if (!company) throw new Error("Seeded company not found")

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
			"setup_completed_at"    = null,
			"setup_completed_by_id" = null,
			"updated_at"            = now()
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
			"setup_completed_at"    = ${snapshot.company.setupCompletedAt},
			"setup_completed_by_id" = ${snapshot.company.setupCompletedById},
			"updated_at"            = now()
		WHERE "id" = ${snapshot.company.id}
	`)
	if (!snapshot.checklist) return
	await db.execute(sql`
		UPDATE "setup_checklist"
		SET
			"company_profile_completed"   = ${snapshot.checklist.companyProfileCompleted},
			"chart_of_accounts_completed" = ${snapshot.checklist.chartOfAccountsCompleted},
			"tax_configuration_completed" = ${snapshot.checklist.taxConfigurationCompleted},
			"branch_setup_completed"      = ${snapshot.checklist.branchSetupCompleted},
			"pos_terminals_completed"     = ${snapshot.checklist.posTerminalsCompleted},
			"products_services_completed" = ${snapshot.checklist.productsServicesCompleted},
			"customers_completed"         = ${snapshot.checklist.customersCompleted},
			"users_roles_completed"       = ${snapshot.checklist.usersRolesCompleted},
			"status"                      = ${snapshot.checklist.status},
			"completed_at"                = ${snapshot.checklist.completedAt},
			"completed_by_id"             = ${snapshot.checklist.completedById},
			"updated_at"                  = now()
		WHERE "id" = ${snapshot.checklist.id}
	`)
}

async function loginAsSuperAdministrator(page: Page) {
	let lastError: unknown
	for (let attempt = 0; attempt < 4; attempt++) {
		try {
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

// ── Checklist API shape ───────────────────────────────────────────────────────

test.describe("setup completion gate – checklist API", () => {
	test.beforeEach(async ({ page }) => {
		await loginAsSuperAdministrator(page)
	})

	test("GET /api/setup/checklist returns 200 with steps array", async ({ page }) => {
		const res = await page.request.get(CHECKLIST_API)
		expect(res.status()).toBe(200)
		const body = (await res.json()) as ChecklistResponse
		expect(Array.isArray(body.steps)).toBe(true)
	})

	test("checklist returns exactly 7 steps", async ({ page }) => {
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		expect(body.steps).toHaveLength(7)
	})

	test("all 7 expected step IDs are present", async ({ page }) => {
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		const ids = body.steps.map(s => s.id)
		for (const id of EXPECTED_STEP_IDS) {
			expect(ids).toContain(id)
		}
	})

	test("all 7 steps have isRequired: true", async ({ page }) => {
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		for (const step of body.steps) {
			expect(step.isRequired).toBe(true)
		}
	})

	test("each step has required shape fields", async ({ page }) => {
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		for (const step of body.steps) {
			expect(step).toHaveProperty("id")
			expect(step).toHaveProperty("label")
			expect(step).toHaveProperty("href")
			expect(step).toHaveProperty("complete")
			expect(step).toHaveProperty("isRequired")
		}
	})

	test("seeded environment satisfies all 7 checklist steps", async ({ page }) => {
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		for (const step of body.steps) {
			expect(step.complete).toBe(true)
		}
	})

	test("requiredComplete is true when all 7 steps pass", async ({ page }) => {
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		expect(body.requiredComplete).toBe(true)
	})

	test("isAllComplete is true when all 7 steps pass", async ({ page }) => {
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		expect(body.isAllComplete).toBe(true)
	})

	test("nextHref is null when all steps are complete", async ({ page }) => {
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		expect(body.nextHref).toBeNull()
	})

	test("document-series step description mentions company invoice series", async ({ page }) => {
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		const step = body.steps.find(s => s.id === "document-series")
		expect(step).toBeDefined()
		expect(step!.description.toLowerCase()).toMatch(/company-level primary invoice series/)
	})
})

// ── Complete API ─────────────────────────────────────────────────────────────

test.describe.serial("setup completion gate – complete API", () => {
	let snapshot: SetupSnapshot | null = null

	test.beforeAll(async () => {
		snapshot = await snapshotSetup()
		await forceSetupIncomplete(snapshot)
	})

	test.afterAll(async () => {
		if (snapshot) await restoreSetup(snapshot)
	})

	test("POST /api/setup/complete returns 401 when not authenticated", async ({ page }) => {
		await page.context().clearCookies()
		const res = await page.request.post(COMPLETE_API)
		expect(res.status()).toBe(401)
	})

	test("POST /api/setup/complete succeeds when all data requirements are met", async ({
		page,
	}) => {
		await loginAsSuperAdministrator(page)
		// All seeded data requirements pass; only setup_completed_at was cleared.
		const res = await page.request.post(COMPLETE_API)
		expect(res.status()).toBe(200)
		const body = (await res.json()) as { ok: boolean; redirectTo: string }
		expect(body.ok).toBe(true)
		expect(body.redirectTo).toBe("/dashboard")
	})
})

// ── Route gate – dashboard blocking ─────────────────────────────────────────

test.describe.serial("setup completion gate – route gate", () => {
	let snapshot: SetupSnapshot | null = null

	test.beforeAll(async () => {
		snapshot = await snapshotSetup()
		await forceSetupIncomplete(snapshot)
	})

	test.afterAll(async () => {
		if (snapshot) await restoreSetup(snapshot)
	})

	test("dashboard is blocked and redirects to setup when setup is not marked complete", async ({
		page,
	}) => {
		await page.context().clearCookies()
		await page.goto("/login")
		await page.getByRole("button", { name: /Super Administrator/ }).click()
		await page.waitForURL("**/accounting/company-profile", { timeout: 15_000 })

		await page.goto("/dashboard", { waitUntil: "domcontentloaded" })
		await expect(page).not.toHaveURL(/\/dashboard$/, { timeout: 10_000 })
		await expect(page).toHaveURL(/\/accounting\//, { timeout: 10_000 })
	})

	test("setup routes remain accessible while setup is incomplete", async ({ page }) => {
		await loginAsSuperAdministrator(page)
		for (const route of [
			"/accounting/company-profile",
			"/accounting/chart-of-accounts",
			"/accounting/tax-configuration",
		]) {
			await page.goto(route, { waitUntil: "domcontentloaded" })
			await expect(page).toHaveURL(new RegExp(route.replace("/", "\\/")), {
				timeout: 10_000,
			})
		}
	})

	test("setup wizard shows the three initial setup step links", async ({ page }) => {
		await loginAsSuperAdministrator(page)
		await page.goto("/accounting/company-profile")

		// In wizard mode the onboarding overlay shows Step 1 of 3 with these 3 links
		await expect(page.getByRole("link", { name: /Company Profile/i })).toBeVisible({
			timeout: 15_000,
		})
		await expect(page.getByRole("link", { name: /Chart of Accounts/i })).toBeVisible()
		await expect(page.getByRole("link", { name: /Tax Configuration/i })).toBeVisible()
	})

	test("setup wizard has a Save and Continue action on first step", async ({ page }) => {
		await loginAsSuperAdministrator(page)
		await page.goto("/accounting/company-profile")

		const btn = page
			.getByRole("button", { name: /save and continue/i })
			.or(page.getByRole("link", { name: /continue setup/i }))
		await expect(btn).toBeVisible({ timeout: 10_000 })
	})

	test("checklist API shows all required steps as data-complete even when setup not marked", async ({
		page,
	}) => {
		// forceSetupIncomplete clears setup_completed_at but leaves data intact;
		// the checklist API checks data (not the flag), so all steps pass
		await loginAsSuperAdministrator(page)
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		expect(body.requiredComplete).toBe(true)
		expect(body.isAllComplete).toBe(true)
	})
})

// ── Missing requirement checks via complete API ───────────────────────────────

test.describe.serial("setup completion gate – missing document series blocks complete", () => {
	let snapshot: SetupSnapshot | null = null
	let companyId: string | null = null

	test.beforeAll(async () => {
		snapshot = await snapshotSetup()
		companyId = snapshot.company.id
		await forceSetupIncomplete(snapshot)
		const db = createDBClient()
		await db.execute(sql`
			UPDATE "document_series"
			SET "is_active" = false, "status" = 'inactive', "updated_at" = now()
			WHERE "company_id" = ${companyId}
				AND "is_primary" = true
		`)
	})

	test.afterAll(async () => {
		const db = createDBClient()
		await db.execute(sql`
			UPDATE "document_series"
			SET "is_active" = true, "status" = 'active', "updated_at" = now()
			WHERE "company_id" = ${companyId}
				AND "is_primary" = true
		`)
		if (snapshot) await restoreSetup(snapshot)
	})

	test("GET /api/setup/checklist shows document-series step as incomplete", async ({ page }) => {
		await loginAsSuperAdministrator(page)
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		const step = body.steps.find(s => s.id === "document-series")
		expect(step).toBeDefined()
		expect(step!.complete).toBe(false)
	})

	test("requiredComplete is false when document series is missing", async ({ page }) => {
		await loginAsSuperAdministrator(page)
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		expect(body.requiredComplete).toBe(false)
	})

	test("POST /api/setup/complete returns 409 with Document Series in missing", async ({ page }) => {
		await loginAsSuperAdministrator(page)
		const res = await page.request.post(COMPLETE_API)
		expect(res.status()).toBe(409)
		const body = (await res.json()) as { message: string; missing: string[] }
		expect(body.missing).toContain("Document Series")
	})

	test("nextHref points to receipt-template when document series is missing", async ({ page }) => {
		await loginAsSuperAdministrator(page)
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		expect(body.nextHref).toBe("/accounting/receipt-template")
	})
})

// ── Missing customer blocks complete ─────────────────────────────────────────

test.describe.serial("setup completion gate – missing customer blocks complete", () => {
	let snapshot: SetupSnapshot | null = null
	let companyId: string | null = null

	test.beforeAll(async () => {
		snapshot = await snapshotSetup()
		companyId = snapshot.company.id
		await forceSetupIncomplete(snapshot)
		// Deactivate all customers to force customers requirement to fail
		const db = createDBClient()
		await db.execute(sql`
			UPDATE "customers"
			SET "is_active" = false, "updated_at" = now()
			WHERE "company_id" = ${companyId}
		`)
	})

	test.afterAll(async () => {
		const db = createDBClient()
		await db.execute(sql`
			UPDATE "customers"
			SET "is_active" = true, "updated_at" = now()
			WHERE "company_id" = ${companyId}
		`)
		if (snapshot) await restoreSetup(snapshot)
	})

	test("GET /api/setup/checklist shows customers step as incomplete", async ({ page }) => {
		await loginAsSuperAdministrator(page)
		const res = await page.request.get(CHECKLIST_API)
		const body = (await res.json()) as ChecklistResponse
		const step = body.steps.find(s => s.id === "customers")
		expect(step).toBeDefined()
		expect(step!.complete).toBe(false)
	})

	test("POST /api/setup/complete returns 409 with Customers in missing", async ({ page }) => {
		await loginAsSuperAdministrator(page)
		const res = await page.request.post(COMPLETE_API)
		expect(res.status()).toBe(409)
		const body = (await res.json()) as { message: string; missing: string[] }
		expect(body.missing).toContain("Customers")
	})
})

// ── All requirements complete unlocks dashboard ───────────────────────────────

test.describe.serial("setup completion gate – complete state allows dashboard", () => {
	test("dashboard loads when setup is fully complete", async ({ page }) => {
		// Seeded data is complete and company is marked complete (no force-incomplete here)
		await loginAsSuperAdministrator(page)
		await page.goto("/dashboard", { waitUntil: "domcontentloaded" })
		await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 })
	})

	test("company-profile page keeps removed setup-completion card hidden", async ({ page }) => {
		await loginAsSuperAdministrator(page)
		await page.goto("/accounting/company-profile")
		await expect(page.getByText(/workspace is fully configured/i)).toHaveCount(0)
	})
})
