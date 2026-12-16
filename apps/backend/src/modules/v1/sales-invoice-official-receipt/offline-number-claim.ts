import { sql, type SQL } from "drizzle-orm"

import {
	recordInvoiceNumberChangeAudit,
	type InvoiceNumberChange,
	type InvoiceNumberChangeReason,
} from "@/common/audit/invoice-number-change-audit"

/**
 * RON-355: when an offline draft syncs, the invoice created first keeps the
 * number. Numbers are allocated when a draft is saved (online invoices are
 * saved and posted at once; an offline draft is saved when it syncs), so the
 * claim is settled in that same transaction, right after the series counter
 * is locked and the next free number taken:
 *
 * 1. The offline draft's creation time is the phone's claim, unless it is more
 *    than `OFFLINE_CREATED_AT_MAX_SKEW_HOURS` from the server's receive time;
 *    then it counts as created when the server received it (P06).
 * 2. The invoice in the same company, series branch code and invoice type with
 *    the lowest number among those created after the offline draft holds the
 *    number the offline draft is owed.
 * 3. That invoice still a draft: it moves to the next free number (the one just
 *    taken from the counter) and the offline draft takes its number
 *    (`created_later`). Already posted: it keeps the number and the offline
 *    draft keeps the next free number (`posted_kept`). Clock ignored: nothing
 *    moves; the row records that the phone's claim was set aside
 *    (`clock_skew_ignored`).
 *
 * The counter moves once, so there is no gap and no duplicate. A posted invoice
 * is never rewritten (P10). Every change writes one audit row (RON-356).
 */

export const DEFAULT_OFFLINE_CREATED_AT_MAX_SKEW_HOURS = 24

/** `OFFLINE_CREATED_AT_MAX_SKEW_HOURS`: unset, blank or invalid = 24 hours. */
export function offlineCreatedAtMaxSkewMs(env: NodeJS.ProcessEnv = process.env) {
	const raw = env.OFFLINE_CREATED_AT_MAX_SKEW_HOURS?.trim()
	const hours = raw && /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : Number.NaN
	return (
		(Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_OFFLINE_CREATED_AT_MAX_SKEW_HOURS) *
		60 *
		60 *
		1000
	)
}

export type OfflineNumberClaim = {
	/** The creation time the phone reported (ISO). */
	claimedCreatedAt: string
	/** When the server received the sync (ISO). */
	receivedAt: string
	/** The creation time that decides the order: the claim, or `receivedAt` when skewed. */
	effectiveCreatedAt: string
	clockSkewIgnored: boolean
	maxSkewMs: number
	deviceId: string | null
}

/** The claim an offline draft makes, or null for a draft without capture provenance. */
export function offlineNumberClaim(input: {
	claimedCreatedAt?: string | null
	receivedAt: Date
	deviceId?: string | null
	maxSkewMs?: number
}): OfflineNumberClaim | null {
	if (!input.claimedCreatedAt) return null
	const claimed = new Date(input.claimedCreatedAt)
	if (!Number.isFinite(claimed.getTime())) return null
	const maxSkewMs = input.maxSkewMs ?? offlineCreatedAtMaxSkewMs()
	const skewed = Math.abs(input.receivedAt.getTime() - claimed.getTime()) > maxSkewMs
	return {
		claimedCreatedAt: claimed.toISOString(),
		receivedAt: input.receivedAt.toISOString(),
		effectiveCreatedAt: (skewed ? input.receivedAt : claimed).toISOString(),
		clockSkewIgnored: skewed,
		maxSkewMs,
		deviceId: input.deviceId?.trim() || null,
	}
}

/** A transaction (node-postgres or PGlite) that can run raw SQL. */
type Executor = { execute: (query: SQL) => PromiseLike<unknown> }

type HolderRow = {
	id: number | string
	invoiceNo: string | null
	receiptNo: string
	seriesNumber: number | string
	renumberable: boolean
	effectiveCreatedAt: string
}

function rowsOf<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	return ((result as { rows?: T[] } | null)?.rows ?? []) as T[]
}

/**
 * The invoice holding the number the offline draft is owed, locked: the lowest
 * number in the series among invoices created after `after`. An existing
 * invoice's creation time follows the same rule as the offline draft: its
 * phone time when it has one within the limit of its server time, else its
 * server time (`created_at`, stored as a UTC wall time).
 */
export async function findLaterNumberHolder(
	tx: Executor,
	input: {
		companyId: string
		seriesCode: string
		documentType: string
		below: number
		after: string
		maxSkewMs: number
	}
): Promise<{
	id: number
	invoiceNo: string
	receiptNo: string
	seriesNumber: number
	renumberable: boolean
	effectiveCreatedAt: string
} | null> {
	const seriesName = input.documentType === "invoice" ? "sales_invoice" : input.documentType
	const skewSeconds = input.maxSkewMs / 1000
	const effective = sql`(CASE
		WHEN s.offline_created_at IS NOT NULL
			AND abs(extract(epoch FROM ((s.created_at AT TIME ZONE 'UTC') - s.offline_created_at))) <= ${skewSeconds}
		THEN s.offline_created_at
		ELSE s.created_at AT TIME ZONE 'UTC'
	END)`
	const [row] = rowsOf<HolderRow>(
		await tx.execute(sql`
			SELECT
				s.id,
				s.invoice_no AS "invoiceNo",
				s.receipt_no AS "receiptNo",
				s.series_number AS "seriesNumber",
				(s.status::text = 'draft'
					AND s.posted_at IS NULL
					AND s.locked_at IS NULL
					AND s.z_reading_id IS NULL
					AND to_jsonb(s)->>'offline_block_id' IS NULL) AS renumberable,
				to_char(${effective} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "effectiveCreatedAt"
			FROM sales_invoice s
			WHERE s.company_id = ${input.companyId}
				AND s.record_origin = 'system_issued'
				AND s.series_number IS NOT NULL
				AND s.series_number < ${input.below}
				AND coalesce(nullif(btrim(s.series_branch_code), ''), '000') = ${input.seriesCode}
				AND CASE WHEN s.document_type::text = 'invoice' THEN 'sales_invoice' ELSE s.document_type::text END = ${seriesName}
				AND nullif(btrim(s.invoice_no), '') IS NOT NULL
				AND ${effective} > ${input.after}::timestamptz
			ORDER BY s.series_number ASC, s.id ASC
			LIMIT 1
			FOR UPDATE
		`)
	)
	if (!row?.invoiceNo) return null
	return {
		id: Number(row.id),
		invoiceNo: row.invoiceNo,
		receiptNo: row.receiptNo,
		seriesNumber: Number(row.seriesNumber),
		renumberable: row.renumberable === true || String(row.renumberable) === "t",
		effectiveCreatedAt: row.effectiveCreatedAt,
	}
}

/** A number change waiting for the offline draft's ID (known only after insert). */
export type PendingNumberChange = Omit<
	InvoiceNumberChange,
	"winnerInvoiceId" | "loserInvoiceId" | "renumberedInvoiceId"
> & {
	/** The existing invoice in the dispute; the offline draft is the other side. */
	otherInvoiceId: number
	/** True when the offline draft won and the other invoice moved. */
	offlineWon: boolean
}

export type ResolvedOfflineNumber = {
	invoiceNo: string
	seriesNumber: number
	pending: PendingNumberChange | null
}

/**
 * Settle the offline draft's number inside the creation transaction, after the
 * counter lock and allocation and after `app.series_branch_code` is set. The
 * allocated number is the next free one; it goes to whichever invoice loses.
 */
export async function resolveOfflineNumberClaim(
	tx: Executor,
	input: {
		companyId: string
		branchId?: number | null
		userId?: string | null
		seriesCode: string
		documentType: string
		allocated: { invoiceNo: string; seriesNumber: number }
		claim: OfflineNumberClaim
		now: Date
	}
): Promise<ResolvedOfflineNumber> {
	const { claim, allocated } = input
	const unchanged = { invoiceNo: allocated.invoiceNo, seriesNumber: allocated.seriesNumber }
	const holder = await findLaterNumberHolder(tx, {
		companyId: input.companyId,
		seriesCode: input.seriesCode,
		documentType: input.documentType,
		below: allocated.seriesNumber,
		// A skewed claim decides nothing, but is checked so the refusal is recorded.
		after: claim.clockSkewIgnored ? claim.claimedCreatedAt : claim.effectiveCreatedAt,
		maxSkewMs: claim.maxSkewMs,
	})
	if (!holder) return { ...unchanged, pending: null }
	const base = {
		companyId: input.companyId,
		branchId: input.branchId ?? null,
		userId: input.userId ?? null,
		deviceId: claim.deviceId,
		otherInvoiceId: holder.id,
	}
	if (claim.clockSkewIgnored || !holder.renumberable) {
		const reason: InvoiceNumberChangeReason = claim.clockSkewIgnored
			? "clock_skew_ignored"
			: "posted_kept"
		return {
			...unchanged,
			pending: {
				...base,
				offlineWon: false,
				reason,
				oldNumber: holder.invoiceNo,
				newNumber: allocated.invoiceNo,
				winnerCreatedAt: holder.effectiveCreatedAt,
				loserCreatedAt: claim.effectiveCreatedAt,
				...(claim.clockSkewIgnored ? { claimedCreatedAt: claim.claimedCreatedAt } : {}),
			},
		}
	}
	// The later draft moves to the next free number. Its receipt number follows
	// only when it was the same document number (system-issued invoices).
	await tx.execute(sql`
		UPDATE sales_invoice
		SET invoice_no = ${allocated.invoiceNo},
			receipt_no = CASE WHEN receipt_no = invoice_no THEN ${allocated.invoiceNo} ELSE receipt_no END,
			series_number = ${allocated.seriesNumber},
			updated_at = ${input.now.toISOString()}::timestamptz AT TIME ZONE 'UTC'
		WHERE id = ${holder.id} AND company_id = ${input.companyId} AND status::text = 'draft'
	`)
	return {
		invoiceNo: holder.invoiceNo,
		seriesNumber: holder.seriesNumber,
		pending: {
			...base,
			offlineWon: true,
			reason: "created_later",
			oldNumber: holder.invoiceNo,
			newNumber: allocated.invoiceNo,
			winnerCreatedAt: claim.effectiveCreatedAt,
			loserCreatedAt: holder.effectiveCreatedAt,
		},
	}
}

/** Write the one audit row for a settled claim, once the offline draft has its ID. */
export async function recordOfflineNumberChange(
	tx: Parameters<typeof recordInvoiceNumberChangeAudit>[0],
	pending: PendingNumberChange,
	offlineInvoiceId: number
) {
	const { otherInvoiceId, offlineWon, ...change } = pending
	const winnerInvoiceId = offlineWon ? offlineInvoiceId : otherInvoiceId
	const loserInvoiceId = offlineWon ? otherInvoiceId : offlineInvoiceId
	return recordInvoiceNumberChangeAudit(tx, {
		...change,
		winnerInvoiceId,
		loserInvoiceId,
		renumberedInvoiceId: loserInvoiceId,
	})
}
