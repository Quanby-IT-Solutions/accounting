import {
	BadRequestException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { resolveCompanyBranchScope } from "@/common/security/company-branch-scope"
import { assertActionPageAccess } from "@/common/security/page-access"

import { renderPaperElectronicCopy } from "./paper-electronic-copy.render"
import { savedPaperSource } from "./paper-registration-source"

export const PAPER_COPY_REPORT_PAGES = [
	"/accounting/reports/invoices-issued-during-downtime",
	"/accounting/sales-invoice",
	"/accounting/manual-invoices",
] as const

@Injectable()
export class PaperElectronicCopyService {
	private readonly db = createDBClient()

	async getCopy(id: number, actorId: string | undefined) {
		const actor = await requireCompanyActor(actorId)
		await assertActionPageAccess(actor, { routes: PAPER_COPY_REPORT_PAGES }, {})
		const scope = await resolveCompanyBranchScope(actor, {}, this.db)
		// The retained paper register has no reliable branch identity. Do not infer it from
		// a recorder's current assignment, a device or the original paper serial.
		if (scope.branchId !== null)
			throw new ForbiddenException(
				"This paper source has no verified branch attribution. Ask a company administrator to review it from All branches."
			)
		if (!Number.isSafeInteger(id) || id <= 0 || id > 2_147_483_647)
			throw new BadRequestException("Select a valid paper source record.")
		const result = await this.db.execute(sql`
			SELECT to_jsonb(p) AS paper FROM downtime_paper_invoices p
			WHERE p.id=${id} AND p.company_id=${actor.companyId} LIMIT 1
		`)
		const rows = Array.isArray(result) ? result : result.rows
		const row = (rows as { paper: Record<string, unknown> }[])[0]?.paper
		if (!row || row.company_id !== actor.companyId)
			throw new NotFoundException("Paper source record not found.")
		const source = savedPaperSource(row)
		if (source.companyId !== actor.companyId || source.id !== id)
			throw new NotFoundException("Paper source record not found.")
		return {
			bytes: await renderPaperElectronicCopy(source),
			filename: `paper-source-record-${source.id}.pdf`,
		}
	}
}
