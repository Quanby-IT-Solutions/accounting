import { sql } from "drizzle-orm"

import {
	CUSTOMER_PROTECTED_FIELDS,
	customerSaveIssue,
	CustomerSaveSchema,
} from "@repo/contracts/src/customer-dto"
import { createDBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { getWorkspaceActor } from "@/common/security/workspace-context"

import type { DataSession } from "./types"
import { ensureWalkInCustomer } from "./walk-in-customer"

type QueryRow = Record<string, unknown>

function rows<T extends QueryRow>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

async function getCompanyId(db: ReturnType<typeof createDBClient>, userId: string) {
	const scoped = getWorkspaceActor(userId)
	if (scoped) return scoped.companyId
	return (
		rows<{ id: string }>(
			await db.execute(sql`SELECT company_id AS id FROM users WHERE id = ${userId} LIMIT 1`)
		)[0]?.id ?? null
	)
}

const TYPE_FROM_DB: Record<string, string> = {
	walk_in: "Walk-in",
	individual: "Individual",
	company: "Company",
	government: "Government",
}

const TYPE_TO_DB: Record<string, string> = {
	"Walk-in": "walk_in",
	"Individual": "individual",
	"Company": "company",
	"Government": "government",
}

const AR_FROM_DB: Record<string, string> = {
	cash_only: "Cash Only",
	good_standing: "Good Standing",
	watchlist: "Watchlist",
	blocked: "Blocked",
}

const AR_TO_DB: Record<string, string> = {
	"Cash Only": "cash_only",
	"Good Standing": "good_standing",
	"Watchlist": "watchlist",
	"Blocked": "blocked",
}

const STATUS_FROM_DB: Record<string, string> = {
	active: "Active",
	draft: "Draft",
	for_review: "For Review",
	archived: "Archived",
}

const STATUS_TO_DB: Record<string, string> = {
	"Active": "active",
	"Draft": "draft",
	"For Review": "for_review",
	"Archived": "archived",
}

/**
 * Companies set up before SET-7's walk-in record get it the first time their
 * customers are listed. A failure never blocks the list.
 */
export async function ensureWalkIn(session: DataSession): Promise<void> {
	if (!session) return
	try {
		const db = createDBClient()
		const companyId = await getCompanyId(db, session.user.id)
		if (companyId) await ensureWalkInCustomer(db, companyId, session.user.id)
	} catch (error) {
		console.error("[customers walk-in]", error)
	}
}

export async function GET(session: DataSession): Promise<Response> {
	if (!session) return Response.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const companyId = await getCompanyId(db, session.user.id)
		if (!companyId) return Response.json({ records: [] })

		const result = await db.execute(sql`
			SELECT
				id,
				customer_no     AS "customerNo",
				type::text,
				name,
				tin,
				email,
				phone,
				address,
				credit_limit    AS "creditLimit",
				ar_status::text AS "arStatus",
				is_protected    AS "isProtected",
				is_active       AS "isActive",
				status,
				notes,
				created_at      AS "createdAt"
			FROM customers
			WHERE company_id = ${companyId}
			ORDER BY created_at ASC
		`)

		const records = rows<{
			id: number
			customerNo: string
			type: string
			name: string
			tin: string
			email: string
			phone: string
			address: string
			creditLimit: string
			arStatus: string
			isProtected: boolean
			isActive: boolean
			status: string | null
			notes: string | null
		}>(result).map((row, index) => ({
			id: String(row.id),
			referenceNo: `CUST-2026-${String(index + 1).padStart(4, "0")}`,
			status: STATUS_FROM_DB[row.status ?? ""] ?? (row.isActive ? "Active" : "Archived"),
			customerNo: row.customerNo,
			type: TYPE_FROM_DB[row.type] ?? row.type,
			name: row.name,
			tin: row.tin,
			email: row.email,
			phone: row.phone,
			address: row.address,
			creditLimit: row.creditLimit,
			arStatus: AR_FROM_DB[row.arStatus] ?? row.arStatus,
			isProtected: row.isProtected ? "Yes" : "No",
			notes: row.notes ?? "",
		}))

		return Response.json({ records })
	} catch (error) {
		console.error("[customers GET]", error)
		return Response.json(
			{
				records: [],
				message: "Customers could not be loaded from the database.",
			},
			{ status: 500 }
		)
	}
}

export async function POST(session: DataSession, request: Request): Promise<Response> {
	if (!session) return Response.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const companyId = await getCompanyId(db, session.user.id)
		if (!companyId) return Response.json({ message: "No company found for user." }, { status: 409 })

		const raw = (await request.json().catch(() => null)) as unknown
		// SET-7: the published DTO (`@repo/contracts` customer-dto). The web
		// form's rules now also fail here; today's web bodies still parse.
		const parsed = CustomerSaveSchema.safeParse(raw ?? {})
		if (!parsed.success) return Response.json(customerSaveIssue(parsed.error), { status: 400 })
		const draft = parsed.data
		const body = draft as unknown as Record<string, unknown>
		const id = draft.id === null || draft.id === undefined ? undefined : String(draft.id)
		const mode = draft.mode
		if (mode === "edit" && (!id || !Number.isSafeInteger(Number(id)) || Number(id) <= 0)) {
			return Response.json(
				{ message: "A valid record ID is required for editing." },
				{ status: 400 }
			)
		}
		const now = new Date()
		const status = STATUS_TO_DB[draft.status]!
		const isActive = status === "active"
		const customerType = TYPE_TO_DB[draft.type]!
		const arStatus = AR_TO_DB[draft.arStatus]!
		const wantsProtected = draft.isProtected === true || draft.isProtected === "Yes"
		// Only the system's walk-in record is protected; a new one never is.
		if (mode !== "edit" && wantsProtected)
			return Response.json(
				{ message: "A new customer cannot be marked protected.", field: "isProtected" },
				{ status: 400 }
			)
		if (mode === "edit" && id) {
			const existing = rows<{
				isProtected: boolean
				customerNo?: string
				type?: string
				name?: string
			}>(
				await db.execute(sql`
					SELECT is_protected AS "isProtected", customer_no AS "customerNo", type::text, name
					FROM customers
					WHERE id = ${Number(id)} AND company_id = ${companyId}
				`)
			)[0]
			if (existing?.isProtected) {
				if (!isActive)
					return Response.json(
						{ message: "Protected customer must remain active." },
						{ status: 409 }
					)
				// The walk-in record's identity is fixed (SET-7 AC2).
				const saved: Record<(typeof CUSTOMER_PROTECTED_FIELDS)[number], string> = {
					customerNo: existing.customerNo ?? "",
					type: TYPE_FROM_DB[existing.type ?? ""] ?? existing.type ?? "",
					name: existing.name ?? "",
					status: "Active",
				}
				const changed = CUSTOMER_PROTECTED_FIELDS.find(field => draft[field] !== saved[field])
				if (changed)
					return Response.json(
						{
							message: "The protected customer's number, type, name and status can't be changed.",
							field: changed,
						},
						{ status: 409 }
					)
				// It also stays protected and Cash Only.
				if (draft.isProtected === false || draft.isProtected === "No")
					return Response.json(
						{ message: "The walk-in customer stays protected.", field: "isProtected" },
						{ status: 409 }
					)
				if (arStatus !== "cash_only")
					return Response.json(
						{ message: "The walk-in customer must stay Cash Only.", field: "arStatus" },
						{ status: 409 }
					)
			}
			const updated = await db.execute(sql`
				UPDATE customers
				SET
					customer_no  = ${draft.customerNo},
					type         = ${customerType}::customer_type,
					name         = ${draft.name},
					tin          = ${draft.tin},
					email        = ${draft.email},
					phone        = ${draft.phone},
					address      = ${draft.address},
					credit_limit = ${draft.creditLimit},
					ar_status    = ${arStatus}::customer_ar_status,
					notes        = ${draft.notes || null},
					is_active    = ${isActive},
					status       = ${status},
					updated_at   = ${now}
				WHERE id = ${Number(id)} AND company_id = ${companyId}
				RETURNING id
			`)
			if (rows(updated).length === 0) {
				return Response.json({ message: "Record not found in your company." }, { status: 404 })
			}
			await recordCustomerAudit(db, session.user.id, companyId, "update", String(id), body)
		} else {
			const inserted = await db.execute(sql`
				INSERT INTO customers (
					company_id, customer_no, type, name, tin, email, phone, address,
					credit_limit, ar_status, is_protected, notes, is_active, status,
					created_at, updated_at
				)
				VALUES (
					${companyId},
					${draft.customerNo},
					${customerType}::customer_type,
					${draft.name},
					${draft.tin},
					${draft.email},
					${draft.phone},
					${draft.address},
					${draft.creditLimit},
					${arStatus}::customer_ar_status,
					${false},
					${draft.notes || null},
					${isActive},
					${status},
					${now},
					${now}
				)
				RETURNING id
			`)
			const createdId = rows<{ id: number }>(inserted)[0]?.id
			await recordCustomerAudit(
				db,
				session.user.id,
				companyId,
				"create",
				createdId ? String(createdId) : String(body.customerNo ?? ""),
				body
			)
		}

		return Response.json({ ok: true })
	} catch (error) {
		const cause = (error as { cause?: unknown }).cause
		const causeMsg = cause instanceof Error ? cause.message : ""
		const msg = error instanceof Error ? error.message : ""
		const combined = causeMsg || msg
		if (
			combined.includes("duplicate key") ||
			combined.includes("unique constraint") ||
			combined.includes("customers_company_no_idx")
		) {
			return Response.json(
				{ message: "Customer number already exists. Use a different customer number." },
				{ status: 409 }
			)
		}
		return Response.json({ message: combined || "Unable to save customer." }, { status: 500 })
	}
}

async function recordCustomerAudit(
	db: ReturnType<typeof createDBClient>,
	userId: string,
	companyId: string,
	action: "create" | "update",
	entityId: string,
	body: Record<string, unknown>
) {
	const actor = getWorkspaceActor(userId)
	await recordWorkspaceAudit(db, {
		companyId,
		userId,
		userName: actor?.name ?? null,
		actorRole: actor?.role ?? null,
		action,
		module: "customers",
		entityName: "customer",
		entityId,
		activity: `${action === "create" ? "Created" : "Edited"} customer ${String(body.customerNo ?? entityId)}`,
		reference: String(body.customerNo ?? ""),
		newValues: {
			customerNo: body.customerNo ?? null,
			name: body.name ?? null,
			type: body.type ?? null,
			status: body.status ?? null,
			arStatus: body.arStatus ?? null,
			tin: body.tin ?? null,
			email: body.email ?? null,
			phone: body.phone ?? null,
			address: body.address ?? null,
		},
	})
}
