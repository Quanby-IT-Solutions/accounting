import { ConflictException, HttpException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { fiveDigitBranchCode, seriesBranchCode } from "@repo/contracts/bir-functional"
import { createDBClient } from "@repo/db/client"
import { schemaCapability } from "@repo/db/schema-capability"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import { getWorkspaceActor } from "@/common/security/workspace-context"

import { assertDirectBranchSaveAllowed } from "../branch-requests/branch-approval"
import type { DataSession } from "./types"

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

export async function GET(session: DataSession): Promise<Response> {
	if (!session) return Response.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const companyId = await getCompanyId(db, session.user.id)
		if (!companyId) return Response.json({ records: [], actorBranchId: null })
		const scope = await requireCompanyBranchScope(session.user.id, {}, db)
		const ready = await schemaCapability(db)
		const actorBranchId = scope.branchId
		const branchFilter = scope.branchId === null ? sql`` : sql`AND b.id=${scope.branchId}`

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
			seriesCode?: string | null
			tinBranchSuffix?: string | null
		}>(
			await db.execute(
				ready.branchSeries
					? sql`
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
					b.series_code        AS "seriesCode",
					b.tin_branch_suffix  AS "tinBranchSuffix",
					COUNT(t.id)::text    AS "terminalCount"
				FROM branches b
				LEFT JOIN pos_terminals t ON t.branch_id = b.id
						WHERE b.company_id = ${scope.companyId} ${branchFilter}
				GROUP BY b.id
				ORDER BY b.is_head_office DESC, b.series_code NULLS LAST, b.created_at ASC
			`
					: sql`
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
						WHERE b.company_id = ${scope.companyId} ${branchFilter}
				GROUP BY b.id
				ORDER BY b.created_at ASC
			`
			)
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
			seriesCode: row.seriesCode || seriesBranchCode(row.code) || "",
			tinBranchSuffix: row.tinBranchSuffix ?? "",
		}))

		return Response.json({ records, actorBranchId, branchSeriesReady: ready.branchSeries })
	} catch (error) {
		if (error instanceof HttpException)
			return Response.json({ message: error.message }, { status: error.getStatus() })
		console.error("[branches GET]", error)
		return Response.json(
			{
				records: [],
				message: "Branches could not be loaded from the database.",
			},
			{ status: 500 }
		)
	}
}

export async function POST(session: DataSession, request: Request): Promise<Response> {
	if (!session) return Response.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const actor = await requireCompanyActor(session.user.id)
		if (actor.isAdmin !== true || !canWriteCompanyAccounting(actor)) {
			return Response.json(
				{ message: "Company administrator access is required to change branches." },
				{ status: 403 }
			)
		}
		const companyId = actor.companyId
		const ready = await schemaCapability(db)

		const body = (await request.json()) as Record<string, unknown>
		const id = body.id as string | undefined
		const mode = body.mode as string | undefined
		if (mode === "edit" && (!id || !Number.isSafeInteger(Number(id)) || Number(id) <= 0)) {
			return Response.json(
				{ message: "A valid record ID is required for editing." },
				{ status: 400 }
			)
		}
		const now = new Date()
		const status = STATUS_TO_DB[String(body.status ?? "Draft")] ?? "draft"

		let branchCode = String(body.code ?? "").trim()
		let seriesCodeValue: string | null = null
		let tinSuffix = String(body.tinBranchSuffix ?? "").trim()
		if (ready.branchSeries) {
			seriesCodeValue = seriesBranchCode(branchCode)
			if (!seriesCodeValue) {
				return Response.json(
					{ message: "Branch code must be 000 for the head office or 001, 002, and so on." },
					{ status: 400 }
				)
			}
			branchCode = fiveDigitBranchCode(seriesCodeValue)
			if (!/^\d{3,5}$/.test(tinSuffix)) tinSuffix = branchCode
			if (seriesCodeValue === "000") {
				body.isHeadOffice = "Yes"
			}
		} else if (!/^\d{5}$/.test(branchCode)) {
			return Response.json(
				{ message: "Branch Code must contain exactly five digits. Use 00000 for the head office." },
				{ status: 400 }
			)
		}
		const headOfficeFlag =
			seriesCodeValue === "000" || String(body.isHeadOffice ?? "No").toLowerCase() === "yes"
		await assertDirectBranchSaveAllowed(
			session.user.id,
			{
				id: mode === "edit" ? Number(id) : undefined,
				code: branchCode,
				name: String(body.name ?? ""),
				address: String(body.address ?? ""),
				tinBranchSuffix: tinSuffix || undefined,
				rdoCode: String(body.rdoCode ?? ""),
				isHeadOffice: headOfficeFlag,
				active: status === "active",
			},
			db
		)
		const existingCode = rows<{ id: number }>(
			await db.execute(
				ready.branchSeries
					? sql`
				SELECT id FROM branches
				WHERE company_id = ${companyId}
				  AND (code = ${branchCode} OR series_code = ${seriesCodeValue})
				  AND id != ${mode === "edit" && id ? Number(id) : 0}
				LIMIT 1
			`
					: sql`
				SELECT id FROM branches
				WHERE company_id = ${companyId}
				  AND code = ${branchCode}
				  AND id != ${mode === "edit" && id ? Number(id) : 0}
				LIMIT 1
			`
			)
		)[0]
		if (existingCode) {
			return Response.json({ message: "Branch code must be unique." }, { status: 409 })
		}

		if (headOfficeFlag && status === "active") {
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
				return Response.json(
					{ message: "Only one active head office branch is allowed." },
					{ status: 409 }
				)
			}
		}

		return await db.transaction(async tx => {
			const registration = sql`id, code, name, is_head_office AS "isHeadOffice",
				rdo_code AS "rdoCode", permit_to_use_no AS "permitToUseNo", status::text AS status
				${ready.branchSeries ? sql`, series_code AS "seriesCode", tin_branch_suffix AS "tinBranchSuffix"` : sql``}`
			const [before] =
				mode === "edit" && id
					? rows<{ id: number }>(
							await tx.execute(sql`
					SELECT ${registration} FROM branches WHERE id = ${Number(id)} AND company_id = ${companyId} FOR UPDATE
				`)
						)
					: []
			if (mode === "edit" && !before)
				return Response.json({ message: "Record not found in your company." }, { status: 404 })
			const [saved] = rows<{ id: number }>(
				await tx.execute(
					before
						? sql`
				UPDATE branches
				SET
					code             = ${branchCode},
					name             = ${String(body.name ?? "")},
					branch_type      = ${body.branchType ? String(body.branchType) : null},
					is_head_office   = ${headOfficeFlag},
					rdo_code         = ${String(body.rdoCode ?? "")},
					permit_to_use_no = ${String(body.permitToUseNo ?? "")},
					address          = ${String(body.address ?? "")},
					contact_email    = ${body.contactEmail ? String(body.contactEmail) : null},
					contact_phone    = ${body.contactPhone ? String(body.contactPhone) : null},
					notes            = ${body.notes ? String(body.notes) : null},
					is_active        = ${status === "active"},
					status           = ${status}::branch_status,
					updated_at       = ${now}
					${ready.branchSeries ? sql`, series_code = ${seriesCodeValue}, tin_branch_suffix = ${tinSuffix}` : sql``}
				WHERE id = ${before.id} AND company_id = ${companyId}
				RETURNING ${registration}
			`
						: sql`
				INSERT INTO branches (
					company_id, code, name, branch_type, is_head_office,
					rdo_code, permit_to_use_no, address,
					contact_email, contact_phone, notes,
					is_active, status, created_at, updated_at
					${ready.branchSeries ? sql`, series_code, tin_branch_suffix` : sql``}
				)
				VALUES (
					${companyId},
					${branchCode},
					${String(body.name ?? "")},
					${body.branchType ? String(body.branchType) : null},
					${headOfficeFlag},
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
					${ready.branchSeries ? sql`, ${seriesCodeValue}, ${tinSuffix}` : sql``}
				)
				RETURNING ${registration}
			`
				)
			)
			if (!saved) throw new Error("The branch was not saved.")
			await recordWorkspaceAudit(tx, {
				companyId,
				branchId: saved.id,
				userId: session.user.id,
				action: before ? "update" : "create",
				module: "invoice-series",
				entityName: "branches",
				entityId: String(saved.id),
				activity: `${before ? "Updated" : "Created"} invoicing branch ${branchCode}`,
				oldValues: before ?? null,
				newValues: saved,
			})
			return Response.json({ ok: true })
		})
	} catch (error) {
		const msg = error instanceof Error ? error.message : ""
		if (msg.includes("duplicate key") || msg.includes("unique constraint")) {
			return Response.json({ message: "Branch code must be unique." }, { status: 409 })
		}
		if (error instanceof ConflictException) return Response.json({ message: msg }, { status: 409 })
		return Response.json({ message: msg || "Unable to save branch." }, { status: 500 })
	}
}
