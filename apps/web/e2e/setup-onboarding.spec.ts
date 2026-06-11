import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { config as loadEnv } from "dotenv"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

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

type SetupStateSnapshot = {
	company: CompanySetupState
	checklist: ChecklistState | null
}

function rowsFromExecuteResult<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return (result as { rows?: T[] }).rows ?? []
	}
	return []
}

async function snapshotSetupState(): Promise<SetupStateSnapshot> {
	const db = createDBClient()
	const company = rowsFromExecuteResult<CompanySetupState>(
		await db.execute(sql`
			SELECT
				"id",
				"setup_completed_at" AS "setupCompletedAt",
				"setup_completed_by_id" AS "setupCompletedById"
			FROM "companies"
			WHERE "id" = COALESCE(
				(SELECT "company_id" FROM "users" WHERE "email" = 'admin@quanby.com'),
				'quanby-company-demo'
			)
			LIMIT 1
		`)
	)[0]

	if (!company) {
		throw new Error("Unable to find the seeded Quanby company for setup e2e.")
	}

	const checklist = rowsFromExecuteResult<ChecklistState>(
		await db.execute(sql`
			SELECT
				"id",
				"company_id" AS "companyId",
				"company_profile_completed" AS "companyProfileCompleted",
				"chart_of_accounts_completed" AS "chartOfAccountsCompleted",
				"tax_configuration_completed" AS "taxConfigurationCompleted",
				"branch_setup_completed" AS "branchSetupCompleted",
				"pos_terminals_completed" AS "posTerminalsCompleted",
				"products_services_completed" AS "productsServicesCompleted",
				"customers_completed" AS "customersCompleted",
				"users_roles_completed" AS "usersRolesCompleted",
				"status",
				"completed_at" AS "completedAt",
				"completed_by_id" AS "completedById"
			FROM "setup_checklist"
			WHERE "company_id" = ${company.id}
			LIMIT 1
		`)
	)[0]

	return { company, checklist: checklist ?? null }
}

async function forceSetupIncomplete(snapshot: SetupStateSnapshot) {
	const db = createDBClient()

	await db.execute(sql`
		UPDATE "companies"
		SET
			"setup_completed_at" = null,
			"setup_completed_by_id" = null,
			"updated_at" = now()
		WHERE "id" = ${snapshot.company.id}
	`)

	await db.execute(sql`
		UPDATE "setup_checklist"
		SET
			"status" = 'pending',
			"completed_at" = null,
			"completed_by_id" = null,
			"updated_at" = now()
		WHERE "company_id" = ${snapshot.company.id}
	`)
}

async function restoreSetupState(snapshot: SetupStateSnapshot) {
	const db = createDBClient()

	await db.execute(sql`
		UPDATE "companies"
		SET
			"setup_completed_at" = ${snapshot.company.setupCompletedAt},
			"setup_completed_by_id" = ${snapshot.company.setupCompletedById},
			"updated_at" = now()
		WHERE "id" = ${snapshot.company.id}
	`)

	if (!snapshot.checklist) return

	await db.execute(sql`
		UPDATE "setup_checklist"
		SET
			"company_profile_completed" = ${snapshot.checklist.companyProfileCompleted},
			"chart_of_accounts_completed" = ${snapshot.checklist.chartOfAccountsCompleted},
			"tax_configuration_completed" = ${snapshot.checklist.taxConfigurationCompleted},
			"branch_setup_completed" = ${snapshot.checklist.branchSetupCompleted},
			"pos_terminals_completed" = ${snapshot.checklist.posTerminalsCompleted},
			"products_services_completed" = ${snapshot.checklist.productsServicesCompleted},
			"customers_completed" = ${snapshot.checklist.customersCompleted},
			"users_roles_completed" = ${snapshot.checklist.usersRolesCompleted},
			"status" = ${snapshot.checklist.status},
			"completed_at" = ${snapshot.checklist.completedAt},
			"completed_by_id" = ${snapshot.checklist.completedById},
			"updated_at" = now()
		WHERE "id" = ${snapshot.checklist.id}
	`)
}

test.describe.serial("first-login setup onboarding", () => {
	let setupSnapshot: SetupStateSnapshot | null = null

	test.beforeAll(async () => {
		setupSnapshot = await snapshotSetupState()
		await forceSetupIncomplete(setupSnapshot)
	})

	test.afterAll(async () => {
		if (setupSnapshot) {
			await restoreSetupState(setupSnapshot)
		}
	})

	test("shows the three required setup steps with prefilled forms and record tables", async ({
		page,
	}) => {
		await page.context().clearCookies()
		await page.goto("/login")
		await page.getByRole("button", { name: /Super Administrator/ }).click()
		await page.waitForURL("**/accounting/company-profile", { timeout: 15_000 })

		await expect(page.getByText("Initial workspace setup")).toBeVisible()
		await expect(page.getByText("Step 1 of 3")).toBeVisible()
		await expect(page.getByRole("link", { name: /Company Profile/ })).toBeVisible()
		await expect(page.getByRole("link", { name: /Chart of Accounts/ })).toBeVisible()
		await expect(page.getByRole("link", { name: /Tax Configuration/ })).toBeVisible()
		await expect(page.getByText("Branches", { exact: true })).toHaveCount(0)
		await expect(page.getByText("Customers", { exact: true })).toHaveCount(0)
		await expect(page.getByText("Admin", { exact: true })).toHaveCount(0)
		await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveCount(0)
		await expect(page.locator('[data-slot="sidebar"]')).toHaveCount(0)

		await expect(page.getByLabel("Registered Name")).toHaveValue("Quanby Demo Retail Corporation")
		await expect(page.getByLabel("Trade Name")).toHaveValue("Quanby Demo Store")
		await expect(page.getByLabel("TIN")).toHaveValue("009-761-445-000")
		await expect(page.getByLabel("Software Version")).toHaveValue("1.0.0")

		await page.getByRole("button", { name: "Save and Continue" }).click()
		await expect(page).toHaveURL(/\/accounting\/chart-of-accounts$/)
		await expect(page.getByText("Step 2 of 3")).toBeVisible()
		await expect(page.getByLabel("Account Code")).toHaveValue("4010")
		await expect(page.getByLabel("Account Name")).toHaveValue("Service Revenue")
		await expect(page.getByLabel("Normal Balance")).toHaveValue("Credit")
		await expect(page.getByRole("heading", { name: "Current Account Records" })).toBeVisible()
		await expect(page.getByRole("cell", { name: "4030" })).toBeVisible()

		await page.getByRole("button", { name: "Save and Continue" }).click()
		await expect(page).toHaveURL(/\/accounting\/tax-configuration$/)
		await expect(page.getByText("Step 3 of 3")).toBeVisible()
		await expect(page.getByLabel("Tax Code")).toHaveValue("SRV12")
		await expect(page.getByLabel("Tax Name")).toHaveValue("Service VAT 12%")
		await expect(page.getByLabel("Rate")).toHaveValue("12.0000")
		await expect(page.getByRole("heading", { name: "Current Tax Code Records" })).toBeVisible()
		await expect(page.getByRole("cell", { name: "VAT12" })).toBeVisible()
		await expect(page.getByRole("button", { name: "Finish Setup" })).toBeVisible()

		await page.getByRole("button", { name: "Finish Setup" }).click()
		await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 })
	})
})
