import { BadRequestException, Injectable } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { LocalArchiveChecksInputSchema } from "@repo/contracts/src/modules/v1/einvoice-functional/einvoice-functional.schema"
import { createDBClient, type DBClient } from "@repo/db/client"

import {
	requireCompanyBranchScope,
	type CompanyBranchScope,
} from "@/common/security/company-branch-scope"
import type { V1Outputs } from "@/config/contract-types"
import {
	archiveExpectedSql,
	localArchiveIssues,
	localArchiveSql,
} from "@/modules/bir-eis/eis-reconciliation"

type Row = Record<string, unknown> & {
	invoiceId: number
	invoiceNo: string | null
	invoiceStatus: string
}

/**
 * RON-365: the local half of the web's invoice diagnostics, for callers that
 * must not reach `bir-eis` (the mobile app). Issued invoices only, checked
 * against their own saved archive. It never reads an EIS table, so retained
 * certification findings are left out on purpose.
 */
export async function loadLocalArchiveChecks(
	db: Pick<DBClient, "execute">,
	scope: Pick<CompanyBranchScope, "companyId" | "branchId">,
	rawInput: unknown
): Promise<V1Outputs["einvoiceFunctional"]["localArchiveChecks"]> {
	const parsed = LocalArchiveChecksInputSchema.safeParse(rawInput ?? {})
	if (!parsed.success)
		throw new BadRequestException("Use a valid page of at most 50 archive checks.")
	const { limit, afterInvoiceId = 0 } = parsed.data
	const branch = scope.branchId === null ? sql`` : sql`AND i.branch_id = ${scope.branchId}`
	const result = await db.execute(sql`
		WITH page AS (
			SELECT i.id FROM sales_invoice i WHERE i.company_id=${scope.companyId} ${branch}
				AND i.id>${afterInvoiceId} AND ${archiveExpectedSql()}
				AND i.status IN ('posted','paid','partially_paid','voided','refunded','cancelled')
			ORDER BY i.id LIMIT ${limit + 1}
		)
		SELECT p.id AS "invoiceId", i.branch_id AS "branchId", i.invoice_no AS "invoiceNo",
			i.status::text AS "invoiceStatus", i.net_amount::text AS "netAmount",
			i.output_vat_amount::text AS "outputVat", a.archive
		FROM page p JOIN sales_invoice i ON i.id=p.id AND i.company_id=${scope.companyId}
		LEFT JOIN LATERAL (
			${localArchiveSql(scope.companyId)}
		) a ON true ORDER BY p.id
	`)
	const found = (Array.isArray(result) ? result : result.rows) as Row[]
	const rows = found.slice(0, limit).map(row => ({
		invoiceId: row.invoiceId,
		invoiceNo: row.invoiceNo,
		invoiceStatus: row.invoiceStatus,
		issues: localArchiveIssues(row, scope.companyId),
	}))
	const hasMore = found.length > limit
	return {
		generatedAt: new Date().toISOString(),
		rows,
		hasMore,
		nextAfterInvoiceId: hasMore ? (rows.at(-1)?.invoiceId ?? null) : null,
	}
}

@Injectable()
export class LocalArchiveChecksService {
	private readonly db = createDBClient()

	/** The branch scope of `GET /einvoice/offline-reconciliation`. */
	async list(input: unknown, actorId: string) {
		const scope = await requireCompanyBranchScope(actorId, {}, this.db)
		return loadLocalArchiveChecks(this.db, scope, input)
	}
}
