import { sql } from "drizzle-orm"

import type { createDBClient } from "@repo/db/client"

export type SetupSessionUser = {
	id: string
	email?: string | null
}

type UserRow = {
	id: string
	email: string | null
	companyId: string | null
}

function rowsFromResult<T extends Record<string, unknown>>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	}
	return []
}

export function normalizeEmail(email: string | null | undefined) {
	return email?.trim().toLowerCase() ?? ""
}

export function isCompleteDemoEmail(email: string | null | undefined) {
	return normalizeEmail(email) === "admin@quanby.com"
}

export function isFirstTimeSetupEmail(email: string | null | undefined) {
	const normalized = normalizeEmail(email)
	return normalized === "setup@quanbyit.com" || normalized === "chrisma@quanbyit.com"
}

export async function resolveSetupUser(
	db: ReturnType<typeof createDBClient>,
	sessionUser: SetupSessionUser
) {
	const email = normalizeEmail(sessionUser.email)
	const byId = rowsFromResult<UserRow>(
		await db.execute(sql`
			SELECT id, lower(email) AS email, company_id AS "companyId"
			FROM users
			WHERE id = ${sessionUser.id}
			LIMIT 1
		`)
	)[0]

	if (byId) return byId

	if (!email) {
		return {
			id: sessionUser.id,
			email: null,
			companyId: null,
		}
	}

	const byEmail = rowsFromResult<UserRow>(
		await db.execute(sql`
			SELECT id, lower(email) AS email, company_id AS "companyId"
			FROM users
			WHERE lower(email) = ${email}
			LIMIT 1
		`)
	)[0]

	return (
		byEmail ?? {
			id: sessionUser.id,
			email,
			companyId: null,
		}
	)
}

export async function findCompleteDemoCompanyId(db: ReturnType<typeof createDBClient>) {
	return (
		rowsFromResult<{ id: string }>(
			await db.execute(sql`
				SELECT id
				FROM companies
				WHERE id = 'quanby-company-demo'
					OR lower(registered_email) = 'admin@quanby.com'
					OR lower(trade_name) IN ('quanby', 'qacctg')
				ORDER BY
					CASE
						WHEN id = 'quanby-company-demo' THEN 0
						WHEN lower(registered_email) = 'admin@quanby.com' THEN 1
						ELSE 2
					END
				LIMIT 1
			`)
		)[0]?.id ?? null
	)
}

export async function ensureCompleteDemoLink(
	db: ReturnType<typeof createDBClient>,
	sessionUser: SetupSessionUser
) {
	const user = await resolveSetupUser(db, sessionUser)
	if (!isCompleteDemoEmail(user.email) || user.companyId) return user

	const companyId = await findCompleteDemoCompanyId(db)
	if (!companyId) return user

	await db.execute(sql`
		UPDATE users
		SET company_id = ${companyId},
			updated_at = NOW()
		WHERE lower(email) = 'admin@quanby.com'
			AND company_id IS NULL
	`)

	return {
		...user,
		companyId,
	}
}
