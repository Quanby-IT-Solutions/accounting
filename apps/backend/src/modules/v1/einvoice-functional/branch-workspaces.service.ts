import { Injectable, Logger } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { APPLICANT_ONBOARDING_COLLECTION } from "@repo/contracts/applicant-onboarding"
import { createDBClient } from "@repo/db/client"

import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

@Injectable()
export class BranchWorkspacesService {
	private readonly db = createDBClient()
	private readonly logger = new Logger(BranchWorkspacesService.name)

	private async approvedStoreChannels(companyId: string) {
		// The approval binds the application to its original company even if the
		// applicant's account is later removed from the workspace.
		const result = await this.db.execute<{ physicalStore: unknown; onlineStore: unknown }>(sql`
			SELECT application.payload #> '{details,physicalStore}' AS "physicalStore",
				application.payload #> '{details,onlineStore}' AS "onlineStore"
			FROM audit_logs approval
			JOIN gam_page_collections application
				ON application.module_key = approval.module
				AND application.collection_key = approval.entity_id
			WHERE approval.company_id = ${companyId}
				AND approval.module = ${APPLICANT_ONBOARDING_COLLECTION}
				AND approval.action = 'update'
				AND approval.entity_name = 'applicant_application'
				AND approval.new_values->>'status' = 'approved'
				AND application.payload->>'status' = 'approved'
			ORDER BY approval.created_at DESC, approval.id DESC
			LIMIT 1
		`)
		const [settings] = Array.isArray(result) ? result : result.rows
		const { physicalStore, onlineStore } = settings ?? {}
		if (typeof physicalStore !== "boolean" && typeof onlineStore !== "boolean") return undefined
		return { physicalStore: physicalStore !== false, onlineStore: onlineStore === true }
	}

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
		const [initialBranches, storeChannels] = await Promise.all([
			load(),
			this.approvedStoreChannels(companyId),
		])
		let branches = initialBranches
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
			...(storeChannels && { storeChannels }),
		}
	}
}
