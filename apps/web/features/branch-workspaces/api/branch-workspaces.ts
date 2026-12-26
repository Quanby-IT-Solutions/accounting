export type BranchWorkspace = { id: number; name: string; code: string; isHeadOffice: boolean }
export type BranchWorkspaceDirectory = {
	companyId: string
	isAdmin: boolean
	assignedBranchId: number | null
	branches: BranchWorkspace[]
	storeChannels?: { physicalStore: boolean; onlineStore: boolean }
}
export async function loadBranchWorkspaces(signal?: AbortSignal, branchId?: number | null) {
	const response = await fetch("/api/v1/branch-workspaces", {
		credentials: "include",
		cache: "no-store",
		signal: signal
			? AbortSignal.any([signal, AbortSignal.timeout(15_000)])
			: AbortSignal.timeout(15_000),
		headers:
			branchId === undefined
				? undefined
				: { "x-workspace-branch-id": branchId === null ? "all" : String(branchId) },
	})
	if (!response.ok || response.headers.get("X-QAcctg-Offline-Data") === "1")
		throw new Error("Branch access could not be verified. Reload your branch workspaces.")
	const data: unknown = await response.json()
	if (!data || typeof data !== "object")
		throw new Error("The branch workspace list could not be verified.")
	const value = data as BranchWorkspaceDirectory
	if (
		typeof value.companyId !== "string" ||
		typeof value.isAdmin !== "boolean" ||
		!(
			value.assignedBranchId === null ||
			(Number.isSafeInteger(value.assignedBranchId) && value.assignedBranchId > 0)
		) ||
		!Array.isArray(value.branches) ||
		value.branches.some(
			branch =>
				!Number.isSafeInteger(branch.id) ||
				branch.id < 1 ||
				typeof branch.name !== "string" ||
				typeof branch.code !== "string" ||
				typeof branch.isHeadOffice !== "boolean"
		) ||
		(value.storeChannels !== undefined &&
			(typeof value.storeChannels?.physicalStore !== "boolean" ||
				typeof value.storeChannels?.onlineStore !== "boolean"))
	)
		throw new Error("The branch workspace list could not be verified.")
	return {
		...value,
		storeChannels: value.storeChannels ?? { physicalStore: true, onlineStore: false },
	}
}
