import { sql, type SQL } from "drizzle-orm"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

export const WALK_IN_CUSTOMER_NO = "WALK-IN"
export const WALK_IN_CUSTOMER_NAME = "Walk-in Customer"

type Executor = { execute: (statement: SQL) => PromiseLike<unknown> }
type Database = Executor & {
	transaction: <T>(work: (tx: any) => Promise<T>) => Promise<T>
}

function rows<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	return (result as { rows?: T[] } | null | undefined)?.rows ?? []
}

const hasProtectedWalkIn = async (db: Executor, companyId: string) =>
	rows(
		await db.execute(sql`
			SELECT id FROM customers
			WHERE company_id = ${companyId} AND is_protected = true AND type = 'walk_in'
			LIMIT 1
		`)
	).length > 0

/**
 * SET-7: adds a company's protected, Cash Only walk-in customer. Nothing calls
 * this any more (owner, 2026-12-17): a company adds its own customers, and a
 * cash sale may have none. Safe to call repeatedly: a per-company advisory lock
 * serializes concurrent callers. A walk-in record already saved under the WALK-IN number is protected instead
 * of adding a second one. Returns true when a record was added or protected.
 */
export async function ensureWalkInCustomer(
	db: Database,
	companyId: string,
	userId: string
): Promise<boolean> {
	if (await hasProtectedWalkIn(db, companyId)) return false
	return db.transaction(async tx => {
		await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`walk-in:${companyId}`}))`)
		if (await hasProtectedWalkIn(tx, companyId)) return false

		const [saved] = rows<{ id: number }>(
			await tx.execute(sql`
				UPDATE customers
				SET is_protected = true, ar_status = 'cash_only', is_active = true,
					status = 'active', updated_at = now()
				WHERE company_id = ${companyId} AND type = 'walk_in'
					AND customer_no = ${WALK_IN_CUSTOMER_NO}
				RETURNING id
			`)
		)
		let id = saved?.id
		if (!id) {
			// WALK-IN may already number an ordinary customer: take the next free one.
			const used = new Set(
				rows<{ customerNo: string }>(
					await tx.execute(sql`
						SELECT customer_no AS "customerNo" FROM customers
						WHERE company_id = ${companyId} AND customer_no LIKE ${`${WALK_IN_CUSTOMER_NO}%`}
					`)
				).map(row => row.customerNo)
			)
			let customerNo = WALK_IN_CUSTOMER_NO
			for (let next = 2; used.has(customerNo); next++)
				customerNo = `${WALK_IN_CUSTOMER_NO}-${next}`
			const [inserted] = rows<{ id: number }>(
				await tx.execute(sql`
					INSERT INTO customers (
						company_id, customer_no, type, name, tin, email, phone, address,
						credit_limit, ar_status, is_protected, is_active, status, created_at, updated_at
					)
					VALUES (
						${companyId}, ${customerNo}, 'walk_in', ${WALK_IN_CUSTOMER_NAME}, '', '', '', '',
						0, 'cash_only', true, true, 'active', now(), now()
					)
					ON CONFLICT (company_id, customer_no) DO NOTHING
					RETURNING id
				`)
			)
			id = inserted?.id
		}
		if (!id) return false
		await recordWorkspaceAudit(tx, {
			companyId,
			userId,
			action: saved ? "update" : "create",
			module: "customers",
			entityName: "customer",
			entityId: String(id),
			activity: `${saved ? "Protected" : "Created"} the walk-in customer`,
			newValues: { name: WALK_IN_CUSTOMER_NAME, type: "Walk-in", arStatus: "Cash Only" },
		})
		return true
	})
}
