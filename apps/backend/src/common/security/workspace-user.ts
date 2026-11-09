import { getWorkspaceActor } from "./workspace-context"

/** Preserve the fresh home-user lock while applying only verified workspace authority. */
export function workspaceUser<T extends object>(
	userId: string,
	home: T | undefined
): T | undefined {
	const actor = getWorkspaceActor(userId)
	if (!home || !actor?.isClientWorkspace) return home
	return {
		...home,
		companyId: actor.companyId,
		homeCompanyId: actor.homeCompanyId,
		role: actor.role,
		isAdmin: actor.isAdmin,
		branchId: null,
		isClientWorkspace: true,
		workspaceRole: actor.workspaceRole,
	}
}

export function homeCompanyForWorkspace(userId: string, companyId: string) {
	return getWorkspaceActor(userId)?.homeCompanyId ?? companyId
}
