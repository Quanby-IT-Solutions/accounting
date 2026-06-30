import { NextResponse } from "next/server"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { loadSetupCompletionState, type SetupCompletionState } from "@/core/lib/setup-completion"
import { ensureStarterSetupData } from "@/core/lib/setup-starter-data"
import {
	ensureCompleteDemoLink,
	isCompleteDemoEmail,
	resolveSetupUser,
} from "@/core/lib/setup-users"
import { getSession } from "@/services/better-auth/auth-server"

type RequirementKey = keyof SetupCompletionState["requirements"]

const REQUIREMENT_LABELS: Record<RequirementKey, string> = {
	companyProfile: "Company Profile",
	chartOfAccounts: "Chart of Accounts",
	taxConfiguration: "Tax Configuration",
	documentSeries: "Document Series",
	openingTrialBalance: "Opening Trial Balance",
	productsServices: "Products & Services",
	customers: "Customers",
	usersRoles: "Users & Roles",
}

function getMissingRequirements(state: SetupCompletionState) {
	return Object.entries(state.requirements)
		.filter(([, met]) => !met)
		.map(([key]) => REQUIREMENT_LABELS[key as RequirementKey])
}

function rowsFromResult<T extends Record<string, unknown>>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	}
	return []
}

async function getMissingSavedSteps(companyId: string) {
	const db = createDBClient()
	const checklist = rowsFromResult<{
		companyProfileCompleted: boolean
		chartOfAccountsCompleted: boolean
		taxConfigurationCompleted: boolean
	}>(
		await db.execute(sql`
			SELECT
				company_profile_completed AS "companyProfileCompleted",
				chart_of_accounts_completed AS "chartOfAccountsCompleted",
				tax_configuration_completed AS "taxConfigurationCompleted"
			FROM setup_checklist
			WHERE company_id = ${companyId}
			LIMIT 1
		`)
	)[0]

	const missing: string[] = []
	if (!checklist?.companyProfileCompleted) missing.push("Company Profile")
	if (!checklist?.chartOfAccountsCompleted) missing.push("Chart of Accounts")
	if (!checklist?.taxConfigurationCompleted) missing.push("Tax Configuration")
	return missing
}

async function markSetupComplete(companyId: string, userId: string) {
	const db = createDBClient()
	const now = new Date()

	await db.execute(sql`
		UPDATE "companies"
		SET
			"status" = 'active',
			"setup_completed_at" = ${now},
			"setup_completed_by_id" = ${userId},
			"updated_at" = ${now}
		WHERE "id" = ${companyId}
	`)

	await db.execute(sql`
		INSERT INTO "setup_checklist" (
			"company_id",
			"company_profile_completed",
			"chart_of_accounts_completed",
			"tax_configuration_completed",
			"document_series_completed",
			"opening_trial_balance_completed",
			"products_services_completed",
			"customers_completed",
			"users_roles_completed",
			"status",
			"completed_at",
			"completed_by_id",
			"created_at",
			"updated_at"
		)
		VALUES (
			${companyId},
			true,
			true,
			true,
			true,
			true,
			true,
			true,
			true,
			'complete',
			${now},
			${userId},
			${now},
			${now}
		)
		ON CONFLICT ("company_id")
		DO UPDATE SET
			"company_profile_completed" = true,
			"chart_of_accounts_completed" = true,
			"tax_configuration_completed" = true,
			"document_series_completed" = true,
			"opening_trial_balance_completed" = true,
			"products_services_completed" = true,
			"customers_completed" = true,
			"users_roles_completed" = true,
			"status" = 'complete',
			"completed_at" = ${now},
			"completed_by_id" = ${userId},
			"updated_at" = ${now}
	`)
}

export async function POST() {
	const session = await getSession()

	if (!session) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	try {
		const db = createDBClient()
		const completeDemoUser = await ensureCompleteDemoLink(db, {
			id: session.user.id,
			email: session.user.email,
		})

		if (isCompleteDemoEmail(completeDemoUser.email)) {
			return NextResponse.json({ ok: true, redirectTo: "/dashboard" })
		}

		const setupUser = await resolveSetupUser(db, {
			id: session.user.id,
			email: session.user.email,
		})
		const state = await loadSetupCompletionState(setupUser)
		const missing = getMissingRequirements(state)

		if (!state.companyId) {
			return NextResponse.json(
				{ message: "Create a company profile before finishing setup.", missing },
				{ status: 409 }
			)
		}

		if (
			state.companyId &&
			missing.some(item => ["Document Series", "Products & Services", "Customers"].includes(item))
		) {
			await ensureStarterSetupData(db, state.companyId)
			const refreshedState = await loadSetupCompletionState(setupUser)
			const refreshedMissing = getMissingRequirements(refreshedState)
			if (refreshedMissing.length === 0) {
				await markSetupComplete(refreshedState.companyId ?? state.companyId, setupUser.id)
				return NextResponse.json({ ok: true, redirectTo: "/dashboard" })
			}
			return NextResponse.json(
				{ message: "Finish each required setup step first.", missing: refreshedMissing },
				{ status: 409 }
			)
		}

		if (missing.length > 0) {
			const missingSavedSteps = await getMissingSavedSteps(state.companyId)
			return NextResponse.json(
				{
					message:
						missingSavedSteps.length > 0
							? "Save each required setup step first."
							: "Finish each required setup step first.",
					missing: missingSavedSteps.length > 0 ? missingSavedSteps : missing,
				},
				{ status: 409 }
			)
		}

		await markSetupComplete(state.companyId, setupUser.id)

		const updatedState = await loadSetupCompletionState(setupUser)
		const stillMissing = getMissingRequirements(updatedState)

		if (!updatedState.isComplete) {
			return NextResponse.json(
				{
					message: "Setup was saved, but the completion check is still failing.",
					missing: stillMissing,
				},
				{ status: 409 }
			)
		}

		return NextResponse.json({ ok: true, redirectTo: "/dashboard" })
	} catch (error) {
		console.error("[setup/complete] Failed to complete setup.", error)
		return NextResponse.json(
			{
				message:
					"Unable to finish setup. Please check the deployed server logs for [setup/complete].",
			},
			{ status: 500 }
		)
	}
}
