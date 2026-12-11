import { ForbiddenException } from "@nestjs/common"

import type { CurrentActor } from "@/common/security/actor-policy"
import { recordPageDenial, type PageDenialAudit } from "@/common/security/audit-page-denial"

// SET-5: branch and numbering saves. The guard audits read-only and page-grant
// refusals of the marked routes; the administrator rule the service applies is
// checked here first so its refusal is audited too.
export const branchSaveAudit: PageDenialAudit = { module: "setup", entityName: "Branch" }
export const branchSeriesSaveAudit: PageDenialAudit = {
	module: "setup",
	entityName: "Branch series",
}

export type BranchSetupRequest = {
	currentActor?: CurrentActor
	method?: string
	path?: string
	url?: string
}

const RULES = {
	branch: {
		audit: branchSaveAudit,
		routes: ["/accounting/company-profile"] as const,
		message: "Company administrator access is required to change branches.",
	},
	series: {
		audit: branchSeriesSaveAudit,
		routes: ["/accounting/sales-invoice", "/accounting/company-profile"] as const,
		message: "Company administrator access is required to change a branch series.",
	},
}

export async function requireBranchAdministrator(
	request: BranchSetupRequest | undefined,
	kind: keyof typeof RULES
) {
	const actor = request?.currentActor
	if (!actor || actor.isAdmin === true) return
	const { audit, routes, message } = RULES[kind]
	await recordPageDenial(actor, { routes }, request, audit, "administrator_required")
	throw new ForbiddenException(message)
}
