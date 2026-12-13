import { sql, type SQLWrapper } from "drizzle-orm"

import type { DBClient } from "./client.js"
import type { users } from "./schema.js"

export type CompanyWorkspaceRole = "administrator" | "accountant" | "viewer"
type HomeRole = typeof users.$inferSelect.role

export type WorkspaceAccess = {
	companyId: string | null
	homeCompanyId: string | null
	role: HomeRole
	isAdmin: boolean
	isFirmAdmin: boolean
	isClientWorkspace: boolean
	workspaceRole: CompanyWorkspaceRole | null
	isReadOnlyWorkspace: boolean
	isBusinessOwner?: true
}

export type WorkspaceAccessInput = {
	userId: string
	sessionId: string
	homeCompanyId: string | null | undefined
	homeRole: HomeRole
	homeIsAdmin: boolean
}

export class WorkspaceAccessError extends Error {
	readonly statusCode: 401 | 403
	constructor(
		readonly code: "SESSION_UNAVAILABLE" | "WORKSPACE_ACCESS_DENIED",
		readonly isFirmAdmin = false
	) {
		super(
			code === "SESSION_UNAVAILABLE"
				? "Your session is unavailable."
				: "Workspace access is unavailable. Choose another workspace."
		)
		this.name = "WorkspaceAccessError"
		this.statusCode = code === "SESSION_UNAVAILABLE" ? 401 : 403
	}
}

type AccessRow = {
	activeCompanyId: string | null
	effectiveCompanyId: string | null
	homeCompanyId: string | null
	homeRole: HomeRole
	homeIsAdmin: boolean
	isSuspended: boolean
	lockedAt: Date | null
	homeId: string | null
	homeType: string | null
	homeStatus: string | null
	homeFirmId: string | null
	targetId: string | null
	targetFirmId: string | null
	targetCreatedById: string | null
	targetType: string | null
	targetStatus: string | null
	membershipRole: string | null
	targetHasFirmOrigin: boolean
	targetParentIsHomeFirm: boolean
}

type WorkspaceDatabase = Pick<DBClient, "execute">

/** Match the server's frozen original firm, never the creator's current company affiliation. */
export function firmOriginClientCondition(
	company: {
		id: SQLWrapper
		createdById: SQLWrapper
		managingFirmCompanyId: SQLWrapper
		workspaceType: SQLWrapper
	},
	homeCompanyId: string | SQLWrapper
) {
	return sql`${company.managingFirmCompanyId} IS NULL AND ${company.workspaceType}='business'
	 AND EXISTS (
		SELECT 1 FROM audit_logs workspace_origin
		WHERE workspace_origin.company_id=${company.id} AND workspace_origin.entity_id=${company.id}
		 AND workspace_origin.user_id=${company.createdById}
		 AND workspace_origin.action='create' AND workspace_origin.module='client-workspaces'
		 AND workspace_origin.entity_name='Client workspace' AND workspace_origin.activity='Created a separate client workspace'
		 AND workspace_origin.new_values->>'homeCompanyId'=${homeCompanyId}
		 AND workspace_origin.new_values ? 'managingFirmCompanyId'
		 AND workspace_origin.new_values->'managingFirmCompanyId'='null'::jsonb
	 )`
}

async function resolveAccess(
	db: WorkspaceDatabase,
	input: WorkspaceAccessInput,
	target?: { companyId: string | null }
): Promise<WorkspaceAccess> {
	if (!input.userId || !input.sessionId) throw new WorkspaceAccessError("SESSION_UNAVAILABLE")
	const platform = (process.env.PLATFORM_ADMIN_USER_IDS ?? "")
		.split(",")
		.some(id => id.trim() === input.userId)
	const selection = target
		? sql`${target.companyId}`
		: !platform
			? sql`CASE WHEN u."isAdmin" AND home.workspace_type='accounting_firm' AND home.workspace_status='active'
				THEN coalesce(s.active_company_id,u.company_id) ELSE u.company_id END`
			: sql`CASE WHEN EXISTS (
				SELECT 1 FROM companies selected
				WHERE selected.id = s.active_company_id
					AND selected.id IS DISTINCT FROM u.company_id
					AND selected.managing_firm_company_id IS NULL
			) THEN s.active_company_id
			WHEN NOT u."isAdmin" AND u.role = 'accountant'
			AND home.workspace_type IN ('business','accounting_firm') AND home.managing_firm_company_id IS NULL AND home.workspace_status = 'active'
			THEN coalesce((
				SELECT CASE WHEN count(*) = 1 THEN min(client.id) END
				FROM company_workspace_memberships assignment
				JOIN companies client ON client.id = assignment.company_id
				WHERE assignment.user_id = u.id AND client.managing_firm_company_id = home.id
					AND client.workspace_type = 'business' AND client.workspace_status = 'active'
					AND assignment.role IN ('administrator', 'accountant', 'viewer')
			), s.active_company_id, u.company_id)
			ELSE coalesce(s.active_company_id, u.company_id) END`
	const result = await db.execute(sql`
		SELECT s.active_company_id AS "activeCompanyId", chosen.company_id AS "effectiveCompanyId", u.company_id AS "homeCompanyId",
			u.role AS "homeRole", u."isAdmin" AS "homeIsAdmin", u.is_suspended AS "isSuspended", u.locked_at AS "lockedAt",
			home.id AS "homeId", home.workspace_type AS "homeType", home.workspace_status AS "homeStatus", home.managing_firm_company_id AS "homeFirmId",
			target.id AS "targetId", target.managing_firm_company_id AS "targetFirmId", target.created_by_id AS "targetCreatedById",
			target.workspace_type AS "targetType", target.workspace_status AS "targetStatus",
			EXISTS (SELECT 1 FROM companies parent WHERE parent.id=target.managing_firm_company_id
				AND parent.managing_firm_company_id=home.id AND parent.workspace_type='accounting_firm'
				AND parent.workspace_status='active') AS "targetParentIsHomeFirm",
			membership.role AS "membershipRole", (${firmOriginClientCondition({ id: sql`target.id`, createdById: sql`target.created_by_id`, managingFirmCompanyId: sql`target.managing_firm_company_id`, workspaceType: sql`target.workspace_type` }, sql`home.id`)}) AS "targetHasFirmOrigin"
		FROM sessions s
		JOIN users u ON u.id = s.user_id
		LEFT JOIN companies home ON home.id = u.company_id
		CROSS JOIN LATERAL (SELECT ${selection} AS company_id) chosen
		LEFT JOIN companies target ON target.id = chosen.company_id
		LEFT JOIN company_workspace_memberships membership ON membership.company_id = target.id AND membership.user_id = u.id
		WHERE s.id = ${input.sessionId} AND s.user_id = ${input.userId} AND s.expires_at > now()
		LIMIT 1
	`)
	const rows = Array.isArray(result) ? result : result.rows
	const row = rows[0] as AccessRow | undefined
	if (!row || row.isSuspended || row.lockedAt) throw new WorkspaceAccessError("SESSION_UNAVAILABLE")
	if (
		row.homeCompanyId !== (input.homeCompanyId ?? null) ||
		row.homeRole !== input.homeRole ||
		row.homeIsAdmin !== input.homeIsAdmin
	) {
		throw new WorkspaceAccessError("WORKSPACE_ACCESS_DENIED")
	}
	const isFirmAdmin = Boolean(
		row.homeIsAdmin &&
		row.homeId &&
		row.homeType === "accounting_firm" &&
		row.homeStatus === "active"
	)
	const selectedCompanyId = row.effectiveCompanyId
	const home = {
		companyId: row.homeCompanyId,
		homeCompanyId: row.homeCompanyId,
		role: row.homeRole,
		isAdmin: row.homeIsAdmin,
		isFirmAdmin,
		isClientWorkspace: false,
		workspaceRole: null,
		isReadOnlyWorkspace: false,
	} satisfies WorkspaceAccess
	// Independent workspaces require both the original creator and a current admin grant.
	// A stored standalone selection is validated here even when its grant was revoked.
	if (
		platform &&
		selectedCompanyId &&
		selectedCompanyId !== row.homeCompanyId &&
		row.targetId === selectedCompanyId &&
		row.targetFirmId === null &&
		row.targetCreatedById === input.userId &&
		(row.targetType === "business" || row.targetType === "accounting_firm") &&
		row.targetStatus === "active" &&
		row.membershipRole === "administrator"
	) {
		return {
			companyId: selectedCompanyId,
			homeCompanyId: row.homeCompanyId,
			role: "super_administrator",
			isAdmin: true,
			isFirmAdmin,
			isClientWorkspace: true,
			workspaceRole: "administrator",
			isReadOnlyWorkspace: false,
		}
	}
	if (!selectedCompanyId || selectedCompanyId === row.homeCompanyId) {
		if (row.homeCompanyId && (!row.homeId || row.homeStatus !== "active"))
			throw new WorkspaceAccessError("WORKSPACE_ACCESS_DENIED")
		if (
			row.homeIsAdmin &&
			row.targetId &&
			row.targetType === "business" &&
			row.targetFirmId === null &&
			row.targetCreatedById === input.userId
		)
			return { ...home, isBusinessOwner: true }
		return home
	}
	const activeTarget = row.targetId === selectedCompanyId && row.targetStatus === "active"
	const direct = row.targetFirmId === row.homeCompanyId
	const business = row.targetType === "business"
	const portfolioChild = isFirmAdmin && direct && business
	const platformRoot =
		platform &&
		row.homeId &&
		row.homeStatus === "active" &&
		row.homeFirmId === null &&
		(row.homeType === "business" || row.homeType === "accounting_firm")
	const platformManaged =
		platformRoot &&
		business &&
		((direct &&
			(row.homeIsAdmin ||
				["administrator", "accountant", "viewer"].includes(row.membershipRole ?? ""))) ||
			(row.homeIsAdmin && (row.targetHasFirmOrigin || row.targetParentIsHomeFirm)))
	const platformFirm =
		platformRoot && row.homeIsAdmin && direct && row.targetType === "accounting_firm"
	if (!activeTarget || !(portfolioChild || platformManaged || platformFirm)) {
		throw new WorkspaceAccessError("WORKSPACE_ACCESS_DENIED", isFirmAdmin)
	}
	const workspaceRole: CompanyWorkspaceRole = row.homeIsAdmin
		? "administrator"
		: (row.membershipRole as CompanyWorkspaceRole)
	return {
		companyId: selectedCompanyId,
		homeCompanyId: row.homeCompanyId,
		role: workspaceRole === "accountant" ? "accountant" : "super_administrator",
		isAdmin: workspaceRole === "administrator",
		isFirmAdmin,
		isClientWorkspace: true,
		workspaceRole,
		isReadOnlyWorkspace: workspaceRole === "viewer",
	}
}

/** Read the selected company from the caller's live session, never request hints. */
export function resolveWorkspaceAccess(db: WorkspaceDatabase, input: WorkspaceAccessInput) {
	return resolveAccess(db, input)
}

/** Authorize a proposed selection without mutating or trusting the current selection. */
export function resolveCompanyWorkspaceAccess(
	db: WorkspaceDatabase,
	input: WorkspaceAccessInput & { companyId: string | null }
) {
	return resolveAccess(db, input, { companyId: input.companyId ?? input.homeCompanyId ?? null })
}
