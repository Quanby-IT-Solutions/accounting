import { Injectable } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

@Injectable()
export class BranchWorkspacesService {
	private readonly db = createDBClient()
	async directory(actorId: string) {
		const { actor, companyId } = await requireCompanyBranchScope(actorId, {}, this.db)
		const result = await this.db.execute(sql`
			SELECT id, name, code, is_head_office AS "isHeadOffice"
			FROM branches WHERE company_id=${companyId} AND is_active=true AND status='active'
			AND (${actor.isAdmin === true} OR id=${actor.branchId ?? null})
			ORDER BY is_head_office DESC, code, id
		`)
		return {
			companyId,
			isAdmin: actor.isAdmin === true,
			assignedBranchId: actor.isAdmin ? null : (actor.branchId ?? null),
			branches: Array.isArray(result) ? result : result.rows,
		}
	}
}
