import { Injectable, Logger } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

@Injectable()
export class BranchWorkspacesService {
	private readonly db = createDBClient()
	private readonly logger = new Logger(BranchWorkspacesService.name)

	async directory(actorId: string) {
		const { actor, companyId } = await requireCompanyBranchScope(actorId, {}, this.db)
		const load = async () => {
			const result = await this.db.execute(sql`
			SELECT id, name, code, is_head_office AS "isHeadOffice"
			FROM branches WHERE company_id=${companyId} AND is_active=true AND status='active'
			AND (${actor.isAdmin === true} OR id=${actor.branchId ?? null})
			ORDER BY is_head_office DESC, code, id
		`)
			return Array.isArray(result) ? result : result.rows
		}
		let branches = await load()
		// Companies approved before the main branch was created with them.
		if (actor.isAdmin === true && !branches.some(branch => branch.isHeadOffice)) {
			try {
				// Loaded only for a company that still needs it.
				const { ensureHeadOfficeFor } = await import("@/common/company/head-office")
				if (await ensureHeadOfficeFor(this.db, actor)) branches = await load()
			} catch {
				this.logger.warn("The main branch could not be created. The saved branches are shown.")
			}
		}
		return {
			companyId,
			isAdmin: actor.isAdmin === true,
			assignedBranchId: actor.isAdmin ? null : (actor.branchId ?? null),
			branches,
		}
	}
}
