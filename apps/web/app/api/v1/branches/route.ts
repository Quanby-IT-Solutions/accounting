import { NextResponse, type NextRequest } from "next/server"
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

async function getSessionFromRequest(
	request: NextRequest
): Promise<{ user: { id: string } } | null> {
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

export async function GET(request: NextRequest) {
	const session = await getSessionFromRequest(request)
	if (!session) return NextResponse.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const companyId = await getCompanyId(db, session.user.id)
		if (!companyId) return NextResponse.json({ records: [] })

		const dbRows = rows<{
			id: number
			code: string
			name: string
			branchType: string | null
			isHeadOffice: boolean
			rdoCode: string
			permitToUseNo: string
			address: string
			contactEmail: string | null
			contactPhone: string | null
			notes: string | null
			status: string
			terminalCount: string
		}>(
			await db.execute(sql`
				SELECT
					b.id,
					b.code,
					b.name,
					b.branch_type        AS "branchType",
					b.is_head_office     AS "isHeadOffice",
					b.rdo_code           AS "rdoCode",
					b.permit_to_use_no   AS "permitToUseNo",
					b.address,
					b.contact_email      AS "contactEmail",
					b.contact_phone      AS "contactPhone",
					b.notes,
					b.status::text,
					COUNT(t.id)::text    AS "terminalCount"
				FROM branches b
				LEFT JOIN pos_terminals t ON t.branch_id = b.id
				WHERE b.company_id = ${companyId}
				GROUP BY b.id
				ORDER BY b.created_at ASC
			`)
		)

		const records = dbRows.map((row, index) => ({
			id: String(row.id),
			referenceNo: `BR-2026-${String(index + 1).padStart(4, "0")}`,
			status: STATUS_FROM_DB[row.status] ?? "Draft",
			code: row.code,
			name: row.name,
			branchType: row.branchType ?? "",
			isHeadOffice: row.isHeadOffice ? "Yes" : "No",
			rdoCode: row.rdoCode,
			permitToUseNo: row.permitToUseNo,
			address: row.address,
			contactEmail: row.contactEmail ?? "",
			contactPhone: row.contactPhone ?? "",
			notes: row.notes ?? "",
			linkedTerminals: row.terminalCount,
		}))

		return NextResponse.json({ records })
	} catch (error) {
		console.error("[branches GET]", error)
		return NextResponse.json(
			{
				records: [],
				message: "Branches could not be loaded from the database.",
			},
			{ status: 500 }
		)
	}
}

export async function POST(request: NextRequest) {
	const session = await getSessionFromRequest(request)
	if (!session) return NextResponse.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const companyId = await getCompanyId(db, session.user.id)
		if (!companyId)
			return NextResponse.json({ message: "No company found for user." }, { status: 409 })

		const body = (await request.json()) as Record<string, unknown>
		const id = body.id as string | undefined
		const mode = body.mode as string | undefined
		if (mode === "edit" && (!id || !Number.isSafeInteger(Number(id)) || Number(id) <= 0)) {
			return NextResponse.json(
				{ message: "A valid record ID is required for editing." },
				{ status: 400 }
			)
		}
		const now = new Date()
		const status = STATUS_TO_DB[String(body.status ?? "Draft")] ?? "draft"
		const isHeadOffice = String(body.isHeadOffice ?? "No").toLowerCase() === "yes"

		const branchCode = String(body.code ?? "")
		const existingCode = rows<{ id: number }>(
			await db.execute(sql`
				SELECT id FROM branches
				WHERE company_id = ${companyId}
				  AND code = ${branchCode}
				  AND id != ${mode === "edit" && id ? Number(id) : 0}
				LIMIT 1
			`)
		)[0]
		if (existingCode) {
			return NextResponse.json({ message: "Branch code must be unique." }, { status: 409 })
		}

		if (isHeadOffice && status === "active") {
			const existingHO = rows<{ id: number }>(
				await db.execute(sql`
					SELECT id FROM branches
					WHERE company_id = ${companyId}
					  AND is_head_office = true
					  AND status = 'active'
					  AND id != ${mode === "edit" && id ? Number(id) : 0}
					LIMIT 1
				`)
			)[0]
			if (existingHO) {
				return NextResponse.json(
					{ message: "Only one active head office branch is allowed." },
					{ status: 409 }
				)
			}
		}

		if (mode === "edit" && id) {
			const updated = await db.execute(sql`
				UPDATE branches
				SET
					code             = ${String(body.code ?? "")},
					name             = ${String(body.name ?? "")},
					branch_type      = ${body.branchType ? String(body.branchType) : null},
					is_head_office   = ${isHeadOffice},
					rdo_code         = ${String(body.rdoCode ?? "")},
					permit_to_use_no = ${String(body.permitToUseNo ?? "")},
					address          = ${String(body.address ?? "")},
					contact_email    = ${body.contactEmail ? String(body.contactEmail) : null},
					contact_phone    = ${body.contactPhone ? String(body.contactPhone) : null},
					notes            = ${body.notes ? String(body.notes) : null},
					is_active        = ${status === "active"},
					status           = ${status}::branch_status,
					updated_at       = ${now}
				WHERE id = ${Number(id)} AND company_id = ${companyId}
				RETURNING id
			`)
			if (rows(updated).length === 0) {
				return NextResponse.json({ message: "Record not found in your company." }, { status: 404 })
			}
		} else {
			await db.execute(sql`
				INSERT INTO branches (
					company_id, code, name, branch_type, is_head_office,
					rdo_code, permit_to_use_no, address,
					contact_email, contact_phone, notes,
					is_active, status, created_at, updated_at
				)
				VALUES (
					${companyId},
					${String(body.code ?? "")},
					${String(body.name ?? "")},
					${body.branchType ? String(body.branchType) : null},
					${isHeadOffice},
					${String(body.rdoCode ?? "")},
					${String(body.permitToUseNo ?? "")},
					${String(body.address ?? "")},
					${body.contactEmail ? String(body.contactEmail) : null},
					${body.contactPhone ? String(body.contactPhone) : null},
					${body.notes ? String(body.notes) : null},
					${status === "active"},
					${status}::branch_status,
					${now},
					${now}
				)
			`)
		}

		return NextResponse.json({ ok: true })
	} catch (error) {
		const msg = error instanceof Error ? error.message : ""
		if (msg.includes("duplicate key") || msg.includes("unique constraint")) {
			return NextResponse.json({ message: "Branch code must be unique." }, { status: 409 })
		}
		return NextResponse.json({ message: msg || "Unable to save branch." }, { status: 500 })
	}
}
