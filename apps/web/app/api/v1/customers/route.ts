import { type NextRequest, NextResponse } from "next/server"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { getAuthUrl } from "@/services/better-auth/lib/utils"

type QueryRow = Record<string, unknown>

function rows<T extends QueryRow>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

async function getSessionFromRequest(request: NextRequest): Promise<{ user: { id: string } } | null> {
	try {
		const cookie = request.headers.get("cookie") ?? ""
		const res = await fetch(`${getAuthUrl()}/get-session`, {
			headers: { "Content-Type": "application/json", cookie },
			cache: "no-store",
		})
		if (!res.ok) return null
		const data = (await res.json()) as { user?: { id: string } } | null
		if (!data?.user?.id) return null
		return { user: data.user }
	} catch {
		return null
	}
}

async function getCompanyId(db: ReturnType<typeof createDBClient>, userId: string) {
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
	Individual: "individual",
	Company: "company",
	Government: "government",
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
	Watchlist: "watchlist",
	Blocked: "blocked",
}

export async function GET(request: NextRequest) {
	const session = await getSessionFromRequest(request)
	if (!session)
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const companyId = await getCompanyId(db, session.user.id)
		if (!companyId) return NextResponse.json({ records: [] })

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
			notes: string | null
		}>(result).map((row, index) => ({
			id: String(row.id),
			referenceNo: `CUST-2026-${String(index + 1).padStart(4, "0")}`,
			status: row.isActive ? "Active" : "Archived",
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

		return NextResponse.json({ records })
	} catch (error) {
		console.error("[customers GET]", error)
		const cause = (error as { cause?: unknown }).cause
		const msg =
			cause instanceof Error
				? cause.message
				: error instanceof Error
					? error.message
					: "Failed to load customers."
		return NextResponse.json({ message: msg }, { status: 500 })
	}
}

export async function POST(request: NextRequest) {
	const session = await getSessionFromRequest(request)
	if (!session)
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const companyId = await getCompanyId(db, session.user.id)
		if (!companyId)
			return NextResponse.json({ message: "No company found for user." }, { status: 409 })

		const body = (await request.json()) as Record<string, unknown>
		const id = body.id as string | undefined
		const mode = body.mode as string | undefined
		const now = new Date()
		const isActive = String(body.status ?? "Active") !== "Archived"
		const customerType = TYPE_TO_DB[String(body.type ?? "Individual")] ?? "individual"
		const arStatus = AR_TO_DB[String(body.arStatus ?? "Cash Only")] ?? "cash_only"

		if (mode === "edit" && id) {
			if (!isActive) {
				const existing = rows<{ isProtected: boolean }>(
					await db.execute(sql`
						SELECT is_protected AS "isProtected"
						FROM customers
						WHERE id = ${Number(id)} AND company_id = ${companyId}
					`)
				)[0]
				if (existing?.isProtected)
					return NextResponse.json(
						{ message: "Protected walk-in customer cannot be archived." },
						{ status: 409 }
					)
			}

			await db.execute(sql`
				UPDATE customers
				SET
					customer_no  = ${String(body.customerNo ?? "")},
					type         = ${customerType}::customer_type,
					name         = ${String(body.name ?? "")},
					tin          = ${String(body.tin ?? "")},
					email        = ${String(body.email ?? "")},
					phone        = ${String(body.phone ?? "")},
					address      = ${String(body.address ?? "")},
					credit_limit = ${String(body.creditLimit ?? "0")},
					ar_status    = ${arStatus}::customer_ar_status,
					notes        = ${body.notes ? String(body.notes) : null},
					is_active    = ${isActive},
					updated_at   = ${now}
				WHERE id = ${Number(id)} AND company_id = ${companyId}
			`)
		} else {
			await db.execute(sql`
				INSERT INTO customers (
					company_id, customer_no, type, name, tin, email, phone, address,
					credit_limit, ar_status, is_protected, notes, is_active,
					created_at, updated_at
				)
				VALUES (
					${companyId},
					${String(body.customerNo ?? "")},
					${customerType}::customer_type,
					${String(body.name ?? "")},
					${String(body.tin ?? "")},
					${String(body.email ?? "")},
					${String(body.phone ?? "")},
					${String(body.address ?? "")},
					${String(body.creditLimit ?? "0")},
					${arStatus}::customer_ar_status,
					${String(body.isProtected ?? "No") === "Yes"},
					${body.notes ? String(body.notes) : null},
					${isActive},
					${now},
					${now}
				)
			`)
		}

		return NextResponse.json({ ok: true })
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
			return NextResponse.json(
				{ message: "Customer number already exists. Use a different customer number." },
				{ status: 409 }
			)
		}
		return NextResponse.json(
			{ message: combined || "Unable to save customer." },
			{ status: 500 }
		)
	}
}
