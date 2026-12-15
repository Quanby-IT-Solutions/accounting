const COMPANY_WIDE_ROLES = new Set([
	"super_administrator",
	"system_admin",
	"department_user",
	"budget_officer",
	"accounting_officer",
	"treasury_collections_officer",
	"procurement_bac_officer",
	"supply_property_officer",
	"inspection_officer",
	"internal_auditor",
])

/** Company administrators review every branch. A home branch must not hide evidence. */
export function seesEntireWorkspaceAudit(actor: { role: string; isAdmin: boolean }) {
	return actor.isAdmin || COMPANY_WIDE_ROLES.has(actor.role)
}

export type AuditBranchScope = {
	branchId?: number
	includeUnassignedBranch: boolean
}

/**
 * Default filters mean the whole company for an administrator.
 * Branch-assigned accountants still see their branch and unassigned events.
 */
export function resolveAuditBranchScope(
	actor: { role: string; isAdmin: boolean; branchId: number | null },
	requestedBranchId?: number
): AuditBranchScope {
	if (seesEntireWorkspaceAudit(actor)) {
		return { branchId: requestedBranchId, includeUnassignedBranch: false }
	}
	if (actor.branchId) return { branchId: actor.branchId, includeUnassignedBranch: true }
	return { branchId: requestedBranchId, includeUnassignedBranch: false }
}
