import { sql } from "drizzle-orm"

import { assertOfflineFinalIssuanceAllowed } from "./paper-recovery-policy"

/** RON-340: every phone reserves exactly this many official numbers per block. */
export const OFFLINE_RESERVATION_BLOCK_SIZE = 20

/**
 * RON-340: OFFLINE_NUMBER_RESERVATION_ENABLED=true lifts the offline gate for
 * number reservation only. Unset (today) keeps every route on the same 409.
 * Read at call time from process.env so the default never depends on module
 * load order.
 */
export function offlineNumberReservationEnabled() {
	return process.env.OFFLINE_NUMBER_RESERVATION_ENABLED?.trim().toLowerCase() === "true"
}

/** Unset flag: the unchanged offline gate (409, same message as today). */
export function assertOfflineNumberReservationAllowed() {
	if (!offlineNumberReservationEnabled()) assertOfflineFinalIssuanceAllowed()
}

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> }

function rowsOf<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

/**
 * RON-340: the first number at or after `candidate` that no reserved offline
 * block holds. Reservations are carved from the counter's tip under the same
 * series row lock, so online numbering normally never meets one; this is the
 * guard for a counter that was moved by other means. Called only with the flag
 * on, inside the transaction that holds the series row lock.
 *
 * `scope: "branch"` looks at branch-counter blocks with the branch's codes;
 * `scope: "company"` looks at every block drawn from the company counter.
 */
export async function firstUnreservedNumber(
	tx: Executor,
	input: {
		companyId: string
		documentTypes: readonly string[]
		scope: "branch" | "company"
		branchCodes?: readonly string[]
		hasCounterScope: boolean
		candidate: number
	}
) {
	const types = sql.join(
		input.documentTypes.map(type => sql`${type}`),
		sql`, `
	)
	const scopeFilter = !input.hasCounterScope
		? input.scope === "branch"
			? sql`AND false`
			: sql``
		: input.scope === "branch"
			? sql`AND counter_scope = 'branch' AND branch_code IN (${sql.join(
					(input.branchCodes ?? []).map(code => sql`${code}`),
					sql`, `
				)})`
			: sql`AND counter_scope = 'company'`
	if (input.scope === "branch" && !input.branchCodes?.length) return input.candidate
	const blocks = rowsOf<{ startNo: number | string; endNo: number | string }>(
		await tx.execute(sql`
			SELECT start_no AS "startNo", end_no AS "endNo"
			FROM offline_number_blocks
			WHERE company_id = ${input.companyId}
				AND document_type IN (${types})
				AND end_no >= ${input.candidate}
				${scopeFilter}
			ORDER BY start_no
		`)
	)
	let next = input.candidate
	for (const block of blocks) {
		const start = Number(block.startNo)
		const end = Number(block.endNo)
		if (start <= next && next <= end) next = end + 1
	}
	return next
}
