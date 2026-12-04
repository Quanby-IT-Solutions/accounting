import { getApiErrorMessage } from "@/core/lib/api-error"

export type ClientWorkspaceRole = "administrator" | "accountant" | "viewer"
export type ClientWorkspaceSelectorPolicy = {
	visible: boolean
	mode: "firm_admin" | "accountant" | "hidden"
	activeClientCount: number
}
export type ClientWorkspace = {
	invoiceCount: number
	id: string
	name: string
	tradeName: string | null
	tin: string | null
	role: ClientWorkspaceRole | null
	isHome: boolean
	isArchived: boolean
	onboardingFinished: boolean
	canEnter: boolean
	canManage: boolean
	/** Server-verified permission; older servers omit it and deletion stays hidden. */
	canDelete?: boolean
}
export type ClientWorkspaceDirectory = {
	canSelectClients: boolean
	portfolioInvoiceCount: number
	homeCompanyId: string | null
	activeCompanyId: string | null
	canCreate: boolean
	canManage: boolean
	creationScope?: "firm" | "standalone"
	selectorPolicy: ClientWorkspaceSelectorPolicy
	/** Server-verified client management scope; the home company may be a business or firm. */
	firm: { id: string; name: string; enabled: boolean } | null
	workspaces: ClientWorkspace[]
	staff: Array<{ id: string; name: string; email: string }>
}
export type ClientWorkspaceMember = {
	userId: string
	name: string
	email: string
	role: ClientWorkspaceRole
}

const base = "/api/v1/client-workspaces"
export async function clientWorkspaceRequest<T>(
	path = "",
	options: { method?: string; body?: unknown; signal?: AbortSignal } = {}
): Promise<T> {
	const response = await fetch(`${base}${path}`, {
		method: options.method ?? "GET",
		credentials: "same-origin",
		cache: "no-store",
		signal: options.signal,
		headers: { "Content-Type": "application/json" },
		...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
	})
	const payload: unknown = await response.json().catch(() => null)
	if (!response.ok)
		throw new Error(
			getApiErrorMessage(payload, "Unable to update client workspaces. Please try again.")
		)
	return payload as T
}

export async function loadClientWorkspaces(signal?: AbortSignal) {
	const directory = await clientWorkspaceRequest<ClientWorkspaceDirectory>("", { signal })
	if (
		!directory ||
		!Array.isArray(directory.workspaces) ||
		typeof directory.canManage !== "boolean"
	)
		throw new Error("The client workspace list could not be verified. Please reload.")
	const policy = directory.selectorPolicy
	return {
		...directory,
		canCreate: directory.canCreate === true,
		creationScope:
			directory.creationScope === "firm" || directory.creationScope === "standalone"
				? directory.creationScope
				: undefined,
		selectorPolicy:
			policy &&
			typeof policy.visible === "boolean" &&
			["firm_admin", "accountant", "hidden"].includes(policy.mode) &&
			Number.isSafeInteger(policy.activeClientCount) &&
			policy.activeClientCount >= 0
				? policy
				: { visible: false, mode: "hidden" as const, activeClientCount: 0 },
	}
}
