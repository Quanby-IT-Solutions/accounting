import { sql } from "drizzle-orm"

import {
	RbeTaxRegimeSchema,
	type RbeTaxRegime,
} from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import type { DBClient } from "@repo/db/client"

/** Read the latest saved Company Profile selection, including an explicit clear. */
export async function loadRbeTaxRegime(
	db: Pick<DBClient, "execute">,
	companyId: string
): Promise<RbeTaxRegime | null> {
	const result = await db.execute<{ rbeTaxRegime: string | null }>(sql`
		SELECT new_values ->> 'rbeTaxRegime' AS "rbeTaxRegime"
		FROM audit_logs
		WHERE company_id = ${companyId}
			AND entity_id = ${companyId}
			AND module = 'company-profile'
			AND entity_name = 'company'
			AND action IN ('create', 'update')
			AND jsonb_exists(new_values, 'rbeTaxRegime')
		ORDER BY id DESC
		LIMIT 1
	`)
	const [latest] = Array.isArray(result) ? result : result.rows
	const parsed = RbeTaxRegimeSchema.safeParse(latest?.rbeTaxRegime)
	return parsed.success ? parsed.data : null
}
