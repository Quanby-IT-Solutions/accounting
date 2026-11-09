import type { ClientWorkspaceDirectory } from "../api/client-workspaces"

/** Selector eligibility is supplied by the server; home is never counted as a client. */
export function clientWorkspaceSelector(directory: ClientWorkspaceDirectory | undefined) {
	const clients = (directory?.workspaces ?? []).filter(
		(workspace, index, all) =>
			!workspace.isHome &&
			workspace.id !== directory?.homeCompanyId &&
			!workspace.isArchived &&
			workspace.canEnter &&
			all.findIndex(candidate => candidate.id === workspace.id) === index
	)
	const policy = directory?.selectorPolicy
	const firm = directory?.firm
	const minimum = policy?.mode === "firm_admin" ? 1 : policy?.mode === "accountant" ? 2 : Infinity
	const verifiedFirm = Boolean(firm?.enabled && firm.id === directory?.homeCompanyId)
	return {
		visible: Boolean(
			verifiedFirm &&
			policy?.visible &&
			clients.length >= minimum &&
			policy.activeClientCount >= minimum &&
			(policy.mode !== "firm_admin" || directory?.canManage)
		),
		mode: policy?.mode ?? "hidden",
		clients,
		home:
			policy?.mode === "firm_admin"
				? directory?.workspaces.find(
						workspace =>
							workspace.isHome &&
							workspace.id === directory.homeCompanyId &&
							workspace.canEnter &&
							!workspace.isArchived
					)
				: undefined,
	}
}
