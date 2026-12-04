import {
	isWorkspaceApi,
	type WorkspaceIdentity,
} from "@/features/client-workspaces/lib/workspace-session"

export type BranchSelection = number | null
export function branchWorkspaceKey(identity: WorkspaceIdentity, branchId: BranchSelection) {
	return `${identity.userId}:${identity.companyId ?? "none"}:branch:${branchId ?? "all"}`
}
export function validBranchPreference(value: unknown, allowed: readonly number[]): BranchSelection {
	return typeof value === "number" && Number.isSafeInteger(value) && allowed.includes(value)
		? value
		: null
}

/** Keep an explicit reporting choice; otherwise prefer an unambiguous issuing workspace. */
export function initialAdminBranchSelection(
	preference: unknown,
	branches: readonly { id: number; isHeadOffice: boolean }[]
): BranchSelection {
	if (preference === null) return null
	const restored = validBranchPreference(
		preference,
		branches.map(branch => branch.id)
	)
	if (restored !== null) return restored
	if (branches.length === 1) return branches[0]!.id
	const headOffices = branches.filter(branch => branch.isHeadOffice)
	return headOffices.length === 1 ? headOffices[0]!.id : null
}
/** A tab preference is only a hint: the server validates this header on every request. */
export function installBranchWorkspaceGuard(
	host: Window,
	identity: WorkspaceIdentity,
	selected: () => BranchSelection | undefined,
	onStale?: () => void
) {
	const original = host.fetch
	let disposed = false
	const guarded: typeof fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input), host.location.href)
		if (
			disposed ||
			!isWorkspaceApi(url, host.location.origin) ||
			/\/api\/v\d+\/(?:branch-workspaces\/?$|client-workspaces(?:\/|$))/.test(url.pathname)
		)
			return original.call(host, input, init)
		const headers = new Headers(
			init?.headers ?? (input instanceof Request ? input.headers : undefined)
		)
		const branchId = selected()
		if (identity.companyId) {
			headers.set("x-workspace-user-id", identity.userId)
			headers.set("x-workspace-company-id", identity.companyId)
			if (branchId !== undefined)
				headers.set("x-workspace-branch-id", branchId === null ? "all" : String(branchId))
		}
		const response = await original.call(host, input, { ...init, headers })
		if (response.status === 403 && onStale) {
			const payload: unknown = await response
				.clone()
				.json()
				.catch(() => null)
			if (
				branchId === selected() &&
				/branch workspace|branch assignment|assigned branch|selected branch|active branch/i.test(
					JSON.stringify(payload)
				)
			)
				onStale()
		}
		return response
	}
	host.fetch = guarded
	return () => {
		disposed = true
		if (host.fetch === guarded) host.fetch = original
	}
}
