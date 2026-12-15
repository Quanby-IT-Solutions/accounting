import { ForbiddenException, Injectable } from "@nestjs/common"
import { sql, type SQL } from "drizzle-orm"

import {
	OFFLINE_AUDIT_TRAIL_DEFAULT_LIMIT,
	OFFLINE_AUDIT_TRAIL_MAX_LIMIT,
	type OfflineAuditTrailInput,
	type OfflineAuditTrailKind,
	type OfflineAuditTrailPage,
	type OfflineAuditTrailRow,
} from "@repo/contracts/src/modules/v1/offline-audit-trail/offline-audit-trail.schema"
import { createDBClient, type DBClient } from "@repo/db/client"

import { isCompanyAdministrator } from "@/common/security/actor-policy"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

import { OFFLINE_AUDIT_TRAIL_SOURCES, OFFLINE_DRAFT_EVENT_KINDS } from "./offline-audit-trail-kinds"

export const OFFLINE_AUDIT_TRAIL_ADMIN_MESSAGE =
	"Company administrator access is required to read the offline audit trail."

type Executor = Pick<DBClient, "execute">
type RawRow = {
	id: number | string
	kind: OfflineAuditTrailKind
	occurredAt: Date | string
	deviceTime: string | null
	actorUserId: string | null
	actorName: string | null
	branchId: number | string | null
	reference: string | null
	oldNumber: string | null
	newNumber: string | null
	reasonText: string | null
	reasons: unknown
	activity: string
}

const rowsOf = <T>(value: unknown): T[] =>
	Array.isArray(value) ? (value as T[]) : ((value as { rows?: T[] } | null)?.rows ?? [])

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** The UTC instant an Asia/Manila calendar day starts (P06). */
export function manilaDayStart(day: string) {
	return new Date(Date.parse(`${day}T00:00:00Z`) - MANILA_OFFSET_MS)
}

/** The UTC instant the Asia/Manila calendar day after [day] starts. */
export function manilaDayEndExclusive(day: string) {
	return new Date(manilaDayStart(day).getTime() + DAY_MS)
}

function isoOrNull(value: unknown) {
	if (value === null || value === undefined || value === "") return null
	const date = value instanceof Date ? value : new Date(String(value))
	return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

function text(value: unknown) {
	return typeof value === "string" && value.trim() ? value : null
}

function escapeLike(value: string) {
	return value.replace(/[\\%_]/g, character => `\\${character}`)
}

/** The kind each audit row is shown as; rows of no listed kind are never read. */
function kindExpression(): SQL {
	const { numberChange, reservation, draft, offlineIssued, review, refused } =
		OFFLINE_AUDIT_TRAIL_SOURCES
	const draftCases = Object.entries(OFFLINE_DRAFT_EVENT_KINDS).map(
		([event, kind]) =>
			sql`WHEN a.module = ${draft.module} AND a.entity_name = ${draft.entityName}
				AND a.new_values->>'event' = ${event} THEN ${kind}`
	)
	return sql`CASE
		WHEN a.module = ${numberChange.module} AND a.entity_name = ${numberChange.entityName} THEN 'number_change'
		WHEN a.module = ${reservation.module} AND a.entity_name = ${reservation.entityName} THEN 'reservation'
		${sql.join(draftCases, sql` `)}
		WHEN a.module = ${offlineIssued.module} AND a.entity_name = ${offlineIssued.entityName} THEN 'offline_issued'
		WHEN a.module = ${review.module} AND a.entity_name = ${review.entityName} THEN 'review'
		WHEN a.module = ${refused.module} AND a.entity_name = ${refused.entityName} THEN 'refused'
	END`
}

function sourceFilter(): SQL {
	const sources = Object.values(OFFLINE_AUDIT_TRAIL_SOURCES)
	const modules = [...new Set(sources.map(source => source.module))]
	const entities = [...new Set(sources.map(source => source.entityName))]
	return sql`a.module IN (${sql.join(
		modules.map(module => sql`${module}`),
		sql`, `
	)}) AND a.entity_name IN (${sql.join(
		entities.map(entity => sql`${entity}`),
		sql`, `
	)})`
}

/**
 * RON-357: the offline and numbering audit trail of the actor's company, for
 * company administrators only. Read-only: it selects from `audit_logs` and
 * writes nothing. A concrete workspace branch (or `branchId`) narrows it to
 * that branch; All branches is company-wide. Newest first, paged by the
 * server. No buyer, TIN or amount is selected.
 */
@Injectable()
export class OfflineAuditTrailService {
	private readonly db: Executor = createDBClient()

	async list(
		actorId: string | undefined,
		input: Partial<OfflineAuditTrailInput>
	): Promise<OfflineAuditTrailPage> {
		const scope = await requireCompanyBranchScope(
			actorId,
			{ requestedBranchId: input.branchId ?? undefined },
			this.db
		)
		// The controller audits this refusal first; the service still refuses (P02).
		if (!isCompanyAdministrator(scope.actor))
			throw new ForbiddenException(OFFLINE_AUDIT_TRAIL_ADMIN_MESSAGE)

		const limit = Math.min(
			Math.max(Math.trunc(input.limit ?? OFFLINE_AUDIT_TRAIL_DEFAULT_LIMIT), 1),
			OFFLINE_AUDIT_TRAIL_MAX_LIMIT
		)
		const offset = Math.max(Math.trunc(input.offset ?? 0), 0)

		const conditions: SQL[] = [sql`t.kind IS NOT NULL`]
		if (input.kind) conditions.push(sql`t.kind = ${input.kind}`)
		if (input.from)
			conditions.push(
				sql`t.created_at >= (${manilaDayStart(input.from).toISOString()}::timestamptz AT TIME ZONE 'UTC')`
			)
		if (input.to)
			conditions.push(
				sql`t.created_at < (${manilaDayEndExclusive(input.to).toISOString()}::timestamptz AT TIME ZONE 'UTC')`
			)
		const search = input.search?.trim()
		if (search) conditions.push(sql`t.reference ILIKE ${`%${escapeLike(search)}%`} ESCAPE '\\'`)
		const where = sql.join(conditions, sql` AND `)

		const branchFilter = scope.branchId === null ? sql`` : sql`AND a.branch_id = ${scope.branchId}`
		const source = sql`
			SELECT a.id, a.created_at, a.user_id, a.user_name, a.branch_id, a.activity, a.new_values,
				${kindExpression()} AS kind,
				COALESCE(
					NULLIF(a.new_values->>'referenceNo', ''),
					NULLIF(a.new_values->>'newNumber', ''),
					NULLIF(a.new_values->>'offlineReference', ''),
					NULLIF(a.new_values->>'invoiceNo', '')
				) AS reference
			FROM audit_logs a
			WHERE a.company_id = ${scope.companyId} AND ${sourceFilter()} ${branchFilter}
		`

		const [count] = rowsOf<{ total: number | string }>(
			await this.db.execute(sql`SELECT count(*)::int AS total FROM (${source}) t WHERE ${where}`)
		)
		const total = Number(count?.total ?? 0)
		const raw = rowsOf<RawRow>(
			await this.db.execute(sql`
				SELECT t.id, t.kind, t.created_at AT TIME ZONE 'UTC' AS "occurredAt",
					COALESCE(t.new_values->>'deviceTime', t.new_values->'deviceClock'->>'issuedAt') AS "deviceTime",
					t.user_id AS "actorUserId", t.user_name AS "actorName", t.branch_id AS "branchId",
					t.reference, t.activity,
					CASE WHEN t.kind = 'number_change' THEN t.new_values->>'oldNumber' END AS "oldNumber",
					CASE WHEN t.kind = 'number_change' THEN t.new_values->>'newNumber' END AS "newNumber",
					CASE WHEN t.kind = 'number_change' THEN t.new_values->>'reason' END AS "reasonText",
					CASE WHEN t.kind = 'review' THEN t.new_values->'reasons' END AS reasons
				FROM (${source}) t
				WHERE ${where}
				ORDER BY t.created_at DESC, t.id DESC
				LIMIT ${limit} OFFSET ${offset}
			`)
		)
		return { rows: raw.map(toRow), total, limit, offset }
	}
}

export function toRow(row: RawRow): OfflineAuditTrailRow {
	const reviewReasons = Array.isArray(row.reasons)
		? row.reasons.filter((reason): reason is string => typeof reason === "string")
		: []
	const branchId = row.branchId === null ? null : Number(row.branchId)
	return {
		id: Number(row.id),
		kind: row.kind,
		occurredAt: isoOrNull(row.occurredAt) ?? new Date(0).toISOString(),
		deviceTime: isoOrNull(row.deviceTime),
		actorUserId: text(row.actorUserId),
		actorName: text(row.actorName),
		branchId: branchId !== null && Number.isSafeInteger(branchId) && branchId > 0 ? branchId : null,
		reference: text(row.reference),
		oldNumber: row.kind === "number_change" ? text(row.oldNumber) : null,
		newNumber: row.kind === "number_change" ? text(row.newNumber) : null,
		reason:
			row.kind === "review"
				? reviewReasons.length
					? reviewReasons.join(", ")
					: null
				: row.kind === "number_change"
					? text(row.reasonText)
					: null,
		activity: row.activity,
	}
}
